// Scratch への通信。ここを通らずに Scratch を呼ばないこと
import {HttpError} from './errors.js';
import {Gate} from './limits.js';

const TIMEOUT = 12000;
/** 1ホストに同時に送る数 */
const PARALLEL = 8;
/** 混んでいると言われたのに待ち時間の指定が無いとき (ms) */
const COOL = 5000;
const MAX_BODY = 8e6;

const busy = ms => new HttpError(503, 'busy', 'Scratch が混み合っています。少し待ってからもう一度お試しください。', {retryAfter: Math.ceil(ms / 1000)});
const down = () => new HttpError(502, 'upstream', 'Scratch につながりませんでした。時間をおいてもう一度お試しください。');

/** Scratch に自分のアカウントとして頼むときのヘッダー。scratchattach の Session と同じ組み立て */
export const credentials = s => ({
    'x-token': s.token,
    'x-csrftoken': 'a',
    'x-requested-with': 'XMLHttpRequest',
    cookie: `scratchcsrftoken=a; scratchlanguage=en; scratchsessionsid=${s.id}`
});

export class Upstream {
    /** @param {{hosts: Record<string, string>, userAgent: string, fetch?: typeof fetch, sleep?: (ms: number) => Promise<void>, now?: () => number, until?: object, shared?: object | null, later?: (p: Promise<any>) => void}} opt */
    constructor ({hosts, userAgent, fetch: f = fetch, sleep = ms => new Promise(r => setTimeout(r, ms)), now = Date.now, until = {}, shared = null, later = () => {}}) {
        Object.assign(this, {hosts, userAgent, fetch: f, sleep, now, shared, later});
        this.gates = Object.fromEntries(Object.keys(hosts).map(k => [k, new Gate(PARALLEL)]));
        /** ホスト → この時刻まで聞かない */
        this.until = until;
        /** ほかの実行環境が「混んでいる」と言われていないかを、もう確かめたホスト */
        this.asked = new Map();
    }
    /** この時刻まで聞かない、を分け合っている場所から読む。1つのリクエストで1回だけ */
    cooling (host) {
        if (!this.shared) return null;
        if (!this.asked.has(host)) this.asked.set(host, this.shared.get(`cool:${host}`).then(e => { this.until[host] = Math.max(this.until[host] || 0, Number(e?.value) || 0); }));
        return this.asked.get(host);
    }
    /**
     * @param {string} host config.hosts の名前
     * @param {string} path / で始まるもの。値の検査は呼ぶ側で済ませておく
     * @param {{method?: string, session?: object, json?: any, headers?: object}} [opt]
     * @returns {Promise<{status: number, headers: Headers, body: any}>} 4xx もそのまま返す (429 を除く)
     */
    async call (host, path, {method = 'GET', session, json, headers = {}} = {}) {
        const base = this.hosts[host], url = new URL(path, base);
        if (!base || url.origin !== base) throw new Error(`許していない宛先: ${host} ${path}`);
        const init = {
            method,
            headers: {'user-agent': this.userAgent, accept: 'application/json', referer: `${this.hosts.site}/`, ...(session ? credentials(session) : {}), ...(json === undefined ? {} : {'content-type': 'application/json'}), ...headers},
            // Cookie を付けたまま別の場所へ飛ばされないようにする
            redirect: 'manual',
            ...(json === undefined ? {} : {body: JSON.stringify(json)})
        };
        // 書き込みは、届いたか分からないまま送り直すと二重になるので、やり直さない
        const tries = method === 'GET' ? 3 : 1;
        // fetch は、何かの持ち物として呼ぶと Cloudflare では動かない
        const {fetch: send} = this;
        await this.cooling(host);
        for (let i = 1; ; i++) {
            const wait = (this.until[host] || 0) - this.now();
            if (wait > 0) throw busy(wait);
            let res, body;
            try {
                [res, body] = await this.gates[host].run(async () => {
                    const r = await send(url, {...init, signal: AbortSignal.timeout(TIMEOUT)});
                    return [r, await read(r)];
                });
            } catch (e) {
                if (i >= tries) throw Object.assign(down(), {cause: e});
                await this.sleep(300 * 2 ** i * (0.7 + Math.random() * 0.6));
                continue;
            }
            if (res.status === 429) {
                const ms = Math.min(120, Number(res.headers.get('retry-after')) || COOL / 1000) * 1000;
                this.until[host] = this.now() + ms;
                if (this.shared) this.later(this.shared.put(`cool:${host}`, String(this.until[host]), this.now(), ms));
                throw Object.assign(busy(ms), {seen: 429});
            }
            if (res.status >= 500 || (res.status >= 300 && res.status < 400)) {
                if (i >= tries || res.status < 500) throw Object.assign(down(), {seen: res.status});
                await this.sleep(300 * 2 ** i * (0.7 + Math.random() * 0.6));
                continue;
            }
            return {status: res.status, headers: res.headers, body};
        }
    }
    /** 読むだけ。無ければ 404 */
    async get (host, path, opt) {
        const {status, body} = await this.call(host, path, opt);
        if (status === 404) throw new HttpError(404, 'missing', '見つかりませんでした。非公開か、削除されたのかもしれません。');
        if (status === 401 || status === 403) throw new HttpError(403, 'denied', 'Scratch がこの内容を見せてくれませんでした。');
        if (status >= 400 || body === null) throw down();
        return body;
    }
}

/** JSON を読む。JSON でなければ null */
const read = async res => {
    if (Number(res.headers.get('content-length')) > MAX_BODY) throw new Error('応答が大きすぎます');
    const text = await res.text();
    if (text.length > MAX_BODY) throw new Error('応答が大きすぎます');
    try { return JSON.parse(text); } catch { return null; }
};
