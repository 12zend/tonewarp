// Cloudflare Pages での入口。/api/ から始まる通信だけがここに来る。画面のファイルは Pages がそのまま配る
import {createApp, createMemory} from '../../server/app.js';
import {readConfig} from '../../server/config.js';
import {edgeStore} from '../../server/edge.js';

/** 同じ実行環境が続けて使われる間だけ残る */
const memory = createMemory();

export const onRequest = async context => {
    const {request, env} = context, url = new URL(request.url);
    let config;
    try { config = readConfig(env, {edge: true}); } catch (e) {
        console.error(`[tonewarp] ${e.message}`);
        return new Response(JSON.stringify({error: 'setup', message: `tonewarp の設定が足りません。${e.message}。`}), {status: 503, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'}});
    }
    config.secure = url.protocol === 'https:';
    const app = createApp(config, {memory, shared: edgeStore(caches.default, url.origin), later: p => context.waitUntil(p)});
    // この見出しは Cloudflare が付ける。利用者が書いたものは上書きされる
    return app.handle(request, request.headers.get('cf-connecting-ip') || '?');
};
