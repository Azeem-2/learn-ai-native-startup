// Single sign-on, in the real Worker. SAML is in test/node/saml.test.ts, because this runner can't load its library. The customer's sign-in server is played by the test, and it lies when it can.
import { exportJWK, SignJWT } from "jose";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { certificate } from "../support/certificate.ts";
import { admin, makeShop, type Shop } from "../support/seed.ts";
import { BASE, send, signIn, visit } from "./support.ts";

let k: Awaited<ReturnType<typeof certificate>>;
beforeAll(async () => { k = await certificate(); });
afterEach(() => void vi.restoreAllMocks());

const cookies = (r: Response) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
let n = 0, ip = 0; // a new address each time, so the limit on sign-ins is not what is tested
const idpHost = () => `https://id${++n}.example.com`;
/** Plays the server at `issuer`. `claims` is whatever it chooses to say about the person. */
function play(issuer: string, claims: () => Record<string, unknown>, over: Record<string, unknown> = {}) {
  const real = globalThis.fetch, asked: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const u = input instanceof Request ? input.url : String(input);
    if (!u.startsWith(issuer)) return real(input, init);
    asked.push(u.slice(issuer.length));
    if (u.endsWith("openid-configuration")) return Response.json({ issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, jwks_uri: `${issuer}/keys`, ...over });
    if (u.endsWith("/keys")) return Response.json({ keys: [{ ...(await exportJWK(k.keys.publicKey)), kid: "k1", alg: "RS256", use: "sig" }] });
    const id_token = await new SignJWT(claims()).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(issuer).setAudience("client-1").setIssuedAt().setExpirationTime("5m").sign(k.keys.privateKey);
    return Response.json({ access_token: "at", token_type: "Bearer", id_token });
  });
  return asked;
}
const setUp = async (shop: Shop, domain: string, issuer: string, proved = true) => {
  const cookie = await signIn(shop, "owner"), r = await send("/api/sign-on/add", { kind: "oidc", domain, issuer, client_id: "client-1", client_secret: "made-up-secret" }, { cookie });
  if (r.status === 200 && proved) await admin(`UPDATE auth."ssoProvider" SET "domainVerified" = true WHERE "organizationId" = $1`, [shop.id]);
  return { cookie, r };
};
/** The whole trip: our page, their server, and back. */
async function trip(email: string) {
  const start = await send("/api/auth/sign-in/sso", { email, callbackURL: "/app", errorCallbackURL: "/sign-on-failed" }, { headers: { origin: BASE, "content-type": "application/json", "cf-connecting-ip": `10.1.0.${++ip}` } });
  if (start.status !== 200) return { refused: start.status };
  const to = new URL(((await start.json()) as { url: string }).url), state = to.searchParams.get("state")!, back = new URL(to.searchParams.get("redirect_uri")!);
  const end = await visit(`${back.pathname}?${new URLSearchParams({ code: "c1", state })}`, { cookie: cookies(start) });
  return { to, at: end.headers.get("location") ?? "", cookie: cookies(end), status: end.status };
}
const companiesOf = (email: string) => admin(`SELECT m."organizationId" AS id, m.role FROM auth.member m JOIN auth."user" u ON u.id = m."userId" WHERE u.email = $1 ORDER BY 1`, [email]);

describe("single sign-on", () => {
  it("lets a new person into that one company, as a viewer, and writes it down", async () => {
    const shop = await makeShop(), issuer = idpHost(), domain = `shop${n}.example`, email = `sam@${domain}`;
    play(issuer, () => ({ sub: "u1", email, name: "Sam" }));
    expect((await setUp(shop, domain, issuer)).r.status).toBe(200);
    const [kept] = await admin(`SELECT "oidcConfig" AS c FROM auth."ssoProvider" WHERE "organizationId" = $1`, [shop.id]);
    expect(kept!.c).toMatch(/^v2\./); // sealed (A20), and the trip below still works with it
    const t = await trip(email);
    expect([t.to!.origin, t.to!.searchParams.get("code_challenge_method")]).toEqual([issuer, "S256"]);
    expect(t.at).toBe("/app");
    expect(await companiesOf(email)).toEqual([{ id: shop.id, role: "viewer" }]);
    expect(await admin("SELECT action, detail->>'role' AS role FROM audit_log WHERE company_id = $1 AND actor = 'system:sign-on'", [shop.id])).toEqual([{ action: "member.added", role: "viewer" }]);
    expect((await visit("/app", { cookie: t.cookie })).headers.get("location")).toBe(`${BASE}/choose-company`); // no dead end for someone who hasn't chosen yet
    await trip(email); // a second time changes nothing
    expect(await companiesOf(email)).toHaveLength(1);
  });

  it("B's server can't say that it is A's owner, nor make an account for an address at A", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), issuer = idpHost(), domain = `b${n}.example`;
    const [boss] = await admin(`SELECT email FROM auth."user" WHERE id = $1`, [a.people.owner]);
    let email = boss!.email as string;
    play(issuer, () => ({ sub: "u1", email, email_verified: true, name: "Boss" }));
    await setUp(b, domain, issuer);
    for (const claim of [email, "new.person@a-shop.example", `x@evil${domain}`, `sam@${domain}@a-shop.example`]) {
      email = claim;
      const t = await trip(`anyone@${domain}`), [before] = await admin(`SELECT count(*)::int AS n FROM auth.account WHERE "providerId" LIKE 'ld-%' AND "userId" IN (SELECT id FROM auth."user" WHERE email = $1)`, [claim.toLowerCase()]);
      expect([claim, t.at?.includes("/sign-on-failed?error="), /session_token=[^;]/.test(t.cookie ?? ""), before!.n]).toEqual([claim, true, false, 0]);
    }
    expect(await companiesOf(boss!.email)).toEqual([{ id: a.id, role: "owner" }]);
    expect(await admin(`SELECT count(*)::int AS n FROM auth."user" WHERE email LIKE '%a-shop.example'`)).toEqual([{ n: 0 }]);
  });

  it("does nothing until the domain is proved, and the owner sees which record to add", async () => {
    const shop = await makeShop(), issuer = idpHost(), domain = `c${n}.example`;
    play(issuer, () => ({ sub: "u1", email: `sam@${domain}` }));
    const { cookie } = await setUp(shop, domain, issuer, false);
    expect((await trip(`sam@${domain}`)).refused).toBeGreaterThanOrEqual(400);
    const page = await (await visit("/settings", { cookie })).text();
    expect(page).toContain(`_better-auth-token-ld-`);
    expect(page).not.toContain("made-up-secret");
    expect((await setUp(shop, domain, issuer)).r.status).toBe(400); // one for each company
    expect((await send("/api/sign-on/remove", {}, { cookie })).status).toBe(200);
    expect(await admin(`SELECT count(*)::int AS n FROM auth."ssoProvider" WHERE "organizationId" = $1`, [shop.id])).toEqual([{ n: 0 }]);
  });

  it("only an owner sets it up, only on our page, and never with an address inside our network", async () => {
    const shop = await makeShop(), issuer = idpHost(), x = { kind: "oidc", domain: "d.example", issuer, client_id: "c", client_secret: "s" };
    expect((await send("/api/sign-on/add", x, { cookie: await signIn(shop, "reviewer") })).status).toBe(403);
    const cookie = await signIn(shop, "owner");
    for (const path of ["register", "update-provider", "delete-provider", "verify-domain"]) expect((await send(`/api/auth/sso/${path}`, { providerId: "x", issuer, domain: "d.example" }, { cookie })).status).toBe(404);
    for (const bad of ["http://id.example.com", "https://127.0.0.1", "https://metadata.internal", BASE]) expect((await send("/api/sign-on/add", { ...x, issuer: bad }, { cookie })).status).toBe(400);
    for (const over of [{ token_endpoint: "https://10.0.0.1/token" }, { issuer: "https://other.example.com" }]) { play(issuer, () => ({}), over); expect((await send("/api/sign-on/add", x, { cookie })).status).toBe(400); vi.restoreAllMocks(); }
    expect((await send("/api/sign-on/add", { ...x, domain: "a.example,b.example" }, { cookie })).status).toBe(400);
  });
});
