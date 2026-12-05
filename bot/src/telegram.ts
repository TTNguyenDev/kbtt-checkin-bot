export type Kb = { text: string; callback_data: string }[][];

export const esc = (s: string | number | undefined) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export class Tg {
  private token: string;
  constructor(token: string) {
    this.token = (token ?? "").trim();
  }

  async call(method: string, payload: Record<string, unknown>): Promise<any> {
    const res = await fetch(`https://api.telegram.org/bot${this.token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    }).catch((e) => e as Error);
    if (res instanceof Error) {
      console.log(`telegram ${method} failed: ${res.message}`);
      return { ok: false, description: res.message };
    }
    const json: any = await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
    if (!json.ok) console.log(`telegram ${method} failed: ${json.description}`);
    return json;
  }

  send(chatId: number | string, text: string, kb?: Kb) {
    return this.call("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...(kb ? { reply_markup: { inline_keyboard: kb } } : {}),
    });
  }

  edit(chatId: number | string, messageId: number, text: string, kb?: Kb) {
    return this.call("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: { inline_keyboard: kb ?? [] },
    });
  }

  answer(callbackId: string, text?: string) {
    return this.call("answerCallbackQuery", { callback_query_id: callbackId, ...(text ? { text } : {}) });
  }
}
