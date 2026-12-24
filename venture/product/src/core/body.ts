// Reads what someone sent us, and stops at the limit. A header can say anything, so it isn't trusted.
import { AppError } from "./errors.ts";

export async function readUpTo(from: Request | Response, most: number): Promise<Uint8Array> {
  const parts: Uint8Array[] = [], reader = from.body?.getReader();
  let size = 0;
  for (; reader; ) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) { await reader.cancel().catch(() => undefined); throw new AppError("INVALID_INPUT", "That is too big."); }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}
export const textUpTo = async (from: Request | Response, most: number) => new TextDecoder().decode(await readUpTo(from, most));
