// Service Worker: 2度目からを速くし、つながらないときも見たものを出す
//   画面と実行環境  つながればいつも最新 (ETag で確かめるだけなので軽い)。だめなら覚えているもの。
//                   古いものと新しいものが混ざると壊れるので、先に古いものを返すことはしない
//   公開の API     6時間以内なら覚えているものをすぐ使い、裏で新しくする
//   作品の素材     名前が中身のハッシュなので、1度取れば取り直さない
// アカウントに関わる応答 (Cache-Control が public でないもの) は、決して覚えない
const VERSION = 'v6', APP = `tonewarp-app-${VERSION}`, API = `tonewarp-api-${VERSION}`, ASSETS = 'tonewarp-assets';
const SHELL = ['/', '/style.css', '/icon.svg', '/js/boot.js'];
const LIMIT = {[API]: 200, [ASSETS]: 3000};
const OLD = 6 * 36e5;

self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => /^tonewarp-(app|api)-/.test(k) && k !== APP && k !== API).map(k => caches.delete(k)))).then(() => self.clients.claim())));

let puts = 0;
const put = async (name, key, res) => {
    const box = await caches.open(name);
    await box.put(key, res);
    // 毎回数えると重いので、ときどき古い方から捨てる
    if (LIMIT[name] && ++puts % 50 === 0) { const all = await box.keys(); await Promise.all(all.slice(0, Math.max(0, all.length - LIMIT[name])).map(k => box.delete(k))); }
};
const match = async (name, key) => (await caches.open(name)).match(key);
const offline = () => new Response(JSON.stringify({error: 'offline', message: 'インターネットにつながっていないようです。'}), {status: 503, headers: {'content-type': 'application/json'}});

/** どのページにも使い回せるように、そのページだけの札 (題名と埋め込み) を外してから覚える */
const shell = async res => {
    const headers = new Headers(res.headers);
    for (const h of ['content-encoding', 'content-length', 'etag']) headers.delete(h);
    return new Response((await res.text()).replace(/<!--card-->[^]*?<!--\/card-->/, '<title>tonewarp</title>'), {headers});
};
const newest = async (e, key) => {
    try {
        const res = await fetch(e.request);
        if (res.ok) { const copy = res.clone(); e.waitUntil(key === '/' || key === '/editor' ? shell(copy).then(r => put(APP, key, r)) : put(APP, key, copy)); }
        return res;
    } catch (x) { const hit = await match(APP, key); if (hit) return hit; throw x; }
};
/** 覚えているものをすぐ返し、裏で取り直す */
const quick = async e => {
    const hit = await match(API, e.request);
    const load = async () => { const res = await fetch(e.request); if (res.ok && /\bpublic\b/.test(res.headers.get('cache-control') || '')) await put(API, e.request, res.clone()); return res; };
    if (!hit) return load();
    const age = Date.now() - Date.parse(hit.headers.get('date') || 0);
    if (!(age < OLD)) return load().then(r => (r.status >= 500 ? hit : r), () => hit);
    e.waitUntil(load().catch(() => {}));
    return hit;
};
const forever = async (e, key) => {
    const hit = await match(ASSETS, key);
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.status === 200 && res.type !== 'opaque') e.waitUntil(put(ASSETS, key, res.clone()));
    return res;
};

self.addEventListener('fetch', e => {
    const {request} = e, url = new URL(request.url);
    // no-store は、共有していない作品を読むとき。覚えない
    if (request.method !== 'GET' || request.cache === 'no-store') return;
    const asset = /^\/internalapi\/asset\/([0-9a-f]{32}\.\w+)\/get\/$/.exec(url.pathname);
    if (asset) return e.respondWith(forever(e, `/__asset/${asset[1]}`));
    if (url.origin !== location.origin) return;
    // ほとんどのページは同じファイル。/privacy と、エディタと、その枠の中だけが違う
    if (request.mode === 'navigate') return e.respondWith(newest(e, url.pathname === '/privacy' || url.pathname.startsWith('/vendor/') ? url.pathname : /^\/projects\/(\d+\/)?editor\/?$/.test(url.pathname) ? '/editor' : '/'));
    // 公開のものだけ。コメントは新しさが大事なので、いつもサーバーに聞く
    if (/^\/api\/(search|explore|featured|projects\/\d+(\/remixes)?|users\/[\w-]+(\/(projects|favorites))?|studios\/\d+(\/projects)?)$/.test(url.pathname)) return e.respondWith(quick(e).catch(offline));
    if (url.pathname.startsWith('/api/')) return;
    if (/\.(js|css|svg|webmanifest|wasm|woff2)$/.test(url.pathname)) e.respondWith(newest(e, url.pathname));
});
