// Every web route. A route gets its company from the session, the API key or the signed link, never from
// the address, the body or a header.
import { safeError } from "../core/log.ts";
import { readUpTo, textUpTo } from "../core/body.ts";
import { Feedback, giveFeedback } from "../support/feedback.ts";
import { APIError } from "better-auth/api";
import { Pool } from "pg";
import { renderSVG } from "uqr";
import { createAuth, type Auth } from "../auth/auth.ts";
import { actionOf, CODE_MINUTES, TRIES_A_MINUTE } from "../auth/second-step.ts";
import { addSignOn, checkSignOn, removeSignOn, SignOn, signOnView } from "../auth/sign-on.ts";
import type { Core } from "../core/app.ts";
import { answerApprovalLink, answerRequest, openApprovalLink, readApprovalLink } from "../core/approvals.ts";
import { AppError, CodeNeeded, HTTP_STATUS } from "../core/errors.ts";
import { sha256 } from "../core/hash.ts";
import { may } from "../core/roles.ts";
import { recheck, resolveTenant, ROLES, type Role, type Tenant } from "../core/tenant.ts";
import { createLinkCode, unlinkPhone } from "../channels/whatsapp.ts";
import { MAX_FILE } from "../files/accept.ts";
import { exportFile } from "./export.ts";
import { billingView, takePaymentEvent } from "../billing/billing.ts";
import { readPaymentEvent } from "../billing/payments.ts";
import { email, isOn } from "../env.ts";
import { ops, type OpsDeps } from "../ops/ops.ts";
import { sendForApproval, waitingRequests } from "../tools/index.ts";
import { checkUploadLink, keepReceipt } from "../tools/receipts.ts";
import { requestView, type ReviewView } from "../tools/review.ts";
import { receiveBankEvent } from "../workflows/events.ts";
import { requireMcpAuth } from "@better-auth/mcp";
import { serveMcp } from "../mcp/server.ts";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { accountsView, checkControl, openException, settleException } from "../accounting/package.ts";
import { accounts as accountsPage } from "./accounts-page.ts";
import { setUpCompany, shopOf } from "../platform/company.ts";
import { tenantFromApiKey } from "./keys.ts";
import * as owner from "./owner-pages.ts";
import { audit } from "../ops/keep.ts";
import { NO_CODE, settingsAction, settingsView } from "./settings.ts";
import * as site from "./site.ts";
import { openApi, PER_MINUTE, serveApi } from "./v1.ts";

const MAX_BODY = 1_000_000, NO_COMPANY = "Choose a company first.";
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export function authFor(env: Env, core: Core): { auth: Auth; pool: Pool } {
  const pool = new Pool({ connectionString: env.AUTH_DATABASE_URL, max: 1 });
  pool.on("error", () => undefined);
  pool.on("connect", (c) => void c.on("error", () => undefined)); // closing the socket raises one
  const spend = async (sessionId: string, action: string) => (await pool.query(`UPDATE auth.session SET "secondStepFor" = NULL WHERE id = $1 AND "secondStepFor" = $2 AND "secondStepAt" > now() - make_interval(mins => $3) RETURNING id`, [sessionId, action, CODE_MINUTES])).rowCount === 1;
  const auth = createAuth({
    database: pool, secret: env.BETTER_AUTH_SECRET, keys: core.keys, baseURL: env.BASE_URL,
    sendEmail: ({ to, subject, text }) => email(env, to, subject, text),
    onCompanyCreated: async () => undefined, // /api/companies sets the company up, with its currency
    signedOutEverywhere: (userId, companyId) => unlinkPhone(core, companyId, userId),
    mayTryCode: async (userId) => (await core.takeRate(`second-step:${userId}`, TRIES_A_MINUTE)) === null,
    useCode: async (userId, code) => {
      await pool.query(`DELETE FROM auth."usedCode" WHERE "userId" = $1 AND at < now() - interval '10 minutes'`, [userId]);
      return (await pool.query('INSERT INTO auth."usedCode" ("userId", hash) VALUES ($1,$2) ON CONFLICT DO NOTHING', [userId, await sha256(`code:${userId}:${code.replace(/\s/g, "")}`)])).rowCount === 1;
    },
    spend,
    mayConnect: async (companyId, userId, secondStepAt) => {
      try { const t = await resolveTenant(core.db, { userId, companyId, door: "site" }); await mayConnect(core, t); needsSecondStep(t, secondStepAt); } catch (e) { throw e instanceof AppError ? new APIError("FORBIDDEN", { message: e.message }) : e; }
    },
    audit: async (companyId, actor, action, detail) => void (await core.db.tx(companyId, (q) => q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,$2,$3,$4)", [companyId, actor, action, JSON.stringify(detail)]))),
  });
  SPEND.set(auth, spend);
  return { auth, pool };
}
const SPEND = new WeakMap<Auth, (sessionId: string, action: string) => Promise<boolean>>();
const PAGE_POSTS = 60; // a minute, from one address
async function readJson(request: Request): Promise<Record<string, any>> {
  const text = await textUpTo(request, MAX_BODY);
  try { const v = JSON.parse(text || "{}"); if (v && typeof v === "object" && !Array.isArray(v)) return v; } catch { /* below */ }
  throw new AppError("INVALID_INPUT", "Send a JSON object.");
}
const getSession = async (auth: Auth, request: Request) => auth.api.getSession({ headers: request.headers });

/** The signed-in person, in the company they picked, with their role read from the database now. */
async function tenantFromSession(core: Core, auth: Auth, request: Request, door: "site" | "api" | "link"): Promise<Tenant> {
  const s = await getSession(auth, request);
  if (!s) throw new AppError("UNAUTHENTICATED", "Sign in first.");
  const companyId = s.session.activeOrganizationId;
  if (!companyId) throw new AppError("FORBIDDEN", NO_COMPANY);
  const t = await resolveTenant(core.db, { userId: s.user.id, companyId, door });
  needsSecondStep(t, s.session.secondStepAt ?? null);
  return t;
}
/** Owners and reviewers give a code before they see anything. */
function needsSecondStep(t: Tenant, at: Date | null) {
  if (t.role !== "viewer" && !at) throw new AppError("SECOND_STEP", "Owners and reviewers sign in with a second step. Open Ledger Desk and set it up, then come back.");
}
/** And one more for each thing that is hard to take back: the code is for this exact action, and this uses it up. */
async function useCodeFor(auth: Auth, request: Request, t: Tenant, action: string, what: string) {
  if (t.role === "viewer") return; // a viewer can't do any of them, and is refused where the work is done
  const s = await getSession(auth, request);
  if (!s || !(await SPEND.get(auth)!(s.session.id, action))) throw new CodeNeeded(action, what);
}
/** A browser sends its cookies to us from any page, so changes must come from our own pages. */
function sameOrigin(request: Request, env: Env) {
  if (request.method !== "GET" && request.headers.get("origin") !== new URL(env.BASE_URL).origin) throw new AppError("FORBIDDEN", "This request came from another site.");
}

export async function route(request: Request, env: Env, core: Core, operator: Omit<OpsDeps, "core" | "key">): Promise<Response> {
  const url = new URL(request.url), path = url.pathname, isPage = request.method === "GET" && !/^\/(api|ops|mcp|webhooks)\//.test(path);
  let opened: ReturnType<typeof authFor> | undefined;
  const signInSystem = () => (opened ??= authFor(env, core)).auth; // only for the routes that need it
  try {
    if (path === "/healthz") return json({ ok: true });
    // The status page. It reads nothing from the database, so it still answers when that is down. Runbook: set STATUS_NOTE.
    if (path === "/status" && request.method === "GET") { const note = (env as { STATUS_NOTE?: string }).STATUS_NOTE; return site.message("Status", note && isOn(note) ? note : "No notice is posted."); }
    if (path === "/.well-known/openai-apps-challenge") return isOn(env.OPENAI_DOMAIN_TOKEN) ? new Response(env.OPENAI_DOMAIN_TOKEN, { headers: { "content-type": "text/plain; charset=utf-8" } }) : new Response(null, { status: 404 });
    if (path.startsWith("/api/auth/") || path.startsWith("/.well-known/")) return await signInSystem().handler(request);
    if (path === "/mcp") return await connector(request, env, core, signInSystem());
    if (path.startsWith("/webhooks/bank/") && request.method === "POST") {
      const raw = await textUpTo(request, MAX_BODY);
      return json(await receiveBankEvent(core, decodeURIComponent(path.slice(15)), request.headers.get("x-timestamp"), request.headers.get("x-signature"), raw));
    }
    if (path === "/webhooks/payments" && request.method === "POST") {
      const raw = await textUpTo(request, MAX_BODY), event = isOn(env.STRIPE_WEBHOOK_SECRET) ? await readPaymentEvent(raw, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET) : null;
      if (!event) throw new AppError("UNAUTHENTICATED", "The signature isn't right.");
      return json({ accepted: await takePaymentEvent(core, event) });
    }
    if (path === "/openapi.json") return json(openApi(env.BASE_URL));
    if (path.startsWith("/ops/")) return json(await ops(request, url, { core, ...operator, key: isOn(env.OPS_KEY) ? env.OPS_KEY : undefined }, () => readJson(request)));
    if (path.startsWith("/api/v1/")) return await api(request, url, env, core, signInSystem);
    if (request.method !== "GET") { sameOrigin(request, env); if ((await core.takeRate(`page:${request.headers.get("cf-connecting-ip") ?? "unknown"}`, PAGE_POSTS)) !== null) throw new AppError("RATE_LIMITED", "Too many requests. Wait a minute, then try again."); }
    return await pages(request, url, env, core, signInSystem());
  } catch (error) {
    if (!(error instanceof AppError)) { console.error(JSON.stringify({ event: "http.error", path: path.split("/").slice(0, 3).join("/"), message: safeError(error) })); return isPage ? site.message("Something went wrong", "Please try again in a minute.", 500) : json({ error: { code: "INTERNAL", message: "Something went wrong. Try again in a minute." } }, 500); }
    if (isPage && error.message === NO_COMPANY) return Response.redirect(`${env.BASE_URL}/choose-company`, 302);
    if (isPage && error.code === "SECOND_STEP") return Response.redirect(`${env.BASE_URL}/second-step?next=${encodeURIComponent(path + url.search)}${error instanceof CodeNeeded ? `&for=${encodeURIComponent(error.action)}` : ""}`, 302);
    if (isPage && error.code === "UNAUTHENTICATED") return Response.redirect(`${env.BASE_URL}/sign-in?next=${encodeURIComponent(path)}`, 302);
    return isPage ? site.message("You can't open this", error.message, HTTP_STATUS[error.code]) : json({ error: { code: error.code, message: error.message }, message: error.message, ...(error instanceof CodeNeeded ? { for: error.action, what: error.what } : {}) }, HTTP_STATUS[error.code]);
  } finally { await opened?.pool.end().catch(() => undefined); }
}

/** The door for Claude, ChatGPT and other AI apps. The token names the person and the one company they picked. */
async function connector(request: Request, env: Env, core: Core, auth: Auth): Promise<Response> {
  return requireMcpAuth(auth, async (req, claims) => {
    const { sub, company_id: companyId, azp, scope } = claims as { sub?: string; company_id?: string; azp?: string; scope?: string };
    if (!sub || !companyId) return json({ error: "This connection has no company. Connect again and choose one." }, 403);
    try {
      const t = await resolveTenant(core.db, { userId: sub, companyId, door: "mcp" });
      await mayConnect(core, t);
      const wait = await core.takeRate(`app:${companyId}:${sub}`, PER_MINUTE);
      if (wait !== null) return Response.json({ error: `Too many requests. Wait ${wait} seconds.` }, { status: 429, headers: { "retry-after": String(wait) } });
      return await serveMcp(req, { core, t, clientId: azp ?? "", scopes: (scope ?? "").split(" ") });
    } catch (e) { if (e instanceof AppError) return json({ error: e.message }, HTTP_STATUS[e.code]); throw e; }
  }, { resource: `${env.BASE_URL}/mcp`, requiredScopes: ["books:read"], challengeScopes: ["books:read", "books:write"] })(request); // Claude asks for exactly what we name here
}
/** The company's owner chooses which roles may connect an AI app. Checked when connecting and on every call. */
async function mayConnect(core: Core, t: Tenant) {
  const [c] = await core.db.tx(t.companyId, (q) => q<{ ai_app_role: Role | "nobody" }>("SELECT ai_app_role FROM companies WHERE company_id = $1", [t.companyId]));
  if (!c || c.ai_app_role === "nobody" || ROLES.indexOf(t.role) < ROLES.indexOf(c.ai_app_role)) throw new AppError("FORBIDDEN", "This company's owner hasn't allowed your role to connect an AI app. Ask the owner.");
}

/** The API: the same tools and the same rules as every other door, for a signed-in browser or an API key. */
async function api(request: Request, url: URL, env: Env, core: Core, auth: () => Auth): Promise<Response> {
  const bearer = /^Bearer (ldk_[\w-]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!bearer) sameOrigin(request, env);
  const t = bearer ? await tenantFromApiKey(core, bearer) : await tenantFromSession(core, auth(), request, "api"), body: Record<string, any> = request.method === "POST" ? await readJson(request) : {};
  const wait = await core.takeRate(bearer ? `key:${t.agent}` : `person:${t.companyId}:${t.userId}`, PER_MINUTE);
  if (wait !== null) return Response.json({ error: { code: "RATE_LIMITED", message: `Too many requests. Wait ${wait} seconds.` } }, { status: 429, headers: { "retry-after": String(wait) } });
  const answering = request.method === "POST" ? /^\/api\/v1\/requests\/([^/]+)\/answer$/.exec(url.pathname)?.[1] : undefined;
  if (answering && !bearer && body.decision === "approve") await useCodeFor(auth(), request, t, await approving([answering]), "approve this request");
  return serveApi(core, t, Boolean(bearer), request, url, async () => body);
}

/** Approving exactly these requests, whichever page or address it is done from. */
const approving = (ids: string[]) => actionOf("/approve", { ids: [...ids].sort() });
const MOST_AT_ONCE = 25; // each one is checked and recorded by itself, and a request has 30 seconds

async function pages(request: Request, url: URL, env: Env, core: Core, auth: Auth): Promise<Response> {
  const path = url.pathname, query = url.search.slice(1), post = request.method === "POST";
  if (!post) switch (path) {
    case "/": case "/app": {
      const t = await tenantFromSession(core, auth, request, "site");
      const [company, phone, members] = await core.db.tx(t.companyId, async (q) => [await q("SELECT name FROM companies WHERE company_id = $1", [t.companyId]), await q("SELECT 1 FROM phone_links WHERE company_id = $1 AND user_id = $2", [t.companyId, t.userId]),
        may(t, "invite") ? await q<{ name: string; role: string }>("SELECT name, role FROM member_contacts WHERE company_id = $1 ORDER BY name", [t.companyId]) : null] as const);
      const { data } = await core.door.read(t, "list_accounts", (p, me) => p.listAccounts(me));
      const questions = may(t, "answer_question") ? await core.db.tx(t.companyId, (q) => q<{ id: string; question: string }>("SELECT id, question FROM questions WHERE company_id = $1 AND answer IS NULL ORDER BY asked_at LIMIT 50", [t.companyId])) : [];
      return site.home({ company: company[0]?.name ?? "Your company", role: t.role, phone: phone.length > 0, members, questions, can_approve: may(t, "approve"), has_accounts: t.pack !== null && may(t, "accounts_package"), accounts: data.filter((a) => !a.ownerOnly || may(t, "owner_only_accounts")),
        requests: (await waitingRequests(core, t)).map((r) => ({ ...r, id: r.request_id, status: "needs_approval", message: "" })) });
    }
    case "/settings": { const t = await tenantFromSession(core, auth, request, "site"); return owner.settings(await settingsView(core, t), await signOnView(auth, t.companyId, env.BASE_URL)); }
    case "/export/books.csv": case "/export/bank.csv": case "/export/questions.csv": case "/export/approvals.csv": case "/export/receipt": {
      const t = await tenantFromSession(core, auth, request, "site");
      await useCodeFor(auth, request, t, await actionOf(path, Object.fromEntries(url.searchParams)), "download this file");
      return exportFile(core, t, path.slice(8), url.searchParams.get(path === "/export/receipt" ? "id" : "year") ?? "");
    }
    case "/accounts": {
      const now = new Date(), last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
      return accountsPage(await accountsView(core, await tenantFromSession(core, auth, request, "site"), url.searchParams.get("period") || last));
    }
    case "/billing": return owner.billing(await billingView(core, await tenantFromSession(core, auth, request, "site")));
    case "/second-step": {
      const s = await getSession(auth, request), on = Boolean(s?.user.twoFactorEnabled);
      return s && !on ? owner.setUpSecondStep() : owner.secondStep(Boolean(s), Boolean(s?.session.secondStepAt) && !url.searchParams.has("next"));
    }
    case "/sign-in": return site.signIn(query);
    case "/sign-up": return site.signUp(query);
    case "/forgot": return site.forgot();
    case "/sign-on-failed": return site.message("That didn't work", "Your company's sign-in didn't let you in, or it vouched for an address outside its own domain. Ask the person who looks after it.", 403);
    case "/reset": return site.reset();
    case "/choose-company": {
      const s = await getSession(auth, request);
      if (!s) throw new AppError("UNAUTHENTICATED", "Sign in first.");
      return site.chooseCompany((await auth.api.listOrganizations({ headers: request.headers })).map(({ id, name }) => ({ id, name })), url.searchParams.has("sig"));
    }
    case "/consent": return consentPage(request, url, core, auth);
  }
  if (path.startsWith("/invitations/") && !post) { if (!(await getSession(auth, request))) throw new AppError("UNAUTHENTICATED", "Sign in first."); return site.invitation(path.slice(13)); }
  if (path.startsWith("/approve/")) {
    const link = decodeURIComponent(path.slice(9));
    await readApprovalLink(core, link); // a bad or late link is refused before anyone is asked to sign in
    const t = await tenantFromSession(core, auth, request, "link");
    if (post) { const { decision, reason, seconds } = await readJson(request); if (decision !== "approve" && decision !== "reject") throw new AppError("INVALID_INPUT", "decision must be approve or reject."); const asked = await openApprovalLink(core, t, link); if (decision === "approve") await useCodeFor(auth, request, t, await approving([asked.proposal.id]), "approve this request"); return json(await answerApprovalLink(core, t, link, decision, String(reason ?? ""), Number.isFinite(seconds) ? seconds : 0)); }
    const { proposal, status } = await openApprovalLink(core, t, link);
    const [company] = await core.db.tx(t.companyId, (q) => q("SELECT name, (SELECT json_agg(json_build_object('code', code, 'name', name)) FROM accounts a WHERE a.company_id = c.company_id AND (NOT a.owner_only OR $2)) AS accounts FROM companies c WHERE company_id = $1", [t.companyId, may(t, "owner_only_accounts")]));
    const r = proposal.result as { reasons?: string[]; rules?: { document: string; version: string }[] } | null;
    const view: ReviewView = { view: "review", company: company?.name ?? "", period: (proposal.payload as { period?: string; date?: string }).period ?? (proposal.payload as { date?: string }).date?.slice(0, 7) ?? "", role: t.role, can_answer: false, can_approve: may(t, "approve"), closed: false, accounts: company?.accounts ?? [], questions: [],
      requests: [requestView({ request_id: proposal.id, operation: proposal.operation, details: proposal.payload as Record<string, any>, reasons: r?.reasons ?? [], rules: r?.rules ?? [], yours: proposal.on_behalf_of === t.userId || proposal.principal === `user:${t.userId}` })], more: 0, draft: {} };
    return site.approve(encodeURIComponent(link), view, { operation: proposal.operation, details: proposal.payload as Record<string, any>, reasons: r?.reasons ?? [], rules: r?.rules ?? [], status: status.status, message: "message" in status ? status.message : "" });
  }
  if (path.startsWith("/upload/")) {
    const t = await tenantFromSession(core, auth, request, "site");
    await checkUploadLink(core, t, decodeURIComponent(path.slice(8)));
    if (!post) return site.upload(path.slice(8));
    return json({ receipt_id: await keepReceipt(core, t, await readUpTo(request, MAX_FILE)) });
  }
  if (post && path.startsWith("/api/sign-on/")) {
    const t = await recheck(core.db, await tenantFromSession(core, auth, request, "site")), what = path.slice(13), body = await readJson(request);
    if (!may(t, "settings")) throw new AppError("FORBIDDEN", "Only an owner can change how people sign in.");
    await useCodeFor(auth, request, t, await actionOf(path, body), "change how your people sign in");
    const x = what === "add" ? SignOn.safeParse(body) : null;
    if (x && !x.success) throw new AppError("INVALID_INPUT", x.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(" "));
    if (!["add", "check", "remove"].includes(what)) throw new AppError("NOT_FOUND", "There is no such setting.");
    const done = x ? await addSignOn(auth, request.headers, t.companyId, env.BASE_URL, x.data) : what === "check" ? await checkSignOn(auth, request.headers, t.companyId) : await removeSignOn(auth, request.headers, t.companyId);
    await audit(core.db, t.companyId, `user:${t.userId}`, `sign-on.${what}`, x ? { kind: x.data.kind, domain: x.data.domain } : {});
    return json(done);
  }
  if (post && path.startsWith("/api/settings/")) {
    const t = await tenantFromSession(core, auth, request, "site"), what = path.slice(14), body = await readJson(request);
    if (may(t, "settings") && !NO_CODE.has(what)) await useCodeFor(auth, request, t, await actionOf(path, body), "change this setting");
    return json(await settingsAction(core, t, what, body));
  }
  if (post && path.startsWith("/api/accounts/")) { // the accountant's own work. The sign-off is a request like any other, and asks for a code
    const t = await tenantFromSession(core, auth, request, "site"), body = await readJson(request);
    switch (path.slice(14)) {
      case "check": return json(await checkControl(core, t, body));
      case "point": await openException(core, t, body); return json({ done: true });
      case "settle": await settleException(core, t, body); return json({ done: true });
      case "reopen": {
        const r = await core.door.command(t, "reopen_period", { period: body.period, reason: body.reason, evidenceRef: body.evidence_ref }, `reopen:${crypto.randomUUID()}`);
        if (r.status === "needs_approval") await sendForApproval(core, t, r.proposalId);
        return json({ status: r.status, message: "message" in r ? r.message : "" });
      }
      default: throw new AppError("NOT_FOUND", "There is no such address.");
    }
  }
  if (post && path === "/api/requests/approve") {
    const t = await tenantFromSession(core, auth, request, "site"), { ids } = await readJson(request);
    if (!Array.isArray(ids) || !ids.length || ids.length > MOST_AT_ONCE || new Set(ids).size !== ids.length || ids.some((id) => typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id))) throw new AppError("INVALID_INPUT", `Tick between 1 and ${MOST_AT_ONCE} requests.`);
    if (!may(t, "approve")) throw new AppError("FORBIDDEN", t.pack ? "Only the accountant, with a written authority, can approve this." : `A ${t.role} can't approve. Ask a reviewer.`);
    await useCodeFor(auth, request, t, await approving(ids), ids.length === 1 ? "approve this request" : `approve these ${ids.length} requests`);
    const done: { id: string; status: string; message: string }[] = [];
    for (const id of ids) { // one that fails says why, and doesn't stop the others
      try { const r = await answerRequest(core, t, id, "approve"); done.push({ id, status: r.status, message: "message" in r ? String(r.message) : "" }); } catch (e) { if (!(e instanceof AppError)) throw e; done.push({ id, status: "refused", message: e.message }); }
    }
    return json({ approved: done.filter((d) => d.status === "committed").length, results: done });
  }
  if (post && path === "/api/companies") {
    const { name, currency, country, ...more } = await readJson(request);
    if (typeof name !== "string" || !name.trim() || name.length > 80 || !/^[A-Z]{3}$/.test(currency) || !/^[A-Z]{2}$/.test(country)) throw new AppError("INVALID_INPUT", "Give a name, a three-letter currency and a two-letter country.");
    const shop = shopOf(country, currency, more); // before the company is made, so a missing answer leaves nothing behind
    const made = await auth.api.createOrganization({ headers: request.headers, body: { name: name.trim(), slug: crypto.randomUUID() } });
    if (!made) throw new AppError("UNAVAILABLE", "The company couldn't be created. Try again.");
    await setUpCompany(core.db, made.id, name.trim(), currency, country, shop);
    return json({ id: made.id });
  }
  if (post && path === "/api/feedback") { const x = Feedback.safeParse(await readJson(request)); if (!x.success) throw new AppError("INVALID_INPUT", "Say what happened in 3 to 2,000 characters."); return json(await giveFeedback(core, await tenantFromSession(core, auth, request, "site"), x.data)); }
  // For a lost phone, where STOP can't be sent. Unlinking only takes access away, so it needs no code.
  if (post && path === "/api/phone-unlink") { const t = await tenantFromSession(core, auth, request, "site"); await unlinkPhone(core, t.companyId, t.userId); return json({ done: true }); }
  if (post && path === "/api/phone-code") return json({ code: await createLinkCode(core, await phoneOwner(core, auth, request)) });
  if (post && path === "/api/second-step") return json(await startSecondStep(request, core, auth));
  throw new AppError("NOT_FOUND", "There is no such page.");
}
async function phoneOwner(core: Core, auth: Auth, request: Request): Promise<Tenant> {
  const t = await tenantFromSession(core, auth, request, "site");
  await useCodeFor(auth, request, t, await actionOf("/api/phone-code"), "link a phone");
  return t;
}
/** Makes a new secret for the person's authenticator app. It counts only after they type a first code from it. */
async function startSecondStep(request: Request, core: Core, auth: Auth): Promise<{ svg: string; secret: string; codes: string[] }> {
  const s = await getSession(auth, request);
  if (!s) throw new AppError("UNAUTHENTICATED", "Sign in first.");
  if ((await core.takeRate(`second-step:${s.user.id}`, TRIES_A_MINUTE)) !== null) throw new AppError("RATE_LIMITED", "Too many tries. Wait a minute, then try again.");
  const { password } = await readJson(request);
  const made = await auth.api.enableTwoFactor({ headers: request.headers, body: { method: "totp", ...(typeof password === "string" && password ? { password } : {}) } }).catch((e) => { throw e instanceof APIError ? new AppError("INVALID_INPUT", e.body?.message ?? "That didn't work.") : e; });
  if (made.method !== "totp") throw new AppError("UNAVAILABLE", "That didn't work. Try again.");
  return { svg: renderSVG(made.totpURI, { border: 2 }), secret: new URL(made.totpURI).searchParams.get("secret")!, codes: made.backupCodes };
}
async function consentPage(request: Request, url: URL, core: Core, auth: Auth): Promise<Response> {
  // Only the part of the address our auth server signed is shown, so nobody can dress up this page.
  const signed = new Set(["sig", "ba_param", ...url.searchParams.getAll("ba_param")]);
  const query = new URLSearchParams([...url.searchParams].filter(([k]) => signed.has(k)));
  if (!(await verifyOAuthQueryParams(query.toString(), (await auth.$context).secret))) throw new AppError("INVALID_INPUT", "This page has expired. Connect again from the app.");
  const t = await tenantFromSession(core, auth, request, "site"), id = query.get("client_id")!;
  await mayConnect(core, t);
  const client = await auth.api.getOAuthClientPublic({ query: { client_id: id }, headers: request.headers });
  const [company] = await core.db.tx(t.companyId, (q) => q("SELECT name FROM companies WHERE company_id = $1", [t.companyId]));
  return site.consent({ client: client.client_name ?? "An app", host: id.startsWith("https://") ? new URL(id).host : "an app registered by hand", redirect: new URL(query.get("redirect_uri")!).host || query.get("redirect_uri")!, company: company?.name ?? "", scopes: (query.get("scope") ?? "").split(" ").filter(Boolean) });
}
