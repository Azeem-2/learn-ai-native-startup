// Seals small secrets (a company's connection, a placeholder map) before they are stored. The seal is tied to
// one company and one use, so a sealed value copied to another company's row can't be opened there. It also
// names the key it was made with, so the key can be changed: src/ops/reseal.ts and runbook 9.
import { sha256, type Keys } from "./hash.ts";

const enc = new TextEncoder(), dec = new TextDecoder();
async function keyFrom(secret: string) {
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: enc.encode("ledger-desk seal v1") }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const about = (companyId: string, use: string) => enc.encode(JSON.stringify([companyId, use]));
const b64 = (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(""));
/** A short name for a key. It is a hash, so it says nothing about the key. */
const nameOf = async (key: string) => (await sha256(`ledger-desk key name:${key}`)).slice(0, 12);

export async function seal(keys: Keys, companyId: string, use: string, value: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: about(companyId, use) }, await keyFrom(keys[0]), enc.encode(value)));
  return `v2.${await nameOf(keys[0])}.${b64(iv)}.${b64(body)}`;
}
export async function unseal(keys: Keys, companyId: string, use: string, sealed: string): Promise<string> {
  const [version, name, iv, body] = sealed.split("."), bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  if (version !== "v2" || !name || !iv || !body) throw new Error("This value can't be opened.");
  for (const key of keys) if (key && (await nameOf(key)) === name) return dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(iv), additionalData: about(companyId, use) }, await keyFrom(key), bytes(body)));
  throw new Error("This value was sealed with a key that is no longer here.");
}
/** Whether a value already uses today's key. */
export const sealedWith = async (keys: Keys, sealed: string) => sealed.startsWith(`v2.${await nameOf(keys[0])}.`);
