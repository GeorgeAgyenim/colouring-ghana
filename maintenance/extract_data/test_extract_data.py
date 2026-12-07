"""Tests for extract_data.py: a new extract only when the data changed.

Ticket: docs/tickets/data-extracts/issues/02-live-extracts.md

The database is replaced by fakes: export_csvs writes the CSV text a test gives it, the row insert
is recorded instead of run, and the listed extracts are the recorded rows, newest first.
"""

import datetime
from pathlib import Path
import tempfile
import unittest
from unittest import mock
import zipfile

import extract_data


NOW = datetime.datetime(2026, 12, 7, 3, 0, 0, tzinfo=datetime.timezone.utc)


def fake_export(attributes, history):
    """An export_csvs that writes the given CSV text instead of reading a database."""
    def export_csvs(_connection, out_dir):
        (out_dir / 'building_attributes.csv').write_text(attributes)
        (out_dir / 'edit_history.csv').write_text(history)
    return export_csvs


class MakeDataExtractTest(unittest.TestCase):

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.extracts_dir = Path(self._tmp.name)
        self.inserted = []
        for name, fake in [
            ('add_extract_record_to_database',
             lambda _conn, path, _time: self.inserted.append(path.name)),
            ('listed_extract_file_names', lambda _conn: list(reversed(self.inserted))),
        ]:
            patcher = mock.patch.object(extract_data, name, side_effect=fake)
            patcher.start()
            self.addCleanup(patcher.stop)

    def tearDown(self):
        self._tmp.cleanup()

    def run_extract(self, minute, attributes='building_id\n1\n', history='revision_id\n7\n', force=False):
        zip_path = self.extracts_dir / f'data-extract-2026-12-07-03_{minute:02d}_00.zip'
        with mock.patch.object(extract_data, 'export_csvs', fake_export(attributes, history)):
            made = extract_data.make_data_extract(NOW, None, zip_path, force=force)
        return made, zip_path

    def extract_names(self):
        return sorted(p.name for p in self.extracts_dir.iterdir())

    def test_first_extract_is_made_and_listed_with_its_fingerprint(self):
        made, zip_path = self.run_extract(0)

        self.assertTrue(made)
        self.assertEqual(self.extract_names(), [zip_path.name])
        self.assertEqual(self.inserted, [zip_path.name])
        with zipfile.ZipFile(zip_path) as z:
            self.assertTrue(z.comment.startswith(b'content-sha256 '))
            self.assertEqual(z.read('building_attributes.csv'), b'building_id\n1\n')

    def test_same_data_makes_nothing(self):
        _, first = self.run_extract(0)

        made, second = self.run_extract(1)

        self.assertFalse(made)
        self.assertEqual(self.extract_names(), [first.name])
        self.assertEqual(self.inserted, [first.name])
        self.assertFalse(second.exists())

    def test_changed_building_data_makes_a_new_extract(self):
        self.run_extract(0)

        made, _ = self.run_extract(1, attributes='building_id\n1\n2\n')

        self.assertTrue(made)
        self.assertEqual(len(self.extract_names()), 2)

    def test_changed_edit_history_alone_makes_a_new_extract(self):
        self.run_extract(0)

        made, _ = self.run_extract(1, history='revision_id\n7\n8\n')

        self.assertTrue(made)

    def test_force_makes_an_extract_of_the_same_data(self):
        self.run_extract(0)

        made, _ = self.run_extract(1, force=True)

        self.assertTrue(made)
        self.assertEqual(len(self.extract_names()), 2)

    def test_compares_with_the_newest_extract_only(self):
        self.run_extract(0, attributes='a\n')
        self.run_extract(1, attributes='b\n')

        made, _ = self.run_extract(2, attributes='a\n')

        self.assertTrue(made)

    def test_an_extract_without_a_fingerprint_counts_as_changed(self):
        with zipfile.ZipFile(self.extracts_dir / 'data-extract-2026-11-25-10_55_18.zip', 'w') as old:
            old.writestr('README.md', 'made before fingerprints')
        self.inserted.append('data-extract-2026-11-25-10_55_18.zip')

        made, _ = self.run_extract(0)

        self.assertTrue(made)

    def test_hidden_partial_files_are_not_compared(self):
        self.run_extract(0)
        (self.extracts_dir / '.data-extract-2026-12-07-03_05_00.zip.partial').write_bytes(b'half')

        made, _ = self.run_extract(6)

        self.assertFalse(made)

    def test_a_zip_that_was_never_listed_does_not_stop_the_next_extract(self):
        # a run killed after renaming its zip but before saving the row leaves this behind
        with mock.patch.object(extract_data, 'add_extract_record_to_database'):
            self.run_extract(0)
        self.assertEqual(self.inserted, [])

        made, _ = self.run_extract(1)

        self.assertTrue(made)
        self.assertEqual(len(self.inserted), 1)

    def test_a_listed_row_whose_file_is_gone_is_skipped(self):
        self.run_extract(0, attributes='a\n')
        self.run_extract(1, attributes='b\n')
        (self.extracts_dir / 'data-extract-2026-12-07-03_01_00.zip').unlink()

        made, _ = self.run_extract(2, attributes='a\n')

        self.assertFalse(made, 'same data as the newest extract that is still there')

    def test_a_stop_during_the_export_leaves_nothing(self):
        def stopped(_connection, _out_dir):
            raise SystemExit(1)

        with mock.patch.object(extract_data, 'export_csvs', stopped):
            with self.assertRaises(SystemExit):
                extract_data.make_data_extract(NOW, None, self.extracts_dir / 'data-extract-x.zip')

        self.assertEqual(list(self.extracts_dir.iterdir()), [])
        self.assertEqual(self.inserted, [])

    def test_a_stop_that_arrives_while_the_row_is_saved_keeps_the_listed_zip(self):
        # TERM is held back while the row is saved and acts when it is let through again
        masks = mock.Mock(side_effect=[set(), SystemExit(1)])

        with mock.patch.object(extract_data.signal, 'pthread_sigmask', masks):
            with self.assertRaises(SystemExit):
                self.run_extract(0)

        self.assertEqual(self.extract_names(), self.inserted)
        self.assertEqual(len(self.inserted), 1)

    def test_a_failed_insert_leaves_no_zip(self):
        with mock.patch.object(extract_data, 'add_extract_record_to_database',
                               side_effect=RuntimeError('database gone')):
            with self.assertRaises(RuntimeError):
                self.run_extract(0)

        self.assertEqual(self.extract_names(), [])


class CsvFingerprintTest(unittest.TestCase):

    def test_moving_a_line_between_files_changes_the_fingerprint(self):
        with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
            fake_export('x\ny\n', '')(None, Path(a))
            fake_export('x\n', 'y\n')(None, Path(b))

            self.assertNotEqual(extract_data.csv_fingerprint(Path(a)),
                                extract_data.csv_fingerprint(Path(b)))


if __name__ == '__main__':
    unittest.main()
