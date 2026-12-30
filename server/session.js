// ログイン情報の持ち方。
// サーバーには何も残さず、暗号化して利用者の Cookie に入れる。ページのスクリプトからは読めない (HttpOnly)
// 暗号は Web Crypto だけを使う。Node でも Cloudflare でも同じに動く

const DAYS = 14;
const AAD = new TextEncoder().encode('tonewarp-session-v2');
const encode = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decode = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export class Sessions {
    constructor ({secret, secure = false, now = Date.now}) {
        this.secret = secret; this.secure = secure; this.now = now;
        this.name = secure ? '__Host-tonewarp' : 'tonewarp';
    }
    /** 使うときに初めて作る。ログインしていない人の通信では計算しない */
    key () {
        return this.made ||= (async () => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode(this.secret)), 'AES-GCM', false, ['encrypt', 'decrypt']))();
    }
    async seal ({id, token, name, uid}) {
        const iv = crypto.getRandomValues(new Uint8Array(12)), text = JSON.stringify({id, token, name, uid, until: this.now() + DAYS * 864e5});
        const body = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: AAD}, await this.key(), new TextEncoder().encode(text)));
        const out = new Uint8Array(12 + body.length);
        out.set(iv); out.set(body, 12);
        return encode(out);
    }
    async open (text) {
        try {
            const b = decode(text), body = await crypto.subtle.decrypt({name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: AAD}, await this.key(), b.subarray(12));
            const s = JSON.parse(new TextDecoder().decode(body));
            return s.until > this.now() ? s : null;
        } catch { return null; }
    }
    /** @param {Request} req */
    async read (req) {
        for (const part of (req.headers.get('cookie') || '').split(';')) {
            const at = part.indexOf('=');
            if (at > 0 && part.slice(0, at).trim() === this.name) return this.open(part.slice(at + 1).trim());
        }
        return null;
    }
    cookie (value, age) { return `${this.name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${this.secure ? '; Secure' : ''}`; }
    /** Set-Cookie の値 */
    async save (session) { return this.cookie(await this.seal(session), DAYS * 86400); }
    clear () { return this.cookie('', 0); }
}

/** scratchsessionsid として通してよい形か。ヘッダーに入れるので、改行や ; を許さない */
export const validSessionId = s => typeof s === 'string' && s.length < 3000 && /^"?\.?[\w.:=-]{20,}"?$/.test(s);
