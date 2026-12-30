// 作品のページ
import {account, withAccount} from '../account.js';
import {del, get, post} from '../api.js';
import {card, face, skeleton} from '../cards.js';
import {comments} from '../comments.js';
import {config} from '../config.js';
import {ago, count, failed, h, icon, toast} from '../dom.js';
import {nextTo} from '../feed.js';
import {plain} from '../richtext.js';
import {createStage} from '../stage.js';
import {store} from '../store.js';

/** 好き・お気に入りのボタン。先に見た目を変え、だめなら戻す */
const toggle = (p, {path, kind, label, name, number}) => {
    let on = false, n = number, busy = false;
    const num = h('span'), b = h('button', {class: `btn mark m-${kind}`}, icon(name), h('span', {class: 'mark-label'}, label), num);
    const draw = () => { b.setAttribute('aria-pressed', String(on)); num.textContent = count(n); };
    const put = x => { if (x !== on) { n += x ? 1 : -1; on = x; } draw(); };
    b.addEventListener('click', () => withAccount(`「${label}」は、あなたの Scratch アカウントで付きます。`, async () => {
        if (busy) return;
        busy = true;
        const was = on;
        put(!was);
        try { put((await (was ? del : post)(`/projects/${p.id}/${path}`)).on); store.marked(p, kind, on); } catch (e) { put(was); toast(e.message); } finally { busy = false; }
    }));
    draw();
    // すでに押してあった分は、数に入っている
    return {el: b, know: x => { if (!busy) { on = x; draw(); } }};
};

export const project = ({params: [id], stage: make = createStage}) => {
    const el = h('div', {class: 'page project'}, h('div', {class: 'theater'}, h('div', {class: 'player'}, h('div', {class: 'stage-hold'})), h('div', {class: 'facts'}, h('h1', null, '読み込み中'))));
    const undo = [];
    let gone = false;
    const ready = get(`/projects/${id}`).then(p => {
        if (gone) return;
        document.title = `${p.title} - tonewarp`;
        const stage = make(p, {user: account.user, onstart: () => store.opened(p), ontime: secs => store.played(p, secs)});
        undo.push(stage.dispose);
        const love = toggle(p, {path: 'love', kind: 'love', label: '好き', name: 'heart', number: p.loves}), fave = toggle(p, {path: 'favorite', kind: 'fave', label: 'お気に入り', name: 'star', number: p.faves});
        const mine = u => {
            if (!u) { love.know(false); fave.know(false); return; }
            get(`/projects/${id}/mine`).then(m => { if (gone) return; love.know(m.love); fave.know(m.fave); }, () => {});
        };
        mine(account.user); undo.push(account.onchange(mine));
        const share = h('button', {class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(location.origin + location.pathname); toast('リンクをコピーしました。'); } catch { toast('コピーできませんでした。アドレスバーから写してください。'); } }}, icon('link'), 'リンク');
        const text = (title, s) => s.trim() && h('div', {class: 'text'}, h('h2', null, title), h('p', {class: 'prose'}, plain(s)));
        const facts = h('div', {class: 'facts'},
            h('h1', {tabindex: '-1'}, p.title),
            p.author && h('a', {class: 'author', href: `/users/${p.author.name}`}, face(p.author, 36), h('span', null, p.author.name)),
            p.remixOf && h('p', {class: 'fine'}, icon('remix'), h('a', {href: `/projects/${p.remixOf}`}, '元の作品'), ' のリミックス'),
            h('div', {class: 'row acts'}, love.el, fave.el, share),
            h('p', {class: 'meta'}, h('span', null, icon('eye'), h('span', {class: 'sr'}, '見た人 '), count(p.views)), h('span', null, icon('remix'), h('span', {class: 'sr'}, 'リミックス '), count(p.remixes)), p.shared && h('time', {datetime: p.shared}, `${ago(p.shared)}に共有`), h('a', {href: `${config.scratch}/projects/${p.id}`, target: '_blank', rel: 'noopener'}, 'Scratch で開く')),
            text('使い方', p.instructions), text('メモとクレジット', p.notes));
        const talk = comments('projects', id, {open: p.comments}), list = h('div', {class: 'stack'}, skeleton(5)), side = h('aside', {class: 'section next', 'aria-labelledby': 'next-title'}, h('h2', {id: 'next-title'}, '次に遊ぶ'), list);
        undo.push(talk.dispose);
        el.replaceChildren(h('div', {class: 'theater'}, stage.el, facts), h('div', {class: 'below'}, talk.el, side));
        stage.layout();
        nextTo(p).then(l => { if (gone) return; if (l.length) list.replaceChildren(...l.map(c => card(c))); else side.remove(); }, () => { if (!gone) side.remove(); });
    }).catch(e => { if (!gone) el.replaceChildren(failed(e)); });
    return {title: '作品', el, ready, live: true, dispose: () => { gone = true; for (const f of undo) f(); }};
};
