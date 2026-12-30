// 作品のページ。左に作品・題名・コメント、右に使い方と次の作品
import {account, scratch, withAccount} from '../account.js';
import {get} from '../api.js';
import {card, face, skeleton, titleOf} from '../cards.js';
import {comments} from '../comments.js';
import {config} from '../config.js';
import {ago, count, failed, h, toast} from '../dom.js';
import {nextTo} from '../feed.js';
import {t} from '../i18n.js';
import {plain} from '../richtext.js';
import {createStage} from '../stage.js';
import {store} from '../store.js';

/** 好き・お気に入りのボタン。先に見た目を変え、だめなら戻す */
const toggle = (p, {path, kind, label, number}) => {
    let on = false, n = number, busy = false;
    const num = h('span', {class: 'num'}), b = h('button', {class: `btn mark m-${kind}`}, label, num);
    const draw = () => { b.setAttribute('aria-pressed', String(on)); num.textContent = count(n); };
    const put = x => { if (x !== on) { n += x ? 1 : -1; on = x; } draw(); };
    b.addEventListener('click', () => withAccount(t('mark.why', {what: label}), async () => {
        if (busy) return;
        busy = true;
        const was = on;
        put(!was);
        try { put(await scratch.mark(path, p.id, !was)); store.marked(p, kind, on); } catch (e) { put(was); toast(e.message); } finally { busy = false; }
    }));
    draw();
    // すでに押してあった分は、数に入っている
    return {el: b, know: x => { if (!busy) { on = x; draw(); } }};
};

export const project = ({params: [id], stage: make = createStage}) => {
    const el = h('div', {class: 'page project'}, h('div', {class: 'player'}, h('div', {class: 'stage-hold'})), h('header', {class: 'headline'}, h('h1', {class: 'display'}, t('loading'))));
    const undo = [];
    let gone = false;
    const ready = get(`/projects/${id}`).then(p => {
        if (gone) return;
        document.title = `${titleOf(p)} - tonewarp`;
        const stage = make(p, {user: account.user, onstart: () => store.opened(p), ontime: secs => store.played(p, secs)});
        undo.push(stage.dispose);
        const love = toggle(p, {path: 'love', kind: 'love', label: t('love'), number: p.loves}), fave = toggle(p, {path: 'favorite', kind: 'fave', label: t('favorite'), number: p.faves});
        const mine = u => {
            if (!u) { love.know(false); fave.know(false); return; }
            scratch.mine(p.id).then(m => { if (gone) return; love.know(m.love); fave.know(m.fave); }, () => {});
        };
        mine(account.user); undo.push(account.onchange(mine));
        const copy = h('button', {class: 'ghost', onclick: async () => { try { await navigator.clipboard.writeText(location.origin + location.pathname); toast(t('project.copied')); } catch { toast(t('project.copy.failed')); } }}, t('project.copy'));
        const headline = h('header', {class: 'headline'},
            h('h1', {class: 'display'}, titleOf(p)),
            h('p', {class: 'meta'}, p.author && h('a', {class: 'author', href: `/users/${p.author.name}`}, face(p.author, 24), p.author.name), p.shared && h('time', {datetime: p.shared}, t('project.shared', {when: ago(p.shared)})), h('span', null, t('views.n', {n: count(p.views)})), h('span', null, t('remixes.n', {n: count(p.remixes)})), p.remixOf && h('a', {href: `/projects/${p.remixOf}`}, t('project.origin'))),
            h('div', {class: 'acts'}, love.el, fave.el, copy, h('a', {class: 'ghost', href: `${config.scratch}/projects/${p.id}`, target: '_blank', rel: 'noopener'}, t('project.scratch'))));
        const text = (title, s) => s.trim() && h('div', null, h('h2', {class: 'label'}, title), h('p', {class: 'prose'}, plain(s)));
        const notes = h('div', {class: 'notes'}, text(t('project.how'), p.instructions), text(t('project.notes'), p.notes));
        const talk = comments('projects', id, {open: p.comments}), list = h('div', {class: 'stack'}, skeleton(4)), next = h('aside', {class: 'section next', 'aria-labelledby': 'next-title'}, h('h2', {class: 'label', id: 'next-title'}, t('project.next')), list);
        undo.push(talk.dispose);
        el.replaceChildren(stage.el, headline, notes, talk.el, next);
        stage.layout();
        nextTo(p).then(l => { if (gone) return; if (l.length) list.replaceChildren(...l.slice(0, 8).map(c => card(c))); else next.remove(); }, () => { if (!gone) next.remove(); });
    }).catch(e => { if (!gone) el.replaceChildren(failed(e)); });
    return {title: t('project'), name: 'project', el, ready, live: true, dispose: () => { gone = true; for (const f of undo) f(); }};
};
