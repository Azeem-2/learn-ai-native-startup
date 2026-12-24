// npm run local:db. A database for `cf dev` on this computer: real Postgres (PGlite) in memory, with all our
// migrations. It starts empty and forgets everything when it stops. Never put real data in it.
import setup, { PORT } from "../test/support/database.ts";

const stop = await setup();
console.log(`Ready on postgres://postgres:postgres@127.0.0.1:${PORT}/postgres. Press Ctrl+C to stop it.`);
process.on("SIGINT", () => void stop().then(() => process.exit(0)));
