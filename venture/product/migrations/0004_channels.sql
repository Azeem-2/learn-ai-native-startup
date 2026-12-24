-- Ways in that carry no sign-in: a phone number, an API key, a schedule. Each finds its company through one
-- narrow function that returns IDs only. The functions belong to lookup_owner, which can do nothing else.

CREATE TABLE phone_links ( -- one number belongs to exactly one member
  company_id text NOT NULL, user_id text NOT NULL, phone_hash char(64) NOT NULL UNIQUE, phone text NOT NULL,
  opted_in_at timestamptz NOT NULL DEFAULT now(), last_message_at timestamptz,
  PRIMARY KEY (company_id, user_id)
);
SELECT wall('phone_links', 'SELECT, INSERT, UPDATE, DELETE');
CREATE TABLE phone_codes (
  company_id text NOT NULL, code_hash char(64) NOT NULL UNIQUE, user_id text NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz,
  PRIMARY KEY (company_id, code_hash)
);
SELECT wall('phone_codes', 'SELECT, INSERT, UPDATE, DELETE');

CREATE TABLE api_keys ( -- only the key's hash is stored. A key never has more rights than its role.
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), key_hash char(64) NOT NULL UNIQUE, hint text NOT NULL, name text NOT NULL,
  role text NOT NULL CHECK (role IN ('viewer','reviewer')), created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL, revoked_at timestamptz, last_used_at timestamptz, PRIMARY KEY (company_id, id)
);
SELECT wall('api_keys', 'SELECT, INSERT');
GRANT UPDATE (revoked_at, last_used_at) ON api_keys TO app_worker;

ALTER TABLE usage_rows ADD COLUMN key text NOT NULL, ADD UNIQUE (company_id, key); -- one row for each piece of work, however often it reports

CREATE ROLE lookup_owner NOLOGIN NOSUPERUSER NOBYPASSRLS;
GRANT lookup_owner TO CURRENT_USER;
GRANT USAGE, CREATE ON SCHEMA public TO lookup_owner;
GRANT SELECT (company_id, user_id, phone_hash) ON phone_links TO lookup_owner;
GRANT SELECT (company_id, user_id, code_hash, expires_at, used_at) ON phone_codes TO lookup_owner;
GRANT SELECT (company_id, id, key_hash, role, created_by, expires_at, revoked_at) ON api_keys TO lookup_owner;
GRANT SELECT (company_id) ON companies TO lookup_owner;
CREATE POLICY lookup ON phone_links FOR SELECT TO lookup_owner USING (true);
CREATE POLICY lookup ON phone_codes FOR SELECT TO lookup_owner USING (true);
CREATE POLICY lookup ON api_keys FOR SELECT TO lookup_owner USING (true);
CREATE POLICY lookup ON companies FOR SELECT TO lookup_owner USING (true);

CREATE FUNCTION find_phone(hash text) RETURNS TABLE (company_id text, user_id text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT p.company_id, p.user_id FROM phone_links p WHERE p.phone_hash = hash $$;
CREATE FUNCTION find_phone_code(hash text) RETURNS TABLE (company_id text, user_id text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT c.company_id, c.user_id FROM phone_codes c WHERE c.code_hash = hash AND c.used_at IS NULL AND c.expires_at > now() $$;
CREATE FUNCTION find_api_key(hash text) RETURNS TABLE (company_id text, key_id uuid, role text, created_by text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT k.company_id, k.id, k.role, k.created_by FROM api_keys k WHERE k.key_hash = hash AND k.revoked_at IS NULL AND k.expires_at > now() $$;
CREATE FUNCTION company_ids() RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT c.company_id FROM companies c ORDER BY 1 $$; -- for schedules, which then work on one company at a time

ALTER FUNCTION find_phone(text) OWNER TO lookup_owner;
ALTER FUNCTION find_phone_code(text) OWNER TO lookup_owner;
ALTER FUNCTION find_api_key(text) OWNER TO lookup_owner;
ALTER FUNCTION company_ids() OWNER TO lookup_owner;
REVOKE CREATE ON SCHEMA public FROM lookup_owner;
REVOKE ALL ON FUNCTION find_phone(text), find_phone_code(text), find_api_key(text), company_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION find_phone(text), find_phone_code(text), find_api_key(text), company_ids() TO app_worker;
