-- The platform around the core: assignments, webhooks, connections, customers' documents, skills, billing,
-- learning, access reviews and erasure. Every table is behind the company wall.

-- One row for each piece of work a worker takes on. Its ID is the job ID its usage is charged to.
CREATE TABLE assignments (
  company_id text NOT NULL, id text NOT NULL, worker text NOT NULL, worker_version text NOT NULL, activity text NOT NULL,
  person text NOT NULL, correlation_id text NOT NULL, release_version integer, is_canary boolean NOT NULL DEFAULT false,
  started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz, outcome text CHECK (outcome IN ('accepted','corrected','rejected','failed')),
  PRIMARY KEY (company_id, id)
);
SELECT wall('assignments', 'SELECT, INSERT');
GRANT UPDATE (finished_at, outcome) ON assignments TO app_worker;
ALTER TABLE usage_rows ADD COLUMN fallback_from text, ADD COLUMN fallback_reason text;

-- Webhooks to customers' own systems. A signing secret is worked out when it is needed, and never stored.
CREATE TABLE webhook_endpoints (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), url text NOT NULL, events text[] NOT NULL,
  created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), disabled_at timestamptz, PRIMARY KEY (company_id, id)
);
SELECT wall('webhook_endpoints', 'SELECT, INSERT');
GRANT UPDATE (disabled_at) ON webhook_endpoints TO app_worker;
CREATE TABLE webhook_deliveries (
  company_id text NOT NULL, endpoint_id uuid NOT NULL, event_id uuid NOT NULL, topic text NOT NULL,
  attempts integer NOT NULL DEFAULT 0, last_status integer, delivered_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, endpoint_id, event_id), FOREIGN KEY (company_id, endpoint_id) REFERENCES webhook_endpoints (company_id, id)
);
SELECT wall('webhook_deliveries', 'SELECT, INSERT, UPDATE');

-- Each company's own connection to its bank feed or its books. The secret is sealed for that company and kind only.
CREATE TABLE connections (
  company_id text NOT NULL, kind text NOT NULL, account_ref text NOT NULL, sealed text NOT NULL,
  connected_by text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (company_id, kind)
);
SELECT wall('connections', 'SELECT, INSERT, UPDATE, DELETE');

-- Placeholders for personal data, so the real value can be put back where code needs it. Personal data itself.
CREATE TABLE privacy_maps (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), flow text NOT NULL, sealed text NOT NULL,
  expires_at timestamptz NOT NULL, PRIMARY KEY (company_id, id)
);
SELECT wall('privacy_maps', 'SELECT, INSERT');

-- A customer's own documents, searched by meaning and by words. The search reads one company's rows, exactly, with
-- no approximate index: that keeps another company's closer passage from pushing ours out.
CREATE TABLE customer_documents (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), title text NOT NULL, sha256 char(64) NOT NULL, object_key text NOT NULL,
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting','ready','failed')), added_by text NOT NULL, added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, id), UNIQUE (company_id, sha256)
);
SELECT wall('customer_documents', 'SELECT, INSERT');
GRANT UPDATE (state) ON customer_documents TO app_worker;
CREATE TABLE passages (
  company_id text NOT NULL, document_id uuid NOT NULL, part smallint NOT NULL, line_from integer NOT NULL, line_to integer NOT NULL,
  body text NOT NULL, model text NOT NULL, embedding vector(1024) NOT NULL, words tsvector GENERATED ALWAYS AS (to_tsvector('simple', body)) STORED,
  PRIMARY KEY (company_id, document_id, part), FOREIGN KEY (company_id, document_id) REFERENCES customer_documents (company_id, id) ON DELETE CASCADE
);
SELECT wall('passages', 'SELECT, INSERT');
CREATE INDEX passage_words ON passages USING gin (words);

-- A company's own skill, built from its settings. Nothing is served until its owner approves that version.
CREATE TABLE company_skills (
  company_id text NOT NULL, name text NOT NULL, version integer NOT NULL, body text NOT NULL, made_by text NOT NULL, made_at timestamptz NOT NULL DEFAULT now(),
  approved_by text, approved_at timestamptz, PRIMARY KEY (company_id, name, version)
);
SELECT wall('company_skills', 'SELECT, INSERT');
GRANT UPDATE (approved_by, approved_at) ON company_skills TO app_worker;

CREATE TABLE access_reviews ( -- who had which role, sent to the owner each month to confirm
  company_id text NOT NULL, month char(7) NOT NULL, people jsonb NOT NULL, sent_at timestamptz NOT NULL DEFAULT now(),
  confirmed_by text, confirmed_at timestamptz, PRIMARY KEY (company_id, month)
);
SELECT wall('access_reviews', 'SELECT, INSERT');
GRANT UPDATE (confirmed_by, confirmed_at) ON access_reviews TO app_worker;

-- Billing. A result is one accepted close. It is charged once, and an upheld dispute gives the money back.
CREATE TABLE billing_accounts (
  company_id text PRIMARY KEY, customer_ref text UNIQUE, subscription_ref text, paid_until timestamptz, updated_at timestamptz NOT NULL DEFAULT now()
);
SELECT wall('billing_accounts', 'SELECT, INSERT, UPDATE');
CREATE TABLE billable_results (
  company_id text NOT NULL, id text NOT NULL, accepted_by text NOT NULL, accepted_at timestamptz NOT NULL DEFAULT now(), price numeric(12,2) NOT NULL, currency char(3) NOT NULL,
  charged_at timestamptz, state text NOT NULL DEFAULT 'accepted' CHECK (state IN ('accepted','disputed','credited')), PRIMARY KEY (company_id, id)
);
SELECT wall('billable_results', 'SELECT, INSERT');
GRANT UPDATE (charged_at, state) ON billable_results TO app_worker;
CREATE TABLE disputes (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), result_id text NOT NULL, reason text NOT NULL, opened_by text NOT NULL, opened_at timestamptz NOT NULL DEFAULT now(),
  decision text CHECK (decision IN ('upheld','refused')), decided_by text, decided_at timestamptz, note text, credit_ref text,
  PRIMARY KEY (company_id, id), FOREIGN KEY (company_id, result_id) REFERENCES billable_results (company_id, id)
);
CREATE UNIQUE INDEX one_open_dispute ON disputes (company_id, result_id) WHERE decision IS NULL;
SELECT wall('disputes', 'SELECT, INSERT, UPDATE');

-- Learning. A dream writes candidates and can't write memory: only a release does.
CREATE TABLE experience (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), assignment_id text NOT NULL, worker text NOT NULL, activity text NOT NULL, subject text NOT NULL,
  input text NOT NULL, output text NOT NULL, verdict text NOT NULL CHECK (verdict IN ('unreviewed','accepted','corrected','rejected')), correction text, corrected_by text,
  source text NOT NULL CHECK (source IN ('person','document')), cost_usd numeric(14,8) NOT NULL DEFAULT 0, correlation_id text NOT NULL, at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, id), UNIQUE (company_id, assignment_id, subject)
);
SELECT wall('experience', 'SELECT, INSERT');
CREATE TABLE dreams (
  company_id text NOT NULL, week text NOT NULL, read_rows integer NOT NULL, proposed integer NOT NULL, passed integer, cost_usd numeric(14,8) NOT NULL DEFAULT 0, at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, week)
);
SELECT wall('dreams', 'SELECT, INSERT, UPDATE');
CREATE TABLE lesson_candidates (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), week text NOT NULL, lesson text NOT NULL, evidence uuid[] NOT NULL, proposed_by text NOT NULL,
  state text NOT NULL DEFAULT 'proposed' CHECK (state IN ('proposed','gated','approved','released','retired','refused')), gate jsonb, approved_by text, at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, id), UNIQUE (company_id, week, lesson)
);
SELECT wall('lesson_candidates', 'SELECT, INSERT');
GRANT UPDATE (state, gate, approved_by) ON lesson_candidates TO app_worker;
CREATE TABLE releases ( -- what is in one never changes. Only its state does.
  company_id text NOT NULL, version integer NOT NULL, manifest jsonb NOT NULL, made_by text NOT NULL, made_at timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL CHECK (state IN ('canary','current','previous','rolled_back')), reason text, PRIMARY KEY (company_id, version)
);
CREATE UNIQUE INDEX one_current ON releases (company_id) WHERE state = 'current';
CREATE UNIQUE INDEX one_canary ON releases (company_id) WHERE state = 'canary';
SELECT wall('releases', 'SELECT, INSERT');
GRANT UPDATE (state, reason) ON releases TO app_worker;
CREATE TABLE memory (
  company_id text NOT NULL, release_version integer NOT NULL, lesson_id uuid NOT NULL, body text NOT NULL, embedding vector(1024) NOT NULL, evidence uuid[] NOT NULL,
  PRIMARY KEY (company_id, release_version, lesson_id), FOREIGN KEY (company_id, release_version) REFERENCES releases (company_id, version)
);
SELECT wall('memory', 'SELECT, INSERT');
ALTER TABLE companies ADD COLUMN learning_budget_usd numeric(8,2) NOT NULL DEFAULT 1 CHECK (learning_budget_usd >= 0), ADD COLUMN canary_share numeric(3,2) NOT NULL DEFAULT 0.10 CHECK (canary_share BETWEEN 0 AND 0.5);

-- What was erased, where, when and at whose request. It holds no personal data.
CREATE TABLE erasures (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), scope text NOT NULL, requested_by text NOT NULL, reason text NOT NULL,
  lines jsonb NOT NULL, not_erased jsonb NOT NULL, verified boolean NOT NULL, at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (company_id, id)
);
SELECT wall('erasures', 'SELECT');

-- Erasure and the retention job use their own role. It is behind the same wall, and only it may delete or blank.
CREATE ROLE data_eraser NOLOGIN NOSUPERUSER NOBYPASSRLS;
GRANT data_eraser TO CURRENT_USER;
DO $$ DECLARE t regclass; BEGIN
  FOR t IN SELECT c.oid::regclass FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_policy p ON p.polrelid = c.oid AND p.polname = 'company_wall' WHERE n.nspname = 'public' LOOP
    EXECUTE format('GRANT SELECT, DELETE ON %s TO data_eraser', t);
  END LOOP; END $$;
REVOKE DELETE ON erasures FROM data_eraser;
GRANT INSERT ON erasures, case_records TO data_eraser;
GRANT UPDATE (payload, result) ON proposals TO data_eraser;
GRANT UPDATE (body) ON door_records TO data_eraser;
GRANT UPDATE (reason, note) ON disputes TO data_eraser;
GRANT EXECUTE ON FUNCTION current_company() TO app_worker, data_eraser;
