// 拡張機能 → Scratch の流れ。chrome の API は代わりを使う (chrome.mjs)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {after, before, beforeEach, test} from 'node:test';
import zlib from 'node:zlib';
import {build, FILES} from '../tools/build-extension.mjs';
import {ACCOUNT, HIDDEN, OWN} from '../tools/mock-scratch.mjs';
import {pack} from '../tools/package-extension.mjs';
import {ACCESS, install, settle} from './chrome.mjs';
import {boot} from './helper.mjs';

let site, dir;
before(async () => { site = await boot(); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tonewarp-ext-')); build(site.base, dir); });
after(() => { site.close(); fs.rmSync(dir, {recursive: true}); });
beforeEach(() => { site.mock.state.calls.length = 0; site.mock.state.fail.length = 0; });
const signedIn = () => ({scratchsessionsid: ACCOUNT.session, scratchcsrftoken: 'csrfValue1'});
const load = (o = {}) => install(dir, site.fake, {site: site.base, cookies: signedIn(), ...o});
const as = ACCOUNT.username, writes = () => site.mock.state.calls.filter(c => c.method !== 'GET');
const code = async p => (await p).error?.code;

test('ログイン: 名前と番号だけがページに返り、ログイン情報は拡張機能の外に出ない', async () => {
    const x = load();
    assert.equal(x.page.documentElement.dataset.tonewarpConnect, '4');
    assert.deepEqual((await x.call('me')).data, {id: ACCOUNT.id, name: as});
    await x.call('comment', {as, kind: 'project', id: 1001, content: 'こんにちは'});
    await x.call('feed'); await x.call('mine', {project: 1001});
    const out = JSON.stringify(x.inbox);
    for (const secret of ['demoSession', ACCOUNT.token, 'csrfValue1']) assert.ok(!out.includes(secret), secret);
    assert.ok(x.inbox.every(m => m.to === site.base));
    assert.ok(!x.readCookies.includes('scratchsessionsid'), 'ログインの Cookie は読まない。ブラウザーが付ける');
    assert.ok(x.sent.every(r => ACCESS.includes(`${new URL(r.url).origin}/*`)));
});
test('コメント: 公式の画面と同じ形で Scratch に直接送る。返信先も付く', async () => {
    const x = load();
    const {data} = await x.call('comment', {as, kind: 'project', id: 1001, content: ' 楽しかった <b>です</b> ', parent: null, to: null});
    assert.equal(data.author.username, as); assert.equal(data.content, '楽しかった &lt;b&gt;です&lt;/b&gt;');
    const [c] = writes();
    assert.deepEqual([c.method, c.path, JSON.parse(c.body)], ['POST', '/proxy/comments/project/1001', {content: '楽しかった <b>です</b>', parent_id: '', commentee_id: ''}]);
    assert.deepEqual([c.headers['x-token'], c.headers['x-csrftoken'], c.headers.referer, c.headers.origin], [ACCOUNT.token, 'csrfValue1', 'https://scratch.mit.edu/', 'chrome-extension://ext']);
    await x.call('comment', {as, kind: 'studio', id: 501, content: '返信です', parent: 60001, to: 9001});
    assert.deepEqual([writes()[1].path, JSON.parse(writes()[1].body)], ['/proxy/comments/studio/501', {content: '返信です', parent_id: 60001, commentee_id: 9001}]);
});
test('コメント: 断られた理由 / 空 / 長すぎ', async () => {
    const x = load(), say = content => x.call('comment', {as, kind: 'project', id: 1001, content});
    assert.deepEqual((await say('だめな言葉')).error, {code: 'rejected', reason: 'isBad'});
    const n = writes().length;
    assert.equal((await say('  ')).error.reason, 'isEmpty'); assert.equal((await say('あ'.repeat(501))).error.reason, 'isTooLong');
    assert.equal(writes().length, n);
});
test('私の作品: 公式の画面と同じ口から読む。共有していないものも入り、終わりのページは空になる', async () => {
    const x = load(), list = (more = {}) => x.call('stuff', {as, shelf: 'all', sort: 'recent', page: 1, ...more});
    const {data} = await list();
    assert.deepEqual(data.items.map(i => [i.id, i.shared]), [[HIDDEN, false], [OWN, true]]); assert.equal(data.next, 2);
    assert.deepEqual((await list({page: 2})).data, {items: [], next: null});
    assert.deepEqual((await list({shelf: 'unshared', sort: 'views'})).data.items.map(i => i.id), [HIDDEN]);
    const last = site.mock.state.calls.at(-1); assert.equal(last.path, '/site-api/projects/notshared/'); assert.deepEqual(last.query, {page: '1', ascsort: '', descsort: 'view_count'});
    assert.deepEqual((await list({shelf: 'studios'})).data.items.map(i => [i.id, i.title, i.projects]), [[501, '週末ゲームジャム', 24]]);
    // 1ページ目が無いのは、空ではなく失敗
    site.mock.state.fail.push({path: '/site-api/projects/all/', status: 404, times: 1}); assert.equal(await code(list()), 'upstream');
    const n = site.mock.state.calls.length;
    for (const bad of [{shelf: '../x'}, {shelf: 'constructor'}, {sort: 'x&y'}, {page: 0}, {page: '1'}, {page: 1001}]) assert.equal(await code(list(bad)), 'input', JSON.stringify(bad));
    assert.equal(site.mock.state.calls.length, n); assert.equal(await code(list({as: 'someone_else'})), 'changed');
    assert.equal(writes().length, 0);
    assert.equal(await code(load({agreed: false}).call('stuff', {as, shelf: 'all', sort: 'recent', page: 1})), 'consent');
});
test('自分の作品: 共有していないものも、本人にだけ札を渡す。ログインの合言葉は渡さない', async () => {
    const x = load(), own = (project, more = {}) => x.call('own', {as, project, ...more});
    const {data} = await own(HIDDEN);
    assert.deepEqual([data.token, data.shared, data.project.title, data.project.author.username], [`token-${HIDDEN}`, false, 'ひみつの下書き #ないしょ', as]);
    assert.equal((await own(OWN)).data.shared, true);
    assert.equal(await code(own(1001)), 'notowner'); assert.equal(await code(own(99999)), 'gone'); assert.equal(await code(own('1')), 'input'); assert.equal(await code(own(HIDDEN, {as: 'x'})), 'changed');
    const out = JSON.stringify(x.inbox); for (const s of ['demoSession', ACCOUNT.token, 'csrfValue1', 'token-1001']) assert.ok(!out.includes(s), s);
    assert.ok(x.sent.every(r => ACCESS.includes(`${new URL(r.url).origin}/*`)));
});
test('プロフィールのコメント: 昔からの口に、同じ印を付けて送る。返事の HTML から番号と本文だけを返す', async () => {
    const x = load(), say = (content, more = {}) => x.call('profileComment', {as, name: 'yukidoke', content, ...more});
    const {data} = await say(' はじめまして <b>です</b> ');
    assert.deepEqual([data.author, data.content.trim(), data.parent_id], [{id: ACCOUNT.id, username: as}, 'はじめまして &lt;b&gt;です&lt;/b&gt;', null]);
    const [c] = writes();
    assert.deepEqual([c.method, c.path, JSON.parse(c.body)], ['POST', '/site-api/comments/user/yukidoke/add/', {content: 'はじめまして <b>です</b>', parent_id: '', commentee_id: ''}]);
    assert.deepEqual([c.headers['x-csrftoken'], c.headers.referer, c.headers['x-requested-with'], c.headers['x-token']], ['csrfValue1', 'https://scratch.mit.edu/', 'XMLHttpRequest', undefined]);
    await say('返信です', {parent: 80001, to: 9001}); assert.deepEqual(JSON.parse(writes()[1].body), {content: '返信です', parent_id: 80001, commentee_id: 9001});
    assert.deepEqual((await say('だめな言葉')).error, {code: 'rejected', reason: 'isBad'});
    assert.deepEqual((await say('x', {name: 'rokuro3d'})).error, {code: 'rejected', reason: 'isDisallowed'});
    const n = writes().length;
    assert.equal((await say(' ')).error.reason, 'isEmpty'); assert.equal((await say('あ'.repeat(501))).error.reason, 'isTooLong');
    for (const name of ['a/b', '../x', '', 5, 'x'.repeat(31)]) assert.equal(await code(say('x', {name})), 'input');
    assert.equal(await code(say('x', {as: 'someone_else'})), 'changed'); x.active = false; assert.equal(await code(say('x')), 'gesture');
    assert.equal(writes().length, n);
});
test('プロフィールのコメント: 断り方がいろいろでも読み取り、読めない返事なら、届いたか分からないと伝える', async () => {
    const x = load(), say = async () => (await x.call('profileComment', {as, name: 'yukidoke', content: 'x'})).error;
    for (const [status, body, want] of [[200, {error: 'isFlood'}, {code: 'rejected', reason: 'isFlood'}], [200, {status: {mute_status: {muteExpiresAt: 1}}}, {code: 'rejected', reason: 'isMuted'}], [200, {error: '<img>'}, {code: 'rejected', reason: 'error'}], [404, {}, {code: 'rejected', reason: 'isDisallowed'}], [200, {ok: 1}, {code: 'unsure'}], [403, {}, {code: 'denied'}], [500, {}, {code: 'upstream'}]]) {
        site.mock.state.fail.push({path: '/site-api/comments/user/yukidoke/add/', status, body, times: 1}); assert.deepEqual(await say(), want);
    }
    // 作品へのコメントと合わせて数える
    x.short.sent = [...Array.from({length: 10}, () => ({action: 'comment', at: Date.now() - 12e4})), ...Array.from({length: 10}, () => ({action: 'comment', at: Date.now() - 13e4}))];
    assert.equal((await say()).code, 'limit');
});
test('作品の文: 自分の作品だけ、直した欄だけを送り、Scratch が返した文を返す', async () => {
    const x = load(), own = site.mock.state.own, a = {as, project: OWN, field: 'instructions'};
    const now = (await x.call('text', {project: OWN})).data; assert.deepEqual(now, {instructions: own.instructions, description: own.description});
    const {data} = await x.call('describe', {...a, text: '新しい使い方\n2行目', before: now.instructions});
    assert.equal(data.text, '新しい使い方\n2行目'); assert.ok(Math.abs(data.at - Date.now()) < 5000);
    const [c] = writes(); assert.deepEqual([c.method, c.path, JSON.parse(c.body), c.headers['x-token']], ['PUT', `/projects/${OWN}`, {instructions: '新しい使い方\n2行目'}, ACCOUNT.token]);
    assert.equal(own.description, now.description);
    assert.equal((await x.call('describe', {as, project: OWN, field: 'description', text: '', before: now.description})).data.text, '', '空にもできる');
});
test('作品の文: 人の作品・変わっていた文・長すぎ・知らない欄は、送らない', async () => {
    const x = load(), own = site.mock.state.own; own.instructions = 'もとの文';
    const say = (more, text = '直した文') => x.call('describe', {as, project: OWN, field: 'instructions', text, before: 'もとの文', ...more});
    assert.equal(await code(x.call('text', {project: 1001})), 'notowner'); assert.equal(await code(say({project: 1001})), 'notowner');
    own.instructions = 'ほかの所で直した文'; assert.deepEqual((await say()).error, {code: 'conflict', now: 'ほかの所で直した文'}); own.instructions = 'もとの文';
    assert.equal(await code(say({}, 'あ'.repeat(5001))), 'toolong');
    for (const more of [{field: 'title'}, {field: 'visibility'}, {field: '__proto__'}, {text: 5}, {before: undefined}, {project: '1201'}]) assert.equal(await code(say(more)), 'input', JSON.stringify(more));
    assert.equal(await code(say({as: 'someone_else'})), 'changed'); x.active = false; assert.equal(await code(say()), 'gesture'); x.active = true;
    assert.equal(writes().length, 0);
    assert.equal(await code(say({}, 'だめな言葉')), 'unfit');
    site.mock.state.fail.push({path: `/projects/${OWN}`, status: 200, body: {id: 5}, times: 1}); assert.equal(await code(say()), 'upstream');
    assert.equal(own.instructions, 'もとの文');
});
test('好き・お気に入り・フォロー・フォロー中の新作', async () => {
    const x = load();
    assert.equal((await x.call('love', {as, project: 1003, on: true})).data.on, true);
    assert.equal((await x.call('favorite', {as, project: 1003, on: true})).data.on, true);
    assert.deepEqual((await x.call('mine', {project: 1003})).data, {love: true, fave: true});
    assert.equal((await x.call('love', {as, project: 1003, on: false})).data.on, false);
    assert.deepEqual((await x.call('mine', {project: 1003})).data, {love: false, fave: true});
    assert.deepEqual((await x.call('following')).data, ['pixelmugi', 'nori-lab']);
    assert.equal((await x.call('follow', {as, name: 'yukidoke', on: true})).data.on, true);
    assert.ok((await x.call('following')).data.includes('yukidoke'));
    assert.equal((await x.call('follow', {as, name: 'yukidoke', on: false})).data.on, false);
    assert.equal(await code(x.call('follow', {as, name: as, on: true})), 'self');
    assert.ok((await x.call('feed')).data.length > 0);
});
test('合札 (scratchcsrftoken) が無ければ、作ってもらってから送る', async () => {
    const x = load({cookies: {scratchsessionsid: ACCOUNT.session}});
    assert.equal((await x.call('love', {as, project: 1004, on: true})).data.on, true);
    assert.equal(writes()[0].headers['x-csrftoken'], 'freshCsrf1');
});
test('利用者が押していなければ送らない。読むだけなら動く', async () => {
    const x = load(); x.active = false;
    assert.equal(await code(x.call('comment', {as, kind: 'project', id: 1001, content: 'x'})), 'gesture');
    assert.equal(await code(x.call('love', {as, project: 1001, on: true})), 'gesture');
    assert.equal(writes().length, 0); assert.ok((await x.call('me')).data);
});
test('決めた操作と値だけ。URL や知らない名前は通らない', async () => {
    const x = load();
    for (const [action, args] of [['fetch', {url: 'https://scratch.mit.edu/'}], ['toString', {}], ['constructor', {}], ['mine', {project: '1001/../x'}], ['mine', {project: 1.5}], ['love', {as, project: -1, on: true}], ['love', {as, project: 1, on: 'yes'}],
        ['follow', {as, name: 'a/b', on: true}], ['comment', {as, kind: 'user', id: 1, content: 'x'}], ['comment', {as, kind: 'project', id: 1, content: {}}], ['comment', {as, kind: 'project', id: 1, content: 'x', parent: '1'}], ['mine', null]]) assert.equal(await code(x.call(action, args)), 'input', `${action} ${JSON.stringify(args)}`);
    assert.equal(site.mock.state.calls.length, 0);
});
test('画面と違うアカウントに変わっていたら、送らない', async () => {
    const x = load();
    assert.equal(await code(x.call('love', {as: 'someone_else', project: 1001, on: true})), 'changed');
    assert.equal(await code(x.call('love', {project: 1001, on: true})), 'changed');
    assert.equal(writes().length, 0);
});
test('送りすぎは止める', async () => {
    const x = load(), codes = [];
    for (let i = 0; i < 22; i++) codes.push(await code(x.call('love', {as, project: 1001 + i, on: true})));
    assert.deepEqual([codes.filter(c => !c).length, codes[20], writes().length], [20, 'limit', 20]);
    x.short.sent = Array.from({length: 20}, () => ({action: 'comment', at: Date.now() - 12e4}));
    assert.equal(await code(x.call('comment', {as, kind: 'project', id: 1001, content: 'x'})), 'limit');
    assert.equal(await code(x.call('love', {as, project: 1001, on: true})), undefined);
});
test('Scratch の不調: 送り直さない。届いたか分からないときは、そう伝える', async () => {
    const x = load(), say = () => x.call('comment', {as, kind: 'project', id: 1001, content: 'x'});
    for (const [status, want] of [[500, 'upstream'], [429, 'busy'], [403, 'denied']]) {
        site.mock.state.fail.push({path: '/proxy/comments', status, times: 1}); const n = writes().length;
        assert.equal(await code(say()), want); assert.equal(writes().length, n + 1);
    }
    x.offline = true; assert.equal(await code(x.call('me')), 'offline');
});
test('Scratch にログインしていない', async () => {
    assert.equal(await code(load({cookies: {}}).call('me')), 'signedout');
    assert.equal(await code(load({cookies: {scratchsessionsid: '".expired:abc:def"'}}).call('me')), 'signedout');
});
test('同意するまでは Scratch に何も聞かない。同意すると、待っていたページがそのままログインする', async () => {
    const x = load({agreed: false});
    assert.equal((await x.call('me')).waiting, true);
    assert.deepEqual([x.sent.length, x.readCookies.length, x.opened[0]], [0, 0, 'chrome-extension://ext/panel.html?tab=7']);
    const p = await x.panel('?tab=7');
    assert.deepEqual([p.$('ask').hidden, p.$('on').hidden], [false, true]);
    for (const s of [new URL(site.base).host, 'scratchcsrftoken', 'api.scratch.mit.edu', '使い道', '売りません', 'サーバーに渡すことはありません']) assert.ok(p.text().includes(s), s);
    assert.equal(x.sent.length, 0);
    await p.press('agree');
    await x.until(() => x.inbox.length > 1);
    assert.equal(x.inbox[1].d.data.name, as); assert.equal(x.inbox[1].d.id, x.inbox[0].d.id); assert.equal(x.closed, 1);
});
test('断る・許可しない・答えずに閉じる: 何も読まない', async () => {
    for (const [allow, act] of [[true, p => p.press('decline')], [true, p => p.leave()], [false, async p => { await p.press('agree'); assert.ok(p.$('status').textContent.includes('何も読み取っていません')); p.leave(); }]]) {
        const x = load({agreed: false, allow});
        await x.call('me'); await act(await x.panel('?tab=7')); await settle();
        assert.equal(x.inbox.at(-1).d.error.code, 'declined'); assert.deepEqual([x.sent.length, x.stored.agreed], [0, undefined]);
    }
});
test('自動の接続や、押していないとき、ログイン以外では確認画面を開かない', async () => {
    const x = load({agreed: false});
    assert.equal(await code(x.call('me', {}, {quiet: true})), 'consent');
    assert.equal(await code(x.call('love', {as, project: 1, on: true})), 'consent'); assert.equal(await code(x.call('feed')), 'consent');
    x.active = false; assert.equal(await code(x.call('me')), 'consent');
    assert.deepEqual([x.opened.length, x.sent.length], [0, 0]);
});
test('前の版 (ログインをサーバーに渡す内容) への同意や、別のサイトへの同意は使わない', async () => {
    for (const agreed of [`1 ${site.base}`, `2 ${site.base}`, '3 https://old.example']) {
        const x = load({stored: {agreed}, granted: true});
        assert.equal((await x.call('me')).waiting, true); assert.equal(x.sent.length, 0);
    }
    // ブラウザーの設定で許可だけを外したとき
    const y = load({granted: false}); assert.equal((await y.call('me')).waiting, true); assert.equal(y.sent.length, 0);
});
test('接続をやめると、同意と許可が消え、ページに知らせ、もう送れない', async () => {
    const x = load();
    assert.ok((await x.call('me')).data);
    x.icon(); assert.equal(x.opened[0], 'chrome-extension://ext/panel.html');
    const p = await x.panel(); assert.equal(p.$('on').hidden, false);
    await p.press('stop');
    assert.equal(x.inbox.at(-1).d.ended, true); assert.deepEqual([x.granted, {...x.stored}, p.$('ask').hidden], [false, {}, false]);
    const n = x.sent.length; assert.equal(await code(x.call('love', {as, project: 1001, on: true})), 'consent'); assert.equal(x.sent.length, n);
});
test('決めたサイト以外からの頼みは受けない', async () => {
    const other = load({at: 'http://localhost:1'});
    assert.equal(await other.call('me'), undefined); assert.deepEqual([other.inbox.length, other.sent.length, other.page.documentElement.dataset.tonewarpConnect], [0, 0, undefined]);
    const x = load();
    for (const s of [{id: 'other'}, {url: 'https://evil.example/'}, {frameId: 3}, {tab: undefined}]) assert.equal(x.background({type: 'call', action: 'me'}, {...x.sender, ...s}, () => assert.fail()), false);
    assert.equal(x.background({type: 'read'}, x.sender, () => assert.fail()), false);
    assert.equal(await x.call('me', {}, {event: {origin: 'https://evil.example'}}), undefined); assert.equal(x.sent.length, 0);
});
test('組み立て: 権限は最小限。http の公開サイトは断る', () => {
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json')));
    assert.deepEqual([m.permissions, m.host_permissions, m.optional_host_permissions, m.incognito], [['cookies', 'declarativeNetRequestWithHostAccess', 'storage'], undefined, ACCESS, 'not_allowed']);
    assert.deepEqual(m.content_scripts[0].matches, ['http://localhost/*']);
    assert.throws(() => build('http://example.com', path.join(dir, 'no')));
});
test('ストアの条件: 文言の長さ・アイコンの大きさ・同意した内容の一致', () => {
    const read = f => fs.readFileSync(path.join(dir, f));
    const [ja, en] = ['ja', 'en'].map(l => JSON.parse(read(`_locales/${l}/messages.json`)));
    assert.deepEqual(Object.keys(ja), Object.keys(en));
    // 実際に出すときの、長いほうの名前で数える
    for (const m of [ja, en]) { assert.ok(m.name.message.length <= 75); assert.ok(m.description.message.replace(new URL(site.base).host, 'tonewarp.kobajin.com').length <= 132); }
    for (const [, k] of read('panel.html').toString().matchAll(/data-t="(\w+)"/g)) assert.ok(ja[k], k);
    for (const n of [16, 32, 48, 128]) assert.deepEqual([read(`icons/${n}.png`).readUInt32BE(16), read(`icons/${n}.png`).readUInt32BE(20)], [n, n]);
    assert.ok(read('panel.js').includes(`TERMS = '4 ${site.base}'`)); assert.ok(read('background.js').includes('TERMS = `4 ${ORIGIN}`'));
    for (const f of FILES) if (!f.endsWith('.png')) assert.ok(!/__(ORIGIN|HOST|MATCH)__/.test(read(f)), f);
});
test('提出用の ZIP: 一番上に manifest があり、元のファイルと同じ中身が入る', () => {
    const {file} = pack('https://tonewarp.example', path.join(dir, 'pack')), z = fs.readFileSync(file), seen = [];
    let at = z.readUInt32LE(z.length - 6);
    for (let i = 0; i < z.readUInt16LE(z.length - 12); i++) {
        const [size, n, start] = [z.readUInt32LE(at + 20), z.readUInt16LE(at + 28), z.readUInt32LE(at + 42)], name = z.toString('utf8', at + 46, at + 46 + n);
        const from = start + 30 + z.readUInt16LE(start + 26), data = zlib.inflateRawSync(z.subarray(from, from + size));
        assert.ok(data.equals(fs.readFileSync(path.join(dir, 'pack/unpacked', name)))); assert.equal(zlib.crc32(data), z.readUInt32LE(at + 16));
        seen.push(name); at += 46 + n;
    }
    assert.deepEqual(seen, FILES);
    assert.throws(() => pack('http://localhost:8787', path.join(dir, 'pack2')));
});
test('プライバシーポリシーは、JavaScript なしで読める', async () => {
    const res = await fetch(`${site.base}/privacy`), text = await res.text();
    assert.equal(res.status, 200); assert.ok(text.includes('scratchcsrftoken') && text.includes('github.com/12zend/tonewarp/issues') && !/公開前に記入|[\w.]+@[\w.]+/.test(text) && text.match(/<script[^>]*>/g).join() === '<script src="/js/boot.js">');
});
