// KV wrapper that encrypts every value with AES-GCM (guest data is personal data).

function b64e(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}
function b64d(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export interface PutOpts {
  ttl?: number; // seconds
  expiration?: number; // epoch seconds
  metadata?: Record<string, unknown>;
}

export class Store {
  private key: Promise<CryptoKey>;

  constructor(private kv: KVNamespace, encKeyB64: string) {
    this.key = crypto.subtle.importKey("raw", b64d(encKeyB64), "AES-GCM", false, ["encrypt", "decrypt"]);
  }

  async get<T>(k: string): Promise<T | null> {
    const v = await this.kv.get(k);
    if (!v) return null;
    const raw = b64d(v);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, await this.key, raw.slice(12));
    return JSON.parse(new TextDecoder().decode(pt)) as T;
  }

  async put(k: string, value: unknown, opts: PutOpts = {}): Promise<void> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(
      await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await this.key, new TextEncoder().encode(JSON.stringify(value))),
    );
    const out = new Uint8Array(12 + ct.length);
    out.set(iv);
    out.set(ct, 12);
    const kvOpts: KVNamespacePutOptions = { metadata: opts.metadata };
    // KV requires at least 60 seconds in the future.
    if (opts.expiration) kvOpts.expiration = Math.max(opts.expiration, Math.floor(Date.now() / 1000) + 120);
    else if (opts.ttl) kvOpts.expirationTtl = Math.max(opts.ttl, 120);
    await this.kv.put(k, b64e(out), kvOpts);
  }

  del(k: string): Promise<void> {
    return this.kv.delete(k);
  }

  async list<T>(prefix: string): Promise<{ key: string; value: T }[]> {
    const out: { key: string; value: T }[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.kv.list({ prefix, cursor });
      for (const k of page.keys) {
        const value = await this.get<T>(k.name);
        if (value) out.push({ key: k.name, value });
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    return out;
  }
}
