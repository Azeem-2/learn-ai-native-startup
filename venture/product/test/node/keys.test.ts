// Changing SIGNING_KEY without losing anything: the new key seals and signs, the old one still opens, and a
// pass over each company moves what is kept to the new key. Then the old key can go.
import { describe, expect, it } from "vitest";
import { addWebhook, sendWebhook, webhookJobs } from "../../src/api/webhooks.ts";
import { createApprovalLink, readApprovalLink } from "../../src/core/approvals.ts";
import { keyRing, matches, sign, type Keys } from "../../src/core/hash.ts";
import { seal, sealedWith, unseal } from "../../src/core/seal.ts";
import { reseal } from "../../src/ops/reseal.ts";
import { connectionOf, saveConnection } from "../../src/platform/connections.ts";
import { ACTIONS, protect, restore } from "../../src/privacy/privacy.ts";
import { checkUploadLink, uploadLink } from "../../src/tools/receipts.ts";
import { testCore } from "../support/core.ts";
import { namesAndFormats } from "../support/fakes.ts";
import { admin, expense, makeShop } from "../support/seed.ts";

const OLD = "the-old-signing-key-of-this-test", NEW = "the-new-signing-key-of-this-test";
const before = () => testCore({ keys: [OLD] }).core, during = () => testCore({ keys: [NEW, OLD] }).core, after = () => testCore({ keys: [NEW] }).core;
const hiding = (key: string) => testCore({ keys: [key], privacy: { detect: namesAndFormats, actions: { ...ACTIONS, conversation: "mask_and_restore" } } }).core;
const signIn = async <T>(work: (q: typeof admin) => Promise<T>) => work(admin);

describe("changing the signing key", () => {
  it("a ring holds the new key and, while changing over, the old one", () => {
    expect(keyRing(NEW, "off")).toEqual([NEW]);
    expect(keyRing(NEW, undefined)).toEqual([NEW]);
    expect(keyRing(NEW, OLD)).toEqual([NEW, OLD]);
    expect(() => keyRing(NEW, NEW)).toThrow(/same/); // a mistake that would look like a finished change
  });
  it("signs with the new key and still accepts what the old one signed, until the old one goes", async () => {
    const made = await sign([OLD], "a link");
    expect(await matches([NEW, OLD], "a link", made)).toBe(true);
    expect(await matches([NEW], "a link", made)).toBe(false);
    expect(await matches([NEW], "a link", await sign([NEW, OLD], "a link"))).toBe(true);
    expect(await matches([NEW, OLD], "another link", made)).toBe(false);
  });
  it("a seal names its key without giving it away, and says so plainly when that key is gone", async () => {
    const s = await seal([OLD], "co", "use", "value");
    expect(s).not.toContain(OLD);
    expect([await sealedWith([OLD], s), await sealedWith([NEW, OLD], s)]).toEqual([true, false]);
    expect(await unseal([NEW, OLD] as Keys, "co", "use", s)).toBe("value");
    await expect(unseal([NEW], "co", "use", s)).rejects.toThrow(/key that is no longer here/);
    const [v, kid, iv, body] = s.split(".");
    await expect(unseal([NEW, OLD], "co", "use", [v, kid, iv, `${body!.slice(0, 4)}${body![4] === "A" ? "B" : "A"}${body!.slice(5)}`].join("."))).rejects.toThrow();
  });
  it("moves a company's connections, webhook secrets and sign-on secret to the new key, and then the old key isn't needed", async () => {
    const shop = await makeShop(), other = await makeShop("Other"), owner = await shop.as("owner");
    await saveConnection(before(), owner, "bank-feed", { accountRef: "bank-feed", secret: { secret: "bank-secret" } });
    await saveConnection(before(), await other.as("owner"), "bank-feed", { accountRef: "bank-feed", secret: { secret: "other-secret" } });
    const { secret } = await addWebhook(before(), owner, { url: "https://books.example.com/hook", events: ["close.closed"] });
    await admin(`INSERT INTO auth."ssoProvider" (id, issuer, domain, "providerId", "organizationId", "userId", "oidcConfig") VALUES ($1,'https://id.example.com','x.example',$1,$2,$3,$4)`, [`ld-${shop.id}`, shop.id, shop.people.owner, await seal([OLD], "sign-on", "oidc", "the config")]);
    await protect(hiding(OLD), shop.id, "conversation", "Call Amina Example");

    expect(await connectionOf(during(), shop.id, "bank-feed")).toMatchObject({ secret: { secret: "bank-secret" } }); // nothing stops while we change over
    const first = await reseal(during(), signIn as never, shop.id);
    expect(first).toEqual({ moved: 3, left: 1 }); // the placeholder map lives a day, so it just runs out
    expect(await reseal(during(), signIn as never, shop.id)).toEqual({ moved: 0, left: 1 }); // safe to run again
    await admin("DELETE FROM privacy_maps WHERE company_id = $1", [shop.id]);
    expect(await reseal(during(), signIn as never, shop.id)).toEqual({ moved: 0, left: 0 });

    expect(await connectionOf(after(), shop.id, "bank-feed")).toMatchObject({ secret: { secret: "bank-secret" } });
    await expect(connectionOf(after(), other.id, "bank-feed")).rejects.toThrow(); // another company was not touched
    const [sso] = await admin(`SELECT "oidcConfig" AS c FROM auth."ssoProvider" WHERE "organizationId" = $1`, [shop.id]);
    expect(await unseal([NEW], "sign-on", "oidc", sso!.c)).toBe("the config");
    // Every file shares one database, and the sign-in library opens every company's sign-on row: one sealed with this file's key would break the next file.
    await admin(`DELETE FROM auth."ssoProvider" WHERE "organizationId" = $1`, [shop.id]);
    let signed = "";
    const [job] = await webhookJobs(after(), { id: crypto.randomUUID(), companyId: shop.id, topic: "close.report_ready", body: { period: "2026-03" }, correlationId: "", at: "" });
    await sendWebhook(after(), job!, async (_u, init) => { const h = init!.headers as Record<string, string>; signed = `${h["webhook-signature"]}|${h["webhook-id"]}.${h["webhook-timestamp"]}.${init!.body}`; return new Response(null, { status: 200 }); });
    const { createHmac } = await import("node:crypto"), [got, text] = signed.split("|");
    expect(got).toBe(`v1,${createHmac("sha256", Buffer.from(secret.slice(6), "base64")).update(text!).digest("base64")}`); // the customer keeps the secret they were given
  });
  it("links and masked text made before the change work until the old key goes", async () => {
    const shop = await makeShop(), reviewer = await shop.as("reviewer"), old = before();
    const p = await old.door.command(await shop.as("owner"), "post_entry", expense("900.00"), "keys-0001") as { proposalId: string };
    const link = (await createApprovalLink(old, await shop.as("owner"), p.proposalId, reviewer.userId)).split("/approve/")[1]!, upload = (await uploadLink(old, reviewer)).url.split("/upload/")[1]!, masked = await protect(hiding(OLD), shop.id, "conversation", "Call Amina Example");
    expect((await readApprovalLink(during(), link)).companyId).toBe(shop.id);
    await checkUploadLink(during(), reviewer, upload);
    expect(masked.text).not.toContain("Amina");
    expect(await restore(during(), shop.id, masked.map!, masked.text)).toBe("Call Amina Example");
    await expect(readApprovalLink(after(), link)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(checkUploadLink(after(), reviewer, upload)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
