// ログイン情報の持ち方。
// サーバーには何も残さず、暗号化して利用者の Cookie に入れる。ページのスクリプトからは読めない (HttpOnly)
import {createCipheriv, createDecipheriv, createHash, randomBytes} from 'node:crypto';

const DAYS = 14;
const AAD = Buffer.from('tonewarp-session-v1');

export class Sessions {
    constructor ({secret, secure = false, now = Date.now}) {
        this.key = createHash('sha256').update(secret).digest();
        this.secure = secure; this.now = now;
        this.name = secure ? '__Host-tonewarp' : 'tonewarp';
    }
    seal (session) {
        const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', this.key, iv);
        c.setAAD(AAD);
        const {id, token, name, uid} = session;
        const body = Buffer.concat([c.update(JSON.stringify({id, token, name, uid, until: this.now() + DAYS * 864e5}), 'utf8'), c.final()]);
        return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url');
    }
    open (text) {
        try {
            const b = Buffer.from(text, 'base64url'), d = createDecipheriv('aes-256-gcm', this.key, b.subarray(0, 12), {authTagLength: 16});
            d.setAAD(AAD); d.setAuthTag(b.subarray(12, 28));
            const s = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
            return s.until > this.now() ? s : null;
        } catch { return null; }
    }
    /** @param {Request} req */
    read (req) {
        for (const part of (req.headers.get('cookie') || '').split(';')) {
            const at = part.indexOf('=');
            if (at > 0 && part.slice(0, at).trim() === this.name) return this.open(part.slice(at + 1).trim());
        }
        return null;
    }
    cookie (value, age) { return `${this.name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${this.secure ? '; Secure' : ''}`; }
    /** Set-Cookie の値 */
    save (session) { return this.cookie(this.seal(session), DAYS * 86400); }
    clear () { return this.cookie('', 0); }
}

/** scratchsessionsid として通してよい形か。ヘッダーに入れるので、改行や ; を許さない */
export const validSessionId = s => typeof s === 'string' && s.length < 3000 && /^"?\.?[\w.:=-]{20,}"?$/.test(s);
