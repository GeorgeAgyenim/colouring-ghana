-- Undo 068.heritage_questions.up.sql. This deletes every answer recorded in these columns; export them first
-- if needed.
ALTER TABLE buildings DROP COLUMN IF EXISTS heritage_community_importance_source_links;
ALTER TABLE buildings DROP COLUMN IF EXISTS heritage_community_importance_source_type;
ALTER TABLE buildings DROP COLUMN IF EXISTS heritage_community_importance_why;
ALTER TABLE buildings DROP COLUMN IF EXISTS heritage_community_recognised_by;
ALTER TABLE buildings DROP COLUMN IF EXISTS heritage_community_importance;
ALTER TABLE buildings DROP COLUMN IF EXISTS planning_listed_source_links;
ALTER TABLE buildings DROP COLUMN IF EXISTS planning_listed_source_type;
