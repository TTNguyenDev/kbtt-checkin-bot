import type { Env } from "./types";
import { Bot } from "./bot";
import { Tg } from "./telegram";
import { LANGS, t as tr, type Key, type Lang } from "./i18n";

async function setup(env: Env, origin: string): Promise<Response> {
  const tg = new Tg(env.TELEGRAM_TOKEN);
  const me = await tg.call("getMe", {});
  if (me?.result?.username) await env.KV.put("botname", me.result.username);
  const webhook = await tg.call("setWebhook", {
    url: `${origin}/webhook`,
    secret_token: env.WEBHOOK_SECRET,
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: true,
  });
  // Command menus: English by default, Vietnamese for Telegram apps set to Vietnamese.
  const guestKeys = ["checkin", "checkout", "cancel", "language", "help"] as const;
  const ownerKeys = ["invite", "pending", "active", "reject", "checkin", "checkout", "cancel", "language", "whoami", "help"] as const;
  const menu = (keys: readonly string[], lang: Lang) => keys.map((k) => ({ command: k, description: tr(lang, `cmd.${k}` as Key) }));
  const commands: Record<string, unknown> = {};
  for (const lang of LANGS) {
    const lc = lang === "en" ? {} : { language_code: lang };
    commands[`guest_${lang}`] = (await tg.call("setMyCommands", { commands: menu(guestKeys, lang), ...lc })).ok;
    if (env.OWNER_CHAT_ID) {
      commands[`owner_${lang}`] = (await tg.call("setMyCommands", {
        scope: { type: "chat", chat_id: Number(env.OWNER_CHAT_ID) },
        commands: menu(ownerKeys, lang),
        ...lc,
      })).ok;
    }
  }
  const ownerCommands = env.OWNER_CHAT_ID ? "set" : "OWNER_CHAT_ID not set";
  const t = (env.TELEGRAM_TOKEN ?? "").trim();
  const tokenCheck = {
    length: t.length,
    looksValid: /^\d{6,}:[A-Za-z0-9_-]{30,}$/.test(t),
    startsWithBot: /^bot/i.test(t),
    hasWhitespaceInside: /\s/.test(t),
    hasQuotes: /["']/.test(t),
  };
  return Response.json({ bot: me?.result?.username ?? me, webhook, commands, ownerCommands, kbttBase: env.KBTT_BASE, tokenCheck });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/webhook" && req.method === "POST") {
      if (!env.WEBHOOK_SECRET || req.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) {
        return new Response("forbidden", { status: 403 });
      }
      const update = await req.json();
      try {
        await new Bot(env).handle(update);
      } catch (e) {
        console.error("update failed", e);
      }
      return new Response("ok"); // always 200 so Telegram doesn't retry forever
    }
    if (url.pathname === "/setup" && env.SETUP_KEY && url.searchParams.get("key") === env.SETUP_KEY) {
      return setup(env, url.origin);
    }
    return new Response("Not found", { status: 404 });
  },

  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(new Bot(env).remindPending());
  },
};
