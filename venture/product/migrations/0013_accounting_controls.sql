-- The accountant's controls for shops in Pakistan (docs/LedgerDesk-Rules-v1.1). A company with no rule pack works as before.
ALTER TABLE companies ADD COLUMN rule_pack text,
  ADD COLUMN entity_type text CHECK (entity_type IN ('sole_proprietor','partnership','company')),
  ADD COLUMN business_type text CHECK (business_type IN ('bakery','grocery','general_retail','hardware','pharmacy','trading'));
ALTER TABLE accounts ADD COLUMN bank boolean NOT NULL DEFAULT false; -- an account that has its own statement
ALTER TABLE bank_lines ADD COLUMN account_code text;                 -- whose statement it was on. Null: the company's only bank account
ALTER TABLE bank_lines ADD FOREIGN KEY (company_id, account_code) REFERENCES accounts (company_id, code);

-- Who may approve for a company with a rule pack. Only an operator adds one, with the written evidence, and an owner never holds one.
CREATE TABLE review_authorities (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id text NOT NULL, kind text NOT NULL CHECK (kind IN ('partner','alternate')),
  may_lock boolean NOT NULL DEFAULT false, -- an alternate locks a month only when the written delegation says so
  valid_from date NOT NULL DEFAULT current_date, valid_until date,
  evidence_ref text NOT NULL, granted_by text NOT NULL, granted_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz, ended_by text,
  PRIMARY KEY (company_id, id), CHECK (kind = 'partner' OR valid_until IS NOT NULL), CHECK (valid_until IS NULL OR valid_until >= valid_from)
);
SELECT wall('review_authorities', 'SELECT, INSERT');
GRANT UPDATE (ended_at, ended_by) ON review_authorities TO app_worker;

CREATE FUNCTION has_authority(company text, person text, to_lock boolean, only_partner boolean) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM review_authorities a JOIN memberships m ON m.company_id = a.company_id AND m.user_id = a.user_id AND m.role = 'reviewer'
    WHERE a.company_id = company AND a.user_id = person AND a.ended_at IS NULL AND a.valid_from <= current_date AND (a.valid_until IS NULL OR a.valid_until >= current_date)
      AND (a.kind = 'partner' OR (NOT only_partner AND (a.may_lock OR NOT to_lock))))
$$;

CREATE TABLE statement_imports ( -- every statement file that came in, so a gap shows and a repeat is known
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
  account_code text NOT NULL, sha256 char(64) NOT NULL, lines int NOT NULL, added int NOT NULL, unsure int NOT NULL DEFAULT 0,
  first_day date NOT NULL, last_day date NOT NULL, opening numeric(18,4), closing numeric(18,4),
  imported_by text NOT NULL, imported_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, id), UNIQUE (company_id, account_code, sha256), CHECK (first_day <= last_day)
);
SELECT wall('statement_imports', 'SELECT, INSERT');

CREATE TABLE accounting_exceptions (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
  period char(7) NOT NULL, kind text NOT NULL, rule char(3) NOT NULL, severity text NOT NULL CHECK (severity IN ('minor','material')),
  amount numeric(18,4), what text NOT NULL, subject text NOT NULL, -- what it is about. The same thing is raised once
  confidential boolean NOT NULL DEFAULT false,                      -- a suspicion: only the accountant sees it
  raised_by text NOT NULL, raised_at timestamptz NOT NULL DEFAULT now(),
  resolution text, evidence_ref text, resolved_by text, resolved_at timestamptz,
  PRIMARY KEY (company_id, id), UNIQUE (company_id, kind, subject),
  CHECK (resolved_at IS NULL OR (resolution IS NOT NULL AND evidence_ref IS NOT NULL AND resolved_by IS NOT NULL)),
  CHECK (severity = 'material' OR amount IS NOT NULL) -- nobody can call it minor without saying how much
);
SELECT wall('accounting_exceptions', 'SELECT, INSERT');
GRANT UPDATE (resolution, evidence_ref, resolved_by, resolved_at) ON accounting_exceptions TO app_worker;

CREATE TABLE closing_checks ( -- what the accountant said about one control of one month. A new answer is a new row
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), seq bigint GENERATED ALWAYS AS IDENTITY,
  period char(7) NOT NULL, control smallint NOT NULL CHECK (control BETWEEN 1 AND 18),
  state text NOT NULL CHECK (state IN ('confirmed','not_applicable','failed')), note text NOT NULL, figures jsonb,
  checked_by text NOT NULL, checked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, id)
);
SELECT wall('closing_checks', 'SELECT, INSERT');

CREATE TABLE period_reopenings ( -- why a signed month was opened again. The first closing is kept here
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), reopen_key text NOT NULL,
  period char(7) NOT NULL, was_closed_at timestamptz NOT NULL, was_close_key text, reason text NOT NULL, evidence_ref text NOT NULL,
  reopened_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, id), UNIQUE (company_id, reopen_key)
);
SELECT wall('period_reopenings', 'SELECT, INSERT');

CREATE TABLE rule_suspensions ( -- a rule that must stop now. It stops for the next request, with no deploy
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), document text NOT NULL,
  reason text NOT NULL, suspended_by text NOT NULL, suspended_at timestamptz NOT NULL DEFAULT now(),
  lifted_by text, lifted_why text, lifted_at timestamptz,
  PRIMARY KEY (company_id, id)
);
SELECT wall('rule_suspensions', 'SELECT, INSERT');
GRANT UPDATE (lifted_by, lifted_why, lifted_at) ON rule_suspensions TO app_worker;

GRANT SELECT, DELETE ON review_authorities, statement_imports, accounting_exceptions, closing_checks, period_reopenings, rule_suspensions TO data_eraser;

-- A closed month is locked here too, whatever code writes. Waiting for the row means an entry and a close can't both win.
CREATE FUNCTION month_must_be_open(company text, day date) RETURNS void LANGUAGE plpgsql AS $$
DECLARE at timestamptz;
BEGIN
  SELECT closed_at INTO at FROM periods WHERE company_id = company AND period = to_char(day, 'YYYY-MM') FOR SHARE;
  IF at IS NOT NULL THEN RAISE EXCEPTION 'the month % is closed', to_char(day, 'YYYY-MM'); END IF;
END $$;
CREATE FUNCTION entry_in_open_month() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM month_must_be_open(NEW.company_id, NEW.entry_date); RETURN NEW; END $$;
CREATE FUNCTION line_in_open_month() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM month_must_be_open(NEW.company_id, (SELECT entry_date FROM entries WHERE company_id = NEW.company_id AND id = NEW.entry_id)); RETURN NEW; END $$;
CREATE FUNCTION match_in_open_month() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM month_must_be_open(NEW.company_id, NEW.line_date); RETURN NEW; END $$;
CREATE TRIGGER entry_open_month BEFORE INSERT ON entries FOR EACH ROW EXECUTE FUNCTION entry_in_open_month();
CREATE TRIGGER line_open_month BEFORE INSERT ON entry_lines FOR EACH ROW EXECUTE FUNCTION line_in_open_month();
CREATE TRIGGER match_open_month BEFORE UPDATE OF entry_id ON bank_lines FOR EACH ROW WHEN (OLD.entry_id IS DISTINCT FROM NEW.entry_id) EXECUTE FUNCTION match_in_open_month();

-- Locking a month of a company with a rule pack needs an approval by someone with the authority to lock. Opening one again needs its written record, and the partner.
CREATE FUNCTION month_lock() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE packed boolean := EXISTS (SELECT 1 FROM companies WHERE company_id = NEW.company_id AND rule_pack IS NOT NULL); was timestamptz := CASE WHEN TG_OP = 'UPDATE' THEN OLD.closed_at END;
BEGIN
  IF NEW.closed_at IS NOT DISTINCT FROM was THEN RETURN NEW; END IF;
  IF was IS NULL THEN
    IF packed AND NOT EXISTS (SELECT 1 FROM door_records r WHERE r.company_id = NEW.company_id AND r.kind = 'approval' AND r.proposal_id::text = NEW.close_key AND r.actor LIKE 'user:%' AND has_authority(NEW.company_id, substr(r.actor, 6), true, false))
      THEN RAISE EXCEPTION 'only the accountant can lock the month %', NEW.period; END IF;
  ELSIF NEW.closed_at IS NOT NULL THEN RAISE EXCEPTION 'the month % is already closed', NEW.period;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM period_reopenings o WHERE o.company_id = NEW.company_id AND o.period = NEW.period AND o.was_closed_at = was
        AND (NOT packed OR EXISTS (SELECT 1 FROM door_records r WHERE r.company_id = NEW.company_id AND r.kind = 'approval' AND r.proposal_id::text = o.reopen_key AND r.actor LIKE 'user:%' AND has_authority(NEW.company_id, substr(r.actor, 6), false, true))))
      THEN RAISE EXCEPTION 'opening the month % again needs an approved reason', NEW.period; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER month_lock BEFORE INSERT OR UPDATE ON periods FOR EACH ROW EXECUTE FUNCTION month_lock();
