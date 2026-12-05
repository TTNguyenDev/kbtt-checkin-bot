import type { Env, Guest, Invite, Nationality, Person, Req, Session, Stay, Step } from "./types";
import { Tg, esc, type Kb } from "./telegram";
import { Store } from "./store";
import { Kbtt } from "./kbtt";
import { searchNationality } from "./nationality";
import { pretty, vnDateStr, vnDateTimeStr, vnToEpoch } from "./time";
import { isLang, langFromCode, t, type Key, type Lang } from "./i18n";
import * as v from "./validate";

const SESSION_TTL = 2 * 86400;
const PENDING_TTL = 3 * 86400;
const DONE_TTL = 7 * 86400; // personal data is deleted 7 days after it's no longer needed
const INVITE_TTL = 2 * 86400;
const MAX_PER_INVITE = 6;
/** API 4 is for foreigners only; Vietnamese citizens go through API 5 (not supported yet). */
const VIETNAMESE = new Set(["VNM", "VN"]);

const ORDER: Step[] = ["name", "nat", "passport", "sex", "dob", "inDay", "inTime", "outDate", "visa", "room", "confirm"];
const EDITABLE: Step[] = ["name", "nat", "passport", "sex", "dob", "inDay", "outDate", "visa", "room"];

const randId = (n: number) => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
};

export class Bot {
  tg: Tg;
  store: Store;
  kbtt: Kbtt;
  private langs = new Map<string, Lang>();

  constructor(public env: Env, public now: () => number = Date.now) {
    this.tg = new Tg(env.TELEGRAM_TOKEN);
    this.store = new Store(env.KV, env.ENC_KEY);
    this.kbtt = new Kbtt(env, this.store);
  }

  private get owner() {
    return (this.env.OWNER_CHAT_ID ?? "").trim();
  }
  isOwner(id: number) {
    return !!this.owner && String(id) === this.owner;
  }

  // ---------- language ----------
  /** A chat's language: saved choice, else Telegram app language, else English. */
  async lang(chatId: number | string, telegramCode?: string): Promise<Lang> {
    const k = String(chatId);
    const cached = this.langs.get(k);
    if (cached) return cached;
    const saved = await this.env.KV.get(`lang:${k}`);
    const l = saved && isLang(saved) ? saved : langFromCode(telegramCode);
    this.langs.set(k, l);
    return l;
  }
  private async setLang(chatId: number, l: Lang) {
    this.langs.set(String(chatId), l);
    await this.env.KV.put(`lang:${chatId}`, l);
  }
  /** Send a translated message to a chat in that chat's language. */
  private async say(chatId: number | string, key: Key, params: Record<string, string | number> = {}, kb?: Kb) {
    return this.tg.send(chatId, t(await this.lang(chatId), key, params), kb);
  }
  private langKb(): Kb {
    return [[{ text: "🇬🇧 English", callback_data: "lang:en" }, { text: "🇻🇳 Tiếng Việt", callback_data: "lang:vi" }]];
  }

  // ---------- storage helpers ----------
  getSess(chatId: number) {
    return this.store.get<Session>(`sess:${chatId}`);
  }
  saveSess(chatId: number, s: Session) {
    return this.store.put(`sess:${chatId}`, s, { ttl: SESSION_TTL });
  }
  dropSess(chatId: number) {
    return this.store.del(`sess:${chatId}`);
  }
  getReq(id: string) {
    return this.store.get<Req>(`req:${id}`);
  }
  saveReq(r: Req) {
    const ttl = r.status === "pending" || r.status === "failed" ? PENDING_TTL : DONE_TTL;
    return this.store.put(`req:${r.id}`, r, { ttl });
  }
  getInvite(code: string) {
    return this.store.get<Invite>(`invite:${code}`);
  }
  saveInvite(code: string, inv: Invite) {
    return this.store.put(`invite:${code}`, inv, { expiration: Math.floor(inv.createdAt / 1000) + INVITE_TTL });
  }
  staysFor(chatId: number) {
    return this.store.list<Stay>(`stay:${chatId}:`);
  }

  // ---------- entry point ----------
  async handle(update: any): Promise<void> {
    if (update.callback_query) {
      const cq = update.callback_query;
      await this.lang(cq.message?.chat?.id ?? cq.from?.id, cq.from?.language_code);
      return this.onCallback(cq);
    }
    const msg = update.message;
    if (!msg?.chat || msg.chat.type !== "private") return;
    const chatId: number = msg.chat.id;
    const text: string = (msg.text ?? "").trim();
    await this.lang(chatId, msg.from?.language_code);

    if (!this.owner) return void (await this.say(chatId, "notConfigured", { chatId }));
    if (text.startsWith("/")) return this.onCommand(chatId, text);

    const sess = await this.getSess(chatId);
    if (!sess) return this.help(chatId);
    if (!text) return void (await this.say(chatId, "typeText"));
    return this.onAnswer(chatId, sess, text);
  }

  private async help(chatId: number) {
    if (this.isOwner(chatId)) await this.say(chatId, "help.owner", { base: esc(this.env.KBTT_BASE) });
    else await this.say(chatId, "help.guest");
  }

  // ---------- commands ----------
  private async onCommand(chatId: number, text: string) {
    const [head, ...rest] = text.split(/\s+/);
    const cmd = head.split("@")[0].toLowerCase();
    const arg = rest.join(" ").trim();

    if (cmd === "/whoami") return void (await this.say(chatId, "whoami", { chatId }));
    if (cmd === "/language" || cmd === "/lang") return void (await this.say(chatId, "lang.choose", {}, this.langKb()));

    if (this.isOwner(chatId)) {
      if (cmd === "/invite") return this.cmdInvite(chatId, arg);
      if (cmd === "/pending") return this.cmdPending(chatId);
      if (cmd === "/active") return this.cmdActive(chatId);
      if (cmd === "/reject") return this.cmdReject(chatId, arg);
      if (cmd === "/help" || (cmd === "/start" && !arg)) return this.help(chatId);
      if (cmd === "/checkin") {
        // The owner can register a guest directly, no invite needed: /checkin [room]
        const room = arg ? v.parseRoom(arg) : null;
        return this.beginCheckin(chatId, "", room?.ok ? room.value : "");
      }
    }

    if (cmd === "/start" && arg) return this.startWithInvite(chatId, arg);
    if (cmd === "/checkin") return this.cmdCheckin(chatId);
    if (cmd === "/checkout") return this.cmdCheckout(chatId);
    if (cmd === "/cancel") {
      await this.dropSess(chatId);
      return void (await this.say(chatId, "cancelled"));
    }
    await this.help(chatId);
  }

  private async cmdInvite(chatId: number, arg: string) {
    const room = v.parseRoom(arg || "");
    if (!arg || !room.ok) return void (await this.say(chatId, "invite.usage"));
    const code = randId(10);
    await this.saveInvite(code, { room: room.value, createdAt: this.now(), count: 0 });
    const link = `https://t.me/${await this.botName()}?start=${code}`;
    await this.say(chatId, "invite.created", { room: esc(room.value), max: MAX_PER_INVITE, link });
  }

  private async botName(): Promise<string> {
    const cached = await this.env.KV.get("botname");
    if (cached) return cached;
    const me = await this.tg.call("getMe", {});
    const name = me?.result?.username ?? "your_bot";
    await this.env.KV.put("botname", name);
    return name;
  }

  private async cmdPending(chatId: number) {
    const reqs = (await this.store.list<Req>("req:")).map((r) => r.value).filter((r) => r.status === "pending" || r.status === "failed");
    if (!reqs.length) return void (await this.say(chatId, "pending.none"));
    reqs.sort((a, b) => a.createdAt - b.createdAt);
    const l = await this.lang(chatId);
    for (const r of reqs.slice(0, 10)) await this.tg.send(chatId, this.renderReq(r, l), this.ownerKb(r, l));
  }

  private async cmdActive(chatId: number) {
    const stays = (await this.store.list<Stay>("stay:")).map((s) => s.value);
    if (!stays.length) return void (await this.say(chatId, "active.none"));
    stays.sort((a, b) => a.guest.soPhong.localeCompare(b.guest.soPhong));
    const l = await this.lang(chatId);
    for (const s of stays.slice(0, 20)) {
      const g = s.guest;
      await this.tg.send(
        chatId,
        t(l, "active.item", {
          room: esc(g.soPhong), name: esc(g.hoTen), qt: esc(g.quocTich), passport: esc(g.soHoChieu),
          in: pretty(g.ngayDenCsltStr), out: pretty(g.ngayDiDuKienStr),
        }),
        [[{ text: t(l, "btn.checkoutNow"), callback_data: `oc:${s.chatId}:${g.soHoChieu}` }]],
      );
    }
  }

  private async cmdReject(chatId: number, id: string) {
    const r = id ? await this.getReq(id.toUpperCase()) : null;
    if (!r) return void (await this.say(chatId, "reject.usage"));
    await this.reject(r);
    await this.say(chatId, "reject.done", { id: r.id });
  }

  private async startWithInvite(chatId: number, code: string) {
    const inv = await this.getInvite(code);
    if (!inv) return void (await this.say(chatId, "invite.invalid"));
    if (inv.chatId && inv.chatId !== chatId) return void (await this.say(chatId, "invite.usedOther"));
    if (inv.count >= MAX_PER_INVITE) return void (await this.say(chatId, "invite.full"));
    if (!inv.chatId) {
      inv.chatId = chatId;
      await this.saveInvite(code, inv);
    }
    await this.say(chatId, "welcome", { room: esc(inv.room) }, this.langKb());
    await this.beginCheckin(chatId, code, inv.room);
  }

  private async beginCheckin(chatId: number, invite: string, room: string) {
    const sess: Session = { flow: "checkin", step: "name", data: {}, invite, room };
    await this.saveSess(chatId, sess);
    await this.ask(chatId, sess);
  }

  private async cmdCheckin(chatId: number) {
    const sess = await this.getSess(chatId);
    for (const code of [sess?.invite, await this.env.KV.get(`lastinvite:${chatId}`)]) {
      if (!code) continue;
      const inv = await this.getInvite(code);
      if (inv && inv.chatId === chatId && inv.count < MAX_PER_INVITE) return this.beginCheckin(chatId, code, inv.room);
    }
    await this.say(chatId, "checkin.needInvite");
  }

  private async cmdCheckout(chatId: number) {
    const stays = await this.staysFor(chatId);
    if (!stays.length) return void (await this.say(chatId, "checkout.none"));
    const l = await this.lang(chatId);
    const names = stays.map((s) => `• ${esc(s.value.guest.hoTen)} (${t(l, "checkout.room")} ${esc(s.value.guest.soPhong)})`).join("\n");
    await this.tg.send(chatId, t(l, "checkout.confirm", { names }), [
      [{ text: t(l, "btn.yesLeaving"), callback_data: "co:yes" }],
      [{ text: t(l, "btn.no"), callback_data: "co:no" }],
    ]);
  }

  // ---------- check-in conversation ----------
  private nextStep(sess: Session): Step {
    if (sess.step === "inDay") return "inTime"; // always ask the time after the day
    if (sess.editing) return "confirm";
    return ORDER[ORDER.indexOf(sess.step) + 1] ?? "confirm";
  }

  private async advance(chatId: number, sess: Session) {
    sess.step = this.nextStep(sess);
    await this.saveSess(chatId, sess);
    await this.ask(chatId, sess);
  }

  async ask(chatId: number, sess: Session) {
    const l = await this.lang(chatId);
    if (sess.step === "confirm") {
      return void (await this.tg.send(chatId, `${t(l, "confirm.check")}\n\n${this.renderGuest(sess.data, l)}`, this.confirmKb(l)));
    }
    const now = this.now();
    let kb: Kb | undefined;
    if (sess.step === "sex") kb = [[{ text: t(l, "btn.male"), callback_data: "sx:M" }, { text: t(l, "btn.female"), callback_data: "sx:F" }]];
    if (sess.step === "inDay") {
      kb = [[
        { text: t(l, "btn.today", { d: pretty(vnDateStr(0, now)) }), callback_data: "day:0" },
        { text: t(l, "btn.yesterday", { d: pretty(vnDateStr(-1, now)) }), callback_data: "day:1" },
      ]];
    }
    if (sess.step === "inTime") kb = [[{ text: t(l, "btn.now"), callback_data: "now" }]];
    if (sess.step === "room" && sess.room) kb = [[{ text: t(l, "btn.room", { room: sess.room }), callback_data: "room" }]];
    await this.tg.send(chatId, t(l, `prompt.${sess.step}` as Key), kb);
  }

  private async onAnswer(chatId: number, sess: Session, text: string) {
    const now = this.now();
    const d = sess.data;
    const l = await this.lang(chatId);
    const fail = (e: Key) => this.tg.send(chatId, `⚠️ ${t(l, e)}`);

    switch (sess.step) {
      case "name": {
        const r = v.parseName(text);
        if (!r.ok) return void (await fail(r.error));
        d.hoTen = r.value;
        break;
      }
      case "nat": {
        const all = await this.kbtt.nationalities();
        const hits = searchNationality(all, text, 9);
        const foreign = hits.filter((n) => !VIETNAMESE.has(n.maQT)).slice(0, 8);
        if (!foreign.length) return void (await fail(hits.length ? "nat.vietnamese" : "nat.notFound"));
        const kb: Kb = foreign.map((n) => [{ text: `${this.natName(n, l)} (${n.maQT})`, callback_data: `qt:${n.maQT}` }]);
        return void (await this.tg.send(chatId, t(l, "nat.pick"), kb));
      }
      case "passport": {
        const r = v.parsePassport(text);
        if (!r.ok) return void (await fail(r.error));
        d.soHoChieu = r.value;
        break;
      }
      case "sex": {
        const r = v.parseSex(text);
        if (!r.ok) return void (await fail(r.error));
        d.gioiTinh = r.value;
        break;
      }
      case "dob": {
        const r = v.parseDate(text);
        if (!r.ok) return void (await fail(r.error));
        const c = v.checkDob(r.value, now);
        if (!c.ok) return void (await fail(c.error));
        d.ngayThangNamSinhStr = c.value;
        break;
      }
      case "inDay": {
        const s = text.toLowerCase();
        if (s.startsWith("today") || s.startsWith("hôm nay")) d.inDay = vnDateStr(0, now);
        else if (s.startsWith("yesterday") || s.startsWith("hôm qua")) d.inDay = vnDateStr(-1, now);
        else return void (await fail("err.day"));
        break;
      }
      case "inTime": {
        if (["now", "bây giờ"].includes(text.toLowerCase())) return this.setCheckin(chatId, sess, vnDateTimeStr(now));
        const r = v.parseTime(text);
        if (!r.ok) return void (await fail(r.error));
        return this.setCheckin(chatId, sess, `${d.inDay ?? vnDateStr(0, now)} ${r.value}`);
      }
      case "outDate": {
        const r = v.parseDate(text);
        if (!r.ok) return void (await fail(r.error));
        const sameDay = d.ngayDenCsltStr?.slice(0, 10) === r.value;
        const out = `${r.value} ${sameDay ? "23:59:59" : "12:00:00"}`;
        const c = v.checkCheckout(out, d.ngayDenCsltStr ?? "", now);
        if (!c.ok) return void (await fail(c.error));
        d.ngayDiDuKienStr = c.value;
        break;
      }
      case "visa": {
        const r = v.parseDate(text);
        if (!r.ok) return void (await fail(r.error));
        const c = v.checkVisa(`${r.value} 23:59:59`, now);
        if (!c.ok) return void (await fail(c.error));
        d.thoiHanTamTruStr = c.value;
        break;
      }
      case "room": {
        const r = v.parseRoom(text);
        if (!r.ok) return void (await fail(r.error));
        d.soPhong = r.value;
        break;
      }
      case "confirm":
        return void (await this.say(chatId, "confirm.useButtons"));
    }
    await this.advance(chatId, sess);
  }

  private natName(n: Pick<Nationality, "tenQT" | "tenQTEn">, l: Lang) {
    return l === "vi" ? n.tenQT : n.tenQTEn;
  }

  private async setCheckin(chatId: number, sess: Session, dt: string) {
    const c = v.checkCheckin(dt, this.now());
    if (!c.ok) return void (await this.tg.send(chatId, `⚠️ ${t(await this.lang(chatId), c.error)}`));
    sess.data.ngayDenCsltStr = c.value;
    // A changed check-in can invalidate the check-out date.
    if (sess.data.ngayDiDuKienStr && sess.data.ngayDiDuKienStr < c.value) {
      delete sess.data.ngayDiDuKienStr;
      if (sess.editing) {
        sess.step = "outDate";
        await this.saveSess(chatId, sess);
        await this.say(chatId, "outBeforeIn");
        return this.ask(chatId, sess);
      }
    }
    sess.step = "inTime";
    await this.advance(chatId, sess);
  }

  private confirmKb(l: Lang): Kb {
    const edits = EDITABLE.map((step) => ({ text: t(l, "btn.edit", { field: t(l, `field.${step}` as Key) }), callback_data: `ed:${step}` }));
    const rows: Kb = [[{ text: t(l, "btn.submit"), callback_data: "ok" }]];
    for (let i = 0; i < edits.length; i += 3) rows.push(edits.slice(i, i + 3));
    rows.push([{ text: t(l, "btn.startOver"), callback_data: "restart" }]);
    return rows;
  }

  renderGuest(g: Partial<Guest>, l: Lang): string {
    const sex = g.gioiTinh === "M" ? t(l, "btn.male") : g.gioiTinh === "F" ? t(l, "btn.female") : "—";
    return [
      `${t(l, "label.name")}: <b>${esc(g.hoTen)}</b>`,
      `${t(l, "label.nat")}: ${esc(g.quocTichName)} (${esc(g.quocTich)})`,
      `${t(l, "label.passport")}: <code>${esc(g.soHoChieu)}</code>`,
      `${t(l, "label.sex")}: ${sex}`,
      `${t(l, "label.dob")}: ${pretty(g.ngayThangNamSinhStr)}`,
      `${t(l, "label.in")}: ${pretty(g.ngayDenCsltStr)}`,
      `${t(l, "label.out")}: ${pretty(g.ngayDiDuKienStr)}`,
      `${t(l, "label.visa")}: ${pretty(g.thoiHanTamTruStr)}`,
      `${t(l, "label.room")}: ${esc(g.soPhong)}`,
    ].join("\n");
  }

  renderReq(r: Req, l: Lang): string {
    const head =
      r.type === "checkin"
        ? `${t(l, "req.checkinTitle", { id: r.id })}\n\n${this.renderGuest(r.guest!, l)}`
        : `${t(l, "req.checkoutTitle", { id: r.id })}\n\n` +
          r.people!.map((p) => `• ${esc(p.hoTen)} — ${esc(p.quocTich)} <code>${esc(p.soHoChieu)}</code>, ${t(l, "checkout.room")} ${esc(p.soPhong)}`).join("\n");
    const err = r.lastError ? `\n\n${t(l, "req.apiSaid", { msg: esc(r.lastError) })}` : "";
    return `${head}\n\n${t(l, `status.${r.status}` as Key)}${err}`;
  }

  ownerKb(r: Req, l: Lang): Kb | undefined {
    if (r.status !== "pending" && r.status !== "failed") return undefined;
    const first = r.status === "pending" ? t(l, "btn.approve") : t(l, "btn.retry");
    const rows: Kb = [[{ text: first, callback_data: `ap:${r.id}` }, { text: t(l, "btn.reject"), callback_data: `rj:${r.id}` }]];
    if (r.type === "checkin") rows.push([{ text: t(l, "btn.fix"), callback_data: `fx:${r.id}` }]);
    return rows;
  }

  /** Send a request card to the owner in the owner's language. */
  private async notifyOwner(r: Req) {
    const l = await this.lang(this.owner);
    await this.tg.send(this.owner, this.renderReq(r, l), this.ownerKb(r, l));
  }

  // ---------- buttons ----------
  private async onCallback(cq: any) {
    const data: string = cq.data ?? "";
    const chatId: number = cq.message?.chat?.id ?? cq.from?.id;
    const msgId: number | undefined = cq.message?.message_id;
    const [kind, a, b] = data.split(":");
    const l = await this.lang(chatId);

    if (kind === "lang" && isLang(a)) {
      await this.setLang(chatId, a);
      await this.tg.answer(cq.id, t(a, "lang.set"));
      if (msgId) await this.tg.edit(chatId, msgId, t(a, "lang.set"));
      // Re-ask the current question in the new language.
      const sess = await this.getSess(chatId);
      if (sess) await this.ask(chatId, sess);
      return;
    }

    // Owner buttons
    if (["ap", "rj", "fx", "oc"].includes(kind)) {
      if (!this.isOwner(cq.from?.id)) return void (await this.tg.answer(cq.id, t(l, "onlyHost")));
      await this.tg.answer(cq.id);
      if (kind === "oc") return this.ownerCheckout(chatId, msgId, Number(a), b);
      const r = await this.getReq(a);
      if (!r) return void (msgId && (await this.tg.edit(chatId, msgId, t(l, "req.expired"))));
      if (kind === "ap") return this.approve(r, chatId, msgId);
      if (kind === "rj") {
        await this.reject(r);
        if (msgId) await this.tg.edit(chatId, msgId, this.renderReq(r, l));
        return;
      }
      if (kind === "fx") return this.sendBackToGuest(r, chatId, msgId);
      return;
    }

    // Guest buttons
    if (kind === "co") {
      await this.tg.answer(cq.id);
      if (a !== "yes") return void (msgId && (await this.tg.edit(chatId, msgId, t(l, "nothingSent"))));
      return this.requestCheckout(chatId, msgId);
    }

    const sess = await this.getSess(chatId);
    if (!sess) return void (await this.tg.answer(cq.id, t(l, "formExpired")));
    await this.tg.answer(cq.id);
    const d = sess.data;

    if (kind === "qt" && sess.step === "nat") {
      if (VIETNAMESE.has(a)) return void (await this.say(chatId, "nat.vietnamese"));
      const n = (await this.kbtt.nationalities()).find((x) => x.maQT === a);
      if (!n) return;
      d.quocTich = n.maQT;
      d.quocTichName = n.tenQTEn;
      if (msgId) await this.tg.edit(chatId, msgId, t(l, "nat.selected", { name: `${esc(this.natName(n, l))} (${esc(n.maQT)})` }));
      return this.advance(chatId, sess);
    }
    if (kind === "sx" && sess.step === "sex" && (a === "M" || a === "F")) {
      d.gioiTinh = a;
      if (msgId) await this.tg.edit(chatId, msgId, t(l, "sex.selected", { sex: t(l, a === "M" ? "btn.male" : "btn.female") }));
      return this.advance(chatId, sess);
    }
    if (kind === "day" && sess.step === "inDay") {
      d.inDay = vnDateStr(a === "1" ? -1 : 0, this.now());
      if (msgId) await this.tg.edit(chatId, msgId, t(l, "day.selected", { d: pretty(d.inDay) }));
      return this.advance(chatId, sess);
    }
    if (kind === "now" && sess.step === "inTime") {
      if (d.inDay && d.inDay !== vnDateStr(0, this.now())) return void (await this.say(chatId, "yesterdayTypeTime"));
      return this.setCheckin(chatId, sess, vnDateTimeStr(this.now()));
    }
    if (kind === "room" && sess.step === "room" && sess.room) {
      d.soPhong = sess.room;
      return this.advance(chatId, sess);
    }
    if (kind === "ed" && sess.step === "confirm" && EDITABLE.includes(a as Step)) {
      sess.step = a as Step;
      sess.editing = true;
      await this.saveSess(chatId, sess);
      return this.ask(chatId, sess);
    }
    if (kind === "restart") return this.beginCheckin(chatId, sess.invite ?? "", sess.room ?? "");
    if (kind === "ok" && sess.step === "confirm") return this.submitCheckin(chatId, sess, msgId);
  }

  private async submitCheckin(chatId: number, sess: Session, msgId?: number) {
    const l = await this.lang(chatId);
    const errors = v.validateGuest(sess.data, this.now());
    if (errors.length) return void (await this.say(chatId, "fixFirst", { list: errors.map((e) => `• ${t(l, e)}`).join("\n") }));
    const { inDay: _drop, ...rest } = sess.data;
    const guest = rest as Guest;
    const r: Req = { id: sess.reqId ?? randId(6), type: "checkin", chatId, invite: sess.invite, guest, status: "pending", createdAt: this.now() };
    await this.saveReq(r);
    await this.dropSess(chatId);
    if (sess.invite && !sess.reqId) {
      const inv = await this.getInvite(sess.invite);
      if (inv) {
        inv.count += 1;
        await this.saveInvite(sess.invite, inv);
        await this.env.KV.put(`lastinvite:${chatId}`, sess.invite, { expirationTtl: INVITE_TTL });
      }
    }
    if (msgId) await this.tg.edit(chatId, msgId, this.renderGuest(guest, l));
    await this.say(chatId, "submitted.guest");
    await this.notifyOwner(r);
  }

  private async requestCheckout(chatId: number, msgId?: number) {
    const l = await this.lang(chatId);
    const stays = await this.staysFor(chatId);
    if (!stays.length) return void (msgId && (await this.tg.edit(chatId, msgId, t(l, "checkout.noneShort"))));
    const people: Person[] = stays.map(({ value: s }) => ({
      hoTen: s.guest.hoTen, soHoChieu: s.guest.soHoChieu, quocTich: s.guest.quocTich, soPhong: s.guest.soPhong,
    }));
    const r: Req = { id: randId(6), type: "checkout", chatId, people, status: "pending", createdAt: this.now() };
    await this.saveReq(r);
    if (msgId) await this.tg.edit(chatId, msgId, t(l, "checkout.sent"));
    await this.notifyOwner(r);
  }

  // ---------- owner actions ----------
  async approve(r: Req, ownerChat: number | string, msgId?: number) {
    const ol = await this.lang(ownerChat);
    if (r.status !== "pending" && r.status !== "failed") {
      if (msgId) await this.tg.edit(ownerChat, msgId, this.renderReq(r, ol));
      return;
    }
    let res;
    try {
      if (r.type === "checkin") {
        const errors = v.validateGuest(r.guest!, this.now());
        res = errors.length
          ? { ok: false, code: "local", message: errors.map((e) => t(ol, e)).join("; ") }
          : await this.kbtt.submitForeigner(r.guest!);
      } else {
        res = await this.kbtt.earlyCheckout(r.people!);
      }
    } catch (e: any) {
      res = { ok: false, code: "error", message: String(e?.message ?? e) };
    }

    if (res.ok) {
      r.status = "submitted";
      r.lastError = undefined;
      await this.saveReq(r);
      if (r.type === "checkin") {
        const g = r.guest!;
        const stay: Stay = { guest: g, chatId: r.chatId, reqId: r.id, submittedAt: this.now() };
        await this.store.put(`stay:${r.chatId}:${g.soHoChieu}`, stay, {
          expiration: Math.floor(vnToEpoch(g.ngayDiDuKienStr) / 1000) + DONE_TTL,
        });
        await this.say(r.chatId, "registered", { name: esc(g.hoTen) });
      } else {
        for (const p of r.people!) await this.store.del(`stay:${r.chatId}:${p.soHoChieu}`);
        await this.say(r.chatId, "checkout.recorded");
      }
    } else {
      r.status = "failed";
      r.lastError = res.message;
      await this.saveReq(r);
    }
    const text = this.renderReq(r, ol);
    if (msgId) await this.tg.edit(ownerChat, msgId, text, this.ownerKb(r, ol));
    else await this.tg.send(ownerChat, text, this.ownerKb(r, ol));
  }

  async reject(r: Req) {
    if (r.status === "submitted") return;
    r.status = "rejected";
    await this.saveReq(r);
    if (r.type === "checkin") await this.say(r.chatId, "rejected.checkin", { name: esc(r.guest?.hoTen) });
    else await this.say(r.chatId, "rejected.checkout");
  }

  private async sendBackToGuest(r: Req, ownerChat: number, msgId?: number) {
    if (r.type !== "checkin" || !r.guest) return;
    const sess: Session = { flow: "checkin", step: "confirm", data: { ...r.guest }, editing: true, reqId: r.id, invite: r.invite, room: r.guest.soPhong };
    await this.saveSess(r.chatId, sess);
    const gl = await this.lang(r.chatId);
    await this.tg.send(r.chatId, `${t(gl, "fix.guest")}\n\n${this.renderGuest(r.guest, gl)}`, this.confirmKb(gl));
    const ol = await this.lang(ownerChat);
    if (msgId) await this.tg.edit(ownerChat, msgId, `${this.renderReq(r, ol)}\n\n${t(ol, "req.fixSent")}`);
  }

  private async ownerCheckout(ownerChat: number, msgId: number | undefined, guestChat: number, passport: string) {
    const stay = await this.store.get<Stay>(`stay:${guestChat}:${passport}`);
    if (!stay) return void (msgId && (await this.tg.edit(ownerChat, msgId, t(await this.lang(ownerChat), "noLongerRegistered"))));
    const g = stay.guest;
    const r: Req = {
      id: randId(6), type: "checkout", chatId: guestChat, status: "pending", createdAt: this.now(),
      people: [{ hoTen: g.hoTen, soHoChieu: g.soHoChieu, quocTich: g.quocTich, soPhong: g.soPhong }],
    };
    await this.saveReq(r);
    await this.approve(r, ownerChat, msgId);
  }

  // ---------- cron ----------
  async remindPending() {
    if (!this.owner) return;
    const cutoff = this.now() - 3 * 3600_000;
    const reqs = (await this.store.list<Req>("req:")).map((r) => r.value).filter((r) => (r.status === "pending" || r.status === "failed") && r.createdAt < cutoff);
    if (!reqs.length) return;
    const l = await this.lang(this.owner);
    const lines = reqs.map((r) => `• #${r.id} ${r.type === "checkin" ? esc(r.guest?.hoTen) : t(l, "remind.checkout")} — ${r.status}`).join("\n");
    await this.say(this.owner, "remind", { n: reqs.length, lines });
  }
}
