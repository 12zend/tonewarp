import assert from 'node:assert/strict';
import {after, before, beforeEach, test} from 'node:test';
import {Cache} from '../server/cache.js';
import {Gate, Limiter} from '../server/limits.js';
import {Sessions, validSessionId} from '../server/session.js';
import {tagsOf} from '../server/shape.js';
import {ACCOUNT} from '../tools/mock-scratch.mjs';
import {boot} from './helper.mjs';

let t;
before(async () => { t = await boot(); });
after(() => t.close());
beforeEach(() => { t.jar.cookie = ''; t.mock.state.calls.length = 0; t.mock.state.fail.length = 0; t.mock.state.token = ACCOUNT.token; for (const l of Object.values(limiters(t))) l.map.clear(); });
// 1つのテストで上限に当たらないようにする
const limiters = x => x.server.app.limits;
const login = () => t.call('POST', '/login', {username: ACCOUNT.username, password: ACCOUNT.password});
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
test('ログイン: Cookie は暗号化され、スクリプトから読めない', async () => {
    const r = await login();
    assert.equal(r.status, 200); assert.equal(r.data.user.name, ACCOUNT.username);
    assert.match(r.set[0], /HttpOnly/); assert.match(r.set[0], /SameSite=Strict/);
    const plain = Buffer.from(t.jar.cookie.split('=')[1], 'base64url').toString('latin1');
    for (const secret of [ACCOUNT.password, 'demoSessionValue', ACCOUNT.token]) assert.ok(!plain.includes(secret) && !JSON.stringify(r.data).includes(secret));
    assert.equal((await t.call('GET', '/me')).data.user.name, ACCOUNT.username);
    await t.call('POST', '/logout');
    assert.equal((await t.call('GET', '/me')).data.user, null);
    assert.equal(calls('POST', '/accounts/logout').length, 0, 'Scratch 側はログアウトさせない');
});
test('ログイン: 間違い / 使わない設定 / 続けて失敗', async () => {
    assert.equal((await t.call('POST', '/login', {username: 'demo_user', password: 'no'})).status, 401);
    const off = await boot({PASSWORD_LOGIN: ''});
    try { assert.equal((await off.call('POST', '/login', {username: ACCOUNT.username, password: ACCOUNT.password})).status, 404); assert.equal(off.mock.state.calls.length, 0); } finally { off.close(); }
    let last;
    for (let i = 0; i < 7; i++) last = await t.call('POST', '/login', {username: 'demo_user', password: 'no'});
    assert.equal(last.status, 429);
});
test('拡張機能から受け取ったログイン情報は、Scratch に確かめてから使う', async () => {
    assert.equal((await t.call('POST', '/session', {sessionId: ACCOUNT.session})).data.user.name, ACCOUNT.username);
    t.jar.cookie = '';
    assert.equal((await t.call('POST', '/session', {sessionId: '".someoneElse_0123456789:abc:defghijk"'})).status, 401);
    assert.equal((await t.call('POST', '/session', {sessionId: 'x"; evil=1\r\nfoo: bar'})).status, 400);
});
test('コメント: 本人として送られ、一覧に出る', async () => {
    await login();
    await t.call('GET', '/projects/1001/comments');
    const r = await t.call('POST', '/projects/1001/comments', {content: ' 楽しかった <b>です</b> ', parent: null});
    assert.equal(r.status, 200); assert.equal(r.data.comment.author.name, ACCOUNT.username);
    const [c] = calls('POST', '/proxy/comments/project/1001/');
    assert.deepEqual(JSON.parse(c.body), {content: '楽しかった <b>です</b>', parent_id: '', commentee_id: ''});
    assert.equal(c.headers['x-token'], ACCOUNT.token); assert.equal(c.headers['x-csrftoken'], 'a'); assert.match(c.headers.cookie, /scratchsessionsid="/); assert.match(c.headers.referer, /\/projects\/1001\/$/);
    assert.equal((await t.call('GET', '/projects/1001/comments')).data.items[0].id, r.data.comment.id);
});
test('コメント: 返信 / 断られた理由 / 長すぎ / 未ログイン', async () => {
    assert.equal((await t.call('POST', '/projects/1001/comments', {content: 'x'})).status, 401);
    await login();
    await t.call('POST', '/projects/1001/comments', {content: '返信です', parent: 60001, to: 9001});
    assert.deepEqual(JSON.parse(calls('POST', '/proxy/comments')[0].body), {content: '返信です', parent_id: 60001, commentee_id: 9001});
    const bad = await t.call('POST', '/projects/1001/comments', {content: 'だめな言葉'});
    assert.equal(bad.status, 422); assert.equal(bad.data.reason, 'isBad'); assert.match(bad.data.message, /言い回し/);
    const n = t.mock.state.calls.length;
    assert.equal((await t.call('POST', '/projects/1001/comments', {content: 'あ'.repeat(501)})).status, 422);
    assert.equal(t.mock.state.calls.length, n);
});
test('コメント: サーバーの不調では送り直さない (二重投稿を防ぐ)', async () => {
    await login();
    t.mock.state.fail.push({path: '/proxy/comments', status: 500, times: 5});
    assert.equal((await t.call('POST', '/projects/1001/comments', {content: 'x'})).status, 502);
    assert.equal(calls('POST', '/proxy/comments').length, 1);
});
test('合言葉が変わっていたら取り直す。Scratch でログアウト済みなら、つなぎ直しを頼む', async () => {
    await login();
    t.mock.state.token = 'demo:token-2';
    const r = await t.call('POST', '/projects/1003/love');
    assert.deepEqual([r.status, r.data.on, r.set.length], [200, true, 1]);
    assert.equal((await t.call('GET', '/projects/1003/mine')).data.love, true);
    assert.equal((await t.call('DELETE', '/projects/1003/love')).data.on, false);
    t.mock.state.token = 'demo:token-3';
    t.mock.state.fail.push({path: '/session/', status: 200, times: 1, body: {flags: {}}});
    const gone = await t.call('POST', '/projects/1003/love');
    assert.equal(gone.status, 401); assert.equal(gone.data.error, 'expired'); assert.match(gone.set[0], /Max-Age=0/);
});
test('フォロー', async () => {
    await login();
    assert.deepEqual((await t.call('GET', '/me/following')).data.names, ['pixelmugi', 'nori-lab']);
    assert.equal((await t.call('POST', '/users/yukidoke/follow')).data.on, true);
    assert.ok((await t.call('GET', '/me/following')).data.names.includes('yukidoke'));
    assert.equal((await t.call('POST', `/users/${ACCOUNT.username}/follow`)).status, 422);
    assert.ok((await t.call('GET', '/me/feed')).data.items.length > 0);
});
test('別のサイトからの操作は受け付けない', async () => {
    await login();
    const n = t.mock.state.calls.length;
    for (const h of [{origin: 'https://evil.example'}, {'x-tonewarp': ''}, {'sec-fetch-site': 'cross-site'}]) assert.equal((await t.call('POST', '/projects/1001/love', undefined, h)).status, 403);
    const res = await fetch(`${t.base}//evil.example/api/projects/1001/love`, {method: 'POST', headers: {cookie: t.jar.cookie, origin: 'http://evil.example', 'x-tonewarp': '1'}});
    assert.notEqual(res.status, 200);
    assert.equal(t.mock.state.calls.length, n);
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
test('Cache: 大きさの上限 / 取り直し中に忘れたら書き戻さない', async () => {
    const c = new Cache({max: 100});
    for (let i = 0; i < 20; i++) c.put(`k${i}`, 'x'.repeat(8));
    assert.ok(c.size <= 100 && c.map.has('k19') && !c.map.has('k0'));
    let done;
    const p = c.get('c:1', {fresh: 1e9, stale: 0}, () => new Promise(r => { done = r; }));
    await null;
    c.forget('c:'); done('old');
    assert.equal(await p, 'old'); assert.ok(!c.map.has('c:1'));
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
test('Sessions: 書き換え・別の鍵・期限切れは読めない', async () => {
    let now = 1e12;
    const a = new Sessions({secret: 'a'.repeat(32), now: () => now}), b = new Sessions({secret: 'b'.repeat(32), secure: true, now: () => now}), s = await a.seal({id: 'i', token: 't', name: 'n', uid: 1});
    assert.equal((await a.open(s)).name, 'n'); assert.equal(await b.open(s), null);
    assert.equal(await a.open((s[0] === 'A' ? 'B' : 'A') + s.slice(1)), null); assert.equal(await a.open(''), null);
    now += 15 * 864e5; assert.equal(await a.open(s), null);
    assert.match(await b.save({}), /^__Host-tonewarp=.*; Secure$/);
    assert.ok(validSessionId('".eJxVj8FOwzAQRP8l:1abcDE:abc_DEF-123"') && !validSessionId('a; b=c') && !validSessionId(null));
});
test('タグの取り出し', () => assert.deepEqual(tagsOf('#Game ＃ゲーム #3d #100 a#b', '#game #プラット-フォーマー'), ['game', 'ゲーム', '3d', 'b', 'プラット-フォーマー']));
