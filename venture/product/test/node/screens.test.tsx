// The screens, in a small stand-in browser: what a person sees, clicks and types, and what each click sends.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import type { ReviewView } from "../../src/tools/review.ts";
import { DASHBOARD_BUDGET, dashboardText, dashboardView, type DashboardView } from "../../src/tools/dashboard.ts";
import { REVIEW_BUDGET, reviewText, reviewView } from "../../src/tools/review.ts";
import { Dashboard } from "../../src/screens/dashboard.tsx";
import { Review, type ReviewActions } from "../../src/screens/review.tsx";
import { actionsFor } from "../../src/screens/app.tsx";
import type { Core } from "../../src/core/app.ts";
import { answerRequest } from "../../src/core/approvals.ts";
import { systemTenant } from "../../src/core/tenant.ts";
import { testCore } from "../support/core.ts";
import { expense, makeShop, type Shop } from "../support/seed.ts";

/** Posts an entry, with a reviewer's approval when the rules ask for one. */
async function posted(core: Core, shop: Shop, entry: object, key: string) {
  const r = await core.door.command(await systemTenant(core.db, shop.id, "monthly-close"), "post_entry", entry, key);
  if (r.status === "needs_approval") expect((await answerRequest(core, await shop.as("owner"), r.proposalId, "approve")).status).toBe("committed");
}
const month = "2026-03", attack = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>';
// React looks for a browser when it loads, so the stand-in has to be there first.
const win = await vi.hoisted(async () => {
  const { Window } = await import("happy-dom"), win = new Window();
  Object.assign(globalThis, { window: win, document: win.document, HTMLElement: win.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });
  return win;
});
let root: Root, box: HTMLElement;
beforeEach(() => {
  box = win.document.createElement("div") as never; win.document.body.appendChild(box as never); root = createRoot(box);
});
afterEach(async () => { await act(async () => root.unmount()); box.remove(); vi.useRealTimers(); });
const show = (el: React.ReactNode) => act(async () => root.render(el));
const button = (name: string | RegExp) => [...box.querySelectorAll("button")].find((b) => (typeof name === "string" ? b.textContent === name : name.test(b.textContent!)))!;
const click = (b: HTMLElement) => act(async () => { b.focus(); b.click(); });
const type = (el: HTMLSelectElement | HTMLInputElement, value: string) => act(async () => { const proto = Object.getPrototypeOf(el); Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value); el.dispatchEvent(new (win as any).Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); });

const q1 = "11111111-1111-4111-8111-111111111111", r1 = "22222222-2222-4222-8222-222222222222";
const view = (over: Partial<ReviewView> = {}): ReviewView => ({
  view: "review", company: "Shop", period: month, role: "reviewer", can_answer: true, can_approve: true, closed: false, accounts: [{ code: "1000", name: "Bank" }, { code: "6100", name: "Supplies" }],
  questions: [{ id: q1, question: `What was 42.50 USD to "${attack}"?`, line: null, suggestion: { account: "6100", reason: "The same name went here before." } }],
  requests: [{ id: r1, what: "Record an entry dated 2026-03-10", who: attack, note: attack, lines: [{ account: "6100", amount: "900.00", currency: "USD" }, { account: "1000", amount: "-900.00", currency: "USD" }], reasons: ["It is over 500.00 USD."], rules: [], yours: false }], more: 0, draft: {}, ...over,
});
const actions = (over: Partial<ReviewActions> = {}): ReviewActions => ({ answer: vi.fn(async () => undefined), decide: vi.fn(async () => ({ status: "done", message: "" })), saveDraft: vi.fn(async () => undefined), open: vi.fn(), ...over });

describe("the review screen", () => {
  it("shows a customer's words as text, never as a page", async () => {
    await show(<Review view={view()} actions={actions()} />);
    expect(box.textContent).toContain(attack);
    expect(box.querySelectorAll("img, script")).toHaveLength(0);
    expect((win as any).hacked).toBeUndefined();
  });
  it("accepting a suggestion fills the answer, keeps a draft, and sending calls the server once for each", async () => {
    vi.useFakeTimers();
    const a = actions(), reload = vi.fn(async () => undefined);
    await show(<Review view={view()} actions={a} reload={reload} />);
    expect(button(/Answer a question/).disabled).toBe(true);
    await click(button("Accept 6100"));
    await act(async () => vi.advanceTimersByTime(900));
    expect(a.saveDraft).toHaveBeenLastCalledWith({ [q1]: { account: "6100", note: "" } });
    await click(button("Send 1 answer"));
    expect(a.answer).toHaveBeenCalledExactlyOnceWith(q1, "6100", "Account 6100 Supplies");
    expect(reload).toHaveBeenCalledOnce();
    expect(box.querySelector("[role=status]")!.textContent).toBe("1 answer sent.");
    expect(document.activeElement).toBe(box.querySelector("[role=status]")); // the result is read out, and the keyboard isn't lost
  });
  it("correcting a suggestion sends what the person chose", async () => {
    const a = actions();
    await show(<Review view={view()} actions={a} />);
    await type(box.querySelector("select")!, "1000");
    await type(box.querySelector<HTMLInputElement>("fieldset input")!, "A refund");
    await click(button("Send 1 answer"));
    expect(a.answer).toHaveBeenCalledWith(q1, "1000", "A refund");
  });
  it("approving asks the server, and a link it sends back is opened and not counted as approved", async () => {
    const a = actions({ decide: vi.fn(async () => ({ status: "confirm_on_page", message: "", url: "https://ledger.test/approve/x" })) });
    await show(<Review view={view()} actions={a} />);
    await click(button("Approve"));
    expect(a.decide).toHaveBeenCalledWith(r1, "approve", "");
    expect(a.open).toHaveBeenCalledWith("https://ledger.test/approve/x");
    expect(box.textContent).toContain("Not decided yet");
    expect(button("Approve")).toBeDefined();
    await show(<Review view={view()} actions={actions()} />);
    await click(button("Approve"));
    expect(box.textContent).toContain("Approved and recorded.");
    expect(button("Approve")).toBeUndefined();
  });
  it("a failed send says so and keeps the answer", async () => {
    await show(<Review view={view({ draft: { [q1]: { account: "6100", note: "Paper" } } })} actions={actions({ answer: async () => { throw new Error("The stop switch is on."); } })} />);
    await click(button("Send 1 answer"));
    expect(box.querySelector("[role=status]")!.textContent).toBe("The stop switch is on.");
    expect(box.querySelector("select")!.value).toBe("6100");
  });
  it("a viewer can read, and has nothing to press", async () => {
    await show(<Review view={view({ can_answer: false, can_approve: false, role: "viewer" })} actions={actions()} />);
    expect(box.querySelector("fieldset")!.disabled).toBe(true);
    expect([button("Approve"), button(/^Send/)]).toEqual([undefined, undefined]);
  });
  it("every control has a name, every table has headings, and the keyboard reaches them in reading order", async () => {
    await show(<Review view={view()} actions={actions()} />);
    for (const el of box.querySelectorAll("input, select")) expect(el.closest("label")?.textContent, el.outerHTML).toBeTruthy();
    for (const b of box.querySelectorAll("button")) expect(b.textContent!.trim()).not.toBe("");
    for (const t of box.querySelectorAll("table")) expect(t.querySelectorAll("th[scope]").length).toBeGreaterThan(0);
    expect(box.querySelectorAll("[tabindex]:not([tabindex='-1'])")).toHaveLength(0);
  });
  it("the styles keep a visible focus, big enough targets, a phone layout and no outside files", () => {
    const css = readFileSync(new URL("../../src/screens/screens.css", import.meta.url), "utf8");
    expect(css).toMatch(/:focus-visible\{outline:3px/);
    expect(css.match(/min-height:44px/g)!.length).toBeGreaterThanOrEqual(2);
    expect(css).toContain("max-width:420px");
    expect(css).not.toMatch(/url\(|@import/);
  });
  it("inside an AI app, each click is a tool call with no company or person in it", async () => {
    const callServerTool = vi.fn(async (p: { name: string }) => ({ content: [], structuredContent: p.name === "answer_request" ? { status: "done", message: "", url: null } : { saved: true } })), app = { callServerTool, openLink: vi.fn(), updateModelContext: vi.fn(async () => ({})) };
    const a = actionsFor(app as never, month);
    await a.answer(q1, "6100", "Paper"); await a.decide(r1, "reject", "No"); await a.saveDraft!({});
    expect(callServerTool.mock.calls.map(([c]) => c)).toEqual([
      { name: "answer_question", arguments: { question_id: q1, account: "6100", answer: "Paper" } }, { name: "answer_request", arguments: { request_id: r1, decision: "reject", reason: "No" } }, { name: "save_review_draft", arguments: { period: month, items: {} } }]);
    callServerTool.mockResolvedValueOnce({ isError: true, content: [{ type: "text", text: "A viewer can't answer." }] } as never);
    await expect(a.answer(q1, null, "x")).rejects.toThrow("A viewer can't answer.");
  });
});

describe("the review data", () => {
  const seeded = async (shop: Shop, lines: number) => {
    const t = testCore(), owner = await shop.as("owner");
    await t.core.door.command(owner, "import_bank_lines", { lines: Array.from({ length: lines }, (_, i) => ({ sourceId: `l${i}`, date: "2026-03-10", description: `Nobody ${i} ${"x".repeat(120)}`, amount: `-${i + 1}.00`, currency: "USD" })) }, `import-${shop.id}`);
    const { closePass } = await import("../../src/workflows/close-steps.ts");
    await closePass(t.core, shop.id, month, "c1");
    return t;
  };
  it("has a full answer in words, with the same IDs and the same actions", async () => {
    const shop = await makeShop("Words"), { core } = await seeded(shop, 2);
    await core.door.command(await shop.as("owner", "bookkeeper"), "post_entry", expense("900.00"), "review-00001");
    const v = await reviewView(core, await shop.as("reviewer"), month), text = reviewText(v);
    expect([v.questions.length, v.requests.length, v.can_approve]).toEqual([2, 1, true]);
    for (const x of [...v.questions, ...v.requests]) expect(text).toContain(x.id);
    expect(text).toContain("answer_question");
    expect((await reviewView(core, await shop.as("viewer"), month)).can_approve).toBe(false);
  });
  it("stays inside its budget with far too much to show, and says how much is left", async () => {
    const shop = await makeShop(), { core } = await seeded(shop, 60), v = await reviewView(core, await shop.as("reviewer"), month);
    expect(new TextEncoder().encode(JSON.stringify(v)).length).toBeLessThanOrEqual(REVIEW_BUDGET);
    expect(v.questions.length + v.more).toBe(60);
  });
  it("suggests the account the same name went to before, and says to check it", async () => {
    const shop = await makeShop(), { core, use } = testCore(), owner = await shop.as("owner");
    await posted(core, shop, expense("5.00", { counterparty: "Nobody Known", date: "2026-02-10" }), "past-00001");
    await core.door.command(owner, "import_bank_lines", { lines: [{ sourceId: "z", date: "2026-03-10", description: "Nobody Known", amount: "-9.00", currency: "USD" }] }, "import-again");
    const { closePass } = await import("../../src/workflows/close-steps.ts");
    await closePass(core, shop.id, month, "c1");
    const { data } = await use(await shop.as("reviewer"), "review_month", { period: month });
    expect((data as any).questions[0].suggestion).toEqual({ account: "6100", reason: expect.stringContaining("2026-02-10") });
  });
  it("a draft belongs to one person in one company", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), { core } = await seeded(a, 1), { saveDraft } = await import("../../src/tools/review.ts");
    const id = (await reviewView(core, await a.as("reviewer"), month)).questions[0]!.id, items = { [id]: { account: "6100", note: "half done" } };
    await saveDraft(core, await a.as("reviewer"), { period: month, items });
    expect((await reviewView(core, await a.as("reviewer"), month)).draft).toEqual(items);
    expect((await reviewView(core, await a.as("owner"), month)).draft).toEqual({});
    expect((await reviewView(core, await b.as("reviewer"), month)).draft).toEqual({});
    await expect(saveDraft(core, await a.as("viewer"), { period: month, items })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("the dashboard", () => {
  const all = [{ part: "figure", query: "spending" }, { part: "comparison", query: "spending_by_supplier" }, { part: "trend", query: "profit" }, { part: "status_board", query: "close" }, { part: "action_list", query: "waiting_requests" }];
  const books = async (name: string) => {
    const shop = await makeShop(name), t = testCore();
    let n = 0;
    for (const [amount, over] of [["40.00", {}], ["60.00", { counterparty: `${name}-SUPPLIER ${attack}` }], ["25.00", { date: "2026-02-03" }]] as const) await posted(t.core, shop, expense(amount, over), `dash-${shop.id}-${++n}`);
    await t.core.door.command(await shop.as("owner", "bookkeeper"), "post_entry", expense("900.00", { counterparty: "Big Item" }), `dash-${shop.id}-big`);
    return { shop, ...t };
  };
  it("refuses a part or a query that isn't on the list, and a figure the model makes up", async () => {
    const { shop, use } = await books("Dash"), t = await shop.as("viewer");
    for (const parts of [[{ part: "pie", query: "spending" }], [{ part: "figure", query: "SELECT * FROM entries" }], [{ part: "comparison", query: "spending" }], []]) await expect(use(t, "show_dashboard", { period: month, parts })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    const { data } = await use(t, "show_dashboard", { period: month, parts: [{ part: "figure", query: "spending", rows: [{ label: "x", amount: "999999.00", currency: "USD" }] }] });
    expect(JSON.stringify(data)).not.toContain("999999");
  });
  it("shows this company's figures only, computed from the books, and the same in words", async () => {
    const a = await books("ALPHA"), b = await books("BETA"), v = await dashboardView(a.core, await a.shop.as("viewer"), { period: month, parts: all as never }), text = dashboardText(v);
    expect(v.parts[0]).toMatchObject({ part: "figure", rows: [{ amount: "100.00", currency: "USD" }], before: [{ amount: "25.00", currency: "USD" }], source_count: 2 });
    expect((v.parts[2] as any).rows.map((r: any) => r.amount)).toEqual(["0.00", "0.00", "0.00", "0.00", "-25.00", "-100.00"]);
    expect(JSON.stringify(v)).not.toContain("BETA");
    expect(JSON.stringify(await dashboardView(b.core, await b.shop.as("viewer"), { period: month, parts: all as never }))).not.toContain("ALPHA");
    for (const want of ["100.00 USD", "25.00 USD", "Big Item", "not closed"]) expect(text).toContain(want);
    expect(new TextEncoder().encode(JSON.stringify(v)).length).toBeLessThanOrEqual(DASHBOARD_BUDGET);
  });
  it("draws every part with its exact figures, names and headings, and runs nothing a record says", async () => {
    const { core, shop } = await books("DRAW"), v = await dashboardView(core, await shop.as("reviewer"), { period: month, parts: all as never }), review = vi.fn();
    await show(<Dashboard view={v as DashboardView} review={review} />);
    expect(box.querySelectorAll("img, script")).toHaveLength(0);
    for (const t of box.querySelectorAll("table")) { expect(t.querySelector("caption")!.textContent).toContain("USD"); expect(t.querySelectorAll("th[scope]").length).toBeGreaterThan(0); }
    for (const a of box.querySelectorAll("article")) expect(box.querySelector(`[id="${a.getAttribute("aria-labelledby")}"]`)!.textContent).toBeTruthy();
    expect(box.textContent).toContain("-100.00");
    await click(button("Open the review"));
    expect(review).toHaveBeenCalledOnce();
  });
  it("payroll stays out of anyone's dashboard but the owner's, and it says so", async () => {
    const { core, shop } = await books("PAY");
    await posted(core, shop, expense("70.00", { counterparty: "Staff", lines: [{ account: "6900", amount: "70.00", currency: "USD" }, { account: "1000", amount: "-70.00", currency: "USD" }] }), "pay-00001");
    const parts = [{ part: "comparison", query: "spending_by_account" }] as never;
    const seen = JSON.stringify(await dashboardView(core, await shop.as("reviewer"), { period: month, parts }));
    expect(seen).not.toContain("Payroll");
    expect(seen).toContain("owner");
  });
});
