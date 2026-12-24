// Puts one exact version of the model beside the service, so a cold start never downloads anything.
// It runs when the image is built, or by hand with `npm run weights`. About 945 MB.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const MODEL = "openai/privacy-filter", REVISION = "7ffa9a043d54d1be65afb281eddf0ffbe629385b";
const FILES = ["config.json", "tokenizer.json", "tokenizer_config.json", "viterbi_calibration.json", "onnx/model_q4.onnx", "onnx/model_q4.onnx_data"];
const sha256 = async (path: string) => { const h = createHash("sha256"); await pipeline(createReadStream(path), h); return h.digest("hex"); };

const list = (await (await fetch(`https://huggingface.co/api/models/${MODEL}/tree/${REVISION}?recursive=true`)).json()) as { path: string; size: number; lfs?: { oid: string } }[];
for (const file of FILES) {
  const known = list.find((f) => f.path === file), to = fileURLToPath(new URL(`./models/${MODEL}/${file}`, import.meta.url));
  if (!known) throw new Error(`${file} isn't in this version of the model.`);
  if (existsSync(to) && statSync(to).size === known.size) continue;
  mkdirSync(dirname(to), { recursive: true });
  const r = await fetch(`https://huggingface.co/${MODEL}/resolve/${REVISION}/${file}`);
  if (!r.ok || !r.body) throw new Error(`${file}: ${r.status}`);
  await pipeline(Readable.fromWeb(r.body as never), createWriteStream(`${to}.part`));
  if (known.lfs && (await sha256(`${to}.part`)) !== known.lfs.oid) throw new Error(`${file} isn't the file its publisher lists.`);
  renameSync(`${to}.part`, to);
  console.log(file, known.size);
}
