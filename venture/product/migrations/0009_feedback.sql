-- What customers tell us about the product, and how urgent it is. One item can hold a bug, a request, praise or confusion.
CREATE TABLE feedback (
  company_id text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), kind text NOT NULL CHECK (kind IN ('bug','request','praise','confusion')),
  body text NOT NULL, about text, role text NOT NULL, at timestamptz NOT NULL DEFAULT now(),
  severity integer CHECK (severity BETWEEN 1 AND 4), why text, answer_by timestamptz, closed_at timestamptz, closed_note text, PRIMARY KEY (company_id, id)
);
SELECT wall('feedback', 'SELECT, INSERT');
GRANT UPDATE (severity, why, answer_by, closed_at, closed_note) ON feedback TO app_worker;
GRANT SELECT, DELETE ON feedback TO data_eraser;
CREATE INDEX ON feedback (company_id, answer_by) WHERE closed_at IS NULL;
