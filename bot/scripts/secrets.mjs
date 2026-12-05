// Upload .env.dev or .env.prod to the matching Worker as secrets.
// Usage: node scripts/secrets.mjs dev|prod
import { spawnSync } from "node:child_process";
import { KEYS, check, readEnv, target } from "./env.mjs";

const t = target(process.argv[2]);
const env = readEnv(t.file);
check(env, t.file);
const payload = JSON.stringify(Object.fromEntries(KEYS.map((k) => [k, env[k]])));
console.log(`Uploading ${KEYS.length} secrets from ${t.file} to ${t.worker}: ${KEYS.join(", ")}`);
// Secrets go through stdin, never the command line or a temp file.
const r = spawnSync("npx", ["wrangler", "secret", "bulk", ...t.envFlag], {
  input: payload,
  stdio: ["pipe", "inherit", "inherit"],
  cwd: new URL("..", import.meta.url),
});
process.exit(r.status ?? 1);
