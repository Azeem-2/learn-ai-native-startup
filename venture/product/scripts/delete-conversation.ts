// Erases one person's conversation with the worker, and prints the proof.
//   node scripts/delete-conversation.ts --company <id> --user <id> --channel whatsapp --reason "Asked for on ..."
import { callOps, option } from "./operator.ts";
console.log(JSON.stringify(await callOps(`companies/${encodeURIComponent(option("company"))}/erase-conversation`, { user_id: option("user"), channel: option("channel"), reason: option("reason") }), null, 2));
