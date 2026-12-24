-- A request that ran out of time is work too: without this, the schedule never visits its company, and it holds its bank line.
GRANT SELECT (expires_at) ON proposals TO lookup_owner;
GRANT CREATE ON SCHEMA public TO lookup_owner;
ALTER FUNCTION companies_with_work() OWNER TO CURRENT_USER;
CREATE OR REPLACE FUNCTION companies_with_work() RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT company_id FROM outbox WHERE sent_at IS NULL
   UNION SELECT company_id FROM proposals WHERE state IN ('CLAIMED','EXECUTING','OUTCOME_UNKNOWN') OR (state = 'PENDING_APPROVAL' AND expires_at < now())
   ORDER BY 1 $$;
ALTER FUNCTION companies_with_work() OWNER TO lookup_owner;
REVOKE CREATE ON SCHEMA public FROM lookup_owner;
