# Onboarding a pilot company

Claude's draft, from what the product does today. Not walked through with anyone.

| Step | Who | Done when |
| --- | --- | --- |
| 1. Agree the contract of success, pilot terms and permission to use their data | Founder and sponsor | Signed, and a redacted copy kept |
| 2. They create the company on our site and confirm their email | Owner | They see an empty book |
| 3. We turn on the pilot plan, with the agreement as the reason | Founder, operator route | The owner can start work |
| 4. They invite their reviewer and anyone who may look | Owner | Each person has a role |
| 5. They add a CSV file from their bank (the bank feed is only simulated so far) | Owner | Bank lines for one month are in |
| 6. They check the list of accounts | Owner with their accountant | They agree with it |
| 7. They add a receipt and an expense in chat or on the site | Owner | It shows as waiting for the reviewer. Real companies' files are refused until a virus scanner is chosen |
| 8. If they use Claude or ChatGPT, they connect it: `customer-setup.md` | Each person | "How much did we spend in March?" is answered from the books |
| 9. They close the first month, with the old system still running | Owner and reviewer | Signed off, and the totals match the old system |

**Expect many questions in the first close.** Until our expert has approved rules, every entry waits for a person.

**Feedback:** they press **Tell us** on the home page. Card numbers and the like are masked, a small model sorts it by urgency, and you get an email when it is urgent. Read it at `GET /ops/companies/<id>/feedback`.
