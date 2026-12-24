// The little of Cloudflare's runtime these two workers use. The product generates the full types with `cf`.
declare module "cloudflare:workers" {
  export const exports: unknown;
  export abstract class DurableObject<Env extends object = object> {
    protected ctx: { abort(reason?: string): void; storage: unknown; id: { name?: string } };
    protected env: Env;
    constructor(ctx: unknown, env: Env);
  }
}
