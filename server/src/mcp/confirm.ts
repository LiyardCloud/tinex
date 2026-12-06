import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Codes that confirm a deletion through MCP. The first call of a delete tool describes what would be deleted and
 * returns a code; only a second call with that code deletes. The code is bound to the person, the kind of thing
 * and its id, and lives 10 minutes. Nothing is stored: the code is an HMAC with a per-process secret (a restart
 * only means asking again).
 */
export const CONFIRM_TTL_MS = 10 * 60 * 1000;

export class Confirmations {
  constructor(
    private readonly secret: Buffer = randomBytes(32),
    private readonly ttlMs = CONFIRM_TTL_MS,
  ) {}

  private mac(uid: string, kind: string, id: string, exp: string): string {
    return createHmac('sha256', this.secret).update(`${uid}\n${kind}\n${id}\n${exp}`).digest('base64url').slice(0, 22);
  }

  issue(uid: string, kind: string, id: string, now = Date.now()): string {
    const exp = Math.ceil((now + this.ttlMs) / 1000).toString(36);
    return `${exp}.${this.mac(uid, kind, id, exp)}`;
  }

  check(uid: string, kind: string, id: string, code: string, now = Date.now()): boolean {
    const m = /^([0-9a-z]{1,10})\.([A-Za-z0-9_-]{22})$/.exec(code);
    if (!m) return false;
    if (parseInt(m[1], 36) * 1000 < now) return false;
    const want = Buffer.from(this.mac(uid, kind, id, m[1]));
    const got = Buffer.from(m[2]);
    return want.length === got.length && timingSafeEqual(want, got);
  }
}
