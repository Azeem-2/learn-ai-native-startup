// npm run build:openapi. Writes openapi.json from the same table and schemas the API runs on.
import { z } from "zod";
import { ROUTES } from "../src/api/v1.ts";
import { MAY } from "../src/core/roles.ts";
import { WORKERS } from "../src/platform/registry.ts";
import { TOOLS, type ToolDef } from "../src/tools/index.ts";
import { writeFileSync } from "node:fs";
import { openApi } from "../src/api/v1.ts";

const doc = openApi("https://your-address.example"); // the running Worker answers with its own address
writeFileSync(new URL("../openapi.json", import.meta.url), `${JSON.stringify(doc, null, 2)}\n`);
console.log(`openapi.json: ${Object.keys(doc.paths).length} addresses.`);

// The same tools as a table to read. Made from the code, so it can't drift from it.
const list = (TOOLS as readonly ToolDef[]).map((t) => {
  const input = Object.keys((z.toJSONSchema(t.input, { io: "input", unrepresentable: "any" }) as { properties?: object }).properties ?? {}).join(", "), route = ROUTES.find((r) => r.tool === t.name);
  const where = [WORKERS.bookkeeper.tools.includes(t.name as never) && "worker", WORKERS["ai-app"].tools.includes(t.name as never) && "AI apps", route && `API \`${route.method} ${route.path}\``].filter(Boolean).join(", ");
  return `| \`${t.name}\` | ${t.description.split(/(?<=\.) /)[0]} | ${input || "none"} | ${MAY[t.permission]} | ${t.readOnly ? "reads" : "writes"}${t.screen ? ", opens a screen" : ""} | ${where} |`;
});
writeFileSync(new URL("../docs/as-built/tools.md", import.meta.url), `# The tools, as built

\`npm run build:openapi\` makes this from the code. **Your own \`docs/mcp-tools.md\` (step 21) is still yours to write**, and may say these are the wrong tools.

| Tool | What it does | Takes | Lowest role | Effect | Where |
| --- | --- | --- | --- | --- | --- |
${list.join("\n")}

Only in the MCP server: \`answer_request\` (reviewer, writes, always asks the person to confirm outside the model), and \`job_status\` for apps that can't follow a task. Receipts are sent on a page of ours, never through the chat.

No tool takes a company, a user or a role. Nothing deletes. A write needs the \`books:write\` scope as well as the role.
`);
