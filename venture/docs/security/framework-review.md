# Framework review: OWASP ASVS, first look

**This isn't a certification, and nobody qualified has reviewed it.** Claude mapped the code to the framework's areas on 2026-12-13, to find gaps. The founder chooses the framework: ask two target buyers what they send to a vendor. Small businesses rarely ask for one. Accounting practices may ask for SOC 2.

We start from the [OWASP Application Security Verification Standard](https://owasp.org/www-project-application-security-verification-standard/), because it is free and about the product itself. Read the current version's own list before you rely on this one.

| Area | Where we meet it | Gaps |
| --- | --- | --- |
| Sign-in | Better Auth, verified email, sessions in the database: `src/auth/auth.ts`, `src/api/http.ts` | Owners and reviewers need a phone code. A lost phone needs a person (runbook 10) |
| Access control | `src/core/roles.ts`, `src/core/tenant.ts`, forced row-level security, role read again on each call | A person must check it |
| Input | Zod on every tool and body, size limits, parameters in every query | |
| Output | Escaped pages, strict content policy on screens | |
| Secrets | Worker secrets, sealed connection tokens, hashed keys | `SIGNING_KEY` can be changed with two keys working at once (A17); never tried on staging |
| Logging | `audit_log`, the door's records, IDs only in logs | Alerts aren't set up |
| Files | Type and size checks, private R2, keys under each company | The scanner itself isn't chosen. Until then no real company can send a file |
| Outside calls | Public https addresses only for customers' webhooks, short time limits | |
| Dependencies | Lockfile, `npm audit` in CI, pinned actions | Updates aren't automatic |
| Data protection | Retention job, erasure with proof, masking | Retention times need a professional |
| Recovery | Runbook | Restore never tried |

**Order to fix:** 1. A person's security review. 2. Choose a file scanner. 3. The restore drill. 4. Alerts.
