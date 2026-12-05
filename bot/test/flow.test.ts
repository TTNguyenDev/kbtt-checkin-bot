// End-to-end conversation test with in-memory KV and mocked Telegram + KBTT.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bot } from "../src/bot";
import type { Env } from "../src/types";

const NOW = Date.parse("2026-12-05T07:00:00Z"); // 14:00 Vietnam
const OWNER = 111;
const GUEST = 222;

class FakeKV {
  m = new Map<string, string>();
  async get(k: string, type?: string) {
    const v = this.m.get(k);
    if (v == null) return null;
    return type === "json" ? JSON.parse(v) : v;
  }
  async put(k: string, v: string) {
    this.m.set(k, v);
  }
  async delete(k: string) {
    this.m.delete(k);
  }
  async list({ prefix = "" }: { prefix?: string }) {
    return { keys: [...this.m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true };
  }
}

let tgCalls: { method: string; body: any }[];
let kbttCalls: { path: string; body: any }[];
let checkoutResponses: any[];

function mockFetch() {
  let msgId = 1;
  return vi.fn(async (input: any, init?: any) => {
    const url = String(input);
    const body = init?.body;
    const json = (o: any) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json" } });
    if (url.startsWith("https://api.telegram.org/")) {
      const method = url.split("/").pop()!;
      tgCalls.push({ method, body: body ? JSON.parse(body) : {} });
      return json({ ok: true, result: { message_id: msgId++, username: "test_bot" } });
    }
    const path = new URL(url).pathname;
    if (path.endsWith("/oauth/token")) {
      kbttCalls.push({ path, body: Object.fromEntries(new URLSearchParams(String(body))) });
      return json({ code: "200", data: { AccessToken: "tok", RefreshToken: "ref", Exp: NOW / 1000 + 3600 } });
    }
    if (path.endsWith("/dm-qt/3th/get-all")) {
      return json({ code: "200", data: [
        { maQT: "USA", tenQT: "Hoa Kỳ", tenQTEn: "United States of America" },
        { maQT: "D", tenQT: "CH Liên bang Đức", tenQTEn: "Germany" },
      ] });
    }
    kbttCalls.push({ path, body: JSON.parse(String(body)) });
    if (path.endsWith("/doi-ngay-tra-phong")) return json(checkoutResponses.shift() ?? { code: "200", message: "Thành công" });
    return json({ code: "200", message: "Thành công", data: null });
  });
}

const env = (): Env => ({
  KV: new FakeKV() as unknown as KVNamespace,
  KBTT_BASE: "https://api-kbtt.ai-vlab.com",
  TELEGRAM_TOKEN: "t",
  OWNER_CHAT_ID: String(OWNER),
  KBTT_USER: "u",
  KBTT_PASS: "p",
  ENC_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(7))),
  WEBHOOK_SECRET: "w",
  SETUP_KEY: "s",
});

const msg = (chat: number, text: string, language_code?: string) => ({
  message: { chat: { id: chat, type: "private" }, from: { id: chat, language_code }, text },
});
const tap = (chat: number, data: string) => ({ callback_query: { id: "cb", data, from: { id: chat }, message: { chat: { id: chat }, message_id: 99 } } });
const sentTo = (chat: number) => tgCalls.filter((c) => c.method === "sendMessage" && String(c.body.chat_id) === String(chat));
const lastText = (chat: number) => sentTo(chat).at(-1)?.body.text as string;
const buttons = (chat: number) => (sentTo(chat).at(-1)?.body.reply_markup?.inline_keyboard ?? []).flat().map((b: any) => b.callback_data);

describe("guest check-in → owner approval → checkout", () => {
  let e: Env;
  let bot: Bot;
  beforeEach(() => {
    tgCalls = [];
    kbttCalls = [];
    checkoutResponses = [];
    vi.stubGlobal("fetch", mockFetch());
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    e = env();
    bot = new Bot(e, () => NOW);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  async function fillCheckin() {
    await bot.handle(msg(OWNER, "/invite 101"));
    const code = lastText(OWNER).match(/start=([A-Z0-9]+)/)![1];
    await bot.handle(msg(GUEST, `/start ${code}`));
    expect(lastText(GUEST)).toContain("full name");
    await bot.handle(msg(GUEST, "Alex Smith"));
    await bot.handle(msg(GUEST, "usa"));
    expect(buttons(GUEST)).toContain("qt:USA");
    await bot.handle(tap(GUEST, "qt:USA"));
    await bot.handle(msg(GUEST, "B12345678"));
    await bot.handle(tap(GUEST, "sx:M"));
    await bot.handle(msg(GUEST, "15/05/1990"));
    await bot.handle(tap(GUEST, "day:0"));
    await bot.handle(msg(GUEST, "13:30"));
    await bot.handle(msg(GUEST, "08/12/2026"));
    await bot.handle(msg(GUEST, "30/01/2027"));
    expect(buttons(GUEST)).toContain("room");
    await bot.handle(tap(GUEST, "room"));
    expect(lastText(GUEST)).toContain("Please check the details");
    expect(lastText(GUEST)).toContain("ALEX SMITH");
  }

  it("rejects bad input with a friendly message and keeps the step", async () => {
    await bot.handle(msg(OWNER, "/invite 101"));
    const code = lastText(OWNER).match(/start=([A-Z0-9]+)/)![1];
    await bot.handle(msg(GUEST, `/start ${code}`));
    await bot.handle(msg(GUEST, "Alex"));
    await bot.handle(tap(GUEST, "qt:USA"));
    await bot.handle(msg(GUEST, "AB-12"));
    expect(lastText(GUEST)).toContain("letters and digits");
  });

  it("refuses /checkin without an invite and blocks reused invites", async () => {
    await bot.handle(msg(GUEST, "/checkin"));
    expect(lastText(GUEST)).toContain("invite link");
    await bot.handle(msg(OWNER, "/invite 102"));
    const code = lastText(OWNER).match(/start=([A-Z0-9]+)/)![1];
    await bot.handle(msg(GUEST, `/start ${code}`));
    await bot.handle(msg(333, `/start ${code}`));
    expect(lastText(333)).toContain("already used");
  });

  it("submits API 4 on approval, then API 13 on checkout", async () => {
    await fillCheckin();
    await bot.handle(tap(GUEST, "ok"));
    // Owner gets a review card with approve/reject
    const card = sentTo(OWNER).at(-1)!.body;
    expect(card.text).toContain("Check-in request");
    const approve = card.reply_markup.inline_keyboard.flat().find((b: any) => b.callback_data.startsWith("ap:")).callback_data;

    // Guest can't press owner buttons
    await bot.handle(tap(GUEST, approve));
    expect(kbttCalls.filter((c) => c.path.endsWith("/kbtt-3th"))).toHaveLength(0);

    await bot.handle(tap(OWNER, approve));
    const submit = kbttCalls.find((c) => c.path === "/client-service/kbtt/kbtt-3th")!;
    expect(submit.body).toEqual([
      {
        hoTen: "ALEX SMITH", quocTich: "USA", soHoChieu: "B12345678", gioiTinh: "M", loaiNgayThangNamSinh: "D",
        ngayThangNamSinhStr: "1990-05-15", ngayDenCsltStr: "2026-12-05 13:30:00", ngayDiDuKienStr: "2026-12-08 12:00:00",
        soPhong: "101", thoiHanTamTruStr: "2027-01-30 23:59:59",
      },
    ]);
    expect(kbttCalls.find((c) => c.path.endsWith("/oauth/token"))!.body["grant-type"]).toBe("api_cslt");
    expect(lastText(GUEST)).toContain("now registered");

    // Owner sees the guest as active
    await bot.handle(msg(OWNER, "/active"));
    expect(lastText(OWNER)).toContain("ALEX SMITH");

    // Guest leaves early; first API attempt fails (record not yet processed), retry succeeds
    checkoutResponses = [{ code: "400", message: "không đang tạm trú" }, { code: "200", message: "Thành công" }];
    await bot.handle(msg(GUEST, "/checkout"));
    await bot.handle(tap(GUEST, "co:yes"));
    const coCard = sentTo(OWNER).at(-1)!.body;
    expect(coCard.text).toContain("Early checkout request");
    const coApprove = coCard.reply_markup.inline_keyboard.flat().find((b: any) => b.callback_data.startsWith("ap:")).callback_data;
    await bot.handle(tap(OWNER, coApprove));
    const edited = tgCalls.filter((c) => c.method === "editMessageText").at(-1)!.body;
    expect(edited.text).toContain("failed");
    expect(edited.reply_markup.inline_keyboard.flat().map((b: any) => b.text)).toContain("🔁 Retry");
    await bot.handle(tap(OWNER, coApprove));
    const co = kbttCalls.filter((c) => c.path.endsWith("/doi-ngay-tra-phong"));
    expect(co.at(-1)!.body).toEqual([{ loai: "TS", soHc: "B12345678", quocTich: "USA" }]);
    expect(lastText(GUEST)).toContain("check-out has been recorded");
    await bot.handle(msg(OWNER, "/active"));
    expect(lastText(OWNER)).toContain("No guests");
  });

  it("owner can send back for fixing; resubmission reuses the request", async () => {
    await fillCheckin();
    await bot.handle(tap(GUEST, "ok"));
    const card = sentTo(OWNER).at(-1)!.body;
    const fx = card.reply_markup.inline_keyboard.flat().find((b: any) => b.callback_data.startsWith("fx:")).callback_data;
    const id = fx.slice(3);
    await bot.handle(tap(OWNER, fx));
    expect(lastText(GUEST)).toContain("asked you to check");
    await bot.handle(tap(GUEST, "ed:passport"));
    await bot.handle(msg(GUEST, "C7654321"));
    expect(lastText(GUEST)).toContain("C7654321");
    await bot.handle(tap(GUEST, "ok"));
    expect(sentTo(OWNER).at(-1)!.body.text).toContain(`#${id}`);
    expect(sentTo(OWNER).at(-1)!.body.text).toContain("C7654321");
  });

  it("stores guest data encrypted", async () => {
    await fillCheckin();
    await bot.handle(tap(GUEST, "ok"));
    const raw = [...(e.KV as unknown as FakeKV).m.values()].join(" ");
    expect(raw).not.toContain("B12345678");
    expect(raw).not.toContain("ALEX");
  });

  it("blocks Vietnamese nationality (API 4 is for foreigners only)", async () => {
    await bot.handle(msg(OWNER, "/checkin 101"));
    await bot.handle(msg(OWNER, "Nguyen Van A"));
    await bot.handle(msg(OWNER, "vietnam"));
    expect(lastText(OWNER)).toContain("foreign");
    expect(buttons(OWNER)).not.toContain("qt:VNM");
    await bot.handle(tap(OWNER, "qt:VNM"));
    expect(lastText(OWNER)).toContain("foreign");
  });

  it("speaks Vietnamese to a guest whose Telegram is in Vietnamese, and /language switches", async () => {
    await bot.handle(msg(OWNER, "/invite 101"));
    const code = lastText(OWNER).match(/start=([A-Z0-9]+)/)![1];
    await bot.handle(msg(GUEST, `/start ${code}`, "vi"));
    expect(sentTo(GUEST).at(-2)!.body.text).toContain("Chào mừng");
    expect(lastText(GUEST)).toContain("Họ và tên");
    await bot.handle(msg(GUEST, "Alex", "vi"));
    await bot.handle(msg(GUEST, "đức", "vi"));
    const natBtn = sentTo(GUEST).at(-1)!.body.reply_markup.inline_keyboard.flat()[0];
    expect(natBtn).toEqual({ text: "CH Liên bang Đức (D)", callback_data: "qt:D" });
    await bot.handle(tap(GUEST, "qt:D"));
    await bot.handle(msg(GUEST, "AB-1", "vi"));
    expect(lastText(GUEST)).toContain("Số hộ chiếu chỉ gồm");
    // Switch to English mid-form: the current question is asked again in English
    await bot.handle(tap(GUEST, "lang:en"));
    expect(lastText(GUEST)).toContain("passport number");
    await bot.handle(msg(GUEST, "/language"));
    expect(buttons(GUEST)).toEqual(["lang:en", "lang:vi"]);
  });

  it("owner cards follow the owner's language", async () => {
    await bot.handle(tap(OWNER, "lang:vi"));
    await fillCheckin();
    await bot.handle(tap(GUEST, "ok"));
    const card = sentTo(OWNER).at(-1)!.body;
    expect(card.text).toContain("Yêu cầu khai báo tạm trú");
    expect(card.reply_markup.inline_keyboard.flat().map((b: any) => b.text)).toContain("✅ Duyệt & gửi");
    // The guest (English) still gets English
    expect(lastText(GUEST)).toContain("Sent to your host");
  });
});

