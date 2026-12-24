// npm run build:screens. Bundles each screen into one self-contained piece: no outside script, font or image.
import { readFileSync, writeFileSync } from "node:fs";
import { build, type PluginBuild } from "esbuild";

const at = (p: string) => new URL(`../${p}`, import.meta.url);
// Zod carries its messages in fifty languages. Our screens show none of them, so only English goes in.
const englishOnly = { name: "english-only", setup(b: PluginBuild) { b.onLoad({ filter: /zod.v4.locales.[\w-]+\.js$/ }, ({ path }) => /(en|index)\.js$/.test(path) ? null : { contents: "export default () => ({ localeError: () => undefined })" }); } };
const bundle = async (entry: string) => {
  const out = await build({ entryPoints: [at(entry).pathname.replace(/^\/(\w:)/, "$1")], bundle: true, minify: true, write: false, format: "iife", target: "es2022", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, legalComments: "none", plugins: [englishOnly] });
  return out.outputFiles[0]!.text.replaceAll("</script", "<\\/script");
};
const css = readFileSync(at("src/screens/screens.css"), "utf8").replace(/\n/g, "");
const [app, web] = await Promise.all([bundle("src/screens/app.tsx"), bundle("src/screens/web.tsx")]);
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ledger Desk</title><style>${css}</style></head><body><div id="root"></div><script>${app}</script></body></html>`;
writeFileSync(at("src/screens/screens.generated.json"), JSON.stringify({ app: html, web, css }));
console.log(`Screens built: ${(html.length / 1024).toFixed(0)} KB in AI apps, ${(web.length / 1024).toFixed(0)} KB on our page.`);
