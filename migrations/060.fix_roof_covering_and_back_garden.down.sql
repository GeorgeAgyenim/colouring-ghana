-- Undo 060.fix_roof_covering_and_back_garden.up.sql: put back the roof covering values of 017.
--
-- Five of the Ghana values have no counterpart in 017's list. Mapping them to another value or emptying
-- them would lose what contributors recorded, so this refuses to run while any building holds one.
-- Change or export those values first if the undo is really wanted.
BEGIN;

DO $$
DECLARE
    ghana_only_values text;
BEGIN
    SELECT string_agg(DISTINCT construction_roof_covering::text, ', ')
    INTO ghana_only_values
    FROM buildings
    WHERE construction_roof_covering::text IN (
        'Corrugated Metal Sheet',
        'Concrete (Flat Roof)',
        'Asbestos Sheet',
        'Thatch',
        'Roofing Tiles'
    );

    IF ghana_only_values IS NOT NULL THEN
        RAISE EXCEPTION 'Cannot undo 060: buildings hold roof coverings that 017 does not have (%)', ghana_only_values;
    END IF;
END
$$;

ALTER TABLE buildings ALTER COLUMN construction_roof_covering TYPE text USING construction_roof_covering::text;

DROP TYPE IF EXISTS roof_covering;

CREATE TYPE roof_covering
    AS ENUM (
        'Slate',
        'Clay Tile',
        'Wood',
        'Asphalt',
        'Iron or Steel',
        'Other Metal',
        'Other Natural Material',
        'Other Man-Made Material'
    );

ALTER TABLE buildings ALTER COLUMN construction_roof_covering TYPE roof_covering USING construction_roof_covering::roof_covering;

COMMIT;
