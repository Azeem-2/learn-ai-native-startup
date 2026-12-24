-- What the MCP connector adds: who started a close, and which roles may connect an AI app.
CREATE TABLE close_jobs ( -- the person whose rights a running close depends on
  company_id text NOT NULL, period char(7) NOT NULL CHECK (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  started_by text NOT NULL, started_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (company_id, period)
);
SELECT wall('close_jobs', 'SELECT, INSERT, UPDATE, DELETE');

-- The owner's choice: the lowest role that may connect an AI app to this company, or 'nobody'.
ALTER TABLE companies ADD COLUMN ai_app_role text NOT NULL DEFAULT 'viewer' CHECK (ai_app_role IN ('viewer','reviewer','owner','nobody'));

CREATE INDEX outbox_events ON outbox (company_id, created_at, id);
