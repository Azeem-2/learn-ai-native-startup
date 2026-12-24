// The one way in for a file someone sends: a receipt from the browser or from WhatsApp. First the file itself is
// read: is it whole, is it what it looks like, and does it carry anything but pages or a picture. Then a virus
// scanner sees it. Until both say yes it stays in quarantine, where no screen, tool or export can reach it. With no
// answer from the scanner, nothing is accepted.
import { safeError } from "../core/log.ts";
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { sha256 } from "../core/hash.ts";
import { textUpTo } from "../core/body.ts";
import { audit } from "../ops/keep.ts";

export const MAX_FILE = 5_000_000, QUARANTINE_DAYS = 1;
const MAX_SIDE = 20_000, MAX_UNPACKED = 20_000_000;
export type FileType = "image/jpeg" | "image/png" | "application/pdf";
/** Throws when it can't say. */
export type Scan = (body: Uint8Array) => Promise<"clean" | "infected">;

/** The file's own first bytes say what it is. The name and the type the sender gave are ignored. */
export function typeOf(b: Uint8Array): FileType | null {
  const starts = (...x: number[]) => x.every((v, i) => b[i] === v);
  return starts(0xff, 0xd8, 0xff) ? "image/jpeg" : starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) ? "image/png" : starts(0x25, 0x50, 0x44, 0x46, 0x2d) ? "application/pdf" : null;
}
const NOT_WHOLE = "This file is damaged or isn't complete. Please send it again.", TOO_LARGE = "This picture is too large to open. Please take a smaller one.";
const sides = (w: number, h: number) => (w && h ? (w > MAX_SIDE || h > MAX_SIDE ? TOO_LARGE : null) : NOT_WHOLE);

function jpeg(b: Uint8Array): string | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let seen: string | null | undefined;
  for (let at = 2; at + 4 <= b.length; ) {
    if (b[at] !== 0xff) return NOT_WHOLE;
    const kind = b[at + 1]!;
    if (kind === 0xff) { at++; continue; }
    if (kind === 0xda) return seen === undefined ? NOT_WHOLE : seen; // the picture itself starts here
    const size = v.getUint16(at + 2);
    if (size < 2 || at + 2 + size > b.length) return NOT_WHOLE;
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) { if (size < 8) return NOT_WHOLE; seen = sides(v.getUint16(at + 7), v.getUint16(at + 5)); }
    at += 2 + size;
  }
  return NOT_WHOLE;
}
function png(b: Uint8Array): string | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), name = (at: number) => String.fromCharCode(...b.subarray(at, at + 4));
  if (b.length < 33 || v.getUint32(8) !== 13 || name(12) !== "IHDR") return NOT_WHOLE;
  const wrong = sides(v.getUint32(16), v.getUint32(20));
  if (wrong) return wrong;
  for (let at = 8, pixels = false; at + 12 <= b.length; ) {
    const size = v.getUint32(at), kind = name(at + 4);
    if (at + 12 + size > b.length) return NOT_WHOLE;
    if (kind === "IDAT") pixels = true;
    at += 12 + size;
    if (kind === "IEND") return pixels && at === b.length ? null : NOT_WHOLE; // nothing may be hidden behind the picture
  }
  return NOT_WHOLE;
}
const latin = new TextDecoder("latin1");
/** Names in a PDF that make it do things, or carry another file. */
const ACTIVE = /\/(JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|XFA|SubmitForm|ImportData)(?![A-Za-z0-9])/;
async function pdf(b: Uint8Array): Promise<string | null> {
  const plain = (s: string) => s.replace(/#([0-9a-fA-F]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16))); // /J#53 is /JS
  const text = latin.decode(b);
  if (!/%%EOF\s*$/.test(text.slice(-1200).replace(/\0+$/, "")) && !text.slice(-1200).includes("%%EOF")) return NOT_WHOLE;
  if (/\/Encrypt(?![A-Za-z0-9])/.test(plain(text))) return "This PDF is locked with a password, so we can't check it. Please send an open copy, or a photo.";
  const active = "This PDF carries more than pages, such as a script or another file. Please print it to a new PDF, or send a photo.";
  if (ACTIVE.test(plain(text))) return active;
  // Its objects can also be packed together. They are unpacked here, up to a limit, and looked at too.
  let room = MAX_UNPACKED;
  for (const m of text.matchAll(/\/ObjStm(?![A-Za-z0-9])/g)) {
    const start = /stream\r?\n/g; start.lastIndex = m.index;
    const s = start.exec(text);
    if (!s || s.index - m.index > 2000) return NOT_WHOLE;
    const from = s.index + s[0].length, end = text.indexOf("endstream", from), head = plain(text.slice(text.lastIndexOf("obj", m.index), s.index));
    if (end < 0) return NOT_WHOLE;
    if (!/\/Filter\s*\[?\s*\/FlateDecode\s*\]?/.test(head)) { if (/\/Filter/.test(head)) return "We can't read this kind of PDF. Please print it to a new PDF, or send a photo."; continue; } // not packed, so it was read above
    let inside: string;
    try { inside = latin.decode(await unpack(b.subarray(from, end), room)); } catch { return NOT_WHOLE; }
    room -= inside.length;
    if (ACTIVE.test(plain(inside))) return active;
  }
  return null;
}
async function unpack(packed: Uint8Array, most: number): Promise<Uint8Array> {
  const z = new DecompressionStream("deflate"), writer = z.writable.getWriter(), reader = z.readable.getReader(), parts: Uint8Array[] = [];
  const trimmed = packed.at(-1) === 10 ? packed.subarray(0, packed.at(-2) === 13 ? -2 : -1) : packed; // the line end before "endstream" isn't part of it
  const sent = writer.write(trimmed as Uint8Array<ArrayBuffer>).then(() => writer.close()).catch(() => undefined);
  let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > most) { await reader.cancel(); throw new Error("too much"); } parts.push(value); }
  await sent;
  const out = new Uint8Array(size); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
/** Why this file can't be taken, in words for the person who sent it, or null. */
export async function lookInside(b: Uint8Array): Promise<string | null> {
  const type = typeOf(b);
  if (!type) return "Send a JPEG or PNG photo, or a PDF.";
  if (b.length > MAX_FILE) return "That file is too big. The limit is 5 MB.";
  return type === "image/jpeg" ? jpeg(b) : type === "image/png" ? png(b) : pdf(b);
}

/** Keeps a file as this company's receipt, or says why not. The caller has checked who is sending it. */
export async function acceptFile(core: Pick<Core, "db" | "files" | "scan">, companyId: string, body: Uint8Array, by: string): Promise<{ id: string; objectKey: string; contentType: FileType }> {
  const wrong = await lookInside(body);
  if (wrong) throw new AppError("INVALID_INPUT", wrong);
  const id = await sha256(body), contentType = typeOf(body)!, objectKey = `company/${companyId}/receipts/${id}`, kept = { id, objectKey, contentType };
  if (await core.files.get(objectKey)) return kept; // it was checked the first time
  const held = `company/${companyId}/quarantine/${new Date().toISOString().slice(0, 10)}/${id}`;
  await core.files.put(held, body, "application/octet-stream");
  const verdict = await check(core, companyId, body);
  if (verdict === "infected") {
    await audit(core.db, companyId, by, "file.refused", { file: id.slice(0, 12), why: "virus" });
    console.error(JSON.stringify({ alert: "file.infected", companyId, file: id.slice(0, 12) }));
    throw new AppError("INVALID_INPUT", "This file didn't pass our virus check, so it wasn't added. Check the device it came from, and send a new photo.");
  }
  if (verdict === "no answer") { await core.files.delete([held]); throw new AppError("UNAVAILABLE", "We can't check files right now, so this one wasn't added or kept. Try again later, or type the details."); }
  await core.files.put(objectKey, body, contentType);
  await core.files.delete([held]);
  return kept;
}
async function check(core: Pick<Core, "db" | "scan">, companyId: string, body: Uint8Array): Promise<"clean" | "infected" | "no answer"> {
  const [c] = await core.db.tx(companyId, (q) => q("SELECT plan FROM companies WHERE company_id = $1", [companyId]));
  if (c?.plan === "sandbox") return "clean"; // only made-up files, in a company that is emptied every night
  try { if (core.scan) return await core.scan(body); } catch (error) { console.error(JSON.stringify({ alert: "file.scan_failed", companyId, message: safeError(error) })); }
  return "no answer";
}
/** Deletes what has waited in quarantine for a day, the founder's limit. The day is in the name, so a file goes on the second night at the latest. */
export async function emptyQuarantine(files: Core["files"], companyId: string, now: Date): Promise<number> {
  const at = `company/${companyId}/quarantine/`, limit = new Date(now.getTime() - QUARANTINE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const old = (await files.list(at)).filter((k) => k.slice(at.length, at.length + 10) < limit);
  if (old.length) await files.delete(old);
  return old.length;
}
/** A scanner behind an address, such as ClamAV with a small web server in front. It gets the bytes and nothing
 *  about whose they are. Only a clear "clean" counts. */
export function webScanner(s: { url: string; key: string; fetch?: typeof fetch }): Scan {
  return async (body) => {
    const r = await (s.fetch ?? fetch)(s.url, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(20_000), headers: { authorization: `Bearer ${s.key}`, "content-type": "application/octet-stream" }, body: body as Uint8Array<ArrayBuffer> });
    if (r.status !== 200) throw new Error(`The scanner answered ${r.status}.`);
    const { verdict } = JSON.parse(await textUpTo(r, 10_000)) as { verdict?: unknown };
    if (verdict !== "clean" && verdict !== "infected") throw new Error("The scanner's answer wasn't clear.");
    return verdict;
  };
}
