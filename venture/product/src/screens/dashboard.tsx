// The approved parts. Each shows its exact figures as text, so nothing depends on reading a bar or a colour.
import { useId } from "react";
import type { DashboardView } from "../tools/dashboard.ts";

type Part = DashboardView["parts"][number];
type Rows = Extract<Part, { part: "trend" | "comparison" }>["rows"];

export function Dashboard({ view, review }: { view: DashboardView; review?: () => void }) {
  return (
    <section>
      <h1>{view.company}: {view.period}</h1>
      <p className="soft">{view.closed ? "This month is closed." : "This month isn't closed, so figures can still change."} As of {new Date(view.as_of).toLocaleString()}.</p>
      {view.parts.map((p, i) => <PartView key={i} p={p} {...(review ? { review } : {})} />)}
    </section>
  );
}
function PartView({ p, review }: { p: Part; review?: () => void }) {
  const id = useId();
  return (
    <article aria-labelledby={id}>
      <h2 id={id}>{p.title}</h2>
      {p.part === "figure" && <>{p.rows.map((r) => <p key={r.currency} className="figure">{r.amount} <span>{r.currency}</span></p>)}
        {!p.rows.length && <p>Nothing in the books.</p>}
        <p className="soft">The month before: {p.before.map((r) => `${r.amount} ${r.currency}`).join(", ") || "nothing in the books"}.</p></>}
      {(p.part === "comparison" || p.part === "trend") && (p.rows.length ? <Bars rows={p.rows} title={p.title} /> : <p>Nothing in the books.</p>)}
      {p.part === "status_board" && <><p>{p.message}</p><dl>{p.items.map((i) => <div key={i.label}><dt>{i.label}</dt><dd><span aria-hidden="true">{i.state === "done" ? "✓ " : "• "}</span>{i.value}</dd></div>)}</dl></>}
      {p.part === "action_list" && <>{p.items.length ? <ul>{p.items.map((i) => <li key={i.id}>{i.text}</li>)}</ul> : <p>Nothing waits for a person.</p>}
        {p.more > 0 && <p className="soft">{p.more} more.</p>}
        {review && p.items.length > 0 && <button type="button" onClick={review}>Open the review</button>}</>}
      {"source_count" in p && <p className="soft">From {p.source_count} {p.source_count === 1 ? "entry" : "entries"} in the books. {p.hidden.join(" ")}</p>}
    </article>
  );
}
/** One measure, one colour, one scale for each currency. A table first, with a bar beside each exact amount. */
function Bars({ rows, title }: { rows: Rows; title: string }) {
  return <>{[...new Set(rows.map((r) => r.currency))].map((currency) => {
    const mine = rows.filter((r) => r.currency === currency), n = (r: Rows[number]) => Number(r.amount);
    const low = Math.min(0, ...mine.map(n)), high = Math.max(0, ...mine.map(n)), span = high - low || 1;
    return (
      <table key={currency} className="bars">
        <caption>{title}, {currency}</caption>
        <thead className="hidden"><tr><th scope="col">Name</th><th scope="col">Bar</th><th scope="col">Amount</th></tr></thead>
        <tbody>{mine.map((r) => <tr key={r.label}><th scope="row">{r.label}</th>
          <td aria-hidden="true"><div className="track"><i style={{ left: `${((Math.min(0, n(r)) - low) / span) * 100}%`, width: `${(Math.abs(n(r)) / span) * 100}%` }} className={n(r) < 0 ? "down" : ""} />{low < 0 && <b style={{ left: `${(-low / span) * 100}%` }} />}</div></td>
          <td className="num">{r.amount}</td></tr>)}</tbody>
      </table>
    );
  })}</>;
}
