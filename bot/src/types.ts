export interface Env {
  KV: KVNamespace;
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
  status: "pending" | "failed" | "submitted" | "rejected";
  createdAt: number;
  lastError?: string;
}

export interface Stay {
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
