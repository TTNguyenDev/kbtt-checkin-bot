// Shared helpers for the dev/prod env files. Never prints secret values.
import { readFileSync } from "node:fs";

export const KEYS = ["TELEGRAM_TOKEN", "OWNER_CHAT_ID", "KBTT_USER", "KBTT_PASS", "ENC_KEY", "WEBHOOK_SECRET", "SETUP_KEY"];
export const TARGETS = {
  dev: { file: ".env.dev", worker: "kbtt-bot-dev", envFlag: ["--env="] },
  prod: { file: ".env.prod", worker: "kbtt-bot-prod", envFlag: ["--env", "prod"] },
};

export function target(name) {
  const t = TARGETS[name];
  if (!t) {
    console.error(`Usage: node ${process.argv[1]} dev|prod`);
    process.exit(1);
  }
  return t;
}

/** Parse KEY=value lines. Values may be wrapped in single or double quotes; no $ expansion. */
export function readEnv(file) {
  const out = {};
  for (const raw of readFileSync(new URL(`../${file}`, import.meta.url), "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 0) continue;
    let v = line.slice(i + 1).trim();
    if ((v.startsWith("'") && v.endsWith("'")) || (v.startsWith('"') && v.endsWith('"'))) v = v.slice(1, -1);
    out[line.slice(0, i).trim()] = v;
  }
  return out;
}

/** Exit with a list of missing/odd keys (names only). */
export function check(env, file) {
  const missing = KEYS.filter((k) => !env[k]);
  const extra = Object.keys(env).filter((k) => !KEYS.includes(k));
  if (extra.length) console.warn(`Ignoring unknown keys in ${file}: ${extra.join(", ")}`);
  if (missing.length) {
    console.error(`${file} is missing values for: ${missing.join(", ")}`);
    process.exit(1);
  }
  if (!/^\d{6,}:[A-Za-z0-9_-]{30,}$/.test(env.TELEGRAM_TOKEN)) {
    console.error(`${file}: TELEGRAM_TOKEN doesn't look like a BotFather token (digits:letters).`);
    process.exit(1);
  }
  if (!/^\d+$/.test(env.OWNER_CHAT_ID)) {
    console.error(`${file}: OWNER_CHAT_ID should be digits only.`);
    process.exit(1);
  }
}
