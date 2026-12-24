// The public API. One table says every address, and each one runs a tool the worker and the MCP server also use.
// openapi.json is made from this table and the tools' own schemas, so it can't drift from the code.
import { z } from "zod";
import type { Core } from "../core/app.ts";
import { answerRequest } from "../core/approvals.ts";
import { AppError, HTTP_STATUS } from "../core/errors.ts";
import type { Tenant } from "../core/tenant.ts";
import { runTool, toolByName, type ToolName } from "../tools/index.ts";

export const PER_MINUTE = 120; // for each key
const Decision = z.object({ decision: z.enum(["approve", "reject"]), reason: z.string().max(500).default("") });
export interface Route { method: "GET" | "POST"; path: string; tool?: ToolName; keyed?: boolean; peopleOnly?: boolean; summary?: string }
export const ROUTES: readonly Route[] = [
  { method: "GET", path: "/accounts", tool: "list_accounts" },
  { method: "GET", path: "/transactions", tool: "list_transactions" },
  { method: "GET", path: "/books", tool: "ask_books" },
  { method: "GET", path: "/books/compare", tool: "compare_months" },
  { method: "GET", path: "/questions", tool: "list_questions" },
  { method: "GET", path: "/closes/{period}", tool: "close_status" },
  { method: "GET", path: "/requests", tool: "list_requests" },
  { method: "GET", path: "/requests/{request_id}", summary: "Get one request" },
  { method: "GET", path: "/rules/search", tool: "search_rules" },
  { method: "GET", path: "/documents/search", tool: "search_documents" },
  { method: "POST", path: "/entries", tool: "post_entries", keyed: true },
  { method: "POST", path: "/expenses", tool: "record_expense", keyed: true },
  { method: "POST", path: "/closes", tool: "start_close" },
  { method: "POST", path: "/questions/{question_id}/answer", tool: "answer_question" },
  { method: "POST", path: "/requests/{request_id}/answer", peopleOnly: true, summary: "Approve or reject a request. A signed-in person only, never a key" },
];
function match(method: string, path: string): { route: Route; params: Record<string, string> } | null {
  const parts = path.split("/").slice(1);
  for (const route of ROUTES) {
    const want = route.path.split("/").slice(1), params: Record<string, string> = {};
    if (route.method === method && want.length === parts.length && want.every((w, i) => { const name = /^\{(\w+)\}$/.exec(w)?.[1]; if (name) params[name] = decodeURIComponent(parts[i]!); return name || w === parts[i]; })) return { route, params };
  }
  return null;
}
export async function serveApi(core: Core, t: Tenant, isKey: boolean, request: Request, url: URL, readJson: () => Promise<Record<string, unknown>>): Promise<Response> {
  const json = (body: unknown) => Response.json(body, { headers: { "cache-control": "no-store" } });
  const found = match(request.method, url.pathname.slice("/api/v1".length));
  if (!found) throw new AppError("NOT_FOUND", "There is no such address.");
  const { route, params } = found, key = request.headers.get("idempotency-key") ?? "";
  if (route.keyed && !/^[\w:.-]{8,200}$/.test(key)) throw new AppError("INVALID_INPUT", "Send an Idempotency-Key header of 8 to 200 characters. Use the same one when you retry.");
  if (route.peopleOnly) {
    if (isKey) throw new AppError("FORBIDDEN", "A program can't approve. A reviewer must sign in and answer.");
    const d = Decision.safeParse(await readJson());
    if (!d.success) throw new AppError("INVALID_INPUT", "decision must be approve or reject.");
    return json(await answerRequest(core, t, params.request_id!, d.data.decision, d.data.reason));
  }
  if (!route.tool) return json(await core.door.status(t, params.request_id!));
  const input = { ...(request.method === "POST" ? await readJson() : Object.fromEntries(url.searchParams)), ...params };
  return json((await runTool(route.tool, input, { core, t, key })).data);
}

/** The whole API as an OpenAPI 3.1 document. */
export function openApi(server: string) {
  const schema = (s: z.ZodType, io: "input" | "output") => { const { $schema: _, ...rest } = z.toJSONSchema(s, { io, unrepresentable: "any" }) as Record<string, any>; return rest; };
  const error = { type: "object", properties: { error: { type: "object", properties: { code: { type: "string", enum: Object.keys(HTTP_STATUS) }, message: { type: "string" } }, required: ["code", "message"] } }, required: ["error"] };
  const paths: Record<string, Record<string, unknown>> = {};
  for (const r of ROUTES) {
    const def = r.tool ? toolByName.get(r.tool)! : null, inPath = [...r.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
    const input = def ? schema(def.input, "input") : r.peopleOnly ? schema(Decision, "input") : { properties: {} };
    const rest = Object.fromEntries(Object.entries(input.properties ?? {}).filter(([k]) => !inPath.includes(k))), required = ((input.required ?? []) as string[]).filter((k) => !inPath.includes(k));
    (paths[r.path] ??= {})[r.method.toLowerCase()] = {
      operationId: def?.name ?? (r.peopleOnly ? "answer_request" : "get_request"), summary: def?.title ?? r.summary, ...(def ? { description: def.description } : {}),
      parameters: [
        ...inPath.map((name) => ({ name, in: "path", required: true, schema: input.properties?.[name] ?? { type: "string" } })),
        ...(r.method === "GET" ? Object.entries(rest).map(([name, s]) => ({ name, in: "query", required: required.includes(name), schema: s })) : []),
        ...(r.keyed ? [{ name: "Idempotency-Key", in: "header", required: true, schema: { type: "string", minLength: 8, maxLength: 200 }, description: "The same key always gives the same result. Use a new one for new work." }] : []),
      ],
      ...(r.method === "POST" ? { requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: rest, required } } } } } : {}),
      responses: { 200: { description: "Done, or the state it is in.", content: { "application/json": { schema: def ? schema(def.output, "output") : { type: "object" } } } }, default: { description: "It was refused. The message says what to do.", content: { "application/json": { schema: error } } } },
      security: r.peopleOnly ? [] : [{ key: [] }],
    };
  }
  return {
    openapi: "3.1.0", info: { title: "Ledger Desk API", version: "1", description: "The same tools and rules as the AI Worker and the connector. A key belongs to one company and has one role. It can never approve." },
    servers: [{ url: `${server}/api/v1` }], paths, components: { securitySchemes: { key: { type: "http", scheme: "bearer", description: "An API key an owner made on the settings page." } } },
  };
}
