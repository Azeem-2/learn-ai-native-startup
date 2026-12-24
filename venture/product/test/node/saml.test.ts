// Single sign-on with SAML, against a made-up sign-in server whose key is made for this run.
import { Pool } from "pg";
import * as saml from "samlify";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createAuth } from "../../src/auth/auth.ts";
import { addSignOn, signOnView } from "../../src/auth/sign-on.ts";
import { certificate } from "../support/certificate.ts";
import { admin, DATABASE_URL, db, makeShop } from "../support/seed.ts";

const BASE = "http://localhost:8787", secret = "a-test-secret-for-sign-in-0123456789", pool = new Pool({ connectionString: DATABASE_URL, max: 1 });
pool.on("error", () => undefined);
const auth = createAuth({ database: pool, secret, keys: ["a-test-signing-key-that-is-not-secret"], mayTryCode: async () => true, useCode: async () => true, spend: async () => true, baseURL: BASE, sendEmail: async () => undefined, onCompanyCreated: async () => undefined, mayConnect: async () => undefined,
  audit: async (id, actor, action, detail) => void (await db.tx(id, (q) => q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,$2,$3,$4)", [id, actor, action, JSON.stringify(detail)]))) });
let k: Awaited<ReturnType<typeof certificate>>, n = 0;
beforeAll(async () => { k = await certificate(); });
afterAll(() => pool.end().catch(() => undefined));
const cookies = (r: Response) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
async function signedIn(token: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Headers({ cookie: `better-auth.session_token=${encodeURIComponent(`${token}.${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(token)))))}`)}` });
}
const companiesOf = (email: string) => admin(`SELECT m."organizationId" AS id, m.role FROM auth.member m JOIN auth."user" u ON u.id = m."userId" WHERE u.email = $1`, [email]);
const inflate = async (b64: string) => new Response(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();

it("works with SAML too, with the same limits, and an unsigned answer is refused", async () => {
  const shop = await makeShop(), domain = `s${++n}.example`, issuer = `https://saml${n}.example.com/entity`, sign_in_url = `https://saml${n}.example.com/sso`, session = await (await auth.$context).internalAdapter.createSession(shop.people.owner), headers = await signedIn(session.token);
  await addSignOn(auth, headers, shop.id, BASE, { kind: "saml", domain, issuer, sign_in_url, certificate: k.certificate });
  expect(await signOnView(auth, shop.id, BASE)).toMatchObject({ kind: "saml", ready: false, entity: BASE });
  await admin(`UPDATE auth."ssoProvider" SET "domainVerified" = true WHERE "organizationId" = $1`, [shop.id]);
  const [{ providerId }] = (await admin(`SELECT "providerId" FROM auth."ssoProvider" WHERE "organizationId" = $1`, [shop.id])) as [{ providerId: string }], acs = `/api/auth/sso/saml2/sp/acs/${providerId}`;
  const answer = async (email: string, signed: boolean) => {
    const start = await auth.handler(new Request(`${BASE}/api/auth/sign-in/sso`, { method: "POST", headers: { origin: BASE, "content-type": "application/json" }, body: JSON.stringify({ email: `x@${domain}`, callbackURL: "/app", errorCallbackURL: "/sign-on-failed" }) }));
    const to = new URL(((await start.json()) as { url: string }).url), request = await inflate(to.searchParams.get("SAMLRequest")!), id = /ID="([^"]+)"/.exec(request)![1]!;
    expect(to.origin + to.pathname).toBe(sign_in_url);
    const now = new Date(), later = new Date(Date.now() + 300_000), aid = `_${crypto.randomUUID()}`;
    const xml = `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_${crypto.randomUUID()}" Version="2.0" IssueInstant="${now.toISOString()}" Destination="${BASE}${acs}" InResponseTo="${id}"><saml:Issuer>${issuer}</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status><saml:Assertion ID="${aid}" Version="2.0" IssueInstant="${now.toISOString()}"><saml:Issuer>${issuer}</saml:Issuer><saml:Subject><saml:NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">${email}</saml:NameID><saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"><saml:SubjectConfirmationData NotOnOrAfter="${later.toISOString()}" Recipient="${BASE}${acs}" InResponseTo="${id}"/></saml:SubjectConfirmation></saml:Subject><saml:Conditions NotBefore="${now.toISOString()}" NotOnOrAfter="${later.toISOString()}"><saml:AudienceRestriction><saml:Audience>${BASE}</saml:Audience></saml:AudienceRestriction></saml:Conditions><saml:AuthnStatement AuthnInstant="${now.toISOString()}" SessionIndex="s1"><saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:Password</saml:AuthnContextClassRef></saml:AuthnContext></saml:AuthnStatement></saml:Assertion></samlp:Response>`;
    const SAMLResponse = signed ? saml.SamlLib.constructSAMLSignature({ rawSamlMessage: xml, referenceTagXPath: "/*[local-name(.)='Response']/*[local-name(.)='Assertion']", privateKey: k.privateKey, privateKeyPass: "", signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256", signingCert: k.certificate.replace(/-----[^-]+-----|\n/g, ""), isBase64Output: true, signatureConfig: { prefix: "ds", location: { reference: "/*[local-name(.)='Response']/*[local-name(.)='Assertion']/*[local-name(.)='Issuer']", action: "after" } } } as never) : btoa(xml);
    const r = await auth.handler(new Request(BASE + acs, { method: "POST", headers: { cookie: cookies(start), "content-type": "application/x-www-form-urlencoded", origin: new URL(sign_in_url).origin }, body: new URLSearchParams({ SAMLResponse, RelayState: to.searchParams.get("RelayState") ?? "" }) }));
    return { status: r.status, at: r.headers.get("location") ?? "", in: /session_token=[^;]/.test(cookies(r)) };
  };
  expect((await answer(`sam@${domain}`, false)).in).toBe(false);
  expect(await answer(`sam@${domain}`, true)).toEqual({ status: 302, at: "/app", in: true });
  expect(await companiesOf(`sam@${domain}`)).toEqual([{ id: shop.id, role: "viewer" }]);
  expect((await answer("boss@elsewhere.example", true)).in).toBe(false);
  expect(await companiesOf("boss@elsewhere.example")).toEqual([]);
});
