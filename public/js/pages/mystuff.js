// 私の作品: 自分の作品の一覧と、共有していない作品のページ。
// どちらも拡張機能が Scratch から直接受け取る。サーバーに聞かないこと、履歴やおすすめに混ぜないこと (おすすめは、題名のタグをサーバーで検索する)
import {account, openDialog, scratch, settled} from '../account.js';
import {pager, thumb, titleOf} from '../cards.js';
import {config} from '../config.js';
import {ago, count, failed, h, notice} from '../dom.js';
import {describe} from '../describe.js';
import {t} from '../i18n.js';
import {nav} from '../nav.js';
import {saveButton, supply} from '../sb3.js';
import {shareButton} from '../share.js';
import {createStage} from '../stage.js';
import {studioCard} from './home.js';
import {pick, tabs, url} from './lists.js';

const SHELVES = ['all', 'shared', 'unshared', 'studios'], SORTS = ['recent', 'title', 'views', 'loves'];

/** 共有していない作品の番号は # の後ろに書く。ここはブラウザーの外に出ない */
const pathOf = c => (c.shared ? `/projects/${c.id}` : `/mystuff/project#${c.id}`);
const item = c => h('article', {class: 'card'}, thumb(c.thumb), h('div', {class: 'card-body'},
    h('h3', null, h('a', {class: 'cover', href: pathOf(c)}, titleOf(c))),
    h('p', {class: 'meta'}, h('span', null, t(c.shared ? 'mine.shared' : 'mine.unshared')), c.shared && h('span', null, t('views.n', {n: count(c.views)})), c.shared && h('span', null, t('love.n', {n: count(c.loves)})), c.modified && h('span', null, t('mine.changed', {when: ago(c.modified)})))));

/** ログインしている間だけ中身を見せる。人が変わったら作り直す */
const guarded = (el, draw) => {
    let gone = false, last;
    const show = u => {
        const name = u?.name ?? null;
        if (gone || name === last) return;
        last = name;
        if (u) draw(u); else { draw(null); el.replaceChildren(notice(t('mine.login'), t('mine.login.why'), h('button', {class: 'btn', type: 'button', onclick: () => openDialog(t('mine.login.why'))}, t('login')))); }
    };
    if (account.user) show(account.user); else { el.replaceChildren(h('p', {class: 'fine', role: 'status'}, t('loading'))); settled.then(() => show(account.user)); }
    const undo = account.onchange(show);
    return () => { gone = true; undo(); };
};

export const stuff = ({query}) => {
    const shelves = SHELVES.map(k => [k, t(`shelf.${k}`)]), shelf = pick(query, 'shelf', shelves), sorts = SORTS.map(k => [k, t(`sort.${k}`)]), sort = pick(query, 'sort', sorts), body = h('div');
    const stop = guarded(body, u => { if (u) body.replaceChildren(pager(from => scratch.stuff(shelf, sort, from || 1), {auto: true, render: shelf === 'studios' ? studioCard : item, empty: notice(t('mine.none'))}).el); });
    return {
        title: t('mine'), name: 'mystuff', dispose: stop,
        el: h('div', {class: 'page'}, h('header', {class: 'opening'}, h('h1', {class: 'display'}, t('mine')),
            h('div', {class: 'filters'}, tabs(t('kind'), shelves, shelf, k => url('/mystuff', {shelf: k, sort: k === 'studios' ? '' : sort})), shelf !== 'studios' && tabs(t('order'), sorts, sort, k => url('/mystuff', {shelf, sort: k})),
                h('a', {class: 'btn jump', href: '/projects/editor'}, t('make')), h('a', {class: 'ghost', href: `${config.scratch}/mystuff/`, target: '_blank', rel: 'noopener'}, t('project.scratch')))), body)
    };
};

/** 共有していない、自分の作品 */
export const own = ({stage: make = createStage}) => {
    const id = Number(/^#([1-9]\d{0,14})$/.exec(location.hash)?.[1]), el = h('div', {class: 'page project'});
    let undo = [], turn = 0;
    const clear = () => { turn++; for (const f of undo) f(); undo = []; };
    const draw = async u => {
        clear();
        const now = turn;
        if (!u) return;
        el.replaceChildren(h('div', {class: 'player'}, h('div', {class: 'stage-tools'}), h('div', {class: 'stage-hold'})), h('header', {class: 'headline'}, h('h1', {class: 'display'}, t('loading'))));
        try {
            if (!id) throw new Error(t('api.missing'));
            const {project: p, shared, token} = await scratch.own(id);
            if (now !== turn) return;
            if (shared) { nav.go(`/projects/${id}`, {replace: true}); return; }
            document.title = `${titleOf(p)} - tonewarp`;
            // 札は数分で切れる。2度目からは、もらい直す
            let first = token;
            const goods = supply(id, async () => { const x = first ?? (await scratch.own(id)).token; first = null; return x; });
            const acts = h('div', {class: 'acts'}, h('a', {class: 'btn', href: `/projects/editor#${id}`}, t('inside')), shareButton(p, () => nav.go(`/projects/${id}`, {replace: true})), saveButton(p, goods.files), h('a', {class: 'ghost', href: `${config.scratch}/projects/${id}`, target: '_blank', rel: 'noopener'}, t('project.scratch')), h('a', {class: 'ghost', href: '/mystuff'}, t('mine')));
            const stage = make(p, {user: u, load: goods.load, secret: true, acts}), notes = describe(p, {secret: true});
            undo.push(stage.dispose, notes.dispose);
            el.replaceChildren(stage.el, h('header', {class: 'headline'}, h('h1', {class: 'display'}, titleOf(p)),
                h('p', {class: 'meta'}, h('span', null, t('mine.unshared')), p.modified && h('time', {datetime: p.modified}, t('mine.changed', {when: ago(p.modified)}))),
                h('p', {class: 'fine private'}, t('mine.private'))), notes.el);
            stage.layout();
        } catch (e) { if (now === turn) el.replaceChildren(failed(e, () => draw(account.user))); }
    };
    const stop = guarded(el, draw);
    return {title: t('mine'), name: 'project', el, live: true, hash: true, dispose: () => { stop(); clear(); }};
};
