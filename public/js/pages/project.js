// 作品のページ。左に作品・題名・コメント、右に使い方と次の作品
import {account, scratch, withAccount} from '../account.js';
import {get} from '../api.js';
import {card, face, skeleton, titleOf} from '../cards.js';
import {comments} from '../comments.js';
import {config} from '../config.js';
import {ago, count, failed, h, icon, toast} from '../dom.js';
import {nextTo} from '../feed.js';
import {t} from '../i18n.js';
import {describe} from '../describe.js';
import {edits} from '../edits.js';
import {nav} from '../nav.js';
import {remixButton} from '../remix.js';
import {saveButton, supply} from '../sb3.js';
import {createStage} from '../stage.js';
import {store} from '../store.js';

/** 好き・お気に入りのボタン。先に見た目を変え、だめなら戻す */
const toggle = (p, {path, kind, label, number}) => {
    let on = false, n = number, busy = false;
    const num = h('span', {class: 'num'}), b = h('button', {class: `btn mark m-${kind}`, title: label}, icon({love: 'heart', fave: 'star'}[kind]), num);
    const draw = () => { b.setAttribute('aria-pressed', String(on)); num.textContent = count(n); b.setAttribute('aria-label', `${label} ${count(n)}`); };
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
    const el = h('div', {class: 'page project'}, h('div', {class: 'player'}, h('div', {class: 'stage-tools'}), h('div', {class: 'stage-hold'})), h('header', {class: 'headline'}, h('h1', {class: 'display'}, t('loading'))));
    const undo = [];
    let gone = false;
    const ready = get(`/projects/${id}`, {after: edits.after(id)}).then(d => {
        if (gone) return;
        const p = edits.apply(id, d);
        document.title = `${titleOf(p)} - tonewarp`;
        const goods = supply(id);
        const love = toggle(p, {path: 'love', kind: 'love', label: t('love'), number: p.loves}), fave = toggle(p, {path: 'favorite', kind: 'fave', label: t('favorite'), number: p.faves});
        const mine = u => {
            if (!u) { love.know(false); fave.know(false); return; }
            scratch.mine(p.id).then(m => { if (gone) return; love.know(m.love); fave.know(m.fave); }, () => {});
        };
        mine(account.user); undo.push(account.onchange(mine));
        // sb3 の保存は自分の作品にだけ、リミックスは人の作品にだけ出す
        const keep = saveButton(p, goods.files), remix = remixButton(p, goods.files), whose = u => { const own = !!u && u.name.toLowerCase() === p.author?.name.toLowerCase(); keep.hidden = !own; remix.hidden = own; };
        whose(account.user); undo.push(account.onchange(whose));
        const copy = h('button', {class: 'ghost', onclick: async () => { try { await navigator.clipboard.writeText(location.origin + location.pathname); toast(t('project.copied')); } catch { toast(t('project.copy.failed')); } }}, t('project.copy'));
        const headline = h('header', {class: 'headline'},
            h('h1', {class: 'display'}, titleOf(p)),
            h('p', {class: 'meta'}, p.author && h('a', {class: 'author', href: `/users/${p.author.name}`}, face(p.author, 24), p.author.name), p.shared && h('time', {datetime: p.shared}, t('project.shared', {when: ago(p.shared)})), h('span', null, t('views.n', {n: count(p.views)})), h('span', null, t('remixes.n', {n: count(p.remixes)})), p.remixOf && h('a', {href: `/projects/${p.remixOf}`}, t('project.origin'))));
        const acts = h('div', {class: 'acts'}, h('a', {class: 'btn', href: `/projects/${p.id}/editor`}, t('inside')), remix, love.el, fave.el, copy, keep, h('a', {class: 'ghost', href: `${config.scratch}/projects/${p.id}`, target: '_blank', rel: 'noopener'}, t('project.scratch')));
        const stage = make(p, {user: account.user, load: goods.load, acts, onstart: () => store.opened(p), ontime: secs => store.played(p, secs)});
        undo.push(stage.dispose);
        const notes = describe(p);
        undo.push(notes.dispose);
        const talk = comments('projects', id, {open: p.comments}), list = h('div', {class: 'stack'}, skeleton(4)), next = h('aside', {class: 'section next', 'aria-labelledby': 'next-title'}, h('h2', {class: 'label', id: 'next-title'}, t('project.next')), list);
        undo.push(talk.dispose);
        el.replaceChildren(stage.el, headline, notes.el, talk.el, next);
        stage.layout();
        nextTo(p).then(l => { if (gone) return; if (l.length) list.replaceChildren(...l.slice(0, 8).map(c => card(c))); else next.remove(); }, () => { if (!gone) next.remove(); });
    }).catch(e => {
        if (gone) return;
        el.replaceChildren(failed(e));
        if (e.status !== 404) return;
        // 共有していない自分の作品なら、自分だけのページで開く
        const try_ = u => { if (u) scratch.own(Number(id)).then(d => { if (!gone && !d.shared) nav.go(`/mystuff/project#${id}`, {replace: true}); }, () => {}); };
        try_(account.user); undo.push(account.onchange(try_));
    });
    return {title: t('project'), name: 'project', el, ready, live: true, dispose: () => { gone = true; for (const f of undo) f(); }};
};
