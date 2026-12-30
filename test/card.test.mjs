// リンクの埋め込み (Open Graph)。Node のサーバーと Pages の Functions の両方
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {after, before, beforeEach, test} from 'node:test';
import {createApp} from '../server/app.js';
import {makeCard, withCard} from '../server/card.js';
import {readConfig, SCRATCH} from '../server/config.js';
import {securityHeaders} from '../server/headers.js';
import {boot} from './helper.mjs';

const SITE = 'https://tonewarp.example', read = p => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const metas = html => Object.fromEntries([...html.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]*)">/g)].map(m => [m[1], unesc(m[2])]));
const box = new Map();
globalThis.caches = {default: {
    match: async k => { const e = box.get(k); return e && new Response(e.text, {headers: e.headers}); },
    put: async (k, r) => { box.set(k, {text: await r.text(), headers: Object.fromEntries(r.headers)}); }, delete: async k => box.delete(k)
}};
let t, base, onRequest, env;
before(async () => {
    t = await boot(); base = `http://127.0.0.1:${t.server.address().port}`;
    ({onRequest} = await import('../functions/[[path]].js'));
    const fake = `http://localhost:${t.mock.address().port}`;
    env = {...Object.fromEntries(Object.keys(SCRATCH).map(k => [`SCRATCH_${k.toUpperCase()}`, fake])), ASSETS: {fetch: async r => { assert.equal(new URL(r.url).pathname, '/'); return new Response(read('public/index.html')); }}};
});
after(() => t.close());
beforeEach(() => { t.mock.state.calls.length = 0; t.mock.state.fail.length = 0; box.clear(); });
const pages = async (path, {method = 'GET', headers = {}, vars = env, site = SITE} = {}) => {
    const jobs = [], res = await onRequest({env: vars, waitUntil: p => jobs.push(p), next: async () => new Response('next'), request: new Request(site + path, {method, headers})});
    await Promise.all(jobs); return res;
};

test('埋め込み: 作品の題名、作者、説明、サムネイルが HTML に入る (Node と Pages)', async () => {
    for (const [html, origin] of [[await (await fetch(`${base}/projects/1001`)).text(), base], [await (await pages('/projects/1001')).text(), SITE]]) {
        const m = metas(html), p = (await t.call('GET', '/projects/1001')).data;
        assert.equal(m['og:title'], `${p.title} by ${p.author.name}`); assert.ok(m['og:description'].length > 3);
        assert.match(m['og:image'], /^https?:\/\/.+\/get_image\/project\/1001_480x360\.png$/);
        assert.deepEqual([m['og:image:width'], m['og:image:height'], m['twitter:card'], m['og:url']], ['480', '360', 'summary_large_image', `${origin}/projects/1001`]);
        assert.ok(html.includes(`<title>${p.title} - tonewarp</title>`)); assert.equal(html.match(/<title>/g).length, 1);
        assert.ok(html.includes('id="config"') && html.includes('/js/boot.js'));
    }
});
test('埋め込み: 人とスタジオは自分の絵。ほかのページは tonewarp の絵で、場所は届いた URL から', async () => {
    const u = metas(await (await pages('/users/yukidoke')).text()), s = metas(await (await pages('/studios/501')).text());
    assert.match(u['og:image'], /\/get_image\/user\/\d+_500x500\.png$/); assert.deepEqual([u['og:title'], u['twitter:card'], u['og:image:width']], ['yukidoke', 'summary', undefined]);
    assert.match(s['og:image'], /\/get_image\/gallery\/501_510x300\.png$/); assert.deepEqual([s['og:title'], s['twitter:card']], ['週末ゲームジャム', 'summary_large_image']);
    for (const path of ['/', '/explore', '/search?q=x', '/about']) {
        const m = metas(await (await pages(path, {site: 'https://other.example'})).text());
        assert.deepEqual([m['og:title'], m['og:image'], m['og:image:width'], m['og:image:height']], ['tonewarp', 'https://other.example/card.png', '1200', '630'], path);
    }
    const png = fs.readFileSync(new URL('../public/card.png', import.meta.url)); assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
    assert.equal((await fetch(`${base}/card.png`)).headers.get('content-type'), 'image/png');
});
test('埋め込み: 題名や説明に何が書いてあっても、HTML を壊さない', () => {
    const evil = `"><script>alert(1)</script><!--/card-->$&$\`' \u202eabc\n\u0000x`, html = read('public/index.html');
    const out = withCard(html, makeCard(SITE, '/projects/1', {title: evil, author: {name: 'a"b'}, instructions: evil.repeat(20), thumb: 'https://x/y.png'}));
    assert.ok(!out.includes('<script>alert')); assert.equal(out.match(/<script/g).length, html.match(/<script/g).length); assert.equal(out.match(/<!--\/card-->/g).length, 1);
    const m = metas(out); assert.ok(m['og:title'].includes(`"><script>alert(1)</script>`) && m['og:title'].includes('$&$`') && !/[\u202e\n\u0000]/.test(m['og:title']));
    assert.ok([...m['og:description']].length <= 200);
    assert.equal(out.replace(/<!--card-->[^]*<!--\/card-->/, ''), html.replace(/<!--card-->[^]*<!--\/card-->/, ''));
    // 情報が欠けていても、壊れた札を出さない
    for (const [p, d] of [['/projects/1', {title: '', author: null, thumb: 'https://x/y.png'}], ['/users/a', {name: 'a'}], ['/studios/1', {title: ''}]]) assert.ok(!/undefined|null/.test(makeCard(SITE, p, d)), p);
});
test('埋め込み: 作品が無い、Scratch が失敗する、返事が遅い。どれでもページは普通に出る', async () => {
    const plain = async (path, o) => { const r = await pages(path, o), html = await r.text(); assert.equal(r.status, 200, path); assert.equal(metas(html)['og:title'], 'tonewarp', path); assert.ok(html.includes('id="config"')); };
    await plain('/projects/999999999'); await plain('/projects/abc');
    t.mock.state.fail.push({path: '/projects/1021', status: 500, times: 9}); await plain('/projects/1021');
    const node = await fetch(`${base}/projects/999999999`); assert.equal(node.status, 200); assert.equal(metas(await node.text())['og:title'], 'tonewarp');
    // 遅いとき: 待つのをやめて返し、裏で最後まで読む
    const jobs = [], app = createApp(readConfig({}, {edge: true}), {patience: 20, later: p => jobs.push(p), fetch: () => new Promise(() => {})}), t0 = performance.now();
    assert.equal(metas(await app.card(new Request(`${SITE}/projects/5`), '9.9.9.9'))['og:title'], 'tonewarp'); assert.ok(performance.now() - t0 < 1000); assert.equal(jobs.length > 0, true);
    // index.html が読めないときは、Pages にまかせる
    assert.equal(await (await pages('/', {vars: {...env, ASSETS: {fetch: async () => { throw new Error('x'); }}}})).text(), 'next');
});
test('埋め込み: Pages の返事にも守りのヘッダーが付き、変わっていなければ 304', async () => {
    const r = await pages('/projects/1002'), want = securityHeaders({...readConfig(env, {edge: true}), secure: true});
    for (const [k, v] of Object.entries(want)) assert.equal(r.headers.get(k), v, k);
    assert.match(r.headers.get('cache-control'), /max-age=0/);
    const etag = r.headers.get('etag'), again = await pages('/projects/1002', {headers: {'if-none-match': etag}}); assert.equal(again.status, 304);
    const head = await pages('/projects/1002', {method: 'HEAD'}); assert.equal(await head.text(), ''); assert.equal(head.headers.get('etag'), etag);
    const n = t.mock.state.calls.filter(c => c.path === '/projects/1002').length; assert.equal(n, 1, '2度目からは覚えたものを使う');
});
test('置くファイル: _routes.json は画面のページと API だけ。札の部品は Node の部品を使わない', () => {
    const {include, exclude} = JSON.parse(read('public/_routes.json')), hit = p => include.some(r => (r.endsWith('*') ? p.startsWith(r.slice(0, -1)) : r === p));
    for (const p of ['/', '/explore', '/search', '/history', '/about', '/check', '/projects/1', '/users/a', '/studios/1', '/api/projects/1']) assert.ok(hit(p), p);
    for (const p of ['/style.css', '/js/main.js', '/sw.js', '/card.png', '/vendor/ttw/dist/ttw.wasm', '/privacy']) assert.ok(!hit(p), p);
    assert.deepEqual(exclude, []);
    for (const f of ['server/card.js', 'server/headers.js', 'functions/[[path]].js']) assert.ok(!/from 'node:|\bBuffer\b|\bprocess\./.test(read(f)), f);
});
test('SW: 作品のページを開いても、覚える画面にその作品の題名や札を残さない', async () => {
    const kept = new Map(), on = {}, jobs = [], html = await (await pages('/projects/1001')).text();
    const cache = {match: async () => undefined, put: async (k, r) => { kept.set(typeof k === 'string' ? k : k.url, await r.text()); }, keys: async () => [], addAll: async () => {}, delete: async () => true};
    vm.runInNewContext(read('public/sw.js'), {self: {addEventListener: (n, f) => { on[n] = f; }, skipWaiting () {}, clients: {claim () {}}}, caches: {open: async () => cache, keys: async () => [], delete: async () => true}, location: {origin: SITE}, URL, Response, Headers, JSON, Promise, Date, fetch: async () => new Response(html, {headers: {'content-type': 'text/html', etag: '"x"'}})});
    let out; on.fetch({request: {url: `${SITE}/projects/1001`, method: 'GET', mode: 'navigate'}, respondWith: p => { out = p; }, waitUntil: p => jobs.push(p)});
    assert.equal(await (await out).text(), html); await Promise.all(jobs);
    const [shell] = kept.values(); assert.ok(shell.includes('<title>tonewarp</title>') && !shell.includes('og:') && shell.includes('id="config"'));
});
