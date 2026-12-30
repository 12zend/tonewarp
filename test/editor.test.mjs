// エディタのページの帯と、作品ページのリミックス、共有。枠の中のエディタだけは代わりのもの (本物は、画面と WebGL が無いと動かない)
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {after, before, test} from 'node:test';
import {build} from '../tools/build-extension.mjs';
import {ACCOUNT, HIDDEN, OWN} from '../tools/mock-scratch.mjs';
import {browse} from './browser.mjs';
import {install} from './chrome.mjs';
import {boot} from './helper.mjs';

const lang = process.env.TONEWARP_LANG || 'ja';
const net = globalThis.fetch;
let site, dir;
before(async () => { site = await boot(); dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tonewarp-editor-test-')), 'dist'); build(site.base, dir); });
after(() => { site.close(); fs.rmSync(path.dirname(dir), {recursive: true}); });

/** 代わりのエディタ。読み込んだ JSON をそのまま持ち、絵を足す・題名を変えるなどを試す */
const fakeEditor = () => {
    const heard = new Set(), x = {title: '', changed: false, json: '', files: {}, loads: [], backups: [], noBackup: false};
    const tell = e => { for (const f of heard) f(e); };
    x.edit = f => { const p = JSON.parse(x.json); f(p); x.json = JSON.stringify(p); x.changed = true; tell({type: 'change', title: x.title, changed: true}); };
    x.draw = note => { const data = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg"><title>${note}</title></svg>`), assetId = createHash('md5').update(data).digest('hex'); x.files[`${assetId}.svg`] = new Uint8Array(data); x.edit(p => p.targets[0].costumes.push({name: note, assetId, dataFormat: 'svg', md5ext: `${assetId}.svg`, rotationCenterX: 0, rotationCenterY: 0})); };
    x.tell = tell;
    x.api = {
        listen: f => heard.add(f), get title () { return x.title; }, get changed () { return x.changed; }, setTitle: v => { x.title = v; },
        load: async (data, o) => { x.json = new TextDecoder().decode(data); x.title = o.title; x.changed = false; x.loads.push(o); },
        read: () => ({json: x.json, files: {...x.files}}), saved: json => { if (json === x.json) { x.changed = false; tell({type: 'change', title: x.title, changed: false}); } },
        backup: async title => { if (x.noBackup) throw new Error('quota'); x.backups.push(title); }, picture: async () => new Blob(['PNG'], {type: 'image/png'})
    };
    return x;
};
let n = 0;
/** エディタのページを新しく開く */
const open = async (at, {login = true, bad} = {}) => {
    globalThis.fetch = net;
    const b = await browse(site, at, {lang}), hears = [], ed = fakeEditor();
    const message = data => { const e = new MessageEvent('message', {data, origin: location.origin}); Object.defineProperty(e, 'source', {value: globalThis}); return e; };
    globalThis.top = globalThis;
    const ext = install(dir, site.fake, {site: site.base, agreed: true, cookies: {scratchsessionsid: ACCOUNT.session, scratchcsrftoken: 'csrf1'}, page: {window: globalThis, document, listen: f => hears.push(f), deliver: d => dispatchEvent(message(d))}});
    globalThis.postMessage = d => { for (const f of hears) f({source: globalThis, origin: location.origin, data: structuredClone(d)}); };
    if (bad) ed.api.load = async () => { throw bad; };
    if (login) localStorage.setItem('tonewarp:v1', JSON.stringify({connect: true}));
    fresh(++n);
    await import(`../public/js/editor.js?page=${n}`);
    dispatchEvent(new CustomEvent('tonewarp:editor', {detail: {api: ed.api}}));
    await b.until(() => b.$('.maker-cover').hidden || b.$('.maker-cover .notice'), 'エディタが開く');
    return Object.assign(b, {ed, ext, state: () => b.$('.maker-state').textContent, dialog: () => b.$('dialog')?.textContent, writes: () => site.mock.state.calls.filter(c => c.method !== 'GET')});
};
/** ページごとに、画面のコードを別々に読み込む (本物では、ページを開くたびに新しくなる) */
let tag = '';
const {registerHooks} = await import('node:module');
registerHooks({resolve (name, ctx, next) { const r = next(name, ctx); return tag && /\/public\/js\//.test(r.url) && !r.url.includes('?') ? {...r, url: `${r.url}?page=${tag}`} : r; }});
const fresh = v => { tag = String(v); };
const contentAt = async id => (await fetch(`${site.fake}/${id}?token=token-${id}`)).text();
const clear = () => { site.mock.state.calls.length = 0; };

test('中を見る: ログインしていなくても開ける。保存のボタンは無い', async () => {
    const b = await open('/projects/1001/editor', {login: false});
    assert.equal(b.ed.title, site.mock.state && '雲の上のジャンプ'); assert.equal(b.ed.loads[0].secret, false);
    assert.ok(b.button('ログイン')); assert.ok(!b.button('保存') && !b.button('リミックス')); assert.ok(b.$('#bar').textContent.includes('ログインするとリミックスできます'));
    assert.equal(document.title, '雲の上のジャンプ - tonewarp'); assert.equal(b.$('#bar a[href="/projects/1001"]').hidden, false);
    assert.equal(b.$('iframe').getAttribute('src'), '/vendor/editor/');
    b.close();
});
test('開けない作品: 中の言葉をそのまま出さず、保存のボタンも押せない', async () => {
    for (const bad of ['{"validationError":"Could not parse"}', new TypeError("reading 'forEach'")]) {
        const b = await open(`/projects/${OWN}/editor`, {bad}), text = b.$('.maker-cover').textContent;
        assert.ok(text.includes('エディタで開けない形式') && !/parse|forEach/.test(text), text); assert.ok([...b.$('.maker-acts').querySelectorAll('button')].every(x => x.disabled)); b.close();
    }
});
test('リミックス: 直したものが自分の作品になり、元の作品は変わらない。続けて保存できる', async () => {
    const b = await open('/projects/1001/editor'), S = site.mock.state, old = await contentAt(1001); clear();
    await b.until(() => b.button('リミックス')); assert.ok(!b.button('保存') && !b.button('共有する'));
    b.ed.draw('足した絵'); assert.equal(b.state(), '保存していない変更があります');
    b.button('リミックス').click();
    await b.until(() => b.button('保存'));
    const made = S.made.at(-1); assert.deepEqual([made.title, made.remix.parent, made.is_published], ['雲の上のジャンプ remix', 1001, false]);
    assert.equal(b.writes().filter(c => /^\/[0-9a-f]{32}\.svg$/.test(c.path)).length, 1, 'もう Scratch にある素材は送らない');
    assert.equal(S.pictures.get(made.id).toString(), 'PNG'); assert.equal(await contentAt(1001), old); assert.equal(await contentAt(made.id), b.ed.json);
    assert.deepEqual([location.pathname, location.hash, b.ed.title, b.state()], ['/projects/editor', `#${made.id}`, '雲の上のジャンプ remix', '非公開']);
    clear(); b.ed.edit(p => { p.targets[1].x = 77; }); b.button('保存').click();
    await b.until(() => b.state() === '非公開'); assert.deepEqual(b.writes().map(c => [c.method, c.path]), [['PUT', `/${made.id}`], ['POST', `/internalapi/project/thumbnail/${made.id}/set/`]]);
    assert.equal(JSON.parse(await contentAt(made.id)).targets[1].x, 77);
    b.close();
});
test('作る → 共有する: 公開になることを示し、押した後だけ共有する', async () => {
    const b = await open('/projects/editor'), S = site.mock.state, n = S.made.length; clear();
    await b.until(() => b.button('保存')); b.ed.json = await contentAt(1002); b.ed.files = Object.fromEntries(JSON.parse(b.ed.json).targets.flatMap(t => t.costumes).map(c => [c.md5ext, new Uint8Array([1])]));
    // 見本の素材は名前が仮のものなので、送れるものだけにする
    b.ed.files = {}; b.ed.edit(p => { for (const t of p.targets) t.costumes = []; }); b.ed.draw('はじめの絵'); b.ed.title = 'はじめての作品';
    b.button('共有する').click(); await b.until(() => b.dialog());
    for (const s of ['「はじめての作品」を共有しますか？', 'だれでも', ACCOUNT.username, '本名', '保存してから']) assert.ok(b.dialog().includes(s), s);
    b.button('やめる').click(); await b.until(() => !b.$('dialog')); assert.equal(b.writes().length, 0);
    b.button('共有する').click(); await b.until(() => b.dialog()); b.button('だれでも見られるようにする').click();
    await b.until(() => b.state() === '共有中'); const made = S.made.at(-1); assert.deepEqual([S.made.length, made.title, made.is_published], [n + 1, 'はじめての作品', true]);
    assert.equal(b.writes().at(-1).path, `/proxy/projects/${made.id}/share`); assert.equal(location.pathname, `/projects/${made.id}/editor`); assert.ok(!b.button('共有する'));
    // 「新規」を選ぶと、前の作品とは別になる
    b.ed.tell({type: 'new'}); assert.deepEqual([location.pathname, location.hash], ['/projects/editor', '']); assert.ok(b.button('共有する'));
    b.close();
});
test('自分の非公開作品: 番号も中身もサーバーに送らず、上書きの前に元の中身を残す', async () => {
    site.seen = null; const b = await open(`/projects/editor#${HIDDEN}`), old = await contentAt(HIDDEN);
    assert.equal(b.ed.title, 'ひみつの下書き #ないしょ'); assert.equal(b.ed.loads[0].secret, true); assert.equal(b.state(), '非公開');
    assert.ok(!b.seen.some(x => /\/api\//.test(x)), b.seen.join()); assert.ok(b.$(`#bar a[href="/mystuff/project#${HIDDEN}"]`));
    clear(); b.ed.edit(p => { p.targets[1].y = 5; }); b.button('保存').click(); await b.until(() => b.state() === '非公開');
    assert.deepEqual(b.ed.backups, ['ひみつの下書き #ないしょ (保存する前)']); assert.notEqual(await contentAt(HIDDEN), old);
    b.ed.edit(p => { p.targets[1].y = 6; }); b.button('保存').click(); await b.until(() => b.state() === '非公開'); assert.equal(b.ed.backups.length, 1);
    b.close();
});
test('ほかの画面で保存されていたら上書きせず、別の作品として保存できる', async () => {
    const b = await open(`/projects/editor#${HIDDEN}`), S = site.mock.state, n = S.made.length, theirs = JSON.parse(await contentAt(HIDDEN)); theirs.targets[1].x = -99; const other = JSON.stringify(theirs);
    S.content.set(HIDDEN, other); clear(); b.ed.edit(p => { p.targets[1].x = 1; }); b.button('保存').click();
    await b.until(() => b.dialog()?.includes('ほかの画面でこの作品が保存されています')); assert.equal(await contentAt(HIDDEN), other); assert.equal(b.writes().length, 0);
    b.button('別の作品として保存').click(); await b.until(() => S.made.length === n + 1 && b.state() === '非公開');
    assert.equal(await contentAt(HIDDEN), other); assert.equal(JSON.parse(await contentAt(S.made.at(-1).id)).targets[1].x, 1); assert.equal(location.hash, `#${S.made.at(-1).id}`);
    b.close();
});
test('送ってはいけない中身と、失敗。元の作品も、直した内容も残る', async () => {
    const b = await open(`/projects/editor#${HIDDEN}`), S = site.mock.state, old = await contentAt(HIDDEN), press = async (text, want) => { b.button(text).click(); await b.until(() => b.dialog()?.includes(want), want); b.button('やめる').click(); await b.until(() => !b.$('dialog')); }; clear();
    const keep = b.ed.json, put = f => { b.ed.json = keep; b.ed.files = {}; b.ed.edit(f); };
    put(p => { p.extensions.push('jgfiles'); p.extensionURLs = {jgfiles: 'https://extensions.turbowarp.org/files.js'}; }); await press('保存', '公式の Scratch に無い機能');
    put(p => { p.targets[1].costumes.push({name: 'x', assetId: 'f'.repeat(32), dataFormat: 'svg', md5ext: `${'f'.repeat(32)}.svg`}); }); await press('保存', '読み込めなかった絵か音');
    b.ed.json = '{"targets":[]}'; await press('保存', '中身を読み取れなかった');
    put(p => { p.targets[1].x = 2; }); b.ed.noBackup = true; await press('保存', '元の中身を残せませんでした'); assert.equal(b.writes().length, 0);
    b.ed.noBackup = false; S.fail.push({path: `/${HIDDEN}`, status: 500, times: 1}); await press('保存', 'Scratch にある元の作品はそのまま');
    assert.equal(await contentAt(HIDDEN), old); assert.equal(b.ed.changed, true);
    b.ed.tell({type: 'swap'}); await press('保存', '「ひみつの下書き #ないしょ」を上書きしますか？'); assert.ok(!b.writes().some(c => c.method === 'PUT'));
    // 共有だけが断られたとき
    S.fail.push({path: `/proxy/projects/${HIDDEN}/share`, status: 403, times: 1}); b.button('共有する').click(); await b.until(() => b.dialog()); b.button('だれでも見られるようにする').click();
    await b.until(() => b.dialog()?.includes('を上書きしますか')); b.button('上書きして保存').click(); await b.until(() => b.dialog()?.includes('共有できませんでした')); assert.ok(b.dialog().includes('非公開のまま')); assert.equal(S.secret.is_published, false);
    b.close(); S.content.delete(HIDDEN);
});
test('自分の共有中の作品は保存できる。非公開の作品は、ログインしていないと開けない', async () => {
    const b = await open(`/projects/${OWN}/editor`); await b.until(() => b.button('保存')); assert.equal(b.state(), '共有中'); assert.ok(!b.button('共有する') && !b.button('リミックス')); b.close();
    const c = await open(`/projects/editor#${HIDDEN}`, {login: false}); assert.ok(c.$('.maker-cover').textContent.includes('ログインが必要')); assert.equal(c.ed.loads.length, 0);
    c.$('.maker-cover').querySelector('button').click(); await c.until(() => c.$('dialog')); c.close();
});
test('配るファイル: エディタのページと枠に、それぞれの守りのヘッダーが付く', async () => {
    const h = async p => { const r = await fetch(site.base + p); assert.equal(r.status, 200, p); return [r.headers.get('content-security-policy'), r.headers.get('x-frame-options'), r.headers.get('permissions-policy'), await r.text()]; };
    for (const p of ['/projects/editor', '/projects/1001/editor']) { const [csp, frame, use, text] = await h(p); assert.ok(csp.includes("frame-ancestors 'none'") && frame === 'DENY' && use.includes('camera=(self)') && text.includes('/js/editor.js') && text.includes(site.fake), p); }
    assert.ok((await h('/projects/1001/editor'))[3].includes('雲の上のジャンプ'));
    for (const p of ['/vendor/editor/', '/vendor/editor/addons']) { const [csp, frame,, text] = await h(p); assert.ok(csp.includes("frame-ancestors 'self'") && !csp.includes("'unsafe-eval'") && frame === 'SAMEORIGIN', p); assert.ok(!/<script(?![^>]*src=)/.test(text), '埋め込みのスクリプトは CSP で動かない'); for (const [, src] of text.matchAll(/(?:src|href)="?(\/[^" >]+)/g)) assert.equal((await fetch(site.base + src)).status, 200, src); }
    const all = fs.readdirSync(new URL('../public/vendor/editor', import.meta.url), {recursive: true, withFileTypes: true}).filter(f => f.isFile()); assert.ok(all.every(f => fs.statSync(path.join(f.parentPath, f.name)).size < 25 * 2 ** 20), 'Pages は、1つ 25MiB まで');
    for (const f of new Set(all.map(f => path.extname(f.name)))) { const one = all.find(x => path.extname(x.name) === f), p = `/vendor/editor/${path.relative(path.join(import.meta.dirname, '../public/vendor/editor'), path.join(one.parentPath, one.name))}`; assert.equal((await fetch(site.base + encodeURI(p))).status, 200, p); }
    const note = fs.readFileSync(new URL('../public/vendor/editor/NOTICE.txt', import.meta.url), 'utf8'); for (const s of ['Copyright (c) 2016, Massachusetts Institute of Technology', 'CC BY 4.0', 'scratch-vm', 'react']) assert.ok(note.includes(s), s);
});
