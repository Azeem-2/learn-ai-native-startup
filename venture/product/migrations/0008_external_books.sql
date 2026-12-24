-- For a company whose books are kept by an outside system: which bank line belongs to which of its entries.
-- The entries themselves stay there and are read live. This table holds links, never a copy of the books.
CREATE TABLE external_matches (
  company_id text NOT NULL, bank_line_id uuid NOT NULL, entry_id uuid, match_key text NOT NULL, -- no entry_id yet: held while the entry is being posted
  made_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (company_id, bank_line_id), UNIQUE (company_id, entry_id), UNIQUE (company_id, match_key),
  FOREIGN KEY (company_id, bank_line_id) REFERENCES bank_lines (company_id, id)
);
SELECT wall('external_matches', 'SELECT, INSERT, DELETE');
GRANT UPDATE (entry_id) ON external_matches TO app_worker;
GRANT SELECT, DELETE ON external_matches TO data_eraser;
