import assert from 'node:assert/strict';
import {after, before, beforeEach, test} from 'node:test';
import {Cache} from '../server/cache.js';
import {Gate, Limiter} from '../server/limits.js';
import {tagsOf, total} from '../public/js/shape.js';
import {boot} from './helper.mjs';

let t;
before(async () => { t = await boot(); });
after(() => t.close());
beforeEach(() => { t.jar.cookie = ''; t.mock.state.calls.length = 0; t.mock.state.fail.length = 0; for (const l of Object.values(limiters(t))) l.map.clear(); });
// 1つのテストで上限に当たらないようにする
const limiters = x => x.server.app.limits;
const calls = (method, start) => t.mock.state.calls.filter(c => c.method === method && c.path.startsWith(start));

test('検索: 整えた一覧が返り、次のページが分かる', async () => {
    const {status, data, headers} = await t.call('GET', '/search?q=platformer&mode=trending');
    assert.equal(status, 200);
    assert.equal(data.items.length, 24); assert.equal(data.next, 24);
    const [p] = data.items;
    assert.ok(p.id && p.title && p.author.name && p.thumb.endsWith('_480x360.png') && p.tags.includes('platformer'));
    assert.equal(p.project_token, undefined);
    assert.match(headers.get('cache-control'), /^public/);
    const c = calls('GET', '/search/projects')[0];
    assert.deepEqual([c.query.q, c.query.mode, c.query.limit], ['platformer', 'trending', '24']);
});
test('検索: 同じ検索は Scratch に聞き直さない。同時に来ても1回', async () => {
    await Promise.all(Array.from({length: 5}, () => t.call('GET', '/search?q=おにぎり')));
    await t.call('GET', '/search?q=おにぎり');
    assert.equal(calls('GET', '/search/projects').length, 1);
});
test('検索: 空なら聞かない / おかしなページ指定は断る', async () => {
    assert.deepEqual((await t.call('GET', '/search?q=%20')).data, {items: [], next: null});
    assert.equal((await t.call('GET', '/explore?offset=-1')).status, 400);
    assert.equal(t.mock.state.calls.length, 0);
});
test('人: フォロワーとフォロー中を40人ずつ返す。総数は、昔からのページから読めたときだけ', async () => {
    const a = await t.call('GET', '/users/Yukidoke/followers'), [p] = a.data.items;
    assert.deepEqual([a.data.items.length, a.data.next, Object.keys(p).sort()], [40, 40, ['avatar', 'id', 'name', 'team']]); assert.match(a.headers.get('cache-control'), /^public/);
    const z = await t.call('GET', '/users/yukidoke/followers?offset=1080'); assert.deepEqual([z.data.items.length, z.data.next], [15, null]);
    assert.deepEqual((await t.call('GET', '/users/nori-lab/following')).data, {items: [], next: null});
    assert.equal((await t.call('GET', '/users/nobody-here/followers')).status, 404); assert.equal((await t.call('GET', '/users/yukidoke/followers?offset=-1')).status, 400);
    assert.deepEqual((await t.call('GET', '/users/yukidoke/circle')).data, {followers: 1095, following: 4});
    t.mock.state.fail.push({path: '/users/pixelmugi/followers/', status: 404, times: 1});
    assert.deepEqual((await t.call('GET', '/users/pixelmugi/circle')).data, {followers: null, following: 4});
    assert.deepEqual([total('<h2>x »\n Followers (1,234,567)</h2>', 'Followers'), total('Followers', 'Followers'), total('Unfollowers (3)', 'Followers'), total(null, 'Followers')], [1234567, null, null, null]);
});
test('ETag が同じなら中身を送らない', async () => {
    const a = await t.call('GET', '/projects/1002');
    const b = await t.call('GET', '/projects/1002', undefined, {'if-none-match': a.headers.get('etag')});
    assert.equal(b.status, 304);
});
test('作品: 札 (project_token) は専用の口だけから、覚えさせずに返す', async () => {
    const p = await t.call('GET', '/projects/1001');
    assert.ok(!JSON.stringify(p.data).includes('token-1001'));
    const k = await t.call('GET', '/projects/1001/token');
    assert.equal(k.data.token, 'token-1001'); assert.equal(k.headers.get('cache-control'), 'no-store');
});
test('無い作品は 404 と日本語の説明', async () => {
    const {status, data} = await t.call('GET', '/projects/999999');
    assert.equal(status, 404); assert.match(data.message, /見つかりません/);
});
test('Scratch が 500 なら読み直し、429 なら待つ時間を伝えて、しばらく聞かない', async () => {
    t.mock.state.fail.push({path: '/projects/1010', status: 500, times: 2});
    assert.equal((await t.call('GET', '/projects/1010')).status, 200);
    t.mock.state.fail.push({path: '/projects/1011', status: 429, times: 1, headers: {'retry-after': '1'}});
    const a = await t.call('GET', '/projects/1011');
    assert.equal(a.status, 503); assert.equal(a.data.error, 'busy'); assert.equal(a.headers.get('retry-after'), '1');
    const n = t.mock.state.calls.length;
    assert.equal((await t.call('GET', '/projects/1012')).status, 503);
    assert.equal(t.mock.state.calls.length, n, '待っている間は聞かない');
    // 覚えているものは出せる
    assert.equal((await t.call('GET', '/projects/1010')).status, 200);
    for (const k of Object.keys(t.server.app.ctx.up.until)) delete t.server.app.ctx.up.until[k];
});
test('アカウントの口は無い。送る操作は受け付けず、Scratch にも届かない', async () => {
    for (const p of ['/session', '/login', '/logout', '/projects/1001/comments', '/projects/1001/love', '/users/yukidoke/follow']) for (const m of ['POST', 'PUT', 'DELETE']) assert.equal((await t.call(m, p, {sessionId: 'x'})).status, 405, p);
    for (const p of ['/me', '/me/feed', '/me/following', '/projects/1001/mine', '/session']) assert.equal((await t.call('GET', p)).status, 404, p);
    assert.equal(t.mock.state.calls.length, 0);
    await t.call('GET', '/projects/1001/comments');
    assert.ok(t.mock.state.calls.every(c => c.method === 'GET' && !c.headers.cookie && !c.headers['x-token']));
});
test('前の版が残したログインの Cookie は、使わずに消す', async () => {
    const r = await t.call('GET', '/projects/1001', undefined, {cookie: 'a=1; __Host-tonewarp=secret; tonewarp=secret2'});
    assert.equal(r.status, 200); assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.deepEqual(r.set.map(c => c.split(';')[0]), ['tonewarp=', '__Host-tonewarp=']); assert.ok(r.set.every(c => /Max-Age=0/.test(c)) && /; Secure$/.test(r.set[1]));
    assert.equal((await t.call('GET', '/projects/1001', undefined, {cookie: 'nottonewarp=1'})).set.length, 0);
});
test('プロフィールのコメント: HTML のまま渡し、続きのページが分かる。終わりを過ぎても失敗にしない', async () => {
    const a = await t.call('GET', '/users/yukidoke/comments'); assert.equal(a.data.next, 2); assert.ok(a.data.html.includes('data-comment-id="80001"'));
    const c = calls('GET', '/site-api/comments/user/')[0]; assert.deepEqual([c.path, c.query.page, c.headers.cookie], ['/site-api/comments/user/yukidoke/', '1', undefined]);
    assert.equal((await t.call('GET', '/users/yukidoke/comments?page=2')).data.next, null);
    assert.deepEqual((await t.call('GET', '/users/yukidoke/comments?page=9')).data, {html: '', next: null});
    for (const p of ['0', '68', '1.5', 'x']) assert.equal((await t.call('GET', `/users/yukidoke/comments?page=${p}`)).status, 400, p);
    assert.equal(calls('GET', '/site-api/').length, 3);
});
test('作品: after より前に読んだものは使わない。読み直せないときは、残っているもので持ちこたえる', async () => {
    await t.call('GET', '/projects/1020'); const n = () => calls('GET', '/projects/1020').length, later = Date.now() + 1; assert.equal(n(), 1);
    await new Promise(r => setTimeout(r, 5));
    await t.call('GET', `/projects/1020?after=${later}`); assert.equal(n(), 2); await t.call('GET', `/projects/1020?after=${later}`); assert.equal(n(), 2, '1度読み直せば足りる');
    await new Promise(r => setTimeout(r, 5));
    t.mock.state.fail.push({path: '/projects/1020', status: 500, times: 3}); assert.equal((await t.call('GET', `/projects/1020?after=${Date.now()}`)).status, 200);
    for (const x of ['x', '-5', '1e99']) assert.equal((await t.call('GET', `/projects/1021?after=${x}`)).status, 200);
});
test('中継できるのは決めた口だけ', async () => {
    for (const p of ['/users/a%2Fb', '/users/..', '/projects/1e3', '/projects/1/../../x', '/proxy/anything', '/users/x/messages']) assert.ok([404, 405].includes((await t.call('GET', p)).status), p);
    assert.equal(t.mock.state.calls.length, 0);
    await assert.rejects(t.server.app.ctx.up.call('api', '//evil.example/'), /許していない宛先/);
});
test('画面のファイル: ページ・守りのヘッダー・見せないもの', async () => {
    const r = await fetch(`${t.base}/projects/1001`);
    assert.equal(r.status, 200);
    const html = await r.text(), csp = r.headers.get('content-security-policy');
    assert.ok(html.includes(t.fake) && !html.includes('https://projects.scratch.mit.edu'), '設定を書き換えて配る');
    assert.match(csp, /script-src 'self' 'wasm-unsafe-eval'/); assert.match(csp, /frame-ancestors 'none'/);
    for (const p of ['/../package.json', '/%2e%2e/package.json', '/..%2fserver/main.js', '/.env', '/nothing.js', '/%00', '/%']) assert.equal((await fetch(t.base + p)).status, 404, p);
    const js = await fetch(`${t.base}/js/main.js`, {headers: {'accept-encoding': 'gzip'}});
    assert.match(js.headers.get('content-type'), /javascript/); assert.equal(js.headers.get('content-encoding'), 'gzip');
    assert.equal((await fetch(`${t.base}/js/main.js`, {headers: {'if-none-match': js.headers.get('etag')}})).status, 304);
});

test('Cache: 新しい → 古いものを返しつつ取り直す → 待つ / 失敗したら古いもの / 404 は隠さない', async () => {
    let now = 0, n = 0;
    const c = new Cache({now: () => now}), ttl = {fresh: 10, stale: 100}, get = f => c.get('k', ttl, f || (async () => ++n));
    assert.equal(await get(), 1); now = 5; assert.equal(await get(), 1);
    now = 20; assert.equal(await get(), 1); await new Promise(r => setTimeout(r)); assert.equal(await get(), 2);
    now = 500; assert.equal(await get(async () => { throw new Error('down'); }), 2);
    await assert.rejects(get(async () => { throw Object.assign(new Error('x'), {status: 404}); }));
    assert.equal(await get(), 3);
});
test('Cache: 大きさの上限', () => {
    const c = new Cache({max: 100});
    for (let i = 0; i < 20; i++) c.put(`k${i}`, 'x'.repeat(8));
    assert.ok(c.size <= 100 && c.map.has('k19') && !c.map.has('k0'));
});
test('Limiter と Gate', async () => {
    let now = 0;
    const l = new Limiter({burst: 2, every: 100, now: () => now});
    assert.deepEqual([l.take('a'), l.take('a'), l.take('a'), l.take('b')], [0, 0, 100, 0]);
    now = 100; assert.equal(l.take('a'), 0);
    const g = new Gate(2);
    let busy = 0, most = 0;
    await Promise.all(Array.from({length: 9}, () => g.run(async () => { most = Math.max(most, ++busy); await new Promise(r => setTimeout(r, 1)); busy--; })));
    assert.deepEqual([most, g.busy], [2, 0]);
});
test('タグの取り出し', () => assert.deepEqual(tagsOf('#Game ＃ゲーム #3d #100 a#b', '#game #プラット-フォーマー'), ['game', 'ゲーム', '3d', 'b', 'プラット-フォーマー']));
