// Calls the Worker's operator routes from your own terminal. Keys stay in your environment, never in a chat or a file:
//   LEDGER_URL   the Worker's address          OPS_KEY   the operator key          OPERATOR   who you are, such as founder
export async function callOps(path: string, body?: object): Promise<Record<string, unknown>> {
  const { LEDGER_URL, OPS_KEY, OPERATOR } = process.env;
  if (!LEDGER_URL || !OPS_KEY || !OPERATOR) throw new Error("Set LEDGER_URL, OPS_KEY and OPERATOR in this terminal first.");
  const r = await fetch(new URL(`/ops/${path}`, LEDGER_URL), { method: body ? "POST" : "GET", headers: { authorization: `Bearer ${OPS_KEY}`, "x-operator": OPERATOR, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const answer = (await r.json()) as Record<string, any>;
  if (!r.ok) throw new Error(`${r.status}: ${answer.error?.message ?? "refused"}`);
  return answer;
}
export function option(name: string): string {
  const i = process.argv.indexOf(`--${name}`), value = i > 0 ? process.argv[i + 1] : undefined;
  if (!value) throw new Error(`Add --${name}.`);
  return value;
}
