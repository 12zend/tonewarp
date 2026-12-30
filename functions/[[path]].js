// Cloudflare Pages での、ページの入口。リンクの埋め込みに使う札を index.html に入れて返す。
// ここに来るのは public/_routes.json に書いた場所だけ。スクリプトや絵は Pages がそのまま配る
import {createApp, createMemory} from '../server/app.js';
import {withCard} from '../server/card.js';
import {readConfig} from '../server/config.js';
import {edgeStore} from '../server/edge.js';
import {securityHeaders} from '../server/headers.js';

/** エディタのページ (server/static.js の EDITOR と同じ) */
const EDITOR = /^\/projects\/(?:\d+\/)?editor\/?$/;

const memory = createMemory();
const hash = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)))].map(x => x.toString(16).padStart(2, '0')).join('');

export const onRequest = async context => {
    const {request, env, next} = context;
    if (request.method !== 'GET' && request.method !== 'HEAD') return next();
    try {
        const url = new URL(request.url), config = readConfig(env, {edge: true});
        config.secure = url.protocol === 'https:';
        const app = createApp(config, {memory, shared: edgeStore(caches.default, url.origin), later: p => context.waitUntil(p)});
        const maker = EDITOR.test(url.pathname);
        const [page, card] = await Promise.all([env.ASSETS.fetch(new Request(new URL(maker ? '/editor' : '/', url))), app.card(request, request.headers.get('cf-connecting-ip') || '?')]);
        if (!page.ok) return next();
        const html = withCard(await page.text(), card), etag = `W/"${await hash(html)}"`;
        // Functions の返事には _headers が付かないので、同じものをここで付ける
        const headers = {...securityHeaders(config, maker ? 'host' : 'page'), 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate', etag};
        if (request.headers.get('if-none-match') === etag) return new Response(null, {status: 304, headers});
        return new Response(request.method === 'HEAD' ? null : html, {headers});
    } catch (e) {
        // 札を作れなくても、ページは出す
        console.error(`[tonewarp] card: ${e?.stack || e}`);
        return next();
    }
};
