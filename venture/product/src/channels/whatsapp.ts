// The WhatsApp channel (WhatsApp Business Platform, Cloud API). A number belongs to exactly one member, who
// linked it from the signed-in app. The company and role come from that link, never from a message.
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { hmacMatches, sha256 } from "../core/hash.ts";
import { acceptOnce } from "../workflows/events.ts";
import { requirePaid } from "../billing/plans.ts";
import { readUpTo } from "../core/body.ts";
import { acceptFile } from "../files/accept.ts";
import { may } from "../core/roles.ts";
import { resolveTenant, type Tenant } from "../core/tenant.ts";
import type { Incoming } from "../worker/conversation.ts";

const GRAPH = "https://graph.facebook.com/v25.0"; // check the current version in Meta's docs before going live
const WINDOW_MS = 24 * 3600_000; // free-form replies only within 24 hours of the customer's last message
const MAX_FILE = 5 * 1024 * 1024;
const FILES = ["image/jpeg", "image/png", "application/pdf"] as const;

export interface WhatsAppSettings { appSecret: string; verifyToken: string; accessToken: string; phoneNumberId: string; fetch?: typeof fetch }
export interface InboundMessage { id: string; from: string; text: string; media: { id: string; mimeType: string } | null; kind: string }

/** Meta calls this once, to prove the address is ours. */
export function verifyChallenge(url: URL, s: WhatsAppSettings): string {
  if (url.searchParams.get("hub.mode") !== "subscribe" || url.searchParams.get("hub.verify_token") !== s.verifyToken) throw new AppError("FORBIDDEN", "Wrong token.");
  return url.searchParams.get("hub.challenge") ?? "";
}
/** Checks Meta's signature on the exact bytes, before reading anything in them. */
export async function readWebhook(raw: string, signature: string | null, s: WhatsAppSettings): Promise<InboundMessage[]> {
  if (!signature?.startsWith("sha256=") || !(await hmacMatches(s.appSecret, raw, signature.slice(7)))) throw new AppError("UNAUTHENTICATED", "The signature isn't right.");
  const body = JSON.parse(raw) as { entry?: { changes?: { value?: { metadata?: { phone_number_id?: string }; messages?: Record<string, any>[] } }[] }[] };
  return (body.entry ?? []).flatMap((e) => e.changes ?? []).filter((c) => c.value?.metadata?.phone_number_id === s.phoneNumberId).flatMap((c) => c.value!.messages ?? []).map((m) => {
    const media = m.image ?? m.document ?? null;
    return { id: String(m.id), from: String(m.from), kind: String(m.type), text: String(m.text?.body ?? media?.caption ?? ""), media: media && { id: String(media.id), mimeType: String(media.mime_type).split(";")[0]! } };
  });
}
export const phoneHash = (phone: string) => sha256(`phone:${phone.replace(/\D/g, "")}`);

const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/** A one-time code a signed-in member sends from the phone they want to link. It lasts ten minutes. */
export async function createLinkCode(core: Core, t: Tenant): Promise<string> {
  const code = [...crypto.getRandomValues(new Uint8Array(10))].map((b) => LETTERS[b % LETTERS.length]).join("");
  await core.db.tx(t.companyId, async (q) => q("INSERT INTO phone_codes (company_id, code_hash, user_id, expires_at) VALUES ($1,$2,$3, now() + interval '10 minutes')", [t.companyId, await sha256(`phone-code:${code}`), t.userId]));
  return code;
}
export async function unlinkPhone(core: Core, companyId: string, userId: string): Promise<void> {
  await core.db.tx(companyId, async (q) => {
    const gone = await q("DELETE FROM phone_links WHERE company_id = $1 AND user_id = $2 RETURNING user_id", [companyId, userId]);
    if (gone.length) await q("INSERT INTO audit_log (company_id, actor, action) VALUES ($1,$2,'phone.unlinked')", [companyId, `user:${userId}`]);
  });
}
async function linkNumber(core: Core, phone: string, code: string): Promise<string> {
  const codeHash = await sha256(`phone-code:${code}`), hash = await phoneHash(phone);
  const [found] = await core.db.lookup((q) => q<{ company_id: string; user_id: string }>("SELECT * FROM find_phone_code($1)", [codeHash]));
  if (!found) return "That code isn't right, or it has expired. Make a new one in Ledger Desk.";
  const [taken] = await core.db.lookup((q) => q("SELECT 1 FROM find_phone($1)", [hash]));
  if (taken) return "This number is already linked. Remove it in Ledger Desk first.";
  const linked = await core.db.tx(found.company_id, async (q) => {
    const used = await q("UPDATE phone_codes SET used_at = now() WHERE company_id = $1 AND code_hash = $2 AND used_at IS NULL RETURNING user_id", [found.company_id, codeHash]);
    if (!used.length) return false;
    await q("INSERT INTO phone_links (company_id, user_id, phone_hash, phone, last_message_at) VALUES ($1,$2,$3,$4, now()) ON CONFLICT (company_id, user_id) DO UPDATE SET phone_hash = EXCLUDED.phone_hash, phone = EXCLUDED.phone, opted_in_at = now(), last_message_at = now()", [found.company_id, found.user_id, hash, phone]);
    await q("INSERT INTO audit_log (company_id, actor, action) VALUES ($1,$2,'phone.linked')", [found.company_id, `user:${found.user_id}`]);
    return true;
  });
  return linked ? "This number is now linked to your Ledger Desk account. Send a receipt with a short message, or ask a question about your books. Send STOP to unlink." : "That code was already used.";
}

export interface ChannelDeps {
  core: Core; settings: WhatsAppSettings;
  /** Hands a message to that member's own conversation and waits for the answer. */
  converse(m: Incoming): Promise<string>;
  /** True the first time for a number that isn't linked, so it gets one invitation a day. */
  inviteOnce(phoneHash: string, messageId: string): Promise<boolean>;
}
/** Handles one message. The queue may deliver it twice, and it is answered once. */
export async function handleMessage(d: ChannelDeps, m: InboundMessage): Promise<void> {
  const { core } = d, hash = await phoneHash(m.from);
  const code = /^\s*(?:LINK\s+)?([A-HJKMNP-Z2-9]{10})\s*$/i.exec(m.text)?.[1];
  const [who] = await core.db.lookup((q) => q<{ company_id: string; user_id: string }>("SELECT * FROM find_phone($1)", [hash]));
  if (!who) {
    if (code) return send(d.settings, m.from, await linkNumber(core, m.from, code.toUpperCase()));
    if (await d.inviteOnce(hash, m.id)) await send(d.settings, m.from, `This is Ledger Desk. To talk to your bookkeeper here, sign in at ${core.baseUrl} and link this number.`);
    return;
  }
  await acceptOnce(core.db, who.company_id, "whatsapp", m.id, async () => {
    if (/^\s*stop\s*$/i.test(m.text)) {
      await unlinkPhone(core, who.company_id, who.user_id);
      return send(d.settings, m.from, "This number is no longer linked, and we won't message it again.");
    }
    // The link alone proves nothing: the person may have left since. Checked before any file is fetched or kept.
    const member = await resolveTenant(core.db, { userId: who.user_id, companyId: who.company_id, door: "whatsapp" }).catch((error) => { if (error instanceof AppError && error.code === "FORBIDDEN") return null; throw error; });
    if (!member) {
      await unlinkPhone(core, who.company_id, who.user_id);
      return send(d.settings, m.from, "This number is no longer linked, because this account is no longer part of that company.");
    }
    await core.db.tx(who.company_id, (q) => q("UPDATE phone_links SET last_message_at = now() WHERE company_id = $1 AND user_id = $2", [who.company_id, who.user_id]));
    const files: NonNullable<Incoming["files"]> = [];
    if (m.media) {
      if (!FILES.some((f) => f === m.media!.mimeType)) return send(d.settings, m.from, "I can read photos (JPEG or PNG) and PDF files. Please send the receipt as one of those, or type the details.");
      if (!may(member, "attach_document")) return send(d.settings, m.from, "A viewer can't add receipts. Ask an owner or a reviewer.");
      try { await requirePaid(core.db, who.company_id, core.baseUrl); } catch (error) { if (error instanceof AppError) return send(d.settings, m.from, error.message); throw error; } // before we keep their file
      const body = await download(d.settings, m.media.id);
      if (!body) return send(d.settings, m.from, "That file is too big or couldn't be opened. Please send a smaller photo.");
      let kept;
      try { kept = await acceptFile(core, who.company_id, body, `user:${who.user_id}`); } catch (error) { if (error instanceof AppError) return send(d.settings, m.from, error.message); throw error; }
      files.push({ receiptId: kept.id, mimeType: kept.contentType, base64: base64(body) });
    } else if (!m.text.trim()) return send(d.settings, m.from, "I can read text, photos and PDF files for now. Please type your message.");
    await send(d.settings, m.from, await d.converse({ userId: who.user_id, companyId: who.company_id, door: "whatsapp", messageId: `wa:${m.id}`, text: m.text, files }));
  });
}
const base64 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

async function download(s: WhatsAppSettings, mediaId: string): Promise<Uint8Array | null> {
  const call = s.fetch ?? fetch, headers = { authorization: `Bearer ${s.accessToken}` };
  const meta = await call(`${GRAPH}/${encodeURIComponent(mediaId)}`, { headers });
  if (!meta.ok) return null;
  const { url, file_size } = (await meta.json()) as { url: string; file_size?: number };
  const host = new URL(url).hostname; // the token only ever goes to Meta
  if ((file_size ?? 0) > MAX_FILE || !(host.endsWith(".fbsbx.com") || host.endsWith(".facebook.com"))) return null;
  const file = await call(url, { headers });
  const body = file.ok ? await readUpTo(file, MAX_FILE).catch(() => null) : null;
  return body;
}
async function post(s: WhatsAppSettings, body: object): Promise<void> {
  const r = await (s.fetch ?? fetch)(`${GRAPH}/${s.phoneNumberId}/messages`, { method: "POST", headers: { authorization: `Bearer ${s.accessToken}`, "content-type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", ...body }) });
  if (!r.ok) throw new Error(`WhatsApp didn't take the message (${r.status}).`);
}
export const send = (s: WhatsAppSettings, to: string, text: string) => post(s, { to, type: "text", text: { body: text.slice(0, 4000) } });

/** A message we start. Outside the 24 hours it must be a template Meta approved. Returns false with no linked number. */
export async function remind(core: Core, s: WhatsAppSettings, companyId: string, userId: string, text: string): Promise<boolean> {
  const [link] = await core.db.tx(companyId, (q) => q("SELECT phone, last_message_at FROM phone_links WHERE company_id = $1 AND user_id = $2", [companyId, userId]));
  if (!link) return false;
  if (link.last_message_at && Date.now() - link.last_message_at.getTime() < WINDOW_MS) await send(s, link.phone, text);
  else await post(s, { to: link.phone, type: "template", template: { name: "ledger_desk_waiting", language: { code: "en" } } }); // says only that something waits, with no details
  return true;
}
