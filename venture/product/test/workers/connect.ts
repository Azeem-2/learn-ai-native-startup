// Connects a made-up person's AI app the way Claude does: the app's public description, the company page,
// the consent page, a code with PKCE, and a token. Then the official MCP client talks to /mcp.
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { exports } from "cloudflare:workers";
import { vi } from "vitest";
import type { Shop } from "../support/seed.ts";
import { BASE, send, signIn, visit } from "./support.ts";

const APP = "https://claude.ai/oauth/test-client", BACK = "https://claude.ai/api/mcp/auth_callback";
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const READ = "openid books:read", WRITE = `${READ} books:write`;

export async function token(shop: Shop, role: "owner" | "reviewer" | "viewer", scope = WRITE, agreed?: string): Promise<string> {
  const real = globalThis.fetch;
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    return url === APP ? Response.json({ client_id: APP, client_name: "Claude <b>test</b>", redirect_uris: [BACK], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }) : real(input, init);
  });
  try {
    const cookie = await signIn(shop, role), verifier = b64(crypto.getRandomValues(new Uint8Array(32))), challenge = b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    const go = (path: string) => visit(path.replace(BASE, ""), { cookie });
    const next = async (r: Response): Promise<URL> => { const body = r.headers.get("location") ? {} : ((await r.json()) as { url?: string; message?: string }), at = r.headers.get("location") ?? body.url; if (body.message) throw new Error(body.message); if (!at) throw new Error(`The sign-in stopped (${r.status}).`); if (at.includes("error=")) throw new Error(decodeURIComponent(at.replaceAll("+", " "))); return new URL(at, BASE); };
    let at = await next(await go(`/api/auth/oauth2/authorize?${new URLSearchParams({ response_type: "code", client_id: APP, redirect_uri: BACK, scope, state: "s1", code_challenge: challenge, code_challenge_method: "S256", resource: `${BASE}/mcp` })}`));
    for (let i = 0; i < 4 && at.origin === BASE; i++) {
      const page = await go(at.pathname + at.search);
      if (page.status !== 200) throw new Error(`${at.pathname} answered ${page.status}: ${(await page.text()).replace(/<style.*?<\/style>|<[^>]+>/gs, " ").trim()}`);
      const kept = new Set(["sig", "ba_param", ...at.searchParams.getAll("ba_param")]), oauth_query = new URLSearchParams([...at.searchParams].filter(([k]) => kept.has(k))).toString();
      const json = { cookie, headers: { "content-type": "application/json" } };
      at = await next(at.pathname === "/consent" ? await send("/api/auth/oauth2/consent", { accept: true, ...(agreed ? { scope: agreed } : {}), oauth_query }, json) : await send("/api/auth/oauth2/continue", { postLogin: true, oauth_query }, json));
    }
    const code = at.searchParams.get("code");
    if (!code) throw new Error(`No code: ${at.href}`);
    const r = await visit("/api/auth/oauth2/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: BACK, client_id: APP, code_verifier: verifier, resource: `${BASE}/mcp` }) });
    const t = (await r.json()) as { access_token?: string };
    if (!t.access_token) throw new Error(`No token: ${JSON.stringify(t)}`);
    return t.access_token;
  } finally { spy.mockRestore(); }
}
export interface AppOptions { confirm?: boolean | ((message: string) => boolean | Promise<boolean>); tasks?: boolean; old?: boolean; /** It can open a page for its user, and notes which. */ opened?: string[] }
/** An AI app. With `confirm` it can ask its user, and gives that answer. `old` is an app from before 2026. */
export async function connect(accessToken: string, o: AppOptions = {}): Promise<Client> {
  const client = new Client({ name: "test-app", version: "1" }, {
    capabilities: { ...(o.confirm !== undefined || o.opened ? { elicitation: { ...(o.confirm !== undefined ? { form: {} } : {}), ...(o.opened ? { url: {} } : {}) } } : {}), ...(o.tasks ? { extensions: { "io.modelcontextprotocol/tasks": {} } } : {}) } as never,
    versionNegotiation: { mode: o.old ? "legacy" : { pin: "2026-07-28" } },
  });
  if (o.confirm !== undefined || o.opened) client.setRequestHandler("elicitation/create", async (r) => {
    const page = r.params as { mode?: string; url?: string };
    if (page.mode === "url") { o.opened!.push(page.url!); return { action: "accept" }; }
    const yes = typeof o.confirm === "function" ? await o.confirm((r.params as { message: string }).message) : o.confirm;
    return yes ? { action: "accept", content: { confirm: true } } : { action: "decline" };
  });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers: { authorization: `Bearer ${accessToken}` } }, fetch: (url, init) => { const r = new Request(url, init); r.headers.set("host", new URL(BASE).host); return exports.default.fetch(r) as never; } }));
  return client;
}
export const textOf = (r: { content?: unknown }) => ((r.content ?? []) as { text?: string }[]).map((c) => c.text ?? "").join("\n");
/** One raw call, to see exactly what travels. */
export const raw = async (accessToken: string, method: string, params: object, capabilities: object = {}) => {
  const r = await visit("/mcp", { method: "POST", headers: { host: new URL(BASE).host, authorization: `Bearer ${accessToken}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2026-07-28", "mcp-method": method, ...("name" in params ? { "mcp-name": String(params.name) } : "taskId" in params ? { "mcp-name": String(params.taskId) } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "raw", version: "1" }, "io.modelcontextprotocol/clientCapabilities": capabilities } } }) });
  const body = await r.text(), data = r.headers.get("content-type")?.includes("event-stream") ? body.split("\n").filter((l) => l.startsWith("data: ")).at(-1)!.slice(6) : body;
  return { status: r.status, body: JSON.parse(data) as any };
};
