// The same review on our own page, behind a signed approval link. The page's data is in the page.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { ReviewView } from "../tools/review.ts";
import { Review, type Decided } from "./review.tsx";

const { view, link } = JSON.parse(document.getElementById("data")!.textContent!) as { view: ReviewView; link: string };
let seconds = 0; // how long this page was really in front of someone
setInterval(() => { if (!document.hidden) seconds++; }, 1000);
declare const askCode: (action: string, what: string) => Promise<boolean>; // put on the page by site.ts
const decide = async (id: string, decision: "approve" | "reject", reason: string): Promise<Decided> => {
  const r = await fetch(`/approve/${link}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decision, reason, seconds }) });
  const d = (await r.json().catch(() => ({}))) as Decided & { for?: string; what?: string };
  if (!r.ok && d.for) { if (await askCode(d.for, d.what ?? "do this")) return decide(id, decision, reason); throw new Error("Nothing was done."); }
  if (!r.ok) throw new Error(d.message || "That didn't work. Try again.");
  return d;
};
createRoot(document.getElementById("root")!).render(<StrictMode><Review view={view} actions={{ decide, answer: async () => undefined }} /></StrictMode>);
