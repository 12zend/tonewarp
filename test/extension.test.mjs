// 拡張機能 → サーバー → Scratch の流れ。chrome の API は代わりを使う
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {after, before, test} from 'node:test';
import vm from 'node:vm';
import zlib from 'node:zlib';
import {Window} from 'happy-dom';
import {build, FILES} from '../tools/build-extension.mjs';
import {pack} from '../tools/package-extension.mjs';
import {ACCOUNT} from '../tools/mock-scratch.mjs';
import {boot} from './helper.mjs';

let site, dir;
before(async () => { site = await boot(); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tonewarp-ext-')); build(site.base, dir); });
after(() => { site.close(); fs.rmSync(dir, {recursive: true}); });

const SCRATCH = 'https://scratch.mit.edu/*';
/** 拡張機能の3つの部品 (background・content・panel) を、代わりの chrome でつなぐ */
const load = ({cookie, at = site.base, agreed = true, allow = true, stored = agreed ? {agreed: `1 ${site.base}`} : {}, granted = agreed} = {}) => {
    const inbox = [], asked = [], opened = [], heard = {}, x = {inbox, asked, opened, stored, granted, closed: 0};
    const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
    const words = JSON.parse(read('_locales/ja/messages.json'));
    const storage = {local: {get: async k => ({[k]: stored[k]}), set: async o => { Object.assign(stored, o); }, remove: async k => { delete stored[k]; }}};
    const permissions = {contains: async p => { assert.equal(p.origins[0], SCRATCH); return x.granted; }, request: async () => (x.granted = allow), remove: async () => { x.granted = false; return true; }};
    const toPage = async (_, m) => { if (!heard.fromPanel) throw new Error('いない'); heard.fromPanel(m); };
    const tabs = {create: async o => { opened.push(o.url); }, query: async () => [{id: 7}], sendMessage: toPage, update: async () => {}};
    const getURL = p => `chrome-extension://ext/${p}`;
    vm.runInNewContext(read('background.js'), {URL, Object, chrome: {runtime: {id: 'ext', getURL, onMessage: {addListener: f => { heard.background = f; }}}, action: {onClicked: {addListener: f => { x.icon = f; }}}, storage, permissions, tabs, cookies: {get: async q => { asked.push(q); return cookie ? {value: cookie} : null; }}}});
    const page = {documentElement: {dataset: {}}}, w = {};
    w.top = w; w.window = w;
    const calls = [];
    const env = {window: w, document: page, location: {origin: at}, addEventListener: (_, f) => { heard.page = f; }, postMessage: (d, to) => inbox.push({d, to}), JSON,
        chrome: {runtime: {onMessage: {addListener: f => { heard.fromPanel = f; }}, sendMessage: m => new Promise((ok, ng) => { if (!heard.background(m, {id: 'ext', frameId: 0, url: `${at}/projects/1`, tab: {id: 7}}, ok)) ng(new Error('断られた')); })}},
        fetch: (u, o) => { calls.push(u); return fetch(u, {...o, headers: {...o.headers, origin: at, ...(site.jar.cookie ? {cookie: site.jar.cookie} : {})}}).then(r => { const c = r.headers.getSetCookie()[0]; if (c) site.jar.cookie = /Max-Age=0/.test(c) ? '' : c.split(';')[0]; return r; }); }};
    x.start = () => vm.runInNewContext(read('content.js'), env);
    x.start();
    /** 確認画面を開く */
    x.panel = async (search = '') => {
        const doc = new Window().document;
        doc.write(read('panel.html').replace(/<(script|link)[^>]*>(<\/script>)?/g, ''));
        const on = {}, win = {close: () => { x.closed++; }};
        vm.runInNewContext(read('panel.js'), {document: doc, window: win, location: {search}, URLSearchParams, addEventListener: (k, f) => { on[k] = f; }, chrome: {i18n: {getMessage: k => words[k]?.message ?? assert.fail(`文言がない: ${k}`), getUILanguage: () => 'ja'}, storage, permissions, tabs}});
        await settle();
        const $ = id => doc.getElementById(id);
        return {$, press: async id => { $(id).click(); await settle(); }, leave: () => on.pagehide(), text: () => doc.body.textContent};
    };
    x.until = async f => { for (let i = 0; i < 300; i++) { if (f()) return; await new Promise(r => setTimeout(r, 10)); } assert.fail(`待っても成り立たない: ${f}`); };
    x.connect = async (o = {}, data = {}) => { await heard.page?.({source: w, origin: at, data: {source: 'tonewarp-page', type: 'connect', id: '1', ...data}, ...o}); };
    return Object.assign(x, {page, calls, background: heard.background});
};
const settle = () => new Promise(r => setTimeout(r, 20));

test('同意していて Scratch にログインしていれば、名前だけがページに返る', async () => {
    const x = load({cookie: ACCOUNT.session});
    assert.equal(x.page.documentElement.dataset.tonewarpConnect, '1');
    await x.connect();
    assert.equal(x.inbox[0].d.user.name, ACCOUNT.username); assert.equal(x.inbox[0].to, site.base);
    assert.ok(!JSON.stringify(x.inbox).includes('demoSessionValue'));
    assert.deepEqual({...x.asked[0]}, {url: 'https://scratch.mit.edu/', name: 'scratchsessionsid'});
    assert.equal((await site.call('GET', '/me')).data.user.name, ACCOUNT.username);
});
test('ログインしていない / 期限切れ', async () => {
    const a = load({cookie: null}); await a.connect(); assert.equal(a.inbox[0].d.code, 'signedout');
    const b = load({cookie: '".expired_session_0123456789:abc:def"'}); await b.connect(); assert.equal(b.inbox[0].d.code, 'signedout'); assert.ok(!b.inbox[0].d.user);
});
test('同意するまでは Cookie を読まない。同意すると、待っていたページがそのままログインする', async () => {
    const x = load({cookie: ACCOUNT.session, agreed: false});
    await x.connect();
    assert.deepEqual([x.asked.length, x.calls.length, x.inbox[0].d.waiting, x.opened[0]], [0, 0, true, 'chrome-extension://ext/panel.html?tab=7']);
    const p = await x.panel('?tab=7');
    assert.deepEqual([p.$('ask').hidden, p.$('on').hidden], [false, true]);
    for (const s of [new URL(site.base).host, 'scratchsessionsid', '14日', '使い道', '売りません']) assert.ok(p.text().includes(s), s);
    assert.equal(x.asked.length, 0);
    await p.press('agree');
    await x.until(() => x.inbox.length > 1);
    assert.equal(x.inbox[1].d.user.name, ACCOUNT.username); assert.equal(x.inbox[1].d.id, '1'); assert.equal(x.closed, 1);
});
test('断る・許可しない・答えずに閉じる: 何も渡さない', async () => {
    for (const [allow, act] of [[true, p => p.press('decline')], [true, p => p.leave()], [false, async p => { await p.press('agree'); assert.ok(p.$('status').textContent.includes('何も渡していません')); p.leave(); }]]) {
        const x = load({cookie: ACCOUNT.session, agreed: false, allow});
        await x.connect(); await act(await x.panel('?tab=7')); await settle();
        assert.equal(x.inbox.at(-1).d.code, 'declined'); assert.deepEqual([x.asked.length, x.calls.length, x.stored.agreed], [0, 0, undefined]);
    }
});
test('自動の接続では確認画面を開かない。渡す相手や使い道が変わったら、聞き直す', async () => {
    const x = load({cookie: ACCOUNT.session, stored: {agreed: '1 https://old.example'}, granted: true});
    await x.connect({}, {quiet: true}); assert.deepEqual([x.inbox[0].d.code, x.opened.length, x.asked.length], ['consent', 0, 0]);
    await x.connect(); assert.deepEqual([x.opened.length, x.asked.length], [1, 0]);
    // ブラウザーの設定で許可だけを外したとき
    const y = load({cookie: ACCOUNT.session, granted: false}); await y.connect(); assert.deepEqual([y.opened.length, y.asked.length], [1, 0]);
});
test('接続をやめると、同意と許可が消え、tonewarp からもログアウトする', async () => {
    const x = load({cookie: ACCOUNT.session});
    await x.connect(); assert.ok((await site.call('GET', '/me')).data.user);
    x.icon(); assert.equal(x.opened[0], 'chrome-extension://ext/panel.html');
    const p = await x.panel(); assert.equal(p.$('on').hidden, false);
    await p.press('stop'); await x.until(() => x.inbox.at(-1).d.cleared);
    assert.deepEqual([x.granted, {...x.stored}, p.$('ask').hidden], [false, {}, false]);
    assert.equal((await site.call('GET', '/me')).data.user, null);
    await x.connect(); assert.equal(x.inbox.at(-1).d.waiting, true);
});
test('tonewarp を開いていないときにやめても、次に開いたときにログアウトする', async () => {
    await load({cookie: ACCOUNT.session}).connect(); assert.ok((await site.call('GET', '/me')).data.user);
    const x = load({cookie: ACCOUNT.session, agreed: false, stored: {clear: true}});
    await x.until(() => x.inbox.at(-1)?.d.cleared);
    assert.equal(x.stored.clear, undefined); assert.equal((await site.call('GET', '/me')).data.user, null);
});
test('決めた相手以外には渡さない', async () => {
    const other = load({cookie: ACCOUNT.session, at: 'http://localhost:1'});
    await other.connect(); assert.deepEqual([other.inbox.length, other.asked.length, other.page.documentElement.dataset.tonewarpConnect], [0, 0, undefined]);
    const x = load({cookie: ACCOUNT.session}), good = {id: 'ext', frameId: 0, url: site.base, tab: {id: 7}};
    for (const s of [{id: 'other'}, {url: 'https://evil.example/'}, {frameId: 3}, {tab: undefined}]) assert.equal(x.background({type: 'read'}, {...good, ...s}, () => assert.fail()), false);
    assert.equal(x.background({type: 'toString'}, good, () => assert.fail()), false);
    await x.connect({origin: 'https://evil.example'}); assert.equal(x.asked.length, 0);
});
test('組み立て: 権限は最小限。http の公開サイトは断る', () => {
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json')));
    assert.deepEqual([m.permissions, m.host_permissions, m.optional_host_permissions, m.incognito], [['cookies', 'storage'], undefined, [SCRATCH], 'not_allowed']);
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
    assert.ok(read('panel.js').includes(`TERMS = '1 ${site.base}'`)); assert.ok(read('background.js').includes('TERMS = `1 ${ORIGIN}`'));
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
    assert.equal(res.status, 200); assert.ok(text.includes('scratchsessionsid') && text.includes('Limited Use requirements') && !text.includes('<script'));
});
