import { DurableObject } from "cloudflare:workers";
import { Client } from "pg";

/** One counter per company. The object's NAME decides whose counter it is. */
export class Counter extends DurableObject<Env> {
  async increment(): Promise<number> {
    const next = ((await this.ctx.storage.get<number>("count")) ?? 0) + 1;
    await this.ctx.storage.put("count", next);
    return next;
  }
}

/** Reads notes as one company. `wantedCompany` is what the caller asks for, which the database must refuse. */
async function readNotes(databaseUrl: string, company: string | null, wantedCompany: string | null) {
  const client = new Client({ connectionString: databaseUrl });
  // Closing the socket ends a read that is still waiting, and pg reports that as an error. Ignore it only then.
  let closing = false;
  client.on("error", (error) => { if (!closing) console.error("database connection error", error.message); });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE toolkit_worker");
    if (company) await client.query("SELECT set_config('app.company_id', $1, true)", [company]);
    const { rows } = wantedCompany
      ? await client.query("SELECT company_id, body FROM notes WHERE company_id = $1 ORDER BY body", [wantedCompany])
      : await client.query("SELECT company_id, body FROM notes ORDER BY body");
    await client.query("COMMIT");
    return rows;
  } finally {
    closing = true;
    await client.end();
  }
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/hello") return new Response("Hello from Ledger Desk");

    const count = /^\/count\/([a-z0-9-]{1,40})$/.exec(url.pathname);
    if (count) {
      const company = count[1]!;
      return Response.json({ company, count: await ctx.exports.Counter.getByName(`company:${company}`).increment() });
    }
    // TOOLKIT ONLY: the company comes from a test header. From step 20 it comes from the signed-in user.
    if (url.pathname === "/rows")
      return Response.json(await readNotes(env.DATABASE_URL, request.headers.get("x-test-company"), url.searchParams.get("company")));
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
