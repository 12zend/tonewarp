// node server/main.js で起動する
import http from 'node:http';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createApp} from './app.js';
import {readConfig} from './config.js';
import {createStatic} from './static.js';

const MAX_BODY = 65536;

/** 利用者の IP。前に置いた中継サーバーを信じるときだけヘッダーを見る。左側は利用者が自由に書けるので、一番右を使う */
const ipOf = (q, config) => (config.trustProxy && String(q.headers['x-forwarded-for'] || '').split(',').pop().trim()) || q.socket.remoteAddress || '?';

export const createServer = (config, opt = {}) => {
    const app = createApp(config, opt), files = createStatic(path.join(import.meta.dirname, '../public'), config);
    const server = http.createServer(async (q, s) => {
        try {
            const chunks = [];
            let size = 0;
            for await (const c of q) {
                size += c.length;
                if (size > MAX_BODY) { s.writeHead(413, {connection: 'close'}); s.end(); return; }
                chunks.push(c);
            }
            const headers = new Headers();
            for (const [k, v] of Object.entries(q.headers)) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
            let url;
            // 「//別のホスト/…」のようなパスで宛先をすり替えられないように、つなげてから読む
            try { url = new URL(`${config.origin || `http://${q.headers.host || 'localhost'}`}${q.url.startsWith('/') ? q.url : '/'}`); } catch { s.writeHead(400); s.end(); return; }
            const req = new Request(url, {method: q.method, headers, ...(size ? {body: Buffer.concat(chunks)} : {})});
            const res = url.pathname.startsWith('/api/') ? await app.handle(req, ipOf(q, config)) : await files(req);
            const out = Object.fromEntries(res.headers), cookies = res.headers.getSetCookie();
            if (cookies.length) out['set-cookie'] = cookies;
            out['x-content-type-options'] ||= 'nosniff';
            s.writeHead(res.status, out);
            s.end(res.body ? Buffer.from(await res.arrayBuffer()) : undefined);
        } catch (e) {
            console.error(`[tonewarp] ${e.stack || e}`);
            if (!s.headersSent) s.writeHead(500);
            s.end();
        }
    });
    server.requestTimeout = 30000;
    return Object.assign(server, {app});
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const config = readConfig(process.env);
    if (config.temporary) console.warn('SESSION_SECRET が無いので、再起動するとログインが切れます。');
    createServer(config).listen(config.port, config.host, () => console.log(`tonewarp: ${config.origin || `http://${config.host === '127.0.0.1' ? 'localhost' : config.host}:${config.port}`}`));
}
