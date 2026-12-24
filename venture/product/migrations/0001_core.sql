-- Ledger Desk: customer records, the governed door, the case files and the outbox.
-- Every table carries company_id, under ENABLE and FORCE row-level security.
-- The app connects as app_worker. It owns nothing and can't bypass the policies.

CREATE ROLE app_worker NOLOGIN NOSUPERUSER NOBYPASSRLS;

CREATE FUNCTION current_company() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.company_id', true), '') $$;

-- Puts a table behind the company wall and grants only the verbs named.
CREATE FUNCTION wall(t regclass, verbs text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', t);
  EXECUTE format('CREATE POLICY company_wall ON %s USING (company_id = current_company()) WITH CHECK (company_id = current_company())', t);
  EXECUTE format('GRANT %s ON %s TO app_worker', verbs, t);
END $$;

CREATE TABLE companies (
  company_id      text PRIMARY KEY,
  name            text NOT NULL,
  currency        char(3) NOT NULL,
  ledger_adapter  text NOT NULL DEFAULT 'native-neon',
  plan            text NOT NULL DEFAULT 'pilot' CHECK (plan IN ('none','pilot','standard','sandbox')),
  auto_close      boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now()
);
SELECT wall('companies', 'SELECT, INSERT, UPDATE');

-- The customer's books. Only the native-neon adapter in src/dsor/ touches these.
CREATE TABLE accounts (
  company_id text NOT NULL, code text NOT NULL, name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('asset','liability','equity','income','expense')),
  owner_only boolean NOT NULL DEFAULT false, -- payroll and other lines only the owner may see
  PRIMARY KEY (company_id, code)
);
SELECT wall('accounts', 'SELECT, INSERT');

CREATE TABLE periods (
  company_id text NOT NULL, period char(7) NOT NULL CHECK (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  closed_at timestamptz, close_key text,
  PRIMARY KEY (company_id, period)
);
SELECT wall('periods', 'SELECT, INSERT, UPDATE');

CREATE TABLE documents_received ( -- receipts: the file is in R2, this row is its record
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
  object_key text NOT NULL, sha256 char(64) NOT NULL, content_type text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, id), UNIQUE (company_id, sha256)
);
SELECT wall('documents_received', 'SELECT, INSERT, DELETE');

CREATE TABLE entries (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
  entry_date date NOT NULL, memo text NOT NULL, counterparty text,
  document_id uuid, idempotency_key text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, id), UNIQUE (company_id, idempotency_key),
  FOREIGN KEY (company_id, document_id) REFERENCES documents_received (company_id, id)
);
SELECT wall('entries', 'SELECT, INSERT');

CREATE TABLE entry_lines (
  company_id text NOT NULL, entry_id uuid NOT NULL, line_no smallint NOT NULL,
  account_code text NOT NULL, amount numeric(18,4) NOT NULL, currency char(3) NOT NULL,
  PRIMARY KEY (company_id, entry_id, line_no),
  FOREIGN KEY (company_id, entry_id) REFERENCES entries (company_id, id),
  FOREIGN KEY (company_id, account_code) REFERENCES accounts (company_id, code)
);
SELECT wall('entry_lines', 'SELECT, INSERT');

-- Debits and credits must balance in each currency, whatever code wrote them.
CREATE FUNCTION entry_must_balance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM entry_lines WHERE company_id = NEW.company_id AND entry_id = NEW.entry_id
             GROUP BY currency HAVING sum(amount) <> 0) THEN
    RAISE EXCEPTION 'entry % does not balance', NEW.entry_id;
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER entry_balances AFTER INSERT ON entry_lines
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION entry_must_balance();

CREATE TABLE bank_lines (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
  source_id text NOT NULL, -- the bank's own ID, so importing a line twice stores it once
  line_date date NOT NULL, description text NOT NULL,
  amount numeric(18,4) NOT NULL, currency char(3) NOT NULL, reference text,
  entry_id uuid, match_key text,
  PRIMARY KEY (company_id, id), UNIQUE (company_id, source_id),
  FOREIGN KEY (company_id, entry_id) REFERENCES entries (company_id, id)
);
SELECT wall('bank_lines', 'SELECT, INSERT, UPDATE');

-- The governed door (DSoR).
CREATE TABLE proposals (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
  operation text NOT NULL, payload jsonb NOT NULL, payload_hash char(64) NOT NULL,
  principal text NOT NULL,      -- who called: user:<id>, agent:<worker> or system:<job>
  on_behalf_of text,            -- the person an agent acts for
  idempotency_key text NOT NULL,
  resource text,                -- what it holds while in flight, for example period:2026-03
  state text NOT NULL CHECK (state IN ('CLAIMED','PENDING_APPROVAL','APPROVED','EXECUTING','COMMITTED','FAILED','DENIED','REJECTED','EXPIRED','INVALIDATED','OUTCOME_UNKNOWN')),
  result jsonb, correlation_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz,
  PRIMARY KEY (company_id, id),
  UNIQUE (company_id, principal, operation, idempotency_key)
);
CREATE UNIQUE INDEX one_in_flight ON proposals (company_id, operation, resource)
  WHERE resource IS NOT NULL AND state IN ('CLAIMED','PENDING_APPROVAL','APPROVED','EXECUTING','OUTCOME_UNKNOWN');
SELECT wall('proposals', 'SELECT, INSERT');
GRANT UPDATE (state, result) ON proposals TO app_worker; -- a payload can never change

CREATE TABLE door_records ( -- decisions, intents, approvals and outcomes; add only
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), seq bigint GENERATED ALWAYS AS IDENTITY,
  proposal_id uuid, kind text NOT NULL CHECK (kind IN ('decision','intent','approval','outcome','reconciliation')),
  actor text NOT NULL, body jsonb NOT NULL, correlation_id text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (company_id, id)
);
SELECT wall('door_records', 'SELECT, INSERT');

CREATE TABLE approval_links ( -- only the token's hash is stored
  company_id text NOT NULL, token_hash char(64) NOT NULL, proposal_id uuid NOT NULL,
  reviewer_id text NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz,
  PRIMARY KEY (company_id, token_hash), FOREIGN KEY (company_id, proposal_id) REFERENCES proposals (company_id, id)
);
SELECT wall('approval_links', 'SELECT, INSERT');
GRANT UPDATE (used_at) ON approval_links TO app_worker;

-- The case files (SSoR). Nothing is edited: a correction supersedes. Personal text sits in its own
-- table, so it can be erased while the record's shape and history stay.
CREATE TABLE matters (
  company_id text NOT NULL, id text NOT NULL, kind text NOT NULL, opened_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, id)
);
SELECT wall('matters', 'SELECT, INSERT');
CREATE TABLE case_records (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), seq bigint GENERATED ALWAYS AS IDENTITY,
  matter_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('episode','claim','decision','erasure')),
  topic text NOT NULL,          -- what it is about, for example question:<id> or status
  origin text NOT NULL CHECK (origin IN ('observed','confirmed','reported','inferred')),
  source text NOT NULL,         -- who or what said it
  rules jsonb NOT NULL DEFAULT '[]', evidence_ids uuid[] NOT NULL DEFAULT '{}', supersedes uuid,
  true_at timestamptz NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, id), FOREIGN KEY (company_id, matter_id) REFERENCES matters (company_id, id),
  FOREIGN KEY (company_id, supersedes) REFERENCES case_records (company_id, id)
);
SELECT wall('case_records', 'SELECT, INSERT');
CREATE TABLE case_texts (
  company_id text NOT NULL, record_id uuid NOT NULL, body text NOT NULL,
  PRIMARY KEY (company_id, record_id), FOREIGN KEY (company_id, record_id) REFERENCES case_records (company_id, id)
);
SELECT wall('case_texts', 'SELECT, INSERT, DELETE');

CREATE TABLE questions ( -- what the worker needs a person to answer
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), period char(7) NOT NULL,
  bank_line_id uuid, question text NOT NULL, suggested_account text, reason text,
  answer text, answered_by text, answered_at timestamptz, asked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, id), UNIQUE (company_id, bank_line_id)
);
SELECT wall('questions', 'SELECT, INSERT, UPDATE');

-- Events out (written with the change that caused them) and events in (each accepted once).
CREATE TABLE outbox (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), topic text NOT NULL, body jsonb NOT NULL,
  correlation_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz,
  PRIMARY KEY (company_id, id)
);
SELECT wall('outbox', 'SELECT, INSERT, UPDATE');
CREATE TABLE inbox (
  company_id text NOT NULL, source text NOT NULL, event_id text NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, source, event_id)
);
SELECT wall('inbox', 'SELECT, INSERT, DELETE');

-- What every job used. One correlation ID follows a job through every part.
CREATE TABLE usage_rows (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), job_id text NOT NULL, correlation_id text NOT NULL,
  kind text NOT NULL, worker text NOT NULL, model text, data_class text,
  tokens_in integer NOT NULL DEFAULT 0, tokens_out integer NOT NULL DEFAULT 0, cost_usd numeric(14,8) NOT NULL DEFAULT 0,
  review_minutes numeric(8,2) NOT NULL DEFAULT 0, outcome text CHECK (outcome IN ('accepted','corrected','rejected')),
  at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (company_id, id)
);
SELECT wall('usage_rows', 'SELECT, INSERT');

-- Sign-ins, role changes, exports, deletions and settings. Actions on the books are in door_records.
CREATE TABLE audit_log (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), at timestamptz NOT NULL DEFAULT now(),
  actor text NOT NULL, action text NOT NULL, detail jsonb NOT NULL DEFAULT '{}', PRIMARY KEY (company_id, id)
);
SELECT wall('audit_log', 'SELECT, INSERT');
