-- The founder's choices of 14 December 2026: a code is for one action and works once, a plan starts once the first
-- month is paid, AI apps' reading is counted for the owner, and a rule can belong to one country.
ALTER TABLE auth."session" ADD COLUMN "secondStepFor" text; -- the one action the last code was given for, until it is used
CREATE TABLE auth."usedCode" ( -- so the same six digits never count twice. Only a hash, for a few minutes
  "userId" text NOT NULL REFERENCES auth."user" ("id") ON DELETE CASCADE, "hash" text NOT NULL, "at" timestamptz NOT NULL DEFAULT now(), PRIMARY KEY ("userId", "hash")
);

ALTER TABLE billing_accounts ADD COLUMN prepaid_invoice text; -- the invoice that paid for the first month
ALTER TABLE billing_accounts ADD COLUMN prepaid_ref text;     -- our credit for it at the payment company. The first accepted month uses it up
ALTER TABLE billing_accounts ADD COLUMN prepaid_at timestamptz, ADD COLUMN prepaid_minor int;
ALTER TABLE billing_accounts ADD COLUMN refund_ref text;      -- given back, because the company left with no accepted month

CREATE TABLE app_reads ( -- how often each person's AI app read the books on one day. Counts only, never what was read
  company_id text NOT NULL, user_id text NOT NULL, day date NOT NULL DEFAULT current_date, reads int NOT NULL DEFAULT 1, told_at timestamptz,
  PRIMARY KEY (company_id, user_id, day)
);
SELECT wall('app_reads', 'SELECT, INSERT');
GRANT UPDATE (reads, told_at) ON app_reads TO app_worker;
GRANT SELECT, DELETE ON app_reads TO data_eraser;

ALTER TABLE companies ADD COLUMN country char(2) CHECK (country ~ '^[A-Z]{2}$'); -- null: only rules that hold everywhere apply
