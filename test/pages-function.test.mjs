// Cloudflare Pages の入口。Cache API は代わりを使い、実行環境が2つある様子も試す
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {after, before, beforeEach, test} from 'node:test';
import {SCRATCH} from '../server/config.js';
import {createMock} from '../tools/mock-scratch.mjs';
import {headersFile} from '../tools/make-headers.mjs';

const SITE = 'https://tonewarp.pages.dev';
let mock, fake, a, b;
const box = new Map();
globalThis.caches = {default: {
    match: async k => { const e = box.get(k); return e && new Response(e.text, {headers: e.headers}); },
    put: async (k, r) => { box.set(k, {text: await r.text(), headers: Object.fromEntries(r.headers)}); },
    delete: async k => box.delete(k)
}};
before(async () => {
    mock = createMock(); await new Promise(r => mock.listen(0, '127.0.0.1', r)); fake = `http://localhost:${mock.address().port}`;
    // 同じファイルを2回読み込むと、記憶が別々の実行環境になる
    [a, b] = (await Promise.all(['a', 'b'].map(x => import(`../functions/api/[[path]].js?${x}`)))).map(m => m.onRequest);
});
after(() => { mock.closeAllConnections(); mock.close(); });
beforeEach(() => { mock.state.calls.length = 0; mock.state.fail.length = 0; });

const env = (more = {}) => ({...Object.fromEntries(Object.keys(SCRATCH).map(k => [`SCRATCH_${k.toUpperCase()}`, fake])), ...more});
const ask = async (run, method, path, {body, cookie, site = SITE, ip = '1.1.1.1', vars = env(), headers = {}} = {}) => {
    const jobs = [];
    const res = await run({env: vars, waitUntil: p => jobs.push(p), request: new Request(`${site}/api${path}`, {method, headers: {'cf-connecting-ip': ip, ...(method === 'GET' ? {} : {origin: site, 'x-tonewarp': '1'}), ...(body ? {'content-type': 'application/json'} : {}), ...(cookie ? {cookie} : {}), ...headers}, body: body && JSON.stringify(body)})});
    await Promise.all(jobs);
    return {status: res.status, data: await res.json(), set: res.headers.getSetCookie()};
};
const upstream = path => mock.state.calls.filter(c => c.path === path).length;

test('公開情報は、別の実行環境とも分け合う', async () => {
    const x = await ask(a, 'GET', '/search?q=pen'), y = await ask(b, 'GET', '/search?q=pen');
    assert.equal(x.status, 200); assert.deepEqual(x.data, y.data); assert.equal(upstream('/search/projects'), 1);
});
test('設定の変数が1つも無くても動く。前の版の SESSION_SECRET が残っていてもよい', async () => {
    for (const vars of [env(), env({SESSION_SECRET: 'short'})]) assert.equal((await ask(a, 'GET', '/projects/1007', {vars})).status, 200);
});
test('札・コメントは、分け合う場所に入れない。送る操作は受け付けない', async () => {
    for (const p of ['/projects/1008/token', '/projects/1008/comments', '/projects/1008']) assert.equal((await ask(a, 'GET', p)).status, 200, p);
    const all = JSON.stringify([...box]);
    for (const x of ['token-1008', '最後の面で']) assert.ok(!all.includes(x), x);
    assert.ok([...box.keys()].every(k => k.startsWith(`${SITE}/__cache/v2/`)) && all.includes('p%3A1008'));
    assert.equal((await ask(a, 'POST', '/session', {body: {sessionId: 'x'}})).status, 405);
});
test('コメント: 15秒より古いものは出さない', async () => {
    const {createApp, createMemory} = await import('../server/app.js'), {readConfig} = await import('../server/config.js');
    let now = Date.now();
    const memory = createMemory({now: () => now}), get = async () => (await (await createApp(readConfig(env(), {edge: true}), {memory, now: () => now}).handle(new Request(`${SITE}/api/projects/1009/comments`))).json()).items[0].html;
    const first = await get();
    mock.state.comments.get('project1009')[0].content = '新しいコメント';
    assert.equal(await get(), first); now += 16e3; assert.equal(await get(), '新しいコメント');
});
test('Scratch に混んでいると言われたら、別の実行環境も聞くのをやめる', async () => {
    mock.state.fail.push({path: '/users/', status: 429, times: 1, headers: {'retry-after': '1'}});
    assert.equal((await ask(a, 'GET', '/users/rokuro3d')).status, 503);
    const n = mock.state.calls.length, y = await ask(b, 'GET', '/users/yukidoke');
    assert.equal(y.data.error, 'busy'); assert.equal(mock.state.calls.length, n);
    await new Promise(r => setTimeout(r, 1100)); box.delete(`${SITE}/__cache/v2/cool%3Aapi`);
    assert.equal((await ask(b, 'GET', '/users/yukidoke')).status, 200);
});
test('接続の確認: 断られたら、どこがどう断ったかが分かる', async () => {
    const ok = await ask(a, 'GET', '/check', {ip: '2.2.2.2'});
    assert.ok(ok.data.project && ok.data.items.length === 2 && ok.data.items.every(x => x.ok));
    mock.state.fail.push({path: '/explore/projects', status: 403, times: 1});
    const no = await ask(a, 'GET', '/check', {ip: '2.2.2.2'});
    assert.deepEqual([no.status, no.data.project, no.data.items[0].ok, no.data.items[0].status], [200, null, false, 403]);
    assert.ok(mock.state.calls.every(c => c.method === 'GET'));
});
test('回数の制限は、Cloudflare が付ける IP ごと', async () => {
    let last;
    for (let i = 0; i < 6; i++) last = await ask(b, 'GET', '/check', {ip: '3.3.3.3'});
    assert.equal(last.status, 429); assert.equal((await ask(b, 'GET', '/check', {ip: '4.4.4.4'})).status, 200);
});
test('置くファイル: _headers と index.html が Node 版と同じ決まりになっている。Functions は Node の部品を使わない', () => {
    const read = p => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
    assert.equal(read('public/_headers'), headersFile(), 'npm run headers をやり直す');
    const c = JSON.parse(/id="config">([^<]*)/.exec(read('public/index.html'))[1]);
    assert.deepEqual(c, {projects: SCRATCH.projects, assets: SCRATCH.assets, images: SCRATCH.images, scratch: SCRATCH.site, demo: false});
    assert.ok(!fs.existsSync(new URL('../public/404.html', import.meta.url)), '404.html があると、作品のページなどを直接開けなくなる');
    for (const f of ['app', 'cache', 'config', 'edge', 'errors', 'limits', 'routes', 'upstream']) assert.ok(!/from 'node:|\bBuffer\b|\bprocess\./.test(read(`server/${f}.js`)), f);
});
