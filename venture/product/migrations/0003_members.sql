-- Better Auth's member table is the one record of who belongs where. The app reads it through this view,
-- which shows the current company only, so the app's role needs no access to the sign-in schema.
CREATE VIEW memberships WITH (security_barrier) AS
  SELECT "organizationId" AS company_id, "userId" AS user_id, role FROM auth.member
  WHERE "organizationId" = current_company() AND role IN ('owner','reviewer','viewer');
GRANT SELECT ON memberships TO app_worker;
-- Names and addresses for our own emails, again for the current company only.
CREATE VIEW member_contacts WITH (security_barrier) AS
  SELECT m."organizationId" AS company_id, m."userId" AS user_id, m.role, u.name, u.email FROM auth.member m JOIN auth."user" u ON u.id = m."userId"
  WHERE m."organizationId" = current_company();
GRANT SELECT ON member_contacts TO app_worker;
