-- Heritage questions for Ghana (issue 30, ADR-0037).
-- How a contributor knows whether a building is a national monument (planning_listed).
ALTER TABLE buildings ADD COLUMN IF NOT EXISTS planning_listed_source_type text;
ALTER TABLE buildings ADD COLUMN IF NOT EXISTS planning_listed_source_links text[];

-- Whether a community, chief or traditional council, religious community or district assembly regards the
-- building as culturally or historically important, who does, why, and how the contributor knows.
ALTER TABLE buildings ADD COLUMN IF NOT EXISTS heritage_community_importance boolean;
ALTER TABLE buildings ADD COLUMN IF NOT EXISTS heritage_community_recognised_by jsonb;
ALTER TABLE buildings ADD COLUMN IF NOT EXISTS heritage_community_importance_why text;
ALTER TABLE buildings ADD COLUMN IF NOT EXISTS heritage_community_importance_source_type text;
ALTER TABLE buildings ADD COLUMN IF NOT EXISTS heritage_community_importance_source_links text[];
