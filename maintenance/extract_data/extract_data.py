#!/usr/bin/env python3
"""Make an open data extract of Colouring Ghana and list it on the downloads page.

Writes data-extract-<UTC time>.zip into EXTRACTS_DIRECTORY and adds a row to bulk_extracts, but only
when the data changed since the newest listed extract (the newest bulk_extracts row whose zip is in
that folder): each zip's comment holds a fingerprint (SHA-256) of its CSV files, and a run whose CSVs
have the same fingerprint makes nothing. --force makes an extract anyway. See ADR-0009 (what an extract
holds) and ADR-0044 (only when the data changed).
The app serves EXTRACTS_DIRECTORY at /downloads/ (app/src/server.tsx) and the downloads page
lists bulk_extracts (app/src/api/services/dataExtract.ts).

The zip holds README.md (this folder), building_attributes.csv (export_attributes.sql) and
edit_history.csv (export_edit_history.sql).

Environment: PGHOST, PGDATABASE, PGUSER, PGPASSWORD, optional PGPORT (default 5432), and
EXTRACTS_DIRECTORY: an absolute path, the same value the app is started with.
The database role needs SELECT on buildings, logs and users, and INSERT on bulk_extracts.
No superuser is needed: the CSVs are streamed to this machine, not written by the database server.

Run from the repository root:
    python3 -m venv maintenance/.venv
    maintenance/.venv/bin/pip install -r maintenance/requirements.txt
    maintenance/.venv/bin/python maintenance/extract_data/extract_data.py [--force]

Tests: maintenance/.venv/bin/python -m unittest discover maintenance/extract_data

To check for changes every night at 03:00, a cron entry such as:
    0 3 * * * cd /path/to/colouring-ghana && . /path/to/env-file && maintenance/.venv/bin/python maintenance/extract_data/extract_data.py
"""

import argparse
import datetime
import hashlib
import os
from pathlib import Path
import signal
import sys
import tempfile
import zipfile

import psycopg2


SCRIPT_DIRECTORY = Path(__file__).resolve().parent

# (file name in the zip, query that fills it)
CSV_EXPORTS = [
    ('building_attributes.csv', 'export_attributes.sql'),
    ('edit_history.csv', 'export_edit_history.sql'),
]


# The zip comment that records the fingerprint of the extract's CSV files.
FINGERPRINT_PREFIX = 'content-sha256 '


class ZipFileExistsError(Exception):
    pass


def get_connection():
    return psycopg2.connect(
        host=os.environ['PGHOST'],
        port=os.environ.get('PGPORT', '5432'),
        dbname=os.environ['PGDATABASE'],
        user=os.environ['PGUSER'],
        password=os.environ['PGPASSWORD']
    )


def get_extract_zip_file_path(current_time):
    base_dir = Path(os.environ['EXTRACTS_DIRECTORY'])
    # The app runs from app/ and this script from the repository root: a relative path would
    # point them at different folders and every download link would break.
    if not base_dir.is_absolute():
        raise ValueError('EXTRACTS_DIRECTORY must be an absolute path')
    file_name = f"data-extract-{current_time:%Y-%m-%d-%H_%M_%S}.zip"
    return base_dir / file_name


def add_extract_record_to_database(connection, zip_file_path, extracted_time):
    with connection.cursor() as cur:
        truncated_time = extracted_time.replace(second=0, microsecond=0)
        cur.execute('''INSERT INTO
                bulk_extracts (extracted_on, extract_path)
            VALUES
                (%s, %s)
        ''', (truncated_time, str(zip_file_path)))

        connection.commit()


def read_sql(file_name):
    return (SCRIPT_DIRECTORY / file_name).read_text().strip().rstrip(';')


def export_csvs(connection, out_dir):
    """Write each CSV in CSV_EXPORTS into out_dir.

    All queries read one snapshot (REPEATABLE READ), so every revision_id in the building
    attributes is in the edit history of the same extract.
    """
    connection.set_client_encoding('UTF8')
    connection.set_session(isolation_level='REPEATABLE READ', readonly=True)
    try:
        with connection.cursor() as cur:
            for csv_name, sql_file in CSV_EXPORTS:
                with open(out_dir / csv_name, 'wb') as csv_file:
                    # COPY cannot take its query as a parameter; the text comes from this
                    # folder's .sql files, never from input.
                    cur.copy_expert(f'COPY ({read_sql(sql_file)}) TO STDOUT WITH CSV HEADER', csv_file)
    finally:
        # A lost connection is already closed; touching it would hide the original error.
        if not connection.closed:
            connection.rollback()
            connection.set_session(isolation_level='DEFAULT', readonly='DEFAULT')


def csv_fingerprint(csv_dir):
    """SHA-256 of the extract's CSV files, by name and content, in CSV_EXPORTS order.

    The CSVs, not the zip: a zip also stores when each file was written, so two zips of the same
    data differ.
    """
    digest = hashlib.sha256()
    for csv_name, _ in CSV_EXPORTS:
        digest.update(csv_name.encode() + b'\0')
        with open(csv_dir / csv_name, 'rb') as csv_file:
            for block in iter(lambda: csv_file.read(1 << 20), b''):
                digest.update(block)
        digest.update(b'\0')
    return digest.hexdigest()


def listed_extract_file_names(connection):
    """File names of the extracts in bulk_extracts, newest first."""
    with connection.cursor() as cur:
        cur.execute('SELECT extract_path FROM bulk_extracts ORDER BY extracted_on DESC, extract_id DESC')
        names = [os.path.basename(path) for (path,) in cur.fetchall()]
    connection.rollback()
    return names


def newest_listed_fingerprint(extracts_dir, listed_file_names):
    """The fingerprint in the zip comment of the newest listed extract whose file is in extracts_dir
    (what the Downloads page shows as the latest); None when there is none, or it has no fingerprint
    (made before fingerprints, or unreadable).

    Listed, not merely on disk: a zip left by a run killed before its row was saved is not on the
    page, so it must not stop the next extract.
    """
    for name in listed_file_names:
        path = extracts_dir / name
        if name.startswith('.') or not path.is_file():
            continue
        try:
            with zipfile.ZipFile(path) as newest:
                comment = newest.comment.decode('ascii', errors='replace')
        except (OSError, zipfile.BadZipFile):
            return None
        if not comment.startswith(FINGERPRINT_PREFIX):
            return None
        return comment[len(FINGERPRINT_PREFIX):]
    return None


def make_data_extract(current_time, connection, zip_file_path, force=False):
    """Make the extract at zip_file_path and list it; return False, and make nothing, when the data
    is the same as in the newest listed extract (unless force)."""
    if zip_file_path.exists():
        raise ZipFileExistsError('Archive file under specified name already exists')

    zip_file_path.parent.mkdir(parents=True, exist_ok=True)
    # Written under a hidden name and renamed when complete. The app does not serve dot files,
    # so a half-written zip, or one left by a killed run, is never downloadable.
    partial_path = zip_file_path.with_name('.' + zip_file_path.name + '.partial')
    listed = False

    try:
        with tempfile.TemporaryDirectory() as tmp:
            csv_dir = Path(tmp)
            export_csvs(connection, csv_dir)

            fingerprint = csv_fingerprint(csv_dir)
            if not force and fingerprint == newest_listed_fingerprint(
                    zip_file_path.parent, listed_extract_file_names(connection)):
                return False

            with zipfile.ZipFile(partial_path, mode='w', compression=zipfile.ZIP_DEFLATED) as newzip:
                newzip.comment = (FINGERPRINT_PREFIX + fingerprint).encode('ascii')
                newzip.write(SCRIPT_DIRECTORY / 'README.md', arcname='README.md')
                for csv_name, _ in CSV_EXPORTS:
                    newzip.write(csv_dir / csv_name, arcname=csv_name)

        os.replace(partial_path, zip_file_path)
        # TERM waits until the row is saved and recorded as saved, so a listed zip is never removed.
        previous_mask = signal.pthread_sigmask(signal.SIG_BLOCK, {signal.SIGTERM})
        try:
            add_extract_record_to_database(connection, zip_file_path, current_time)
            listed = True
        finally:
            signal.pthread_sigmask(signal.SIG_SETMASK, previous_mask)
        return True
    except BaseException:
        partial_path.unlink(missing_ok=True)
        if not listed:
            zip_file_path.unlink(missing_ok=True)
        raise


def main():
    parser = argparse.ArgumentParser(description='Make an open data extract when the data changed.')
    parser.add_argument('--force', action='store_true',
                        help='make an extract even if the data is the same as in the newest one')
    args = parser.parse_args()

    # Stopped by TERM (a scheduler or the container stopping): exit through Python, so make_data_extract
    # removes a half-made zip, and a zip not yet listed, as it does on any other failure.
    signal.signal(signal.SIGTERM, lambda _signum, _frame: sys.exit(1))

    # Timezone-aware, so extracted_on (timestamptz) is right whatever the database's time zone.
    current_time = datetime.datetime.now(datetime.timezone.utc)
    conn = get_connection()
    try:
        zip_file_path = get_extract_zip_file_path(current_time)
        if make_data_extract(current_time, conn, zip_file_path, force=args.force):
            print(f'Colouring Ghana: made {zip_file_path.name}')
        else:
            print('Colouring Ghana: no new extract: the data is the same as in the newest one')
    finally:
        conn.close()


if __name__ == '__main__':
    main()
