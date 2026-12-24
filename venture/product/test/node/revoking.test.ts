// Found on 2026-12-22 by a second review: ways someone kept their access after it should have ended.
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { createAuth } from "../../src/auth/auth.ts";
import { handleMessage, phoneHash, type ChannelDeps } from "../../src/channels/whatsapp.ts";
import { testCore } from "../support/core.ts";
import { admin, DATABASE_URL, makeShop } from "../support/seed.ts";

const pool = new Pool({ connectionString: DATABASE_URL, max: 1 });
pool.on("error", () => undefined);
afterAll(() => pool.end().catch(() => undefined));

const link = async (company: string, userId: string, phone: string) =>
  admin("INSERT INTO phone_links (company_id, user_id, phone_hash, phone, last_message_at) VALUES ($1,$2,$3,$4, now())", [company, userId, await phoneHash(phone), phone]);
const links = async (company: string) => (await admin("SELECT user_id FROM phone_links WHERE company_id = $1", [company])).length;

it("a password reset disconnects the person's AI apps and their WhatsApp number", async () => {
  const shop = await makeShop(), mine = shop.people.owner, sent: string[] = [], unlinked: string[] = [];
  const auth = createAuth({ database: pool, secret: "a-test-secret-for-sign-in-0123456789", keys: ["a-test-signing-key-that-is-not-secret"], baseURL: "http://localhost:8787",
    sendEmail: async (m) => void sent.push(m.text), onCompanyCreated: async () => undefined, mayConnect: async () => undefined, mayTryCode: async () => true, useCode: async () => true, spend: async () => true, audit: async () => undefined,
    signedOutEverywhere: async (userId, companyId) => void unlinked.push(`${companyId}:${userId}`) });
  const client = `https://app.example/${crypto.randomUUID()}`;
  await admin(`INSERT INTO auth."oauthClient" (id, "clientId", "redirectUris", "createdAt", "updatedAt") VALUES (gen_random_uuid()::text, $1, '[]', now(), now())`, [client]);
  await admin(`INSERT INTO auth."oauthRefreshToken" (id, token, "clientId", "userId", "referenceId", "expiresAt", "createdAt", scopes) VALUES (gen_random_uuid()::text, gen_random_uuid()::text, $1, $2, $3, now() + interval '1 day', now(), '[]')`, [client, mine, shop.id]);
  await admin(`INSERT INTO auth."oauthConsent" (id, "clientId", "userId", "referenceId", scopes, "createdAt", "updatedAt") VALUES (gen_random_uuid()::text, $1, $2, $3, '[]', now(), now())`, [client, mine, shop.id]);
  await auth.api.requestPasswordReset({ body: { email: `${mine}@example.test` } });
  const token = /reset-password\/([^?\s]+)/.exec(sent[0]!)![1]!;
  await auth.api.resetPassword({ body: { newPassword: "a-new-long-password-123", token } });
  for (const table of ["oauthRefreshToken", "oauthConsent"]) expect(await admin(`SELECT 1 FROM auth."${table}" WHERE "userId" = $1`, [mine])).toEqual([]);
  expect(unlinked).toEqual([`${shop.id}:${mine}`]);
});

describe("a linked number whose owner has left the company", () => {
  it("is unlinked, and its file is never fetched or kept", async () => {
    const shop = await makeShop(), c = testCore(), fetched: string[] = [], said: string[] = [];
    await link(shop.id, shop.people.reviewer, "+920000000001");
    await admin(`DELETE FROM auth.member WHERE "userId" = $1`, [shop.people.reviewer]);
    const deps: ChannelDeps = {
      core: c.core, inviteOnce: async () => true, converse: async () => "should not be reached",
      settings: { appSecret: "s", verifyToken: "v", accessToken: "a", phoneNumberId: "1", fetch: (async (url: string, init?: RequestInit) => { fetched.push(String(url)); if (init?.method === "POST") said.push(JSON.parse(String(init.body)).text.body); return Response.json({}); }) as never },
    };
    await handleMessage(deps, { id: "wamid.1", from: "+920000000001", text: "receipt", kind: "image", media: { id: "m1", mimeType: "image/png" } });
    expect(await links(shop.id)).toBe(0);
    expect(c.files.kept.size).toBe(0);
    expect(fetched.filter((u) => u.includes("m1"))).toEqual([]);
    expect(said.join(" ")).toContain("no longer linked");
  });
});
