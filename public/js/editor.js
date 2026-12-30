// エディタのページ。上の帯と、scratch-gui (public/vendor/editor) を載せた枠でできている。
//   /projects/editor        新しい作品
//   /projects/editor#123    共有していない自分の作品。番号は # の後ろなので、サーバーには届かない
//   /projects/123/editor    共有されている作品の中を見る。自分の作品なら保存、人の作品ならリミックスできる
// 枠の中は作品を直すだけで、アカウントには触らない。Scratch に送るのは、この帯のボタンを押したときだけ
import {account, openDialog, scratch, settled, startAccount} from './account.js';
import {get} from './api.js';
import {config} from './config.js';
import {failed, h, toast} from './dom.js';
import {edits} from './edits.js';
import {t} from './i18n.js';
import {loadBody} from './load.js';
import {nav} from './nav.js';
import {inspect, markOf, send} from './save.js';
import {shadeButton} from './shade.js';
import {askShare, choose} from './share.js';

const main = document.getElementById('main'), bar = document.getElementById('bar');
const same = (a, b) => !!a && a.toLowerCase() === b?.toLowerCase();
const parse = text => { try { return JSON.parse(text); } catch { return null; } };

/**
 * 今、何を直しているか
 * id: Scratch での番号。まだ無ければ null / author: 持ち主の名前 / known: もう Scratch にある素材 / marks: 上書きしてよい中身の印
 * base: 開いたときの作品 / loaded: Scratch から開いたので、上書きの前に元の中身を残す / swapped: 別のファイルに入れ替わった
 */
const blank = () => ({id: null, title: '', author: null, shared: false, known: new Set(), marks: [], base: null, loaded: false, swapped: false});
let work = blank(), api = null, busy = false, dirty = false;

const role = () => {
    const u = account.user;
    if (!u) return 'guest';
    if (work.id === null) return 'new';
    return same(work.author, u.name) ? 'own' : work.shared ? 'other' : 'stranger';
};
const pageOf = w => (w.id === null ? null : w.shared ? `/projects/${w.id}` : same(w.author, account.user?.name) ? `/mystuff/project#${w.id}` : null);

// --- 上の帯 ---
const state = h('p', {class: 'maker-state', role: 'status'}), back = h('a', {class: 'ghost', href: '/'}, t('editor.back')), acts = h('div', {class: 'maker-acts'});
bar.append(h('a', {class: 'wordmark', href: '/', 'aria-label': 'tonewarp'}, 'tonewarp'), back, state, shadeButton(), acts);
const say = text => { state.textContent = text; };
const idle = () => { if (!busy) say(!api ? '' : dirty ? t('editor.dirty') : work.id !== null && role() === 'own' ? t(work.shared ? 'editor.clean.shared' : 'editor.clean') : ''); };
const button = (text, act, kind = 'btn') => h('button', {class: kind, type: 'button', disabled: busy || !api, onclick: act}, text);
const draw = () => {
    const page = pageOf(work), r = role();
    back.hidden = !page; if (page) back.href = page;
    acts.replaceChildren(...{
        guest: () => [h('span', {class: 'fine'}, t(work.id === null ? 'editor.guest.new' : 'editor.guest')), button(t('login'), () => openDialog(t('editor.login')), 'btn go')],
        new: () => [button(t('share'), () => save({share: true})), button(t('editor.save'), () => save(), 'btn go')],
        own: () => [!work.shared && button(t('share'), () => save({share: true})), button(t('editor.save'), () => save(), 'btn go')],
        other: () => [button(t('remix'), () => save({kind: 'remix'}), 'btn go')],
        stranger: () => [h('span', {class: 'fine'}, t('editor.stranger'))]
    }[r]().filter(Boolean));
    idle();
};

// --- 保存 ---
const place = () => {
    const at = work.shared ? `/projects/${work.id}/editor` : `/projects/editor${work.id === null ? '' : `#${work.id}`}`;
    history.replaceState(null, '', at);
};
/** @param {{kind?: 'create' | 'save' | 'copy' | 'remix', share?: boolean}} [o] */
const save = async ({kind = work.id === null ? 'create' : 'save', share = false} = {}) => {
    if (busy || !api) return;
    let {json, files} = api.read(), title = api.title;
    try { inspect(json, files, work.known, work.base); } catch (e) { await choose(t('editor.failed'), e.message, []); return; }
    if (share && !await askShare(title || t('untitled'), dirty || work.id === null)) return;
    if (kind === 'save' && work.swapped && !await choose(t('editor.swap', {title: work.title}), t('editor.swap.what'), [[t('editor.swap.go'), true]])) return;
    busy = true; draw(); say(t('save.busy'));
    let next = null;
    /** 上書きの前に、開いたときの中身をこのブラウザーに残す。残せなければ、続けてよいかを聞く */
    const prepare = async () => {
        if (kind !== 'save' || !work.loaded) return;
        try { await api.backup(t('editor.backup', {title: work.title || t('untitled')})); } catch {
            if (!await choose(t('editor.backup.no'), t('editor.backup.no.what'), [[t('editor.backup.go'), true]])) throw Object.assign(new Error(), {code: 'stopped'});
        }
        work.loaded = false;
    };
    try {
        const done = await send({kind, project: work.id, title, json, files, known: work.known, base: work.base, marks: work.marks, share, picture: api.picture, prepare, onstep: say});
        work = {...work, id: done.id, title: done.title, author: account.user?.name || work.author, shared: (kind === 'save' && work.shared) || (!!done.share && !done.share.error), marks: done.marks, base: parse(json), swapped: false, loaded: false};
        if (done.title !== title && api.title === title) api.setTitle(done.title);
        if (done.checked) api.saved(json);
        place(); dirty = api.changed;
        if (work.shared) edits.saved(work.id, {}, done.share?.at || Date.now());
        if (done.share?.error) await choose(t('share.failed'), [t('share.failed.what'), done.share.error.message], []);
        else if (!done.checked) await choose(t('editor.unsure'), t('editor.unsure.what'), []);
        else toast(t(share ? 'share.done' : kind === 'remix' ? 'remix.done' : kind === 'create' ? 'editor.made' : kind === 'copy' ? 'editor.copied' : 'editor.saved'));
    } catch (e) {
        if (e.code === 'stopped') return;
        if (e.code === 'moved') next = await choose(t('editor.moved'), t('editor.moved.what'), [[t('editor.copy'), {kind: 'copy'}]]);
        else await choose(t('editor.failed'), [e.message, t(work.id === null || kind !== 'save' ? 'editor.failed.new' : 'editor.failed.what')], []);
    } finally { busy = false; draw(); }
    if (next) await save(next);
};

// --- 作品を開く ---
const own = async id => {
    const {project: p, shared, token} = await scratch.own(id), data = await loadBody(id, {token});
    return {p, shared, data, secret: !shared};
};
const fetchWork = async (id, hidden) => {
    if (hidden) {
        if (!account.user) throw Object.assign(new Error(t('editor.private')), {code: 'login'});
        return own(id);
    }
    let p;
    try { p = await get(`/projects/${id}`, {after: edits.after(id)}); } catch (e) { if (e.status === 404 && account.user) return own(id); throw e; }
    // 自分の作品は、覚えているものではなく、今の中身を読む
    if (same(p.author?.name, account.user?.name)) try { return await own(id); } catch { /* 拡張機能が古いなど。見るだけなら、公開されているもので足りる */ }
    return {p, shared: true, data: await loadBody(id), secret: false};
};
const open = async (id, hidden) => {
    const {p, shared, data, secret} = await fetchWork(id, hidden), text = new TextDecoder().decode(data), base = parse(text);
    // scratch-vm は、開けない作品のときに、画面に出せない言葉や文字列を投げる
    try { await api.load(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), {title: p.title || t('untitled'), secret}); } catch (e) { console.error(e);setTimeout(() => { const s = String(e?.stack || JSON.stringify(e)); cover.append(h("p", null, `LEN ${s.length} ${s.slice(0, 700)} ... ${s.slice(-700)}`)); }, 50); throw new Error(t('editor.unreadable')); }
    const known = new Set((base?.targets || []).flatMap(x => [...(x.costumes || []), ...(x.sounds || [])]).map(a => a.md5ext || `${a.assetId}.${a.dataFormat}`));
    work = {...blank(), id, title: p.title, author: p.author?.name || null, shared, known, marks: [await markOf(text)], base, loaded: true};
    dirty = false; place();
    document.title = `${p.title || t('untitled')} - tonewarp`;
};

// --- 枠 ---
/** 組み立て済みのエディタを枠に入れる。用意ができると、枠の中から api が届く (editor/overlay/playground/tonewarp.jsx) */
const mount = () => new Promise((ok, ng) => {
    addEventListener('tonewarp:editor', e => (e.detail.api ? ok(e.detail.api) : ng(e.detail.error)), {once: true});
    const frame = h('iframe', {class: 'maker-frame', src: '/vendor/editor/', title: t('editor.title'), allow: 'camera; microphone; autoplay; fullscreen; clipboard-read; clipboard-write'});
    // 枠の中身が届かず、ブラウザーの失敗の画面になったとき
    frame.addEventListener('load', () => { if (!frame.contentDocument?.getElementById('app')) ng(new Error(t('editor.broken'))); });
    main.append(frame);
});
const cover = h('div', {class: 'maker-cover'});
const show = (...x) => { cover.replaceChildren(...x); cover.hidden = !x.length; };

const start = async () => {
    const m = /^\/projects\/(\d+)\/editor\/?$/.exec(location.pathname), hidden = !m && /^#([1-9]\d{0,14})$/.exec(location.hash)?.[1], id = Number(m?.[1] || hidden) || null;
    main.append(cover); show(h('p', {class: 'fine', role: 'status'}, t('editor.loading')));
    document.title = `${t('make')} - tonewarp`;
    draw();
    const ready = mount();
    ready.catch(() => {});
    await settled;
    const go = async () => {
        show(h('p', {class: 'fine', role: 'status'}, t('editor.loading')));
        try {
            const made = await ready.catch(e => { throw e?.code === 'gpu' ? e : Object.assign(new Error(t('editor.broken')), {cause: e}); });
            if (id) { api = made; draw(); busy = true; try { await open(id, !!hidden); } finally { busy = false; } } else api = made;
            show(); draw();
        } catch (e) {
            console.error(e);setTimeout(() => { const s = String(e?.stack || JSON.stringify(e)); cover.append(h("p", null, `LEN ${s.length} ${s.slice(0, 700)} ... ${s.slice(-700)}`)); }, 50);
            api = null; draw();
            if (e.code === 'login') show(failed(e, null), button(t('login'), () => openDialog(t('editor.login'))));
            else show(failed(new Error(e.code === 'gpu' ? t('editor.no.gpu') : e.status === 404 ? t('api.missing') : e.message || t('editor.broken')), () => location.reload()));
            for (const b of cover.querySelectorAll('button')) b.disabled = false;
        }
    };
    ready.then(x => x.listen(e => {
        if (e.type === 'change') { dirty = e.changed; idle(); }
        // 「新規」を選んだ。開いていた作品とは別のものになる
        if (e.type === 'new') { work = blank(); place(); draw(); }
        if (e.type === 'swap' && work.id !== null) work.swapped = true;
    }), () => {});
    account.onchange(u => { if (!api && u && !busy) go(); else draw(); });
    await go();
};
/** 送っている途中で閉じようとしたら、確かめてもらう。直しかけのときは、枠の中のエディタが確かめる */
addEventListener('beforeunload', e => { if (busy && api) e.preventDefault(); });
// 番号だけが変わったときは、別の作品なので読み込み直す
addEventListener('hashchange', () => location.reload());
nav.go = href => location.assign(href);

if (config.demo) document.body.prepend(h('p', {class: 'demo'}, t('demo')));
startAccount();
start();
