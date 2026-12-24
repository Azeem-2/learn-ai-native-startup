// A throwaway key and a self-signed certificate, made new for each run, so no key is ever kept in the repository.
const der = (tag: number, ...parts: Uint8Array[]) => {
  const size = parts.reduce((n, p) => n + p.length, 0), head = size < 128 ? [tag, size] : size < 256 ? [tag, 0x81, size] : [tag, 0x82, size >> 8, size & 255];
  return Uint8Array.from([...head, ...parts.flatMap((p) => [...p])]);
};
const text = (s: string) => new TextEncoder().encode(s);
const pem = (label: string, b: ArrayBuffer | Uint8Array) => `-----BEGIN ${label}-----\n${btoa(String.fromCharCode(...new Uint8Array(b))).replace(/.{64}/g, "$&\n").trim()}\n-----END ${label}-----`;
export async function certificate() {
  const alg = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) };
  const keys = (await crypto.subtle.generateKey(alg, true, ["sign", "verify"])) as CryptoKeyPair;
  const sha256Rsa = der(0x30, Uint8Array.from([6, 9, 0x2a, 0x86, 0x48, 0x86, 0xf7, 13, 1, 1, 11]), der(5)), name = der(0x30, der(0x31, der(0x30, Uint8Array.from([6, 3, 0x55, 4, 3]), der(12, text("Made-up sign-in server")))));
  const body = der(0x30, der(2, Uint8Array.from([1])), sha256Rsa, name, der(0x30, der(23, text("250101000000Z")), der(23, text("450101000000Z"))), name, new Uint8Array((await crypto.subtle.exportKey("spki", keys.publicKey)) as ArrayBuffer));
  const signature = new Uint8Array(await crypto.subtle.sign(alg.name, keys.privateKey, body));
  return { keys, certificate: pem("CERTIFICATE", der(0x30, body, sha256Rsa, der(3, Uint8Array.from([0]), signature))), privateKey: pem("PRIVATE KEY", (await crypto.subtle.exportKey("pkcs8", keys.privateKey)) as ArrayBuffer) };
}
