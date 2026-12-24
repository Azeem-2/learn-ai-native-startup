// Fetches the public document that describes an OAuth client (a "client ID metadata document").
// A Worker can't pin a DNS answer, so only the hosts of AI apps we support are ever fetched.
export const CLIENT_HOSTS = ["claude.ai", "claude.com", "chatgpt.com", "openai.com"];

export function isSupportedClient(url: string): boolean {
  const { protocol, hostname } = new URL(url);
  return protocol === "https:" && CLIENT_HOSTS.some((h) => hostname === h || hostname.endsWith(`.${h}`));
}
export async function fetchClientMetadata(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = input instanceof Request ? input.url : String(input);
  if (!isSupportedClient(url)) throw new TypeError("This OAuth client's host is not on the supported list.");
  return fetch(input, { ...init, redirect: "manual" }); // a redirect could lead anywhere
}
