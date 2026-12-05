import type { Env, Guest, Invite, Nationality, Person, Req, ReqStatus, Session, Stay, Step } from "./types";
import { Tg, esc, type Kb } from "./telegram";
import { Store } from "./store";
import { Kbtt } from "./kbtt";
import { searchNationality } from "./nationality";
import { pretty, vnDateStr, vnDateTimeStr, vnToEpoch } from "./time";
import { isLang, langFromCode, t, type Key, type Lang } from "./i18n";
import * as v from "./validate";

const SESSION_TTL = 2 * 86400;
const REQ_TTL = 7 * 86400; // check-ins expire earlier via the cron (filing window); this only bounds checkouts
const DONE_TTL = 7 * 86400; // personal data is deleted 7 days after it's no longer needed
const LANG_TTL = 180 * 86400;
const STALE_SUBMIT_MS = 2 * 60_000; // a "submitting" request older than this was interrupted
const INVITE_TTL = 2 * 86400;
const MAX_PER_INVITE = 6;
/** API 4 is for foreigners only; Vietnamese citizens go through API 5 (not supported yet). */
const VIETNAMESE = new Set(["VNM", "VN"]);

const ORDER: Step[] = ["name", "nat", "passport", "sex", "dob", "inDay", "inTime", "outDate", "visa", "room", "confirm"];
const EDITABLE: Step[] = ["name", "nat", "passport", "sex", "dob", "inDay", "outDate", "visa", "room"];

/** Statuses the owner can still act on. */
const OPEN: ReqStatus[] = ["pending", "submitting", "failed", "unknown", "needs_fix"];
const FINAL: ReqStatus[] = ["submitted", "rejected", "expired"];

/** "B12345678" -> "B1•••••78" for messages that stay in chat history. */
const mask = (p?: string) => (!p ? "" : p.length <= 4 ? "••••" : `${p.slice(0, 2)}${"•".repeat(p.length - 4)}${p.slice(-2)}`);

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
    const saved = await this.env.KV.get(`lang:${await this.store.hid(k)}`);
    const l = saved && isLang(saved) ? saved : langFromCode(telegramCode);
    this.langs.set(k, l);
    return l;
  }
  private async setLang(chatId: number, l: Lang) {
    this.langs.set(String(chatId), l);
    const key = `lang:${await this.store.hid(chatId)}`;
    if ((await this.env.KV.get(key)) === l) return; // avoid needless KV writes
    await this.env.KV.put(key, l, { expirationTtl: LANG_TTL });
  }
  /** Send a translated message to a chat in that chat's language. */
  private async say(chatId: number | string, key: Key, params: Record<string, string | number> = {}, kb?: Kb) {
    return this.tg.send(chatId, t(await this.lang(chatId), key, params), kb);
  }
  private langKb(): Kb {
    return [[{ text: "🇬🇧 English", callback_data: "lang:en" }, { text: "🇻🇳 Tiếng Việt", callback_data: "lang:vi" }]];
  }

  // ---------- storage helpers ----------
  async getSess(chatId: number) {
    return this.store.get<Session>(`sess:${await this.store.hid(chatId)}`);
  }
  async saveSess(chatId: number, s: Session) {
    return this.store.put(`sess:${await this.store.hid(chatId)}`, s, { ttl: SESSION_TTL });
  }
  async dropSess(chatId: number) {
    return this.store.del(`sess:${await this.store.hid(chatId)}`);
  }
  getReq(id: string) {
    return this.store.get<Req>(`req:${id}`);
  }
  saveReq(r: Req) {
    return this.store.put(`req:${r.id}`, r, { ttl: FINAL.includes(r.status) ? DONE_TTL : REQ_TTL });
  }
  getInvite(code: string) {
    return this.store.get<Invite>(`invite:${code}`);
  }
  saveInvite(code: string, inv: Invite) {
    return this.store.put(`invite:${code}`, inv, { expiration: Math.floor(inv.createdAt / 1000) + INVITE_TTL });
  }
  async staysFor(chatId: number) {
    return (await this.store.list<Stay>(`stay:${await this.store.hid(chatId)}:`)).map((s) => s.value);
  }
  /** Stay id: keyed hash of nationality + passport. */
  pid(p: Pick<Person, "quocTich" | "soHoChieu">) {
    return this.store.hid(`${p.quocTich}:${p.soHoChieu}`);
  }
  private lastInviteKey(chatId: number) {
    return this.store.hid(chatId).then((h) => `lastinvite:${h}`);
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
      if (cmd === "/invites") return this.cmdInvites(chatId);
      if (cmd === "/checkout") return this.cmdActive(chatId); // owner picks the guest from the active list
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

  private async cmdInvites(chatId: number) {
    const l = await this.lang(chatId);
    const invites = (await this.store.list<Invite>("invite:")).sort((a, b) => a.value.createdAt - b.value.createdAt);
    if (!invites.length) return void (await this.say(chatId, "invites.none"));
    for (const { key, value: inv } of invites) {
      const code = key.slice("invite:".length);
      await this.tg.send(
        chatId,
        t(l, "invites.item", {
          room: esc(inv.room), count: inv.count, max: MAX_PER_INVITE,
          state: t(l, inv.chatId ? "invites.opened" : "invites.unused"),
          at: pretty(new Date(inv.createdAt + 7 * 3600_000).toISOString().slice(0, 16).replace("T", " ") + ":00", l),
        }),
        [[{ text: t(l, "btn.revoke"), callback_data: `iv:${code}` }]],
      );
    }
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
    const reqs = (await this.store.list<Req>("req:")).map((r) => r.value).filter((r) => OPEN.includes(r.status));
    if (!reqs.length) return void (await this.say(chatId, "pending.none"));
    reqs.sort((a, b) => a.createdAt - b.createdAt);
    const l = await this.lang(chatId);
    for (const r of reqs.slice(0, 10)) await this.tg.send(chatId, this.renderReq(r, l), this.ownerKb(r, l));
  }

  private async cmdActive(chatId: number) {
    const stays = (await this.store.list<Stay>("stay:")).map((s) => s.value).filter((s) => s.chatHid && s.pid);
    if (!stays.length) return void (await this.say(chatId, "active.none"));
    stays.sort((a, b) => a.guest.soPhong.localeCompare(b.guest.soPhong));
    const l = await this.lang(chatId);
    for (const s of stays.slice(0, 20)) {
      await this.tg.send(chatId, this.renderStay(s, l), [[{ text: t(l, "btn.checkoutNow"), callback_data: `oc:${s.chatHid}:${s.pid}` }]]);
    }
  }

  private async cmdReject(chatId: number, id: string) {
    const r = id ? await this.getReq(id.toUpperCase().replace(/^#/, "")) : null;
    if (!r) return void (await this.say(chatId, "reject.usage"));
    if (!(await this.reject(r))) return void (await this.say(chatId, "reject.cannot", { id: r.id }));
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

  private async beginCheckin(chatId: number, invite: string, room: string, reqId?: string) {
    const sess: Session = { flow: "checkin", step: "name", data: {}, invite, room, ...(reqId ? { reqId } : {}) };
    await this.saveSess(chatId, sess);
    await this.ask(chatId, sess);
  }

  private async cmdCheckin(chatId: number) {
    const sess = await this.getSess(chatId);
    for (const code of [sess?.invite, await this.env.KV.get(await this.lastInviteKey(chatId))]) {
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
    const line = (s: Stay) => `• ${esc(s.guest.hoTen)} (${t(l, "checkout.room")} ${esc(s.guest.soPhong)})`;
    if (stays.length === 1) {
      return void (await this.tg.send(chatId, t(l, "checkout.confirm", { names: line(stays[0]) }), [
        [{ text: t(l, "btn.yesLeaving"), callback_data: `co:${stays[0].pid}` }],
        [{ text: t(l, "btn.no"), callback_data: "co:no" }],
      ]));
    }
    // Several guests in this chat: let them pick who is leaving.
    const kb: Kb = stays.map((s) => [{ text: `🚪 ${s.guest.hoTen} (${s.guest.soPhong})`, callback_data: `co:${s.pid}` }]);
    kb.push([{ text: t(l, "btn.everyone"), callback_data: "co:all" }]);
    kb.push([{ text: t(l, "btn.no"), callback_data: "co:no" }]);
    await this.tg.send(chatId, t(l, "checkout.pick", { names: stays.map(line).join("\n") }), kb);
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
        { text: t(l, "btn.today", { d: pretty(vnDateStr(0, now), l) }), callback_data: `day:${vnDateStr(0, now)}` },
        { text: t(l, "btn.yesterday", { d: pretty(vnDateStr(-1, now), l) }), callback_data: `day:${vnDateStr(-1, now)}` },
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
        if (["now", "bây giờ"].includes(text.toLowerCase())) {
          if (d.inDay && d.inDay !== vnDateStr(0, now)) return void (await this.say(chatId, "yesterdayTypeTime"));
          return this.setCheckin(chatId, sess, vnDateTimeStr(now));
        }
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
    const now = this.now();
    const c = v.checkCheckin(dt, now);
    if (!c.ok) return void (await this.tg.send(chatId, `⚠️ ${t(await this.lang(chatId), c.error)}`));
    // A few minutes ahead (clock skew) is accepted but never sent to the API as a future time.
    sess.data.ngayDenCsltStr = vnToEpoch(c.value) > now ? vnDateTimeStr(now) : c.value;
    // A changed check-in can invalidate the check-out date.
    if (sess.data.ngayDiDuKienStr && sess.data.ngayDiDuKienStr < sess.data.ngayDenCsltStr) {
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

  /** Guest details. `redact` hides the passport number and birth date (for cards that stay in chat history). */
  renderGuest(g: Partial<Guest>, l: Lang, redact = false): string {
    const sex = g.gioiTinh === "M" ? t(l, "btn.male") : g.gioiTinh === "F" ? t(l, "btn.female") : "—";
    const lines = [
      `${t(l, "label.name")}: <b>${esc(g.hoTen)}</b>`,
      `${t(l, "label.nat")}: ${esc(g.quocTichName)} (${esc(g.quocTich)})`,
      `${t(l, "label.passport")}: <code>${esc(redact ? mask(g.soHoChieu) : g.soHoChieu)}</code>`,
      `${t(l, "label.sex")}: ${sex}`,
      ...(redact ? [] : [`${t(l, "label.dob")}: ${pretty(g.ngayThangNamSinhStr, l)}`]),
      `${t(l, "label.in")}: ${pretty(g.ngayDenCsltStr, l)}`,
      `${t(l, "label.out")}: ${pretty(g.ngayDiDuKienStr, l)}`,
      ...(redact ? [] : [`${t(l, "label.visa")}: ${pretty(g.thoiHanTamTruStr, l)}`]),
      `${t(l, "label.room")}: ${esc(g.soPhong)}`,
    ];
    return lines.join("\n");
  }

  renderStay(s: Stay, l: Lang): string {
    const g = s.guest;
    return t(l, "active.item", {
      room: esc(g.soPhong), name: esc(g.hoTen), qt: esc(g.quocTich), passport: esc(g.soHoChieu),
      in: pretty(g.ngayDenCsltStr, l), out: pretty(g.ngayDiDuKienStr, l),
    });
  }

  renderReq(r: Req, l: Lang): string {
    const redact = FINAL.includes(r.status);
    let head: string;
    if (r.type === "checkin") {
      const g = r.guest!;
      const warn = !redact && g.thoiHanTamTruStr && g.ngayDiDuKienStr && g.thoiHanTamTruStr < g.ngayDiDuKienStr ? `\n\n${t(l, "req.visaWarn")}` : "";
      head = `${t(l, "req.checkinTitle", { id: r.id })}\n\n${this.renderGuest(g, l, redact)}${warn}`;
    } else {
      const people = r.people!.map(
        (p) => `• ${esc(p.hoTen)} — ${esc(p.quocTich)} <code>${esc(redact ? mask(p.soHoChieu) : p.soHoChieu)}</code>, ${t(l, "checkout.room")} ${esc(p.soPhong)}`,
      );
      const note = redact ? "" : `\n\n${t(l, "req.checkoutNote")}`;
      head = `${t(l, "req.checkoutTitle", { id: r.id })}\n\n${people.join("\n")}${note}`;
    }
    let tail = "";
    if (r.lastError && r.status !== "submitted") tail += `\n\n${t(l, "req.apiSaid", { msg: esc(r.lastError) })}`;
    if (r.apiMessage && r.status === "submitted") tail += `\n\n${t(l, "req.apiSaid", { msg: esc(r.apiMessage) })}`;
    if (r.status === "unknown") tail += `\n\n${t(l, "req.unknownHelp")}`;
    return `${head}\n\n${t(l, `status.${r.status}` as Key)}${tail}`;
  }

  ownerKb(r: Req, l: Lang): Kb | undefined {
    const ap = (text: Key) => ({ text: t(l, text), callback_data: `ap:${r.id}` });
    const rj = { text: t(l, "btn.reject"), callback_data: `rj:${r.id}` };
    const fx = r.type === "checkin" ? [[{ text: t(l, "btn.fix"), callback_data: `fx:${r.id}` }]] : [];
    switch (r.status) {
      case "pending":
        return [[ap("btn.approve"), rj], ...fx];
      case "failed":
        return [[ap("btn.retry"), rj], ...fx];
      case "unknown":
        return [[{ text: t(l, "btn.markFiled"), callback_data: `mf:${r.id}` }], [ap("btn.retryAnyway"), rj]];
      case "needs_fix":
        return [[rj]];
      default:
        return undefined;
    }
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
    if (["ap", "rj", "fx", "mf", "oc", "oy", "on", "iv"].includes(kind)) {
      if (!this.isOwner(cq.from?.id)) return void (await this.tg.answer(cq.id, t(l, "onlyHost")));
      if (kind === "oc" || kind === "oy" || kind === "on") {
        await this.tg.answer(cq.id);
        return this.ownerCheckout(kind, chatId, msgId, a, b);
      }
      if (kind === "iv") {
        await this.tg.answer(cq.id);
        const inv = await this.getInvite(a);
        await this.store.del(`invite:${a}`);
        if (msgId) await this.tg.edit(chatId, msgId, t(l, "invites.revoked", { room: esc(inv?.room ?? "?") }));
        return;
      }
      const r = await this.getReq(a);
      if (!r) {
        await this.tg.answer(cq.id);
        return void (msgId && (await this.tg.edit(chatId, msgId, t(l, "req.expired"))));
      }
      if (r.status === "submitting" && !this.isStale(r)) return void (await this.tg.answer(cq.id, t(l, "req.inProgress")));
      await this.tg.answer(cq.id);
      if (kind === "ap") return this.approve(r, chatId, msgId);
      if (kind === "mf") return this.markFiled(r, chatId, msgId);
      if (kind === "rj") {
        await this.reject(r);
        if (msgId) await this.tg.edit(chatId, msgId, this.renderReq(r, l), this.ownerKb(r, l));
        return;
      }
      if (kind === "fx") return this.sendBackToGuest(r, chatId, msgId);
      return;
    }

    // Guest buttons
    if (kind === "co") {
      await this.tg.answer(cq.id);
      if (!a || a === "no") return void (msgId && (await this.tg.edit(chatId, msgId, t(l, "nothingSent"))));
      return this.requestCheckout(chatId, a, msgId);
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
      // The button carries the date it showed; if midnight passed since, ask again instead of guessing.
      const now = this.now();
      if (a !== vnDateStr(0, now) && a !== vnDateStr(-1, now)) {
        if (msgId) await this.tg.edit(chatId, msgId, t(l, "day.stale"));
        return this.ask(chatId, sess);
      }
      d.inDay = a;
      if (msgId) await this.tg.edit(chatId, msgId, t(l, "day.selected", { d: pretty(d.inDay, l) }));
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
    if (kind === "restart") return this.beginCheckin(chatId, sess.invite ?? "", sess.room ?? "", sess.reqId);
    if (kind === "ok" && sess.step === "confirm") return this.submitCheckin(chatId, sess, msgId);
  }

  private async submitCheckin(chatId: number, sess: Session, msgId?: number) {
    const l = await this.lang(chatId);
    const errors = v.validateGuest(sess.data, this.now());
    if (errors.length) return void (await this.say(chatId, "fixFirst", { list: errors.map((e) => `• ${t(l, e)}`).join("\n") }));
    const { inDay: _drop, ...rest } = sess.data;
    const guest = rest as Guest;
    let id = randId(6);
    if (sess.reqId) {
      // A resubmission after "Ask guest to fix" may only replace a request that is still waiting for the fix.
      const old = await this.getReq(sess.reqId);
      if (old && old.status !== "needs_fix") {
        await this.dropSess(chatId);
        if (msgId) await this.tg.edit(chatId, msgId, this.renderGuest(guest, l));
        return void (await this.say(chatId, "fix.notAllowed"));
      }
      if (old) id = old.id;
    }
    const r: Req = { id, type: "checkin", chatId, invite: sess.invite, guest, status: "pending", createdAt: this.now() };
    await this.saveReq(r);
    await this.dropSess(chatId);
    if (sess.invite && !sess.reqId) {
      const inv = await this.getInvite(sess.invite);
      if (inv) {
        inv.count += 1;
        await this.saveInvite(sess.invite, inv);
        await this.env.KV.put(await this.lastInviteKey(chatId), sess.invite, { expirationTtl: INVITE_TTL });
      }
    }
    if (msgId) await this.tg.edit(chatId, msgId, this.renderGuest(guest, l));
    await this.say(chatId, "submitted.guest");
    await this.notifyOwner(r);
  }

  private async requestCheckout(chatId: number, which: string, msgId?: number) {
    const l = await this.lang(chatId);
    const stays = (await this.staysFor(chatId)).filter((s) => which === "all" || s.pid === which);
    if (!stays.length) return void (msgId && (await this.tg.edit(chatId, msgId, t(l, "checkout.noneShort"))));
    const people: Person[] = stays.map(({ guest: g }) => ({ hoTen: g.hoTen, soHoChieu: g.soHoChieu, quocTich: g.quocTich, soPhong: g.soPhong }));
    const r: Req = { id: randId(6), type: "checkout", chatId, people, status: "pending", createdAt: this.now() };
    await this.saveReq(r);
    if (msgId) await this.tg.edit(chatId, msgId, t(l, "checkout.sent"));
    await this.notifyOwner(r);
  }

  // ---------- owner actions ----------
  private isStale(r: Req) {
    return r.status === "submitting" && this.now() - (r.submittingAt ?? 0) > STALE_SUBMIT_MS;
  }

  /** Show the request card: edit the tapped message, or send a new one. */
  private async showCard(r: Req, ownerChat: number | string, msgId?: number) {
    const ol = await this.lang(ownerChat);
    const text = this.renderReq(r, ol);
    if (msgId) await this.tg.edit(ownerChat, msgId, text, this.ownerKb(r, ol));
    else await this.tg.send(ownerChat, text, this.ownerKb(r, ol));
  }

  async approve(r: Req, ownerChat: number | string, msgId?: number) {
    const ol = await this.lang(ownerChat);
    if (this.isStale(r)) {
      // The Worker was interrupted mid-call: we don't know whether KBTT got it.
      r.status = "unknown";
      r.lastError = "Submission was interrupted";
      await this.saveReq(r);
      return this.showCard(r, ownerChat, msgId); // owner checks the portal, then decides
    }
    if (!["pending", "failed", "unknown"].includes(r.status)) return this.showCard(r, ownerChat, msgId);

    // Local re-check first: nothing is sent if the data is no longer valid.
    if (r.type === "checkin") {
      const errors = v.validateGuest(r.guest!, this.now());
      if (errors.length) {
        r.status = "failed";
        r.lastError = errors.map((e) => t(ol, e)).join("; ");
        await this.saveReq(r);
        return this.showCard(r, ownerChat, msgId);
      }
    }

    // Mark as in progress BEFORE calling the API, so a second tap or a re-delivered update can't submit again.
    r.status = "submitting";
    r.submittingAt = this.now();
    await this.saveReq(r);
    if (msgId) await this.tg.edit(ownerChat, msgId, this.renderReq(r, ol));

    let res;
    try {
      res = r.type === "checkin" ? await this.kbtt.submitForeigner(r.guest!) : await this.kbtt.earlyCheckout(r.people!);
    } catch (e: any) {
      // Thrown before the request was sent (e.g. login failed): a definite failure.
      res = { ok: false, code: "error", message: String(e?.message ?? e) };
    }
    r.submittingAt = undefined;
    if (res.ok) {
      r.apiMessage = res.message || undefined;
      await this.onFiled(r);
    } else {
      r.status = res.uncertain ? "unknown" : "failed";
      r.lastError = res.message;
      await this.saveReq(r);
    }
    await this.showCard(r, ownerChat, msgId);
  }

  /** The owner confirmed (on the KBTT portal) that an "unknown" submission did go through. */
  private async markFiled(r: Req, ownerChat: number, msgId?: number) {
    if (r.status === "unknown") {
      r.apiMessage = undefined;
      await this.onFiled(r);
    }
    await this.showCard(r, ownerChat, msgId);
  }

  /** Bookkeeping after KBTT accepted a request. */
  private async onFiled(r: Req) {
    r.status = "submitted";
    r.lastError = undefined;
    await this.saveReq(r);
    const chatHid = await this.store.hid(r.chatId);
    if (r.type === "checkin") {
      const g = r.guest!;
      const pid = await this.pid(g);
      const stay: Stay = { chatHid, pid, guest: g, chatId: r.chatId, reqId: r.id, submittedAt: this.now() };
      await this.store.put(`stay:${chatHid}:${pid}`, stay, { expiration: Math.floor(vnToEpoch(g.ngayDiDuKienStr) / 1000) + DONE_TTL });
      await this.say(r.chatId, "registered", { name: esc(g.hoTen) });
    } else {
      for (const p of r.people!) await this.store.del(`stay:${chatHid}:${await this.pid(p)}`);
      await this.say(r.chatId, "checkout.recorded");
    }
  }

  /** Returns false if the request can no longer be rejected. */
  async reject(r: Req): Promise<boolean> {
    if (!["pending", "failed", "unknown", "needs_fix"].includes(r.status)) return false;
    r.status = "rejected";
    await this.saveReq(r);
    if (r.type === "checkin") await this.say(r.chatId, "rejected.checkin", { name: esc(r.guest?.hoTen) });
    else await this.say(r.chatId, "rejected.checkout");
    return true;
  }

  private async sendBackToGuest(r: Req, ownerChat: number, msgId?: number) {
    if (r.type !== "checkin" || !r.guest || !["pending", "failed"].includes(r.status)) return this.showCard(r, ownerChat, msgId);
    r.status = "needs_fix";
    await this.saveReq(r);
    const sess: Session = { flow: "checkin", step: "confirm", data: { ...r.guest }, editing: true, reqId: r.id, invite: r.invite, room: r.guest.soPhong };
    await this.saveSess(r.chatId, sess);
    const gl = await this.lang(r.chatId);
    await this.tg.send(r.chatId, `${t(gl, "fix.guest")}\n\n${this.renderGuest(r.guest, gl)}`, this.confirmKb(gl));
    await this.showCard(r, ownerChat, msgId);
  }

  /** "Check out now" from /active: oc = ask to confirm, oy = do it, on = cancel. */
  private async ownerCheckout(kind: string, ownerChat: number, msgId: number | undefined, chatHid: string, pid: string) {
    const ol = await this.lang(ownerChat);
    if (kind === "on") return void (msgId && (await this.tg.edit(ownerChat, msgId, t(ol, "nothingSent"))));
    const stay = chatHid && pid ? await this.store.get<Stay>(`stay:${chatHid}:${pid}`) : null;
    if (!stay) return void (msgId && (await this.tg.edit(ownerChat, msgId, t(ol, "noLongerRegistered"))));
    const g = stay.guest;
    if (kind === "oc") {
      const kb: Kb = [[
        { text: t(ol, "btn.yesCheckout"), callback_data: `oy:${chatHid}:${pid}` },
        { text: t(ol, "btn.no"), callback_data: `on:${chatHid}:${pid}` },
      ]];
      const text = `${this.renderStay(stay, ol)}\n\n${t(ol, "oc.confirm", { name: esc(g.hoTen) })}`;
      if (msgId) await this.tg.edit(ownerChat, msgId, text, kb);
      else await this.tg.send(ownerChat, text, kb);
      return;
    }
    const r: Req = {
      id: randId(6), type: "checkout", chatId: stay.chatId, status: "pending", createdAt: this.now(),
      people: [{ hoTen: g.hoTen, soHoChieu: g.soHoChieu, quocTich: g.quocTich, soPhong: g.soPhong }],
    };
    await this.saveReq(r);
    await this.approve(r, ownerChat, msgId);
  }

  // ---------- cron ----------
  /** Expire check-ins whose filing window has closed, and remind the owner about everything still open. */
  async remindPending() {
    if (!this.owner) return;
    const now = this.now();
    const yesterday = vnDateStr(-1, now);
    const l = await this.lang(this.owner);
    const open = (await this.store.list<Req>("req:")).map((r) => r.value).filter((r) => OPEN.includes(r.status));

    const remaining: Req[] = [];
    for (const r of open) {
      const arrival = r.guest?.ngayDenCsltStr?.slice(0, 10);
      // "unknown" may already be filed, so it is never expired automatically.
      if (r.type === "checkin" && arrival && arrival < yesterday && ["pending", "failed", "needs_fix"].includes(r.status)) {
        r.status = "expired";
        await this.saveReq(r);
        await this.say(r.chatId, "expired.guest", { name: esc(r.guest!.hoTen) });
        await this.tg.send(this.owner, this.renderReq(r, l));
        continue;
      }
      remaining.push(r);
    }

    const cutoff = now - 3 * 3600_000;
    const due = remaining.filter((r) => r.createdAt < cutoff || r.guest?.ngayDenCsltStr?.slice(0, 10) === yesterday);
    if (!due.length) return;
    const lines = due
      .map((r) => {
        const who = r.type === "checkin" ? esc(r.guest?.hoTen) : t(l, "remind.checkout");
        const closing = r.type === "checkin" && r.guest?.ngayDenCsltStr?.slice(0, 10) === yesterday ? ` ${t(l, "remind.closing")}` : "";
        return `• #${r.id} ${who} — ${t(l, `status.${r.status}` as Key)}${closing}`;
      })
      .join("\n");
    await this.say(this.owner, "remind", { n: due.length, lines });
  }
}
