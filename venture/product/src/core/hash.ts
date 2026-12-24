// SHA-256, HMAC and canonical JSON, with Web Crypto so they run the same in Workers and in Node.
const encoder = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

export async function sha256(data: string | Uint8Array): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", typeof data === "string" ? encoder.encode(data) : (data as Uint8Array<ArrayBuffer>)));
}
const hmacKey = (secret: string, use: KeyUsage) => crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [use]);

export async function hmac(secret: string, data: string | Uint8Array): Promise<string> {
  return hex(await crypto.subtle.sign("HMAC", await hmacKey(secret, "sign"), typeof data === "string" ? encoder.encode(data) : (data as Uint8Array<ArrayBuffer>)));
}
/** Compares in constant time, so a wrong signature doesn't leak how much of it was right. */
export async function hmacMatches(secret: string, data: string | Uint8Array, signatureHex: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/.test(signatureHex)) return false;
  const signature = Uint8Array.from(signatureHex.match(/../g)!, (b) => parseInt(b, 16));
  return crypto.subtle.verify("HMAC", await hmacKey(secret, "verify"), signature, typeof data === "string" ? encoder.encode(data) : (data as Uint8Array<ArrayBuffer>));
}
/** The signing key, and while it is being changed the one before it. The first signs and seals. Either may check and open. */
export type Keys = readonly [current: string, previous?: string];
export function keyRing(current: string, previous: string | undefined): Keys {
  if (!previous || previous === "off") return [current];
  if (previous === current) throw new Error("SIGNING_KEY_PREVIOUS is the same as SIGNING_KEY. It must hold the old one.");
  return [current, previous];
}
export const sign = (keys: Keys, data: string) => hmac(keys[0], data);
export async function matches(keys: Keys, data: string, signatureHex: string): Promise<boolean> {
  for (const key of keys) if (key && (await hmacMatches(key, data, signatureHex))) return true;
  return false;
}
/** Keys sorted at every level (the parts of RFC 8785 our payloads need: they hold no numbers but integers). */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  return JSON.stringify(value);
}
export const randomToken = () => { const b = crypto.getRandomValues(new Uint8Array(32)); return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
