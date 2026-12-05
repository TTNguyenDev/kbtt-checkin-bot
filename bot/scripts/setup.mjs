// Connect a deployed Worker to Telegram (webhook + command menus).
// Usage: node scripts/setup.mjs dev|prod
import { readEnv, target } from "./env.mjs";

const t = target(process.argv[2]);
const env = readEnv(t.file);
const base = `https://${t.worker}.chrisngg.workers.dev`;
// Pass --drop to discard Telegram updates that queued up while the bot was offline.
const drop = process.argv.includes("--drop") ? "?drop=1" : "";
const res = await fetch(`${base}/setup${drop}`, { method: "POST", headers: { "X-Setup-Key": env.SETUP_KEY ?? "" } });
if (!res.ok) {
  console.error(`${base}/setup -> HTTP ${res.status}. Deployed? Secrets uploaded?`);
  process.exit(1);
}
const r = await res.json();
console.log(JSON.stringify({ worker: t.worker, bot: r.bot, webhook: r.webhook?.ok ?? r.webhook, commands: r.commands, kbttBase: r.kbttBase, tokenCheck: r.tokenCheck }, null, 2));
process.exit(r.webhook?.ok ? 0 : 1);
