// The review screen: the same component inside an AI app and on our own page behind an approval link.
// React shows every customer's words as text, so nothing in a record can run or change the page.
import { useEffect, useId, useRef, useState } from "react";
import type { ReviewView } from "../tools/review.ts";

export interface Decided { status: string; message: string; url?: string | null }
export interface ReviewActions {
  answer(questionId: string, account: string | null, note: string): Promise<void>;
  decide(requestId: string, decision: "approve" | "reject", reason: string): Promise<Decided>;
  saveDraft?(items: ReviewView["draft"]): Promise<void>;
  open?(url: string): void;
}
const SAID: Record<string, string> = { done: "Approved and recorded.", committed: "Approved and recorded.", rejected: "Rejected. Nothing was recorded.", not_confirmed: "Nothing was done.", confirm_on_page: "Not decided yet. Confirm it on the page that opens." };
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
const money = (amount: string, currency: string) => `${amount.replace(/^-/, "")} ${currency}`;

export function Review({ view, actions, reload }: { view: ReviewView; actions: ReviewActions; reload?: () => Promise<void> }) {
  const [draft, setDraft] = useState(view.draft), [said, setSaid] = useState(""), [busy, setBusy] = useState(false), [settled, setSettled] = useState<Record<string, string>>({});
  const status = useRef<HTMLParagraphElement>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined), heading = useId();
  useEffect(() => { setDraft(view.draft); setSettled({}); }, [view]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const ready = view.questions.filter((q) => draft[q.id]?.account || draft[q.id]?.note.trim());
  const change = (id: string, part: { account?: string | null; note?: string }) => {
    const next = { ...draft, [id]: { account: null, note: "", ...draft[id], ...part } };
    setDraft(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void actions.saveDraft?.(next).catch(() => setSaid("Your draft couldn't be saved. Send your answers before you leave.")), 800);
  };
  /** One thing at a time, with the result read out and the keyboard left on it. */
  const run = async (work: () => Promise<string>) => {
    setBusy(true); setSaid("Working…");
    try { setSaid(await work()); } catch (e) { setSaid((e as Error).message || "That didn't work. Try again."); } finally { setBusy(false); status.current?.focus(); }
  };
  const sendAnswers = () => run(async () => {
    clearTimeout(timer.current);
    const left = { ...draft };
    let sent = 0;
    try {
      for (const q of ready) { const d = draft[q.id]!, name = view.accounts.find((a) => a.code === d.account)?.name; await actions.answer(q.id, d.account, d.note.trim() || `Account ${d.account} ${name ?? ""}`.trim()); delete left[q.id]; sent++; }
    } finally { setDraft(left); await actions.saveDraft?.(left).catch(() => undefined); }
    await reload?.();
    return `${sent} ${sent === 1 ? "answer" : "answers"} sent.`;
  });
  const decide = (id: string, decision: "approve" | "reject", reason: string) => run(async () => {
    const r = await actions.decide(id, decision, reason);
    if (r.url) actions.open?.(r.url); else if (r.status !== "not_confirmed") setSettled((s) => ({ ...s, [id]: SAID[r.status] ?? r.message }));
    return SAID[r.status] ?? r.message;
  });

  return (
    <section aria-labelledby={heading} aria-busy={busy}>
      <h1 id={heading}>{view.company}: {view.period}</h1>
      <p className="soft">{view.closed ? "This month is closed." : `${count(view.questions.length, "open question")}, ${count(view.requests.length, "request")} for a reviewer.`}{view.more ? ` ${view.more} more come after these.` : ""}</p>
      <p role="status" ref={status} tabIndex={-1} className="said">{said}</p>

      {view.questions.length > 0 && <h2>Questions</h2>}
      {view.questions.map((q) => {
        const d = draft[q.id], s = q.suggestion, name = s && view.accounts.find((a) => a.code === s.account)?.name;
        return (
          <fieldset key={q.id} disabled={!view.can_answer || busy}>
            <legend>{q.question}</legend>
            {s && <div className="row"><p className="soft">Suggested: {s.account} {name}. {s.reason}</p>
              <button type="button" className="quiet" aria-pressed={d?.account === s.account} onClick={() => change(q.id, { account: s.account })}>{d?.account === s.account ? "Accepted" : `Accept ${s.account}`}</button></div>}
            <label>Account
              <select value={d?.account ?? ""} onChange={(e) => change(q.id, { account: e.target.value || null })}>
                <option value="">Choose an account</option>
                {view.accounts.map((a) => <option key={a.code} value={a.code}>{a.code} {a.name}</option>)}
              </select></label>
            <label>What was it? <span className="soft">Optional</span>
              <input value={d?.note ?? ""} maxLength={500} onChange={(e) => change(q.id, { note: e.target.value })} /></label>
          </fieldset>
        );
      })}
      {view.questions.length > 0 && (view.can_answer
        ? <button type="button" disabled={busy || !ready.length} onClick={sendAnswers}>{ready.length ? `Send ${ready.length} ${ready.length === 1 ? "answer" : "answers"}` : "Answer a question to send it"}</button>
        : <p>A reviewer or the owner must answer these.</p>)}

      {view.requests.length > 0 && <h2>For a reviewer</h2>}
      {view.requests.map((r) => <Request key={r.id} r={r} accounts={view.accounts} can={view.can_approve} busy={busy} done={settled[r.id]} decide={decide} />)}
      {view.requests.length > 0 && !view.can_approve && <p>You can read these. A reviewer or the owner must approve them.</p>}
      {!view.questions.length && !view.requests.length && <p>Nothing waits for a person.</p>}
    </section>
  );
}

function Request({ r, accounts, can, busy, done, decide }: { r: ReviewView["requests"][number]; accounts: ReviewView["accounts"]; can: boolean; busy: boolean; done: string | undefined; decide(id: string, d: "approve" | "reject", reason: string): void }) {
  const [reason, setReason] = useState(""), id = useId(), name = (code: string) => `${code} ${accounts.find((a) => a.code === code)?.name ?? ""}`.trim();
  return (
    <article aria-labelledby={id}>
      <h3 id={id}>{r.what}{r.who ? `: ${r.who}` : ""}</h3>
      {r.note && <p className="soft">Note, not checked by anyone: {r.note}</p>}
      {r.lines.length > 0 && <table><thead><tr><th scope="col">Account</th><th scope="col" className="num">Debit</th><th scope="col" className="num">Credit</th></tr></thead>
        <tbody>{r.lines.map((l, i) => <tr key={i}><td>{name(l.account)}</td><td className="num">{l.amount.startsWith("-") ? "" : money(l.amount, l.currency)}</td><td className="num">{l.amount.startsWith("-") ? money(l.amount, l.currency) : ""}</td></tr>)}</tbody></table>}
      <p>Why it needs a person: {r.reasons.join(" ")}</p>
      {r.rules.length > 0 && <p className="soft">Rules used: {r.rules.join(", ")}</p>}
      {r.yours && !done && <p>You asked for this, so someone else must approve it.</p>}
      {done ? <p><strong>{done}</strong></p> : can && <>
        <label>If you reject it, say why<input value={reason} maxLength={500} disabled={busy} onChange={(e) => setReason(e.target.value)} /></label>
        <div className="row">{!r.yours && <button type="button" disabled={busy} aria-describedby={id} onClick={() => decide(r.id, "approve", "")}>Approve</button>}
          <button type="button" className="stop" disabled={busy} aria-describedby={id} onClick={() => decide(r.id, "reject", reason)}>{r.yours ? "Take it back" : "Reject"}</button></div></>}
    </article>
  );
}
