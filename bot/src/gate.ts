// One Durable Object instance ("main") that runs every Telegram update and cron run one at a time.
// This makes double taps, re-delivered updates and parallel webhooks safe: an Approve tap can never
// overlap another Approve, and an update_id that was already seen is ignored.
import type { Env } from "./types";
import { Bot } from "./bot";

const SEEN_MAX = 500;

export class Gate {
  private chain: Promise<unknown> = Promise.resolve();
  private seen: Promise<number[]> | null = null;

  constructor(private state: DurableObjectState, private env: Env) {}

  async fetch(req: Request): Promise<Response> {
    const body: any = await req.json();
    if (body?.cron) {
      await this.run(() => new Bot(this.env).remindPending());
      return new Response("ok");
    }
    const id = Number(body?.update_id);
    if (Number.isFinite(id)) {
      // Every request awaits the same load, then checks and records synchronously,
      // so a concurrent duplicate can't slip in between.
      this.seen ??= this.state.storage.get<number[]>("seen").then((v) => v ?? []);
      const seen = await this.seen;
      if (seen.includes(id)) return new Response("duplicate");
      seen.push(id);
      if (seen.length > SEEN_MAX) seen.splice(0, seen.length - SEEN_MAX);
      await this.state.storage.put("seen", seen);
    }
    await this.run(() => new Bot(this.env).handle(body));
    return new Response("ok");
  }

  /** Queue work behind whatever is running; errors are logged, never break the queue. */
  private run(fn: () => Promise<unknown>) {
    const next = this.chain.then(fn).catch((e) => console.error("gate task failed", e));
    this.chain = next;
    return next;
  }
}
