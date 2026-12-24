-- What the review of 2026-12-13 asked for: an event that stopped halfway can be taken over, one entry has at
-- most one bank line, people are asked once, and the busy lookups have an index.
ALTER TABLE inbox ADD COLUMN done_at timestamptz DEFAULT now(); -- rows from before count as finished
ALTER TABLE inbox ALTER COLUMN done_at DROP DEFAULT;
GRANT UPDATE (received_at, done_at) ON inbox TO app_worker;
ALTER TABLE proposals ADD COLUMN asked_at timestamptz; -- when reviewers were last told
GRANT UPDATE (asked_at) ON proposals TO app_worker;
ALTER TABLE billable_results ADD COLUMN reported_at timestamptz; -- when we began telling the processor
GRANT UPDATE (reported_at) ON billable_results TO app_worker;

CREATE UNIQUE INDEX one_line_for_an_entry ON bank_lines (company_id, entry_id) WHERE entry_id IS NOT NULL;
CREATE INDEX ON bank_lines (company_id, line_date);
CREATE INDEX ON entries (company_id, entry_date);
CREATE INDEX ON proposals (company_id, state, created_at);
CREATE INDEX ON door_records (company_id, proposal_id);
CREATE INDEX ON case_records (company_id, matter_id);
CREATE INDEX outbox_waiting ON outbox (company_id, created_at) WHERE sent_at IS NULL;
CREATE INDEX proposals_open ON proposals (company_id) WHERE state IN ('CLAIMED','EXECUTING','OUTCOME_UNKNOWN');

-- The minute schedule asks this once, and then visits only these companies.
GRANT SELECT (company_id, sent_at) ON outbox TO lookup_owner;
GRANT SELECT (company_id, state) ON proposals TO lookup_owner;
CREATE POLICY lookup ON outbox FOR SELECT TO lookup_owner USING (true);
CREATE POLICY lookup ON proposals FOR SELECT TO lookup_owner USING (true);
GRANT CREATE ON SCHEMA public TO lookup_owner;
CREATE FUNCTION companies_with_work() RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT company_id FROM outbox WHERE sent_at IS NULL UNION SELECT company_id FROM proposals WHERE state IN ('CLAIMED','EXECUTING','OUTCOME_UNKNOWN') ORDER BY 1 $$;
ALTER FUNCTION companies_with_work() OWNER TO lookup_owner;
REVOKE CREATE ON SCHEMA public FROM lookup_owner;
REVOKE ALL ON FUNCTION companies_with_work() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION companies_with_work() TO app_worker;
