-- The expert's approved rules, cut into passages for search by meaning. They are general professional
-- knowledge and hold no customer data, so this is the one table every company shares. The app can only read it.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE knowledge_passages (
  document text NOT NULL, version char(64) NOT NULL, part smallint NOT NULL,
  title text NOT NULL, body text NOT NULL, model text NOT NULL, embedding vector(1024) NOT NULL,
  PRIMARY KEY (document, part)
);
ALTER TABLE knowledge_passages ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_passages FORCE ROW LEVEL SECURITY;
CREATE POLICY read_by_all ON knowledge_passages FOR SELECT USING (true);
CREATE ROLE knowledge_indexer NOLOGIN NOSUPERUSER NOBYPASSRLS; -- used by scripts/index-rules.ts only
CREATE POLICY written_by_indexer ON knowledge_passages TO knowledge_indexer USING (true) WITH CHECK (true);
GRANT SELECT ON knowledge_passages TO app_worker;
GRANT SELECT, INSERT, DELETE ON knowledge_passages TO knowledge_indexer;
