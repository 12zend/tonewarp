// Cloudflare Pages での入口。/api/ から始まる通信だけがここに来る。画面のファイルは Pages がそのまま配る
import {createApp, createMemory} from '../../server/app.js';
import {readConfig} from '../../server/config.js';
import {edgeStore} from '../../server/edge.js';

/** 同じ実行環境が続けて使われる間だけ残る */
const memory = createMemory();

export const onRequest = async context => {
    const {request, env} = context, url = new URL(request.url);
    const config = readConfig(env, {edge: true});
    config.secure = url.protocol === 'https:';
    const app = createApp(config, {memory, shared: edgeStore(caches.default, url.origin), later: p => context.waitUntil(p)});
    // この見出しは Cloudflare が付ける。利用者が書いたものは上書きされる
    return app.handle(request, request.headers.get('cf-connecting-ip') || '?');
};
