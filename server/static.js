// 画面のファイルを配る
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import zlib from 'node:zlib';
import {withCard} from './card.js';
import {securityHeaders} from './headers.js';

const gzip = promisify(zlib.gzip), brotli = promisify(zlib.brotliCompress);
const TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.cur': 'image/x-icon', '.hex': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8'
};
/** 画面側で場所を分ける URL。どれも index.html を返す (public/_routes.json の並びと合わせる。ただし mystuff は、埋め込みに出すものが無いので、そちらには書かない) */
/** エディタのページ。editor.html を返す */
export const EDITOR = /^\/projects\/(?:\d+\/)?editor\/?$/;
const PAGES = /^\/(|explore|search|history|about|projects\/\d+|users\/[\w-]+(?:\/(?:followers|following))?|check|mystuff(?:\/project)?|studios\/\d+)\/?$/;

/** 拡張子を書かずに開くファイル。Pages では、そのまま開ける */
const INSIDE = {'/privacy': 'privacy.html', '/vendor/editor/': 'vendor/editor/index.html', '/vendor/editor/addons': 'vendor/editor/addons.html'};

/** @param {(req: Request, ip: string) => Promise<string>} card リンクの埋め込みに使う札 (server/card.js) */
export const createStatic = (root, config, card) => {
    /** 中身・ETag・圧縮したもの。ファイルが変わったら作り直す */
    const known = new Map();
    const secure = securityHeaders(config), host = securityHeaders(config, 'host'), editor = securityHeaders(config, 'editor');
    const settings = JSON.stringify({projects: config.hosts.projects, assets: config.hosts.assets, images: config.hosts.images, scratch: config.hosts.site, demo: config.demo}).replace(/</g, '\\u003c');

    const load = async file => {
        const stat = await fs.stat(file).catch(() => null);
        if (!stat?.isFile()) return null;
        const hit = known.get(file);
        if (hit?.time === stat.mtimeMs && hit.size === stat.size) return hit;
        let data = await fs.readFile(file);
        if ([path.join(root, 'index.html'), path.join(root, 'editor.html')].includes(file)) data = Buffer.from(data.toString('utf8').replace(/(<script type="application\/json" id="config">)[^<]*/, (_, tag) => tag + settings));
        const e = {time: stat.mtimeMs, size: stat.size, data, etag: `"${createHash('sha1').update(data).digest('base64url')}"`, small: {}};
        known.set(file, e);
        return e;
    };

    /** @returns {Promise<Response | null>} */
    return async (req, ip) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('method not allowed', {status: 405, headers: {...secure, allow: 'GET, HEAD'}});
        let p;
        try { p = decodeURIComponent(new URL(req.url).pathname); } catch { p = '/%'; }
        const maker = EDITOR.test(p), page = maker || PAGES.test(p), file = path.join(root, maker ? 'editor.html' : page ? 'index.html' : INSIDE[p] || path.posix.normalize(p));
        // 点で始まるものと、root の外は見せない
        const ok = page || (file.startsWith(root + path.sep) && !/(^|\/)\./.test(p) && !p.includes('\0') && TYPES[path.extname(file)]);
        let e = ok ? await load(file) : null;
        if (!e) return new Response(req.method === 'HEAD' ? null : '見つかりませんでした', {status: 404, headers: {...secure, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store'}});
        // 札はページごとに違う。中身と ETag を作り直し、覚えておかない
        if (page) { const data = Buffer.from(withCard(e.data.toString('utf8'), await card(req, ip))); e = {data, etag: `"${createHash('sha1').update(data).digest('base64url')}"`, small: {}}; }
        const type = TYPES[path.extname(file)];
        // 毎回 ETag で確かめる。更新がすぐ届き、変わっていなければ中身は送らない
        const headers = {...(maker ? host : p.startsWith('/vendor/editor/') ? editor : secure), 'content-type': type, etag: e.etag, 'cache-control': 'no-cache', vary: 'accept-encoding'};
        if (req.headers.get('if-none-match') === e.etag) return new Response(null, {status: 304, headers});
        let data = e.data;
        const accept = req.headers.get('accept-encoding') || '';
        const how = !/text|json|javascript|wasm|svg/.test(type) || data.length < 1024 ? null : /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : null;
        if (how) {
            data = await (e.small[how] ||= how === 'br' ? brotli(data, {params: {[zlib.constants.BROTLI_PARAM_QUALITY]: 6}}) : gzip(data));
            headers['content-encoding'] = how;
        }
        return new Response(req.method === 'HEAD' ? null : data, {headers: {...headers, 'content-length': String(data.length)}});
    };
};
