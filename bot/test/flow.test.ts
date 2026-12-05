// End-to-end conversation test with in-memory KV and mocked Telegram + KBTT.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bot } from "../src/bot";
import { Gate } from "../src/gate";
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
let submitResponses: (any | (() => Response))[];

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
    const next = submitResponses.shift();
    if (typeof next === "function") return next();
    return json(next ?? { code: "200", message: "Thành công", data: null });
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
const buttons = (chat: number): string[] => (sentTo(chat).at(-1)?.body.reply_markup?.inline_keyboard ?? []).flat().map((b: any) => b.callback_data);

describe("guest check-in → owner approval → checkout", () => {
  let e: Env;
  let bot: Bot;
  beforeEach(() => {
    tgCalls = [];
    kbttCalls = [];
    checkoutResponses = [];
    submitResponses = [];
    vi.stubGlobal("fetch", mockFetch());
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    e = env();
    bot = new Bot(e, () => NOW);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  async function fillCheckin(passport = "B12345678", name = "Alex Smith", start: "invite" | "checkin" | "none" = "invite") {
    if (start === "invite") {
      await bot.handle(msg(OWNER, "/invite 101"));
      const code = lastText(OWNER).match(/start=([A-Z0-9]+)/)![1];
      await bot.handle(msg(GUEST, `/start ${code}`));
    } else if (start === "checkin") {
      await bot.handle(msg(GUEST, "/checkin"));
    }
    expect(lastText(GUEST)).toContain("full name");
    await bot.handle(msg(GUEST, name));
    await bot.handle(msg(GUEST, "usa"));
    expect(buttons(GUEST)).toContain("qt:USA");
    await bot.handle(tap(GUEST, "qt:USA"));
    await bot.handle(msg(GUEST, passport));
    await bot.handle(tap(GUEST, "sx:M"));
    await bot.handle(msg(GUEST, "15/05/1990"));
    expect(buttons(GUEST)).toEqual(["day:2026-12-05", "day:2026-12-04"]);
    await bot.handle(tap(GUEST, "day:2026-12-05"));
    await bot.handle(msg(GUEST, "13:30"));
    await bot.handle(msg(GUEST, "08/12/2026"));
    await bot.handle(msg(GUEST, "30/01/2027"));
    expect(buttons(GUEST)).toContain("room");
    await bot.handle(tap(GUEST, "room"));
    expect(lastText(GUEST)).toContain("Please check the details");
    expect(lastText(GUEST)).toContain(name.toUpperCase());
  }

  const cardButtons = (body: any): string[] => (body.reply_markup?.inline_keyboard ?? []).flat().map((b: any) => b.callback_data as string);
  const lastCard = () => {
    const c = tgCalls.filter((c) => (c.method === "sendMessage" || c.method === "editMessageText") && String(c.body.chat_id) === String(OWNER)).at(-1)!;
    return c.body;
  };
  async function submitAndGetId() {
    await bot.handle(tap(GUEST, "ok"));
    return cardButtons(sentTo(OWNER).at(-1)!.body).find((d) => d.startsWith("ap:"))!.slice(3);
  }
  const submits = () => kbttCalls.filter((c) => c.path === "/client-service/kbtt/kbtt-3th");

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
    const yes = buttons(GUEST).find((d: string) => d.startsWith("co:") && d !== "co:no");
    await bot.handle(tap(GUEST, yes!));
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

  // ---------- audit fixes ----------
  it("H1: an unreadable HTTP 200 reply is NOT success; owner can mark it filed after checking the portal", async () => {
    await fillCheckin();
    const id = await submitAndGetId();
    submitResponses = [() => new Response("<html>Maintenance</html>", { status: 200 })];
    await bot.handle(tap(OWNER, `ap:${id}`));
    expect(lastCard().text).toContain("Outcome unknown");
    expect(lastText(GUEST)).not.toContain("now registered");
    expect(cardButtons(lastCard())).toEqual([`mf:${id}`, `ap:${id}`, `rj:${id}`]);
    await bot.handle(tap(OWNER, `mf:${id}`));
    expect(submits()).toHaveLength(1); // marking as filed sends nothing
    expect(lastText(GUEST)).toContain("now registered");
    await bot.handle(msg(OWNER, "/active"));
    expect(lastText(OWNER)).toContain("ALEX SMITH");
  });

  it("H1: a network error is 'unknown', a code 400 is 'failed'", async () => {
    await fillCheckin();
    const id = await submitAndGetId();
    submitResponses = [() => { throw new TypeError("network down"); }];
    await bot.handle(tap(OWNER, `ap:${id}`));
    expect(lastCard().text).toContain("Outcome unknown");
    submitResponses = [{ code: "400", message: "Sai dữ liệu" }];
    await bot.handle(tap(OWNER, `ap:${id}`));
    expect(lastCard().text).toContain("Last submission failed");
    expect(lastCard().text).toContain("Sai dữ liệu");
  });

  it("H2: a second Approve tap never submits twice", async () => {
    await fillCheckin();
    const id = await submitAndGetId();
    await bot.handle(tap(OWNER, `ap:${id}`));
    await bot.handle(tap(OWNER, `ap:${id}`));
    expect(submits()).toHaveLength(1);
  });

  it("H2: a request stuck in 'submitting' blocks taps, then becomes 'unknown' (not resubmitted) when stale", async () => {
    await fillCheckin();
    const id = await submitAndGetId();
    const r = (await bot.getReq(id))!;
    r.status = "submitting";
    r.submittingAt = NOW;
    await bot.saveReq(r);
    await bot.handle(tap(OWNER, `ap:${id}`));
    expect(tgCalls.filter((c) => c.method === "answerCallbackQuery").at(-1)!.body.text).toContain("Already being submitted");
    expect(submits()).toHaveLength(0);
    const later = new Bot(e, () => NOW + 3 * 60_000);
    await later.handle(tap(OWNER, `ap:${id}`));
    expect(submits()).toHaveLength(0);
    expect(lastCard().text).toContain("Outcome unknown");
  });

  it("H2: the Gate ignores a re-delivered update_id and runs updates one at a time", async () => {
    await fillCheckin();
    const id = await submitAndGetId();
    const storage = new Map<string, unknown>();
    const state = { storage: { get: async (k: string) => storage.get(k), put: async (k: string, v: unknown) => void storage.set(k, v) } };
    const gate = new Gate(state as any, e);
    const upd = { update_id: 42, ...tap(OWNER, `ap:${id}`) };
    const req = () => new Request("https://gate/", { method: "POST", body: JSON.stringify(upd) });
    const [a, b] = await Promise.all([gate.fetch(req()), gate.fetch(req())]);
    expect([await a.text(), await b.text()].sort()).toEqual(["duplicate", "ok"]);
    expect(submits()).toHaveLength(1);
  });

  it("H3: after 'Ask guest to fix' the old card can't be approved; a fix after rejection is refused", async () => {
    await fillCheckin();
    const id = await submitAndGetId();
    await bot.handle(tap(OWNER, `fx:${id}`));
    expect(cardButtons(lastCard())).toEqual([`rj:${id}`]);
    await bot.handle(tap(OWNER, `ap:${id}`)); // e.g. from an old /pending card
    expect(submits()).toHaveLength(0);
    await bot.handle(tap(OWNER, `rj:${id}`));
    await bot.handle(tap(GUEST, "ed:passport"));
    await bot.handle(msg(GUEST, "C7654321"));
    await bot.handle(tap(GUEST, "ok"));
    expect(lastText(GUEST)).toContain("already handled");
    expect((await bot.getReq(id))!.status).toBe("rejected");
  });

  it("H3: 'Start over' during a fix keeps the same request id", async () => {
    await fillCheckin();
    const id = await submitAndGetId();
    await bot.handle(tap(OWNER, `fx:${id}`));
    await bot.handle(tap(GUEST, "restart"));
    await fillCheckin("C7654321", "Alex Smith", "none");
    await bot.handle(tap(GUEST, "ok"));
    expect(sentTo(OWNER).at(-1)!.body.text).toContain(`#${id}`);
    expect(cardButtons(sentTo(OWNER).at(-1)!.body)).toContain(`ap:${id}`);
  });

  it("M1: with two guests, /checkout lets one leave and keeps the other registered", async () => {
    await fillCheckin("B111", "Alex Smith");
    await bot.handle(tap(OWNER, `ap:${await submitAndGetId()}`));
    await fillCheckin("B222", "Bea Smith", "checkin");
    await bot.handle(tap(OWNER, `ap:${await submitAndGetId()}`));
    await bot.handle(msg(GUEST, "/checkout"));
    const btns = sentTo(GUEST).at(-1)!.body.reply_markup.inline_keyboard.flat();
    expect(btns.map((b: any) => b.callback_data)).toContain("co:all");
    const bea = btns.find((b: any) => b.text.includes("BEA")).callback_data;
    await bot.handle(tap(GUEST, bea));
    const coId = cardButtons(sentTo(OWNER).at(-1)!.body).find((d) => d.startsWith("ap:"))!;
    await bot.handle(tap(OWNER, coId));
    expect(kbttCalls.filter((c) => c.path.endsWith("/doi-ngay-tra-phong")).at(-1)!.body).toEqual([{ loai: "TS", soHc: "B222", quocTich: "USA" }]);
    await bot.handle(msg(OWNER, "/active"));
    const active = sentTo(OWNER).slice(-1).map((c) => c.body.text).join();
    expect(active).toContain("ALEX");
    expect(active).not.toContain("BEA");
  });

  it("M1/L2: owner's /checkout shows the active list, and 'Check out now' asks for confirmation", async () => {
    await fillCheckin();
    await bot.handle(tap(OWNER, `ap:${await submitAndGetId()}`));
    await bot.handle(msg(OWNER, "/checkout"));
    const oc = buttons(OWNER)[0];
    expect(oc).toMatch(/^oc:[0-9a-f]{16}:[0-9a-f]{16}$/);
    await bot.handle(tap(OWNER, oc));
    expect(lastCard().text).toContain("Check out <b>ALEX SMITH</b> now?");
    const before = kbttCalls.length;
    await bot.handle(tap(OWNER, oc.replace("oc:", "on:")));
    expect(kbttCalls.length).toBe(before);
    await bot.handle(tap(OWNER, oc.replace("oc:", "oy:")));
    expect(kbttCalls.filter((c) => c.path.endsWith("/doi-ngay-tra-phong"))).toHaveLength(1);
    expect(lastText(GUEST)).toContain("check-out has been recorded");
  });

  it("M2: KV key names contain no passport numbers or chat ids", async () => {
    await fillCheckin();
    await bot.handle(tap(OWNER, `ap:${await submitAndGetId()}`));
    await bot.handle(tap(GUEST, "lang:vi"));
    const keys = [...(e.KV as unknown as FakeKV).m.keys()].join(" ");
    expect(keys).toContain("stay:");
    expect(keys).not.toContain("B12345678");
    expect(keys).not.toContain(String(GUEST));
    expect(keys).not.toContain(String(OWNER));
  });

  it("M3: dates are shown with the month name; submitted cards hide the passport and birth date", async () => {
    await fillCheckin();
    expect(lastText(GUEST)).toContain("15 May 1990");
    const id = await submitAndGetId();
    await bot.handle(tap(OWNER, `ap:${id}`));
    expect(lastCard().text).toContain("Submitted");
    expect(lastCard().text).not.toContain("B12345678");
    expect(lastCard().text).toContain("B1•••••78");
    expect(lastCard().text).not.toContain("1990");
  });

  it("M4/L1: a stale Today/Yesterday button is refused; typing 'now' after Yesterday asks for a time", async () => {
    await bot.handle(msg(OWNER, "/checkin 101"));
    for (const a of ["Alex Smith", "usa"]) await bot.handle(msg(OWNER, a));
    await bot.handle(tap(OWNER, "qt:USA"));
    await bot.handle(msg(OWNER, "B1"));
    await bot.handle(tap(OWNER, "sx:M"));
    await bot.handle(msg(OWNER, "15/05/1990"));
    await bot.handle(tap(OWNER, "day:2026-12-03"));
    expect(lastCard().text).toContain("When did you");
    expect(buttons(OWNER)).toEqual(["day:2026-12-05", "day:2026-12-04"]);
    await bot.handle(tap(OWNER, "day:2026-12-04"));
    await bot.handle(msg(OWNER, "now"));
    expect(lastText(OWNER)).toContain("type the arrival time");
  });

  it("M5: the cron expires check-ins whose window closed and warns about ones closing tonight", async () => {
    await fillCheckin();
    const id = await submitAndGetId();
    // Next day 09:00 VN: arrival was yesterday, window closes tonight
    const nextDay = new Bot(e, () => NOW + 19 * 3600_000);
    await nextDay.remindPending();
    expect(lastText(OWNER)).toContain(`#${id}`);
    expect(lastText(OWNER)).toContain("closes tonight");
    // Two days later: expired, guest and owner told, no approve button
    const later = new Bot(e, () => NOW + 43 * 3600_000);
    await later.remindPending();
    expect((await later.getReq(id))!.status).toBe("expired");
    expect(lastText(GUEST)).toContain("could not be submitted in time");
    expect(sentTo(OWNER).at(-1)!.body.reply_markup).toBeUndefined();
  });

  it("L4: /invites lists invites and Revoke disables the link", async () => {
    await bot.handle(msg(OWNER, "/invite 101"));
    const code = lastText(OWNER).match(/start=([A-Z0-9]+)/)![1];
    await bot.handle(msg(OWNER, "/invites"));
    expect(buttons(OWNER)).toEqual([`iv:${code}`]);
    await bot.handle(tap(GUEST, `iv:${code}`)); // guests can't revoke
    await bot.handle(msg(GUEST, `/start ${code}`));
    expect(lastText(GUEST)).toContain("full name");
    await bot.handle(tap(OWNER, `iv:${code}`));
    await bot.handle(msg(333, `/start ${code}`));
    expect(lastText(333)).toContain("expired or is invalid");
  });

  it("L5/L7: a corrupt record doesn't break /pending; rejecting twice notifies the guest once", async () => {
    await fillCheckin();
    const id = await submitAndGetId();
    (e.KV as unknown as FakeKV).m.set("req:BROKEN", "not-encrypted");
    await bot.handle(msg(OWNER, "/pending"));
    expect(lastText(OWNER)).toContain(`#${id}`);
    await bot.handle(msg(OWNER, `/reject ${id}`));
    const n = sentTo(GUEST).length;
    await bot.handle(msg(OWNER, `/reject ${id}`));
    expect(sentTo(GUEST).length).toBe(n);
    expect(lastText(OWNER)).toContain("can't be rejected");
  });
});
