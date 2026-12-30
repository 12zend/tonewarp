// HTTP の入口。Request を受けて Response を返すだけなので、Node 以外でも動かせる
import {Cache, createCacheMemory} from './cache.js';
import {HttpError} from './errors.js';
import {Limiter} from './limits.js';
import {Sessions} from './session.js';
import {Upstream} from './upstream.js';
import {routes} from './routes.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const MAX_BODY = 16384;

/** 長さを偽られても、上限で読むのをやめる */
const readText = async req => {
    const parts = new TextDecoder();
    let text = '', size = 0;
    if (!req.body) return text;
    for (const r = req.body.getReader(); ;) {
        const {done, value} = await r.read();
        if (done) return text + parts.decode();
        size += value.length;
        if (size > MAX_BODY) { r.cancel().catch(() => {}); throw new HttpError(413, 'size', '送る内容が大きすぎます。'); }
        text += parts.decode(value, {stream: true});
    }
};
const hash = async text => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)))));

const reply = (status, data, headers = {}) => new Response(typeof data === 'string' ? data : JSON.stringify(data), {status, headers: {'content-type': JSON_TYPE, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers}});

/** リクエストをまたいで持ち続けるもの。どれもただのデータで、通信や待ち合わせは含まない */
export const createMemory = ({now = Date.now} = {}) => ({
    cache: createCacheMemory(), until: {},
    limits: {
        read: new Limiter({burst: 150, every: 250, now}),
        write: new Limiter({burst: 12, every: 4000, now}),
        login: new Limiter({burst: 6, every: 60000, now}),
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
        up: new Upstream({hosts: config.hosts, userAgent: config.userAgent, fetch: f, now, until: memory.until, shared, later, ...(sleep ? {sleep} : {})}),
        sessions: new Sessions({secret: config.secret, secure: config.secure, now})
    };
    const {limits} = memory;
    const table = routes(ctx);

    /** 別のサイトから勝手に操作されないようにする。Cookie の SameSite=Strict と二重に守る */
    const sameSite = req => {
        const origin = req.headers.get('origin'), own = config.origin || new URL(req.url).origin;
        const from = req.headers.get('sec-fetch-site');
        return origin === own && (!from || from === 'same-origin') && req.headers.get('x-tonewarp') === '1';
    };
    const bodyOf = async req => {
        if (!(req.headers.get('content-type') || '').startsWith('application/json')) throw new HttpError(415, 'type', 'JSON で送ってください。');
        if (Number(req.headers.get('content-length')) > MAX_BODY) throw new HttpError(413, 'size', '送る内容が大きすぎます。');
        const text = await readText(req);
        let v;
        try { v = JSON.parse(text); } catch { /* 下でまとめて断る */ }
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'json', 'JSON を読めませんでした。');
        return v;
    };

    /**
     * @param {Request} req
     * @param {string} ip
     */
    const handle = async (req, ip = '?') => {
        const url = new URL(req.url), write = !(req.method === 'GET' || req.method === 'HEAD');
        try {
            if (write && !sameSite(req)) throw new HttpError(403, 'origin', 'tonewarp の画面から操作してください。');
            let wrongMethod = false;
            for (const [method, pattern, run, opt = {}] of table) {
                const m = pattern.exec(url.pathname);
                if (!m) continue;
                if (method !== (req.method === 'HEAD' ? 'GET' : req.method)) { wrongMethod = true; continue; }
                const wait = limits[opt.limit || (write ? 'write' : 'read')].take(ip);
                if (wait) throw new HttpError(429, 'slow', '操作が速すぎます。少し待ってからもう一度お試しください。', {retryAfter: Math.ceil(wait / 1000)});
                const session = await ctx.sessions.read(req);
                if (opt.login && !session) throw new HttpError(401, 'login', 'Scratch のアカウントをつなぐと使えます。');
                const cookies = [];
                const data = await run({
                    args: m.groups || {}, query: url.searchParams, session, body: write && opt.body !== false ? await bodyOf(req) : null,
                    setSession: s => { cookies.push(s ? ctx.sessions.save(s) : ctx.sessions.clear()); }
                });
                // 公開情報だけを、ブラウザーと Service Worker に覚えさせる
                const text = typeof data === 'string' ? data : JSON.stringify(data);
                const headers = new Headers({'content-type': JSON_TYPE, 'x-content-type-options': 'nosniff', 'cache-control': opt.keep ? `public, max-age=${opt.keep}, stale-while-revalidate=${opt.keep * 10}` : 'no-store'});
                for (const c of await Promise.all(cookies)) headers.append('set-cookie', c);
                if (!write && opt.keep !== undefined) {
                    const etag = `"${await hash(text)}"`;
                    headers.set('etag', etag);
                    if (!opt.keep) headers.set('cache-control', 'no-cache');
                    // 途中で圧縮されると W/ が付いて戻ってくる
                    if (req.headers.get('if-none-match')?.replace(/^W\//, '') === etag) return new Response(null, {status: 304, headers});
                }
                return new Response(req.method === 'HEAD' ? null : text, {status: 200, headers});
            }
            throw wrongMethod ? new HttpError(405, 'method', 'この操作はできません。') : new HttpError(404, 'route', '見つかりませんでした。');
        } catch (e) {
            const known = e instanceof HttpError;
            // 何が起きたかだけを残す。Cookie・本文・応答は書かない
            if (!known) log(`[tonewarp] ${req.method} ${url.pathname}: ${e?.stack || e}`);
            else if (e.cause) log(`[tonewarp] ${req.method} ${url.pathname}: ${e.code} (${e.cause.cause?.code || e.cause.name || e.cause.message})`);
            const err = known ? e : new HttpError(500, 'broken', 'tonewarp の中で問題が起きました。');
            const headers = err.more.retryAfter ? {'retry-after': String(err.more.retryAfter)} : {};
            if (err.code === 'expired') headers['set-cookie'] = ctx.sessions.clear();
            return reply(err.status, {error: err.code, message: err.message, ...err.more}, headers);
        }
    };
    return {handle, ctx, limits};
};
