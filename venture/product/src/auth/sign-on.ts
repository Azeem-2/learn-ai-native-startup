// Single sign-on: a customer's people sign in with their own company's account (Google Workspace, Entra, Okta and so on).
// A customer's sign-in server may only speak for addresses in the domain that customer has proved is theirs, and it
// can only let people into that one company, as viewers. An owner gives them more.
import { z } from "zod";
import { publicHttpsUrl } from "../api/webhooks.ts";
import { textUpTo } from "../core/body.ts";
import { AppError } from "../core/errors.ts";
import type { Auth } from "./auth.ts";

const url = z.url().max(500), domain = z.string().trim().toLowerCase().max(200).regex(/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/, "Give one domain, such as example.com.");
export const SignOn = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("oidc"), domain, issuer: url, client_id: z.string().min(1).max(300), client_secret: z.string().min(1).max(500) }),
  z.object({ kind: z.literal("saml"), domain, issuer: url, sign_in_url: url, certificate: z.string().min(100).max(10_000) }),
]);
/** What the stored settings are sealed for. src/ops/reseal.ts moves them to a new key. */
export const SIGN_ON_SEAL = ["sign-on", "oidc"] as const;
export interface SignOnView { kind: "oidc" | "saml"; domain: string; ready: boolean; record: { name: string; value: string } | null; back: string; entity: string }

/** Whether an address belongs to the domain, or to a part of it such as uk.example.com. */
export const inDomain = (email: string, of: string) => { const at = email.toLowerCase().split("@"); return at.length === 2 && (at[1] === of || at[1]!.endsWith(`.${of}`)); };

async function discover(issuer: string, ours: string) {
  const fail = (why: string) => new AppError("INVALID_INPUT", `Your sign-in server's description ${why}. Check the issuer address.`);
  const base = publicHttpsUrl(issuer, ours).href.replace(/\/$/, "");
  const r = await fetch(`${base}/.well-known/openid-configuration`, { redirect: "manual", signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (r?.status !== 200) throw fail("couldn't be read");
  const doc = z.object({ issuer: z.string(), authorization_endpoint: url, token_endpoint: url, jwks_uri: url }).safeParse(await textUpTo(r, 200_000).then(JSON.parse).catch(() => null));
  if (!doc.success) throw fail("isn't complete");
  if (doc.data.issuer.replace(/\/$/, "") !== base) throw fail("names another server");
  for (const u of [doc.data.authorization_endpoint, doc.data.token_endpoint, doc.data.jwks_uri]) publicHttpsUrl(u, ours);
  return doc.data;
}
const said = (e: unknown) => { const x = e as { body?: { message?: string } }; return x.body?.message ? new AppError("INVALID_INPUT", x.body.message) : e; };
const mine = async (auth: Auth, headers: Headers, companyId: string) => ((await auth.api.listSSOProviders({ headers })) as { providers: { providerId: string; organizationId: string | null }[] }).providers.find((p) => p.organizationId === companyId);

/** Only an owner gets here: the route checks the role, and the plugin checks it again. Nobody can use it until the domain is proved. */
export async function addSignOn(auth: Auth, headers: Headers, companyId: string, baseUrl: string, x: z.infer<typeof SignOn>): Promise<{ done: true }> {
  if (await mine(auth, headers, companyId)) throw new AppError("INVALID_INPUT", "Remove the sign-on you have first.");
  const common = { providerId: `ld-${crypto.randomUUID().slice(0, 13)}`, domain: x.domain, organizationId: companyId };
  if (x.kind === "oidc") {
    const d = await discover(x.issuer, baseUrl);
    await auth.api.registerSSOProvider({ headers, body: { ...common, issuer: d.issuer, oidcConfig: { skipDiscovery: true, clientId: x.client_id, clientSecret: x.client_secret, authorizationEndpoint: d.authorization_endpoint, tokenEndpoint: d.token_endpoint, jwksEndpoint: d.jwks_uri, scopes: ["openid", "email", "profile"], pkce: true } } }).catch((e) => { throw said(e); });
  } else {
    publicHttpsUrl(x.sign_in_url, baseUrl);
    await auth.api.registerSSOProvider({ headers, body: { ...common, issuer: x.issuer, samlConfig: { entryPoint: x.sign_in_url, cert: x.certificate, audience: baseUrl, wantAssertionsSigned: true, idpMetadata: { entityID: x.issuer }, spMetadata: { entityID: baseUrl } } } }).catch((e) => { throw said(e); });
  }
  return { done: true };
}
/** Looks for the record that proves the domain is theirs. */
export async function checkSignOn(auth: Auth, headers: Headers, companyId: string): Promise<{ done: true }> {
  const p = await mine(auth, headers, companyId);
  if (!p) throw new AppError("NOT_FOUND", "There is no sign-on to check.");
  await auth.api.requestDomainVerification({ headers, body: { providerId: p.providerId } }).catch(() => undefined); // a new record when the week is over
  await auth.api.verifyDomain({ headers, body: { providerId: p.providerId } }).catch((e) => { throw said(e); });
  return { done: true };
}
/** People keep their membership, and can set a password with "Forgot your password?". */
export async function removeSignOn(auth: Auth, headers: Headers, companyId: string): Promise<{ done: true }> {
  const p = await mine(auth, headers, companyId);
  if (p) await auth.api.deleteSSOProvider({ headers, body: { providerId: p.providerId } });
  return { done: true };
}
export async function signOnView(auth: Auth, companyId: string, baseUrl: string): Promise<SignOnView | null> {
  const ctx = await auth.$context;
  const p = await ctx.adapter.findOne<{ providerId: string; domain: string; domainVerified: boolean | null; samlConfig: unknown }>({ model: "ssoProvider", where: [{ field: "organizationId", value: companyId }], select: ["providerId", "domain", "domainVerified", "samlConfig"] }); // not the sealed part
  if (!p) return null;
  const name = `_better-auth-token-${p.providerId}`, kind = p.samlConfig ? "saml" : "oidc", proof = p.domainVerified ? null : await ctx.internalAdapter.findVerificationValue(name);
  return { kind, domain: p.domain, ready: Boolean(p.domainVerified), record: proof ? { name: `${name}.${p.domain}`, value: proof.value } : null, entity: baseUrl,
    back: kind === "saml" ? `${baseUrl}/api/auth/sso/saml2/sp/acs/${p.providerId}` : `${baseUrl}/api/auth/sso/callback/${p.providerId}` };
}
