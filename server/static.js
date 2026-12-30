// 画面のファイルを配る
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import zlib from 'node:zlib';

const gzip = promisify(zlib.gzip), brotli = promisify(zlib.brotliCompress);
const TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8'
};
/** 画面側で場所を分ける URL。どれも index.html を返す */
const PAGES = /^\/(|explore|search|history|about|projects\/\d+|users\/[\w-]+|check|studios\/\d+)\/?$/;

export const securityHeaders = ({hosts, secure}) => {
    const scratch = [...new Set([hosts.images, hosts.site, hosts.assets, hosts.api])], cdn = hosts.images === 'https://cdn2.scratch.mit.edu' ? ['https://*.scratch.mit.edu'] : [];
    return {
        'content-security-policy': [
            "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'", "object-src 'none'",
            // 作品の絵 (SVG) の中には style 属性が普通に出てくる。ブラウザーによっては、画像として読む SVG にもページの決まりが及ぶ
            "style-src 'self' 'unsafe-inline'", "font-src 'self' data:",
            `img-src 'self' data: blob: ${[...scratch, ...cdn].join(' ')}`,
            `connect-src 'self' ${hosts.projects} ${hosts.assets}`,
            // ttw で動かせない作品は、Scratch の公式プレイヤーで見せる
            `frame-src 'self' ${hosts.site}`
        ].join('; '),
        'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'DENY', 'cross-origin-opener-policy': 'same-origin',
        'permissions-policy': 'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
        ...(secure ? {'strict-transport-security': 'max-age=31536000'} : {})
    };
};

export const createStatic = (root, config) => {
    /** 中身・ETag・圧縮したもの。ファイルが変わったら作り直す */
    const known = new Map();
    const secure = securityHeaders(config);
    const settings = JSON.stringify({projects: config.hosts.projects, assets: config.hosts.assets, images: config.hosts.images, scratch: config.hosts.site, demo: config.demo}).replace(/</g, '\\u003c');

    const load = async file => {
        const stat = await fs.stat(file).catch(() => null);
        if (!stat?.isFile()) return null;
        const hit = known.get(file);
        if (hit?.time === stat.mtimeMs && hit.size === stat.size) return hit;
        let data = await fs.readFile(file);
        if (path.basename(file) === 'index.html') data = Buffer.from(data.toString('utf8').replace(/(<script type="application\/json" id="config">)[^<]*/, (_, tag) => tag + settings));
        const e = {time: stat.mtimeMs, size: stat.size, data, etag: `"${createHash('sha1').update(data).digest('base64url')}"`, small: {}};
        known.set(file, e);
        return e;
    };

    /** @returns {Promise<Response | null>} */
    return async req => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('method not allowed', {status: 405, headers: {...secure, allow: 'GET, HEAD'}});
        let p;
        try { p = decodeURIComponent(new URL(req.url).pathname); } catch { p = '/%'; }
        const page = PAGES.test(p), file = path.join(root, page ? 'index.html' : p === '/privacy' ? 'privacy.html' : path.posix.normalize(p));
        // 点で始まるものと、root の外は見せない
        const ok = page || (file.startsWith(root + path.sep) && !/(^|\/)\./.test(p) && !p.includes('\0') && TYPES[path.extname(file)]);
        const e = ok ? await load(file) : null;
        if (!e) return new Response(req.method === 'HEAD' ? null : '見つかりませんでした', {status: 404, headers: {...secure, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store'}});
        const type = TYPES[path.extname(file)];
        // 毎回 ETag で確かめる。更新がすぐ届き、変わっていなければ中身は送らない
        const headers = {...secure, 'content-type': type, etag: e.etag, 'cache-control': 'no-cache', vary: 'accept-encoding'};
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
