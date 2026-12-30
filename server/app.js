// HTTP の入口。Request を受けて Response を返すだけなので、Node 以外でも動かせる
import {Cache, createCacheMemory} from './cache.js';
import {HttpError} from './errors.js';
import {Limiter} from './limits.js';
import {Upstream} from './upstream.js';
import {routes} from './routes.js';

const JSON_TYPE = 'application/json; charset=utf-8';
/**
 * 2026年12月までの版が、暗号化した Scratch のログインを入れていた Cookie を消す。中身は読まない。
 * 14日で期限が切れるものなので、2027年2月には、この関数ごと消してよい
 */
const oldLogin = req => ['tonewarp', '__Host-tonewarp'].filter(n => (req.headers.get('cookie') || '').split(';').some(c => c.trim().startsWith(`${n}=`))).map(n => `${n}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${n.startsWith('__Host-') ? '; Secure' : ''}`);
const hash = async text => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)))));

const reply = (status, data, headers = {}) => new Response(typeof data === 'string' ? data : JSON.stringify(data), {status, headers: {'content-type': JSON_TYPE, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers}});

/** リクエストをまたいで持ち続けるもの。どれもただのデータで、通信や待ち合わせは含まない */
export const createMemory = ({now = Date.now} = {}) => ({
    cache: createCacheMemory(), until: {},
    limits: {
        read: new Limiter({burst: 150, every: 250, now}),
        check: new Limiter({burst: 4, every: 15000, now})
    }
});

/**
 * Node では起動時に1つ作って使い続ける。Cloudflare では、memory だけを使い回してリクエストごとに作る (cache.js の説明を参照)
 * @param {{shared?: object | null, later?: (p: Promise<any>) => void}} opt server/edge.js と、応答の後の仕事の預け先
 */
export const createApp = (config, {fetch: f = fetch, now = Date.now, sleep, log = console.error, memory = createMemory({now}), shared = null, later = () => {}} = {}) => {
    const ctx = {
        config, now,
        cache: new Cache({now, memory: memory.cache, shared, later, ...(config.edge ? {max: 8e6} : {})}),
        up: new Upstream({hosts: config.hosts, userAgent: config.userAgent, fetch: f, now, until: memory.until, shared, later, ...(sleep ? {sleep} : {})})
    };
    const {limits} = memory;
    const table = routes(ctx);

    /**
     * @param {Request} req
     * @param {string} ip
     */
    const handle = async (req, ip = '?') => {
        const url = new URL(req.url), old = oldLogin(req);
        try {
            if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'method', 'この操作はできません。');
            for (const [pattern, run, opt = {}] of table) {
                const m = pattern.exec(url.pathname);
                if (!m) continue;
                const wait = limits[opt.limit || 'read'].take(ip);
                if (wait) throw new HttpError(429, 'slow', '操作が速すぎます。少し待ってからもう一度お試しください。', {retryAfter: Math.ceil(wait / 1000)});
                const data = await run({args: m.groups || {}, query: url.searchParams});
                // 公開情報だけを、ブラウザーと Service Worker に覚えさせる
                const text = typeof data === 'string' ? data : JSON.stringify(data);
                const headers = new Headers({'content-type': JSON_TYPE, 'x-content-type-options': 'nosniff', 'cache-control': old.length ? 'no-store' : opt.keep ? `public, max-age=${opt.keep}, stale-while-revalidate=${opt.keep * 10}` : 'no-store'});
                for (const c of old) headers.append('set-cookie', c);
                if (opt.keep !== undefined && !old.length) {
                    const etag = `"${await hash(text)}"`;
                    headers.set('etag', etag);
                    if (!opt.keep) headers.set('cache-control', 'no-cache');
                    // 途中で圧縮されると W/ が付いて戻ってくる
                    if (req.headers.get('if-none-match')?.replace(/^W\//, '') === etag) return new Response(null, {status: 304, headers});
                }
                return new Response(req.method === 'HEAD' ? null : text, {status: 200, headers});
            }
            throw new HttpError(404, 'route', '見つかりませんでした。');
        } catch (e) {
            const known = e instanceof HttpError;
            // 何が起きたかだけを残す。Cookie・本文・応答は書かない
            if (!known) log(`[tonewarp] ${req.method} ${url.pathname}: ${e?.stack || e}`);
            else if (e.cause) log(`[tonewarp] ${req.method} ${url.pathname}: ${e.code} (${e.cause.cause?.code || e.cause.name || e.cause.message})`);
            const err = known ? e : new HttpError(500, 'broken', 'tonewarp の中で問題が起きました。');
            return reply(err.status, {error: err.code, message: err.message, ...err.more}, err.more.retryAfter ? {'retry-after': String(err.more.retryAfter)} : {});
        }
    };
    return {handle, ctx, limits};
};
