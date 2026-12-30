// 拡張機能 → サーバー → Scratch の流れ。chrome の API は代わりを使う
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {after, before, test} from 'node:test';
import vm from 'node:vm';
import {build} from '../tools/build-extension.mjs';
import {ACCOUNT} from '../tools/mock-scratch.mjs';
import {boot} from './helper.mjs';

let site, dir;
before(async () => { site = await boot(); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tonewarp-ext-')); build(site.base, dir); });
after(() => { site.close(); fs.rmSync(dir, {recursive: true}); });

const load = ({cookie, at = site.base}) => {
    let background;
    const inbox = [], asked = [];
    const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
    vm.runInNewContext(read('background.js'), {URL, chrome: {runtime: {id: 'ext', onMessage: {addListener: f => { background = f; }}}, cookies: {get: async q => { asked.push(q); return cookie ? {value: cookie} : null; }}}});
    let hear = null;
    const page = {documentElement: {dataset: {}}}, w = {};
    w.top = w; w.window = w;
    const env = {window: w, document: page, location: {origin: at}, addEventListener: (_, f) => { hear = f; }, postMessage: (d, to) => inbox.push({d, to}), JSON,
        chrome: {runtime: {sendMessage: m => new Promise((ok, ng) => { if (!background(m, {id: 'ext', frameId: 0, url: `${at}/projects/1`}, ok)) ng(new Error('断られた')); })}},
        fetch: (u, o) => fetch(u, {...o, headers: {...o.headers, origin: at}}).then(r => { site.jar.cookie = r.headers.getSetCookie()[0]?.split(';')[0] || ''; return r; })};
    vm.runInNewContext(read('content.js'), env);
    return {page, inbox, asked, background, connect: async (o = {}) => { await hear?.({source: w, origin: at, data: {source: 'tonewarp-page', type: 'connect', id: '1'}, ...o}); }};
};

test('Scratch にログインしていれば、名前だけがページに返る', async () => {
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
test('決めた相手以外には渡さない', async () => {
    const other = load({cookie: ACCOUNT.session, at: 'http://localhost:1'});
    await other.connect(); assert.deepEqual([other.inbox.length, other.asked.length, other.page.documentElement.dataset.tonewarpConnect], [0, 0, undefined]);
    const x = load({cookie: ACCOUNT.session});
    for (const s of [{id: 'other', frameId: 0, url: site.base}, {id: 'ext', frameId: 0, url: 'https://evil.example/'}, {id: 'ext', frameId: 3, url: site.base}]) assert.equal(x.background({type: 'read'}, s, () => assert.fail()), false);
    await x.connect({origin: 'https://evil.example'}); assert.equal(x.asked.length, 0);
});
test('組み立て: 権限は最小限。http の公開サイトは断る', () => {
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json')));
    assert.deepEqual([m.permissions, m.host_permissions], [['cookies'], ['https://scratch.mit.edu/*']]);
    assert.throws(() => build('http://example.com', dir));
});
