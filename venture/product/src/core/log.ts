// What an error may say in our logs. Some carry what a person typed ("invalid input syntax: ..."), so anything in quotes
// that isn't the name of a table, column or rule goes, and so does anything with the shape of personal data.
import { formats } from "../privacy/detect.ts";

const QUOTED = /(\b(?:relation|column|constraint|function|table|type|role|index|key) )?("[^"]*"|(?<!\w)'[^']*'|“[^”]*”)/g;
export function safeError(error: unknown): string {
  const said = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, " ").replace(QUOTED, (all, named) => (named ? all : "[…]")).replace(/\(([^()]*)\)=\(.*\)/g, "($1)=[…]");
  let out = "", at = 0;
  for (const s of formats(said)) { out += `${said.slice(at, s.start)}[${s.label}]`; at = s.end; }
  return (out + said.slice(at)).replace(/\d{5,}/g, "[number]").slice(0, 300);
}
