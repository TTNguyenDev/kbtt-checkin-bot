export interface Env {
  KV: KVNamespace;
  /** Durable Object that runs updates one at a time (prevents double submissions). Optional so tests can run without it. */
  GATE?: DurableObjectNamespace;
  KBTT_BASE: string;
  TELEGRAM_TOKEN: string;
  OWNER_CHAT_ID: string;
  KBTT_USER: string;
  KBTT_PASS: string;
  ENC_KEY: string;
  WEBHOOK_SECRET: string;
  SETUP_KEY: string;
}

/** A foreign guest, in the shape the bot collects (API field names). */
export interface Guest {
  hoTen: string;
  quocTich: string;
  quocTichName: string;
  soHoChieu: string;
  gioiTinh: "M" | "F";
  ngayThangNamSinhStr: string; // YYYY-MM-DD
  ngayDenCsltStr: string; // YYYY-MM-DD HH:mm:ss (Vietnam time)
  ngayDiDuKienStr: string;
  thoiHanTamTruStr: string;
  soPhong: string;
}

export type Step =
  | "name"
  | "nat"
  | "passport"
  | "sex"
  | "dob"
  | "inDay"
  | "inTime"
  | "outDate"
  | "visa"
  | "room"
  | "confirm";

export interface Session {
  flow: "checkin";
  step: Step;
  data: Partial<Guest> & { inDay?: string };
  invite?: string;
  room?: string;
  editing?: boolean;
  /** When the owner sent a request back for fixing, resubmitting reuses this id. */
  reqId?: string;
}

export interface Person {
  hoTen: string;
  soHoChieu: string;
  quocTich: string;
  soPhong: string;
}

export interface Req {
  id: string;
  type: "checkin" | "checkout";
  chatId: number;
  invite?: string;
  guest?: Guest; // checkin
  people?: Person[]; // checkout
  status: ReqStatus;
  createdAt: number;
  lastError?: string;
  /** When the current submission started (status "submitting"). */
  submittingAt?: number;
  /** API message on success, kept for the owner card. */
  apiMessage?: string;
}

/**
 * pending    → waiting for the owner
 * submitting → API call in progress (no second submission allowed)
 * failed     → API said no; safe to retry
 * unknown    → we couldn't read the API's answer; it may or may not have been filed
 * needs_fix  → sent back to the guest; cannot be approved until the guest resubmits
 * submitted / rejected / expired → final
 */
export type ReqStatus = "pending" | "submitting" | "failed" | "unknown" | "needs_fix" | "submitted" | "rejected" | "expired";

export interface Stay {
  /** Hashed key parts: KV key is stay:<chatHid>:<pid>. */
  chatHid: string;
  pid: string;
  guest: Guest;
  chatId: number;
  reqId: string;
  submittedAt: number;
}

export interface Invite {
  room: string;
  createdAt: number;
  chatId?: number;
  count: number;
}

export interface Nationality {
  maQT: string;
  tenQT: string;
  tenQTEn: string;
}
