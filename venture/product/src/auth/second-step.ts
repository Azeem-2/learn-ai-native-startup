// A second step when signing in: a six-digit code from an app on the person's phone. Owners and reviewers need it
// before they see anything, and again for anything that can't be taken back. That second code is for one exact
// action: it works once, for that action only, within five minutes (the founder's choice, 2026-12-14). The codes, the
// recovery codes and the lock after ten wrong ones are Better Auth's. Using a code once is ours: its own check allows
// the same six digits again while they are fresh.
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { canonical, sha256 } from "../core/hash.ts";

export const CODE_MINUTES = 5; // from giving a code to doing the one thing it was for
export const FOR_HEADER = "x-code-for";
export const TRIES_A_MINUTE = 5;
/** Names one exact action: where it is sent, and everything in it. A password in it is left out. */
export const actionOf = async (path: string, body: unknown = {}): Promise<string> => { const { password: _, ...rest } = (body ?? {}) as Record<string, unknown>; return `${path}#${(await sha256(canonical(rest))).slice(0, 32)}`; };
const ACTION = /^[\w/.:-]{1,200}#[0-9a-f]{32}$/;

const CODE = new Set(["/two-factor/verify-totp", "/two-factor/verify-backup-code"]);
/** Changing who may do what, or the second step itself, through the sign-in system's own addresses. */
const CAREFUL = new Set(["/two-factor/disable", "/two-factor/generate-backup-codes", "/two-factor/get-totp-uri", "/change-password", "/oauth2/consent",
  "/organization/invite-member", "/organization/cancel-invitation", "/organization/update-member-role", "/organization/remove-member", "/organization/update"]);
const IN_WORDS: Record<string, string> = {
  "/two-factor/disable": "turn your second step off", "/two-factor/generate-backup-codes": "make new recovery codes", "/two-factor/get-totp-uri": "see your second step's key", "/change-password": "change your password",
  "/oauth2/consent": "connect this app", "/organization/invite-member": "invite someone", "/organization/cancel-invitation": "cancel an invitation", "/organization/update-member-role": "change someone's role",
  "/organization/remove-member": "remove someone", "/organization/update": "change the company",
};
const NEWS: Record<string, [action: string, said: string]> = {
  "/two-factor/disable": ["second-step.off", "The second step was turned off."],
  "/two-factor/generate-backup-codes": ["second-step.new-recovery-codes", "New recovery codes were made, and the old ones stopped working."],
  "/two-factor/verify-backup-code": ["second-step.recovery-code-used", "A recovery code was used."],
};
export interface SecondStepSettings {
  /** Counts one try, and says whether this person may make it. */
  mayTryCode(userId: string): Promise<boolean>;
  /** Marks these six digits as used. False when they already were. */
  useCode(userId: string, code: string): Promise<boolean>;
  /** Uses up the code this session gave for this action. False when there is none, or it is too old. */
  spend(sessionId: string, action: string): Promise<boolean>;
  tell(user: { id: string; email: string }, action: string, said: string): Promise<void>;
}
export const secondStepHooks = (s: SecondStepSettings) => {
  const turningOn = new WeakSet<object>();
  return {
    before: createAuthMiddleware(async (ctx) => {
      const path = ctx.path ?? "";
      if (CODE.has(path)) {
        if (ctx.body?.trustDevice) throw new APIError("BAD_REQUEST", { message: "A device can't skip the second step." });
        const session = await getSessionFromCtx(ctx);
        if (!session) return; // signing in: five tries for each sign-in, then ten in all before a wait, are counted there
        if (!(await s.mayTryCode(session.user.id))) throw new APIError("TOO_MANY_REQUESTS", { message: "Too many codes. Wait a minute, then try again." });
        if (!(session.user as { twoFactorEnabled?: boolean }).twoFactorEnabled) turningOn.add(ctx.context);
      }
      if (CAREFUL.has(path)) {
        const session = await getSessionFromCtx(ctx);
        if (!session) return; // refused by the address itself
        const has = (session.user as { twoFactorEnabled?: boolean }).twoFactorEnabled;
        const action = await actionOf(path, ctx.body);
        if ((has || path.startsWith("/organization/")) && !(await s.spend(session.session.id, action))) throw new APIError("FORBIDDEN", { code: "SECOND_STEP", message: `Enter a code from your authenticator app to ${IN_WORDS[path]}. Each code is for one action.`, for: action, what: IN_WORDS[path] });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      const path = ctx.path ?? "";
      if ((!CODE.has(path) && !NEWS[path]) || ctx.context.returned instanceof Error) return;
      const now = ctx.context.newSession ?? ctx.context.session ?? (await getSessionFromCtx(ctx));
      if (!now) return;
      if (CODE.has(path)) {
        if (!(await s.useCode(now.user.id, String(ctx.body?.code ?? "")))) {
          if (ctx.context.newSession) await ctx.context.internalAdapter.deleteSession(now.session.token);
          throw new APIError("UNAUTHORIZED", { code: "CODE_USED", message: "That code was already used. Wait for the next one." });
        }
        const action = ctx.headers?.get(FOR_HEADER) ?? "";
        await ctx.context.internalAdapter.updateSession(now.session.token, { secondStepAt: new Date(), secondStepFor: ACTION.test(action) ? action : null });
      }
      if (path === "/two-factor/disable") await ctx.context.internalAdapter.updateSession(now.session.token, { secondStepAt: null, secondStepFor: null });
      const news = turningOn.has(ctx.context) ? (["second-step.on", "A second step was turned on for your account."] as const) : NEWS[path];
      if (news) await s.tell(now.user, news[0], news[1]);
    }),
  };
};
