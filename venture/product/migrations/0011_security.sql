-- A second step when signing in, and webhook secrets that can move to a new signing key.
-- The auth part is what Better Auth's own generator asks for (test/node/second-step.test.ts compares them).
ALTER TABLE auth."user" ADD COLUMN "twoFactorEnabled" boolean DEFAULT false;
ALTER TABLE auth."session" ADD COLUMN "secondStepAt" timestamptz; -- when this session last proved it with a code
CREATE TABLE auth."twoFactor" (
  "id" text NOT NULL PRIMARY KEY, "secret" text NOT NULL, "backupCodes" text NOT NULL, "userId" text NOT NULL REFERENCES auth."user" ("id") ON DELETE CASCADE,
  "verified" boolean DEFAULT true, "failedVerificationCount" integer DEFAULT 0, "lockedUntil" timestamptz
);
CREATE INDEX "twoFactor_secret_idx" ON auth."twoFactor" ("secret");
CREATE INDEX "twoFactor_userId_idx" ON auth."twoFactor" ("userId");

ALTER TABLE webhook_endpoints ADD COLUMN sealed text; -- the receiver's secret, sealed for this company and this address
GRANT UPDATE (sealed) ON webhook_endpoints TO app_worker;
