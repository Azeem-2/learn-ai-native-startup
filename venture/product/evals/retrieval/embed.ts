// Records real embeddings once, so the check in CI needs no key and no model.
//   node evals/retrieval/embed.ts     downloads the same open model Workers AI serves (bge-m3, 570 MB) and runs it here
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { Readable } from "node:stream";
import { pipeline as pipe } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { piecesOf } from "../../src/search/documents.ts";

const here = (p: string) => new URL(p, import.meta.url), MODEL = "Xenova/bge-m3", REVISION = "4de13258303883538bd53b696b452bf8099f0858";
export const idOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);
for (const f of ["config.json", "tokenizer.json", "tokenizer_config.json", "onnx/model_quantized.onnx"]) {
  const to = fileURLToPath(here(`./models/${MODEL}/${f}`));
  if (existsSync(to)) continue;
  mkdirSync(dirname(to), { recursive: true });
  const r = await fetch(`https://huggingface.co/${MODEL}/resolve/${REVISION}/${f}`);
  if (!r.ok || !r.body) throw new Error(`${f}: ${r.status}`);
  await pipe(Readable.fromWeb(r.body as never), createWriteStream(`${to}.part`)); renameSync(`${to}.part`, to);
}
const { env, pipeline } = (await import(pathToFileURL(createRequire(here("../../privacy-filter/package.json")).resolve("@huggingface/transformers")).href)) as any;
env.allowRemoteModels = false; env.localModelPath = fileURLToPath(here("./models/"));
const extract = await pipeline("feature-extraction", MODEL, { device: "cpu", dtype: "q8" });
const texts = [...readdirSync(here("./documents/")).flatMap((f) => piecesOf(readFileSync(here(`./documents/${f}`), "utf8")).map((p) => p.body)), ...readFileSync(here("./questions.jsonl"), "utf8").trim().split("\n").map((l) => (JSON.parse(l) as { q: string }).q)];
const vectors: Record<string, string> = {};
for (const t of texts) vectors[idOf(t)] = Buffer.from(new Float32Array((await extract(t, { pooling: "cls", normalize: true })).data).buffer).toString("base64");
writeFileSync(here("./vectors.json"), JSON.stringify({ model: `${MODEL}@${REVISION}, 8-bit weights`, vectors }, null, 0));
console.log(`${texts.length} texts embedded.`);
