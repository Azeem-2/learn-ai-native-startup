# Your company's own sign-in

> Draft by Claude from the code on 2026-12-13. Nothing is live yet, so addresses are placeholders. No customer has tried these pages.

People can sign in with the accounts your company already has, through OpenID Connect or SAML. Our tests use a made-up sign-in server. **It hasn't been tried yet with Okta, Entra or Google.**

1. In Settings, an owner enters your email domain and the details from your sign-in server.
2. We show the address and name to put into that server.
3. We show a DNS record. Add it, to prove the domain is yours, then press **Check the record**.
4. People choose **Does your company have its own sign-in?** on our sign-in page.

**Good to know**
- Everyone your server lets in, with an address in that domain, joins as a **viewer**. An owner can raise their role.
- Your server can speak only for your domain. It can't sign in anyone else.
- Passwords still work beside it. We can't switch them off for your company yet.
- **To stop someone, block them in your server first,** then remove them here. Otherwise they come back as a viewer the next time they sign in.
- We don't create or remove people by ourselves (SCIM).
- If you were connecting an AI app, press Connect again after signing in.
