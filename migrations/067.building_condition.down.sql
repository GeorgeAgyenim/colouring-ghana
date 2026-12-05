-- Undo 067.building_condition.up.sql: remove the building condition fields.
-- This deletes every building condition value contributors have recorded; export them first if needed.
ALTER TABLE buildings DROP COLUMN IF EXISTS building_condition_source_links;
ALTER TABLE buildings DROP COLUMN IF EXISTS building_condition_source_type;
ALTER TABLE buildings DROP COLUMN IF EXISTS building_condition;
