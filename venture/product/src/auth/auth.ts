// Better Auth: email sign-in, companies (the organization plugin) and the OAuth server that Claude and
// ChatGPT use to connect. Its tables live in the `auth` schema, which the app's own role can't read.
import { betterAuth } from "better-auth";
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements, adminAc, memberAc } from "better-auth/plugins/organization/access";
import { jwt, organization, twoFactor } from "better-auth/plugins";
import { getCurrentAdapter } from "@better-auth/core/context";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { sso } from "@better-auth/sso";
import type { Pool } from "pg";
import type { Keys } from "../core/hash.ts";
import { seal, unseal } from "../core/seal.ts";
import { secondStepHooks } from "./second-step.ts";
import { inDomain, SIGN_ON_SEAL } from "./sign-on.ts";
import { fetchClientMetadata, isSupportedClient } from "./client-metadata.ts";

const ac = createAccessControl(defaultStatements);
const roles = {
  owner: ac.newRole({ ...adminAc.statements, organization: ["update"] }), // invite, remove and change settings. Deletion goes through our own tested script.
  reviewer: ac.newRole(memberAc.statements),
  viewer: ac.newRole(memberAc.statements),
};

const ROLE_ORDER = ["viewer", "reviewer", "owner"];
export const MCP_SCOPES = ["openid", "profile", "offline_access", "books:read", "books:write"];

export interface AuthSettings {
  database: Pool;
  secret: string;
  keys: Keys;
  baseURL: string;
  sendEmail(message: { to: string; subject: string; text: string }): Promise<void>;
  onCompanyCreated(company: { id: string; name: string; ownerId: string }): Promise<void>;
  /** Throws when the company's owner doesn't let this person connect an AI app, or an owner or reviewer gave no code. */
  mayConnect(companyId: string, userId: string, secondStepAt: Date | null): Promise<void>;
  /** Counts one try of a code by someone who is signed in. */
  mayTryCode(userId: string): Promise<boolean>;
  useCode(userId: string, code: string): Promise<boolean>;
  spend(sessionId: string, action: string): Promise<boolean>;
  /** Writes sign-ins and role changes to our own audit log. */
  audit(companyId: string, actor: string, action: string, detail: Record<string, string>): Promise<void>;
  /** Cuts what a sign-in doesn't end: the person's linked WhatsApp number in that company. */
  signedOutEverywhere?(userId: string, companyId: string): Promise<void>;
}

/** Ends the AI apps' tokens and consent for a person: in one company, or in all of them. An access token already given out runs out within 15 minutes. */
export async function disconnectApps(pool: Pick<Pool, "query">, userId: string, companyId?: string): Promise<void> {
  for (const table of ["oauthAccessToken", "oauthRefreshToken", "oauthConsent"]) await pool.query(`DELETE FROM auth."${table}" WHERE "userId" = $1 AND ($2::text IS NULL OR "referenceId" = $2)`, [userId, companyId ?? null]);
}

/** A customer's sign-on secret is sealed before it is stored, and opened only when the sign-in system reads it. */
function sealedSignOn<T extends object>(keys: Keys, plugin: T): T {
  const [company, use] = SIGN_ON_SEAL, { schema } = plugin as unknown as { schema: { ssoProvider: { fields: Record<string, object> } } };
  schema.ssoProvider.fields.oidcConfig = { ...schema.ssoProvider.fields.oidcConfig, transform: {
    input: async (v: unknown) => (typeof v === "string" ? seal(keys, company, use, v) : v), output: async (v: unknown) => (typeof v === "string" ? unseal(keys, company, use, v) : v),
  } };
  return plugin;
}
export function createAuth(s: AuthSettings) {
  return betterAuth({
    appName: "Ledger Desk",
    baseURL: s.baseURL,
    secret: s.secret,
    database: s.database,
    logger: {
      level: "warn",
      log: (level, message) => { // the message only, because the details can hold addresses and tokens
        // Its setup runs in the background, and a quick request can finish first. It runs again when it is needed.
        if (!message.startsWith("oauth-provider: could not seed")) console[level === "error" ? "error" : "warn"](JSON.stringify({ event: "sign-in", level, message }));
      },
    },
    // "/token": session JWTs share the access tokens' signing key. The rest: only AI apps we list may connect, so nobody registers one of their own.
    disabledPaths: ["/token", "/two-factor/send-otp", "/two-factor/verify-otp", "/oauth2/register", "/oauth2/create-client", "/oauth2/update-client", "/oauth2/delete-client", "/oauth2/get-clients", "/oauth2/get-client", "/oauth2/client/rotate-secret",
      // Sign-on is set up on our own settings page (sign-on.ts), which checks more.
      "/sso/register", "/sso/update-provider", "/sso/delete-provider", "/sso/providers", "/sso/get-provider", "/sso/request-domain-verification", "/sso/verify-domain"],
    user: {
      // A customer's sign-in server may speak only for addresses in its own proved domain. Otherwise it could say "I am the owner of another company".
      validateUserInfo: async ({ user, source }, ctx) => {
        if (!source.method.startsWith("sso")) return;
        if (!ctx) return { error: "wrong_domain" };
        // On the connection that is already open: this runs inside the sign-in's transaction, and the pool has only one.
        const p = await (await getCurrentAdapter(ctx.context.adapter)).findOne<{ domain: string; domainVerified: boolean; organizationId: string | null }>({ model: "ssoProvider", where: [{ field: "providerId", value: source.sso?.providerId ?? "" }] });
        if (!p?.domainVerified || !p.organizationId || !inDomain(user.email ?? "", p.domain)) return { error: "wrong_domain", errorDescription: "Your company's sign-in server can't vouch for this address." };
      },
    },
    emailAndPassword: {
      enabled: true, requireEmailVerification: true, minPasswordLength: 12, revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) => s.sendEmail({ to: user.email, subject: "Reset your Ledger Desk password", text: `Reset your password: ${url}` }),
      // An AI app's refresh token isn't tied to a session, so ending sessions alone leaves it working. Access tokens run out within 15 minutes.
      onPasswordReset: async ({ user }) => {
        await disconnectApps(s.database, user.id);
        const { rows } = await s.database.query<{ id: string }>('SELECT "organizationId" AS id FROM auth.member WHERE "userId" = $1', [user.id]);
        for (const { id } of rows) await s.signedOutEverywhere?.(user.id, id);
      },
    },
    emailVerification: {
      sendOnSignUp: true, autoSignInAfterVerification: true,
      sendVerificationEmail: ({ user, url }) => s.sendEmail({ to: user.email, subject: "Confirm your email for Ledger Desk", text: `Confirm your email: ${url}` }),
    },
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } }, // Cloudflare sets this one itself, so a caller can't choose it
    session: { additionalFields: { secondStepAt: { type: "date", required: false, input: false }, secondStepFor: { type: "string", required: false, input: false } } },
    hooks: secondStepHooks({
      mayTryCode: s.mayTryCode, useCode: s.useCode, spend: s.spend,
      tell: async (user, action, said) => {
        const { rows } = await s.database.query<{ id: string }>('SELECT "organizationId" AS id FROM auth.member WHERE "userId" = $1', [user.id]);
        for (const { id } of rows) await s.audit(id, `user:${user.id}`, action, {});
        await s.sendEmail({ to: user.email, subject: "Your Ledger Desk sign-in changed", text: `${said} If this wasn't you, reset your password now and write to us: ${s.baseURL}/forgot` }).catch(() => undefined); // the change is already made and written down
      },
    }),
    rateLimit: { enabled: true, storage: "database" }, // memory isn't shared between Workers
    plugins: [
      twoFactor({ issuer: "Ledger Desk", allowPasswordless: true }), // first, so a sign-in that still owes a code never reaches the plugins below. Passwordless: people who sign in at their own company
      organization({
        ac, roles, creatorRole: "owner", invitationExpiresIn: 72 * 3600, requireEmailVerificationOnInvitation: true, disableOrganizationDeletion: true, organizationLimit: 5,
        sendInvitationEmail: (i) => s.sendEmail({ to: i.email, subject: `Join ${i.organization.name} on Ledger Desk`, text: `You have been invited as ${i.role}. Accept: ${s.baseURL}/invitations/${i.id}` }),
        organizationHooks: {
          afterCreateOrganization: async ({ organization: o, user }) => s.onCompanyCreated({ id: o.id, name: o.name, ownerId: user.id }),
          afterAddMember: async ({ member, organization: o }) => s.audit(o.id, "system:sign-in", "member.added", { userId: member.userId, role: member.role }),
          afterRemoveMember: async ({ member, organization: o }) => { await s.signedOutEverywhere?.(member.userId, o.id); await s.audit(o.id, "system:sign-in", "member.removed", { userId: member.userId }); },
          afterUpdateMemberRole: async ({ member, previousRole, organization: o }) => {
            // An app connected as a viewer must not quietly become able to record. They connect it again, and see what it may do.
            if (ROLE_ORDER.indexOf(member.role) > ROLE_ORDER.indexOf(previousRole)) await disconnectApps(s.database, member.userId, o.id);
            await s.audit(o.id, "system:sign-in", "member.role_changed", { userId: member.userId, from: previousRole, to: member.role });
          },
        },
      }),
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        loginPage: "/sign-in", consentPage: "/consent", resource: `${s.baseURL}/mcp`, scopes: MCP_SCOPES, accessTokenExpiresIn: 900,
        rateLimit: { token: { window: 60, max: 600 } }, // Claude and ChatGPT renew for all our customers from a few shared addresses. The codes are too long to guess
        // Each connection is tied to the one company the person picked, and the token says which.
        postLogin: {
          page: "/choose-company",
          consentReferenceId: async ({ user, session }) => {
            const company = session.activeOrganizationId;
            if (typeof company !== "string" || !company) throw new Error("Choose a company first.");
            await s.mayConnect(company, user.id, (session as { secondStepAt?: Date | null }).secondStepAt ?? null); // here too, because a person who agreed before isn't shown the page again
            return company;
          },
          shouldRedirect: async ({ session, isContinuation }) => !session.activeOrganizationId || !isContinuation,
        },
        customAccessTokenClaims: async ({ referenceId }) => (referenceId ? { company_id: referenceId } : {}),
      }),
      cimd({ fetchClientMetadataResource: fetchClientMetadata, isMetadataDocumentUrlAllowed: isSupportedClient, metadataProfile: "mcp-2026-07-28" }),
      sealedSignOn(s.keys, sso({
        domainVerification: { enabled: true },
        provisionUser: async ({ user }) => void (await s.database.query('UPDATE auth."user" SET "emailVerified" = true WHERE id = $1', [user.id])), // the domain is proved, so an invitation sent to this address can be accepted
        organizationProvisioning: {
          defaultRole: "member" as never,
          // The organization plugin's own hooks don't run when someone joins this way, so the audit line is written here.
          getRole: async ({ user, provider }) => { if (provider.organizationId) await s.audit(provider.organizationId, "system:sign-on", "member.added", { userId: user.id, role: "viewer" }); return "viewer" as never; },
        },
      })),
    ],
  });
}
export type Auth = ReturnType<typeof createAuth>;
