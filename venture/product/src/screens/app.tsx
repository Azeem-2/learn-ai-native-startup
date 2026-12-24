// The screen inside an AI app. It uses only the standard MCP Apps messages. It shows what a tool returned,
// and everything a person does here is another tool call, checked on our server as that person.
import { useApp, useHostStyles, type App } from "@modelcontextprotocol/ext-apps/react";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { DashboardView } from "../tools/dashboard.ts";
import type { ReviewView } from "../tools/review.ts";
import { Dashboard } from "./dashboard.tsx";
import { Review, type Decided, type ReviewActions } from "./review.tsx";

export type View = ReviewView | DashboardView;
type Result = { isError?: boolean; structuredContent?: unknown; content?: unknown[] };
const words = (r: Result) => ((r.content ?? []) as { text?: string }[]).map((c) => c.text).filter(Boolean).join(" ");

export async function call<T>(app: Pick<App, "callServerTool">, name: string, args: Record<string, unknown>): Promise<T> {
  const r = (await app.callServerTool({ name, arguments: args })) as Result;
  if (r.isError || !r.structuredContent) throw new Error(words(r) || "That didn't work. Try again.");
  return r.structuredContent as T;
}
export const actionsFor = (app: Pick<App, "callServerTool" | "openLink" | "updateModelContext">, period: string): ReviewActions => ({
  answer: async (question_id, account, answer) => void (await call(app, "answer_question", { question_id, account, answer })),
  decide: async (request_id, decision, reason) => {
    const r = await call<Decided>(app, "answer_request", { request_id, decision, reason });
    await app.updateModelContext({ content: [{ type: "text", text: `On the review screen for ${period}, the person chose to ${decision} request ${request_id}. Result: ${r.status}.` }] }).catch(() => undefined);
    return r;
  },
  saveDraft: async (items) => void (await call(app, "save_review_draft", { period, items })),
  open: (url) => void app.openLink({ url }),
});
export function Screen() {
  const [view, setView] = useState<View | null>(null), [problem, setProblem] = useState("");
  const { app, error } = useApp({ appInfo: { name: "ledger-desk-screens", version: "0.1.0" }, capabilities: {}, onAppCreated: (a) => {
    a.ontoolresult = (r) => { const v = r.structuredContent as View | undefined; if (v?.view) { setView(v); setProblem(""); } else setProblem(words(r as Result) || "There is nothing to show."); };
  } });
  useHostStyles(app, app?.getHostContext());
  useEffect(() => { if (view) document.title = `${view.company}: ${view.period}`; }, [view]);
  if (error) return <section><p>This screen couldn't connect. Ask for the same thing in words.</p></section>;
  if (problem) return <section><p role="status">{problem}</p></section>;
  if (!app || !view) return <section><p role="status">Loading…</p></section>;
  const open = async () => { try { setView(await call<ReviewView>(app, "review_month", { period: view.period })); } catch (e) { setProblem((e as Error).message); } };
  return view.view === "review" ? <Review view={view} actions={actionsFor(app, view.period)} reload={open} /> : <Dashboard view={view} review={() => void open()} />;
}
const root = typeof document === "undefined" ? null : document.getElementById("root");
if (root) createRoot(root).render(<StrictMode><Screen /></StrictMode>);
