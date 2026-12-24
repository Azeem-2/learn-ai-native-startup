CREATE TABLE notes (company_id text NOT NULL, body text NOT NULL);

-- The Worker's role: it can read notes, owns nothing, and can't bypass row-level security.
CREATE ROLE toolkit_worker NOLOGIN NOSUPERUSER NOBYPASSRLS;
GRANT SELECT ON notes TO toolkit_worker;

ALTER TABLE notes ENABLE ROW LEVEL SECURITY; -- policies apply to ordinary roles
ALTER TABLE notes FORCE ROW LEVEL SECURITY;  -- and to the table's owner too
CREATE POLICY notes_company ON notes
  USING (company_id = current_setting('app.company_id', true))       -- which rows can be seen
  WITH CHECK (company_id = current_setting('app.company_id', true)); -- which rows can be written

-- Made-up companies. The owner is subject to the policy as well, so each insert names its company.
SELECT set_config('app.company_id', 'bakery', false);
INSERT INTO notes VALUES ('bakery', 'Flour price went up'), ('bakery', 'New oven in May');
SELECT set_config('app.company_id', 'florist', false);
INSERT INTO notes VALUES ('florist', 'Roses sell out on Fridays');
SELECT set_config('app.company_id', '', false);
