// The second step when signing in, through our real pages and sign-in system, with codes made the way a phone makes them.
import { createOTP } from "@better-auth/utils/otp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { admin, expense, makeShop, type Shop } from "../support/seed.ts";
import { token } from "./connect.ts";
import { BASE, core, send, signIn, visit } from "./support.ts";

afterEach(() => void vi.restoreAllMocks());
let ip = 0; // a new address for each call, so the limit for one address isn't what is tested
const from = () => ({ origin: BASE, "content-type": "application/json", "cf-connecting-ip": `10.2.${(ip >> 8) & 255}.${++ip & 255}` });
const say = (path: string, body: object, cookie = "") => send(path, body, { headers: { ...from(), ...(cookie ? { cookie } : {}) } });
/** Keeps a browser's cookies: new ones replace old ones, and empty ones go. */
const after = (cookie: string, r: Response) => { const jar = new Map(cookie.split("; ").filter(Boolean).map((c) => [c.slice(0, c.indexOf("=")), c])); for (const set of r.headers.getSetCookie()) { const c = set.split(";")[0]!, name = c.slice(0, c.indexOf("=")); if (c.endsWith("=")) jar.delete(name); else jar.set(name, c); } return [...jar.values()].join("; "); };
/** What the phone shows. Each code counts once, so a second one in the same half minute is the next one, as if they had waited. */
const code = (secret: string, later = 0) => createOTP(atob32(secret), { digits: 6, period: 30 }).hotp(Math.floor(Date.now() / 30_000) + later);
/** The key in the QR code is base32. A phone turns it back into bytes, and this does the same. */
function atob32(s: string) { let bits = ""; for (const c of s.replace(/=+$/, "")) bits += "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0"); return (bits.match(/.{8}/g) ?? []).map((b) => String.fromCharCode(parseInt(b, 2))).join(""); }
const PASSWORD = "a long made-up password";
/** A person with a password, as sign-up makes one. */
async function person(shop: Shop, role: "owner" | "reviewer" | "viewer") {
  const { authFor } = await import("../../src/api/http.ts"), { env } = await import("cloudflare:workers"), { auth, pool } = authFor(env, core());
  try { const ctx = await auth.$context; await ctx.internalAdapter.linkAccount({ userId: shop.people[role], providerId: "credential", accountId: shop.people[role], password: await ctx.password.hash(PASSWORD) }); } finally { await pool.end(); }
  return `${shop.people[role]}@example.test`;
}
async function turnOn(shop: Shop, role: "owner" | "reviewer", cookie: string) {
  const made = (await (await say("/api/second-step", { password: PASSWORD }, cookie)).json()) as { svg: string; secret: string; codes: string[] };
  const used = await code(made.secret), r = await say("/api/auth/two-factor/verify-totp", { code: used }, cookie);
  expect(r.status, await r.clone().text()).toBe(200);
  return { ...made, used, cookie: after(cookie, r) };
}
const audit = async (id: string) => (await admin("SELECT action FROM audit_log WHERE company_id = $1 AND action LIKE 'second-step%' ORDER BY at", [id])).map((r) => r.action);
let amount = 900; // each one different, or the second looks like a double of the first and is asked again
const waiting = async (shop: Shop) => ((await core().door.command(await shop.as("owner"), "post_entry", expense(`${amount++}.00`), `step-${crypto.randomUUID()}`)) as { proposalId: string }).proposalId;
const state = async (id: string) => (await admin("SELECT state FROM proposals WHERE id = $1", [id]))[0]!.state;

describe("the second step", () => {
  it("an owner or a reviewer sees nothing until they set it up, and a viewer is never asked", async () => {
    const shop = await makeShop();
    for (const role of ["owner", "reviewer"] as const) {
      const cookie = await signIn(shop, role, null);
      for (const path of ["/app", "/settings", "/export/books.csv?year=2026"]) expect((await visit(path, { cookie })).headers.get("location"), path).toBe(`${BASE}/second-step?next=${encodeURIComponent(path)}`);
      const r = await visit("/api/v1/accounts", { cookie });
      expect([r.status, ((await r.json()) as any).error.code]).toEqual([403, "SECOND_STEP"]);
      expect(await (await visit("/second-step", { cookie })).text()).toContain("Set up your second step");
      await expect(token(shop, role).catch((e: Error) => { throw e; })).resolves.toBeTruthy(); // the helper gives a code first
    }
    const viewer = await signIn(shop, "viewer", null);
    expect((await visit("/app", { cookie: viewer })).status).toBe(200);
  });

  it("set up once, a password alone no longer signs in, and a code finishes it", async () => {
    const shop = await makeShop(), email = await person(shop, "owner"), first = await signIn(shop, "owner", null), { secret, svg, codes, cookie } = await turnOn(shop, "owner", first);
    expect(svg).toMatch(/^<svg/);
    expect(codes).toHaveLength(10);
    expect((await visit("/app", { cookie })).status).toBe(200);
    expect(await audit(shop.id)).toEqual(["second-step.on"]);
    expect((await visit("/app", { cookie: first })).status).toBe(302); // the session from before is gone

    const half = await say("/api/auth/sign-in/email", { email, password: PASSWORD });
    expect(await half.json()).toMatchObject({ twoFactorRedirect: true });
    const pending = after("", half);
    expect((await visit("/app", { cookie: pending })).headers.get("location")).toContain("/sign-in");
    const wrong = await say("/api/auth/two-factor/verify-totp", { code: "000000" }, pending);
    expect([wrong.status, /session_token=[^;]/.test(after("", wrong))]).toEqual([401, false]);
    const done = await say("/api/auth/two-factor/verify-totp", { code: await code(secret, 1) }, pending), now = after(pending, done);
    expect(done.status).toBe(200);
    await say("/api/auth/organization/set-active", { organizationId: shop.id }, now);
    expect((await visit("/app", { cookie: now })).status).toBe(200);
    const [kept] = await admin(`SELECT secret, "backupCodes" AS codes FROM auth."twoFactor" WHERE "userId" = $1`, [shop.people.owner]);
    expect(JSON.stringify(kept)).not.toContain(secret);
    for (const c of codes) expect(kept!.codes).not.toContain(c);
  });

  it("asks for a code for each thing that is hard to take back", async () => {
    const shop = await makeShop(), id = await waiting(shop), old = new Date(Date.now() - 2 * 60_000), reviewer = await signIn(shop, "reviewer", old), owner = await signIn(shop, "owner", old);
    expect((await visit("/app", { cookie: reviewer })).status).toBe(200); // reading goes on
    for (const [path, body, cookie] of [[`/api/v1/requests/${id}/answer`, { decision: "approve" }, reviewer], ["/api/settings/key-add", { name: "k", role: "viewer", days: 30 }, owner], ["/api/sign-on/check", {}, owner], ["/api/phone-code", {}, owner],
      ["/api/auth/organization/invite-member", { email: "new@example.test", role: "owner" }, owner], ["/api/auth/organization/update-member-role", { memberId: "x", role: "owner" }, owner], ["/api/auth/organization/remove-member", { memberIdOrEmail: "x" }, owner]] as const) {
      const r = await say(path, body, cookie), d = (await r.json()) as any;
      expect([path, r.status, d.code ?? d.error?.code, typeof d.for, typeof d.what]).toEqual([path, 403, "SECOND_STEP", "string", "string"]);
    }
    expect((await visit("/settings", { cookie: owner })).status).toBe(200); // looking is fine
    expect((await visit("/export/books.csv?year=2026", { cookie: owner })).headers.get("location")).toMatch(/\/second-step\?next=.*&for=/); // taking a copy isn't
    expect(await state(id)).toBe("PENDING_APPROVAL");
    expect((await say(`/api/v1/requests/${id}/answer`, { decision: "approve" }, await signIn(shop, "reviewer"))).status).toBe(200);
    expect(await state(id)).toBe("COMMITTED");
  });

  it("a code is for one action, once, within five minutes", async () => {
    const shop = await makeShop(), [a, b] = [await waiting(shop), await waiting(shop)], { secret, used, cookie } = await turnOn(shop, "reviewer", await (async () => { await person(shop, "reviewer"); return signIn(shop, "reviewer", null); })());
    await admin(`UPDATE auth.session SET "activeOrganizationId" = $2 WHERE "userId" = $1`, [shop.people.reviewer, shop.id]);
    const approve = (id: string) => say(`/api/v1/requests/${id}/answer`, { decision: "approve" }, cookie), give = async (digits: string, action: string) => send("/api/auth/two-factor/verify-totp", { code: digits }, { headers: { ...from(), cookie, "x-code-for": action } });
    const actionFor = async (id: string) => ((await (await approve(id)).json()) as { for: string }).for, forA = await actionFor(a), forB = await actionFor(b);
    expect(forA).not.toBe(forB);

    expect((await give(used, forA)).status).toBe(401); // the six digits that turned it on, whatever the clock says by now
    expect((await approve(a)).status).toBe(403);
    const next = await code(secret, 1);
    expect((await give(next, forA)).status).toBe(200);
    expect((await approve(b)).status).toBe(403); // it was given for the other one
    expect(await state(b)).toBe("PENDING_APPROVAL");
    expect((await approve(a)).status).toBe(200);
    expect(await state(a)).toBe("COMMITTED");
    expect((await approve(a)).status).toBe(403); // used up
    expect((await give(next, forB)).status).toBe(401); // the same six digits again, for something else
    expect((await approve(b)).status).toBe(403);

    await admin(`UPDATE auth.session SET "secondStepFor" = $2, "secondStepAt" = now() - interval '6 minutes' WHERE "userId" = $1`, [shop.people.reviewer, forB]);
    expect((await approve(b)).status).toBe(403); // too late
    expect(await state(b)).toBe("PENDING_APPROVAL");
  });

  it("a reviewer can approve exactly the ones they ticked with one code, and one that fails doesn't stop the rest", async () => {
    const shop = await makeShop(), other = await makeShop("Other"), [a, b, c] = [await waiting(shop), await waiting(shop), await waiting(shop)], theirs = await waiting(other), reviewer = await signIn(shop, "reviewer", new Date(Date.now() - 2 * 60_000));
    const ask = async (ids: string[]) => { const r = await say("/api/requests/approve", { ids }, reviewer); return { status: r.status, ...((await r.json()) as any) }; };
    const need = await ask([a, b]);
    expect([need.status, need.what]).toEqual([403, "approve these 2 requests"]);
    const ok = () => admin(`UPDATE auth.session SET "secondStepFor" = $2, "secondStepAt" = now() WHERE "userId" = $1`, [shop.people.reviewer, need.for]);
    await ok();
    expect((await ask([a, b, c])).status).toBe(403); // a longer list than the code was for
    expect(await ask([b, a])).toMatchObject({ status: 200, approved: 2 });
    expect([await state(a), await state(b), await state(c)]).toEqual(["COMMITTED", "COMMITTED", "PENDING_APPROVAL"]);
    expect((await ask([a, b])).status).toBe(403);
    const ready = await signIn(shop, "reviewer"), mixed = await say("/api/requests/approve", { ids: [c, theirs] }, ready);
    expect(await mixed.json()).toMatchObject({ approved: 1, results: [{ id: c, status: "committed" }, { id: theirs, status: "refused" }] });
    expect(await state(theirs)).toBe("PENDING_APPROVAL");
    expect((await say("/api/requests/approve", { ids: Array.from({ length: 26 }, () => crypto.randomUUID()) }, ready)).status).toBe(400);
    expect((await say("/api/requests/approve", { ids: [c] }, await signIn(shop, "viewer"))).status).toBe(403);
    expect(await (await visit("/app", { cookie: ready })).text()).toContain("Nothing is waiting.");
  });

  it("an approval link needs its own code to approve, and none to look or to say no", async () => {
    const shop = await makeShop(), id = await waiting(shop), { createApprovalLink } = await import("../../src/core/approvals.ts");
    const path = new URL(await createApprovalLink(core(), await shop.as("owner"), id, shop.people.reviewer)).pathname, cookie = await signIn(shop, "reviewer", new Date(Date.now() - 2 * 60_000));
    const shown = await visit(path, { cookie });
    expect([shown.status, (await shown.text()).includes("askCode")]).toEqual([200, true]);
    const refused = await send(path, { decision: "approve" }, { cookie });
    expect([refused.status, ((await refused.json()) as any).what]).toEqual([403, "approve this request"]);
    expect(await state(id)).toBe("PENDING_APPROVAL");
    expect((await visit(path, { cookie: await signIn(shop, "reviewer", null) })).headers.get("location")).toBe(`${BASE}/second-step?next=${encodeURIComponent(path)}`); // never signed in with a code at all
    expect((await send(path, { decision: "reject", reason: "not ours" }, { cookie })).status).toBe(200);
    expect(await state(id)).toBe("REJECTED");
  });

  it("an owner can't connect an AI app without it, though the app asks our server directly", async () => {
    const shop = await makeShop(), support = await import("./support.ts"), real = support.signIn;
    expect(await token(shop, "owner")).toBeTruthy(); // agreed once, so next time no page is shown
    const { authFor } = await import("../../src/api/http.ts"), { env } = await import("cloudflare:workers"), { auth, pool } = authFor(env, core());
    try {
      const hook = auth.options.plugins.find((p) => (p as any).options?.postLogin) as any, company = { user: { id: shop.people.owner }, scopes: [] };
      await expect(hook.options.postLogin.consentReferenceId({ ...company, session: { activeOrganizationId: shop.id } })).rejects.toThrow(/second step/);
      expect(await hook.options.postLogin.consentReferenceId({ ...company, session: { activeOrganizationId: shop.id, secondStepAt: new Date() } })).toBe(shop.id);
    } finally { await pool.end(); void real; }
  });

  it("wrong codes run out, and a device can't be trusted to skip it", async () => {
    const shop = await makeShop(), email = await person(shop, "owner"), { secret, cookie } = await turnOn(shop, "owner", await signIn(shop, "owner", null));
    const tries: number[] = [];
    for (let i = 0; i < 7; i++) tries.push((await say("/api/auth/two-factor/verify-totp", { code: "000000" }, cookie)).status);
    expect(tries.filter((s) => s === 429).length).toBeGreaterThan(0); // someone else at an open browser
    const pending = after("", await say("/api/auth/sign-in/email", { email, password: PASSWORD }));
    expect((await say("/api/auth/two-factor/verify-totp", { code: await code(secret, 1), trustDevice: true }, pending)).status).toBe(400);
    for (let i = 0; i < 5; i++) await say("/api/auth/two-factor/verify-totp", { code: "000000" }, pending);
    expect((await say("/api/auth/two-factor/verify-totp", { code: await code(secret, 1) }, pending)).status).toBeGreaterThanOrEqual(400); // even the right one, until they start again
  });

  it("a recovery code works once, and turning it off needs a code for that", async () => {
    const shop = await makeShop(), email = await person(shop, "owner"), { codes, cookie } = await turnOn(shop, "owner", await signIn(shop, "owner", null));
    const enter = async () => { const pending = after("", await say("/api/auth/sign-in/email", { email, password: PASSWORD })); return say("/api/auth/two-factor/verify-backup-code", { code: codes[0]! }, pending); };
    expect((await enter()).status).toBe(200);
    expect((await enter()).status).toBe(401);
    let action = "";
    for (const path of ["generate-backup-codes", "get-totp-uri", "disable"]) { const r = await say(`/api/auth/two-factor/${path}`, { password: PASSWORD }, cookie), d = (await r.json()) as any; expect([path, r.status, d.code]).toEqual([path, 403, "SECOND_STEP"]); action = d.for; }
    expect(action).not.toContain(PASSWORD);
    await admin(`UPDATE auth.session SET "secondStepAt" = now(), "secondStepFor" = $2 WHERE "userId" = $1`, [shop.people.owner, action]);
    const off = await say("/api/auth/two-factor/disable", { password: PASSWORD }, cookie);
    expect(off.status).toBe(200);
    expect((await visit("/app", { cookie: after(cookie, off) })).headers.get("location")).toContain("/second-step"); // off means set it up again, not go on without
    expect(await audit(shop.id)).toEqual(["second-step.on", "second-step.recovery-code-used", "second-step.off"]);
  });

  it("when phone and codes are lost, only the operator resets it, for a member of that company, with a reason", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), { env } = await import("cloudflare:workers");
    await person(a, "owner"); const { cookie } = await turnOn(a, "owner", await signIn(a, "owner", null));
    const reset = (company: string, body: object, key = env.OPS_KEY) => send(`/ops/companies/${company}/second-step-reset`, body, { headers: { authorization: `Bearer ${key}`, "x-operator": "founder" } });
    const x = { user_id: a.people.owner, reason: "checked by phone" };
    expect((await reset(a.id, x, "x".repeat(40))).status).toBe(401);
    expect((await reset(b.id, x)).status).toBe(404);
    expect((await visit("/app", { cookie })).status).toBe(200);
    expect((await reset(a.id, x)).status).toBe(200);
    expect((await visit("/app", { cookie })).headers.get("location")).toContain("/sign-in"); // every session ended
    expect(await audit(a.id)).toEqual(["second-step.on", "second-step.reset"]);
    expect(await admin(`SELECT count(*)::int AS n FROM auth."twoFactor" WHERE "userId" = $1`, [a.people.owner])).toEqual([{ n: 0 }]);
  });
});
