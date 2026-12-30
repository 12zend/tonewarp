// 作品のページ。左に作品・題名・コメント、右に使い方と次の作品
import {account, withAccount} from '../account.js';
import {del, get, post} from '../api.js';
import {card, face, skeleton} from '../cards.js';
import {comments} from '../comments.js';
import {config} from '../config.js';
import {ago, count, failed, h, toast} from '../dom.js';
import {nextTo} from '../feed.js';
import {plain} from '../richtext.js';
import {createStage} from '../stage.js';
import {store} from '../store.js';

/** 好き・お気に入りのボタン。先に見た目を変え、だめなら戻す */
const toggle = (p, {path, kind, label, number}) => {
    let on = false, n = number, busy = false;
    const num = h('span', {class: 'num'}), b = h('button', {class: `btn mark m-${kind}`}, label, num);
    const draw = () => { b.setAttribute('aria-pressed', String(on)); num.textContent = count(n); };
    const put = x => { if (x !== on) { n += x ? 1 : -1; on = x; } draw(); };
    b.addEventListener('click', () => withAccount(`「${label}」を付けるにはログインが必要です。`, async () => {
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
    const el = h('div', {class: 'page project'}, h('div', {class: 'player'}, h('div', {class: 'stage-hold'})), h('header', {class: 'headline'}, h('h1', {class: 'display'}, '読み込み中')));
    const undo = [];
    let gone = false;
    const ready = get(`/projects/${id}`).then(p => {
        if (gone) return;
        document.title = `${p.title} - tonewarp`;
        const stage = make(p, {user: account.user, onstart: () => store.opened(p), ontime: secs => store.played(p, secs)});
        undo.push(stage.dispose);
        const love = toggle(p, {path: 'love', kind: 'love', label: '好き', number: p.loves}), fave = toggle(p, {path: 'favorite', kind: 'fave', label: 'お気に入り', number: p.faves});
        const mine = u => {
            if (!u) { love.know(false); fave.know(false); return; }
            get(`/projects/${id}/mine`).then(m => { if (gone) return; love.know(m.love); fave.know(m.fave); }, () => {});
        };
        mine(account.user); undo.push(account.onchange(mine));
        const copy = h('button', {class: 'ghost', onclick: async () => { try { await navigator.clipboard.writeText(location.origin + location.pathname); toast('リンクをコピーしました'); } catch { toast('コピーできませんでした。アドレスバーからコピーしてください'); } }}, 'リンクをコピー');
        const headline = h('header', {class: 'headline'},
            h('h1', {class: 'display'}, p.title),
            h('p', {class: 'meta'}, p.author && h('a', {class: 'author', href: `/users/${p.author.name}`}, face(p.author, 24), p.author.name), p.shared && h('time', {datetime: p.shared}, `${ago(p.shared)}に共有`), h('span', null, `表示 ${count(p.views)}`), h('span', null, `リミックス ${count(p.remixes)}`), p.remixOf && h('a', {href: `/projects/${p.remixOf}`}, 'リミックス元')),
            h('div', {class: 'acts'}, love.el, fave.el, copy, h('a', {class: 'ghost', href: `${config.scratch}/projects/${p.id}`, target: '_blank', rel: 'noopener'}, 'Scratch で開く')));
        const text = (title, s) => s.trim() && h('div', null, h('h2', {class: 'label'}, title), h('p', {class: 'prose'}, plain(s)));
        const notes = h('div', {class: 'notes'}, text('使い方', p.instructions), text('メモとクレジット', p.notes));
        const talk = comments('projects', id, {open: p.comments}), list = h('div', {class: 'stack'}, skeleton(4)), next = h('aside', {class: 'section next', 'aria-labelledby': 'next-title'}, h('h2', {class: 'label', id: 'next-title'}, '次に遊ぶ'), list);
        undo.push(talk.dispose);
        el.replaceChildren(stage.el, headline, notes, talk.el, next);
        stage.layout();
        nextTo(p).then(l => { if (gone) return; if (l.length) list.replaceChildren(...l.slice(0, 8).map(c => card(c))); else next.remove(); }, () => { if (!gone) next.remove(); });
    }).catch(e => { if (!gone) el.replaceChildren(failed(e)); });
    return {title: '作品', name: 'project', el, ready, live: true, dispose: () => { gone = true; for (const f of undo) f(); }};
};
