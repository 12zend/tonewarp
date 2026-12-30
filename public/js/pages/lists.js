// さがす・検索・利用者・スタジオ
import {account, scratch, withAccount} from '../account.js';
import {get} from '../api.js';
import {card, crowd, face, pager, person, section, thumb, titleOf} from '../cards.js';
import {comments} from '../comments.js';
import {ago, count, failed, h, notice, toast} from '../dom.js';
import {t} from '../i18n.js';
import {searchBox} from '../nav.js';
import {plain} from '../richtext.js';
import {GENRES, studioCard} from './home.js';

export const tabs = (label, list, now, href) => h('nav', {class: 'tabs', 'aria-label': label}, list.map(([k, name]) => h('a', {class: 'ghost', href: href(k), 'aria-current': k === now ? 'page' : null, 'data-replace': true}, name)));
export const pick = (q, name, list) => (list.some(([k]) => k === q.get(name)) ? q.get(name) : list[0][0]);
export const url = (path, q) => { const s = new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString(); return path + (s ? `?${s}` : ''); };

export const explore = ({query}) => {
    const modes = ['trending', 'popular', 'recent'].map(k => [k, t(`mode.${k}`)]), mode = pick(query, 'mode', modes), tag = (query.get('tag') || '').slice(0, 60);
    const known = GENRES.find(([x]) => x === tag);
    return {
        title: tag ? `#${tag}` : t('explore'), name: 'explore',
        el: h('div', {class: 'page'}, h('header', {class: 'opening'}, h('h1', {class: 'display'}, known ? known[1] : tag ? `#${tag}` : t('explore.all')),
            h('nav', {class: 'chips', 'aria-label': t('genres')}, [['', t('genres.all')], ...(tag && !known ? [[tag, `#${tag}`]] : []), ...GENRES].map(([x, name]) => h('a', {class: 'btn chip', href: url('/explore', {tag: x, mode}), 'aria-current': x === tag ? 'page' : null, 'data-replace': true}, name))),
            tabs(t('order'), modes, mode, k => url('/explore', {tag, mode: k}))),
            pager(offset => get('/explore', {tag, mode, offset}), {auto: true, lead: true}).el)
    };
};

export const search = ({query}) => {
    const q = (query.get('q') || '').trim().slice(0, 100), types = ['projects', 'studios'].map(k => [k, t(`kind.${k}`)]), type = pick(query, 'type', types), modes = ['popular', 'trending'].map(k => [k, t(`mode.${k}`)]), mode = pick(query, 'mode', modes);
    const id = /^\d{1,12}$/.exec(q)?.[0], name = /^@?([\w-]{3,20})$/.exec(q)?.[1];
    return {
        title: q ? t('search.of', {q}) : t('search'), name: 'search',
        el: h('div', {class: 'page'}, h('header', {class: 'opening'}, h('h1', {class: 'sr'}, q ? t('search.of', {q}) : t('search')), searchBox({class: 'prompt', value: q, hint: t('box.hint'), send: true}),
            q && h('div', {class: 'filters'}, tabs(t('kind'), types, type, k => url('/search', {q, type: k})), type === 'projects' && tabs(t('order'), modes, mode, k => url('/search', {q, type, mode: k})),
                (id || name) && h('a', {class: 'ghost jump', href: id ? `/projects/${id}` : `/users/${name}`}, id ? t('search.id', {id}) : t('search.user', {name})))),
            q && pager(offset => get('/search', {q, type, mode, offset}), {auto: true, render: type === 'studios' ? studioCard : undefined, empty: notice(t('search.none', {q}), t('search.tip'))}).el)
    };
};

/** つながり。[種類, 名前, 数が分かったとき, いないとき, ページの題] */
const CIRCLES = [['followers', 'followers', 'followers.n', 'followers.none', 'followers.of'], ['following', 'following', 'following.n', 'following.none', 'following.of']];
/** 総数は取れたときだけ出す */
const sizes = name => get(`/users/${name}/circle`).catch(() => ({}));
const sized = ([kind, word, some], n) => (Number.isInteger(n[kind]) ? t(some, {n: count(n[kind])}) : t(word));
const BRIEF = 12;

/** 利用者のページに置く、最初の何人か */
const glimpse = (name, c) => {
    const [kind, word, , none] = c, body = h('div'), el = section(t(word), body, {more: [`/users/${name}/${kind}`, t('see.all')]}), all = el.querySelector('.ghost');
    const load = async () => {
        all.hidden = true;
        body.replaceChildren(h('div', {class: 'people brief'}, crowd(BRIEF)));
        try {
            const {items} = await get(`/users/${name}/${kind}`, {offset: 0});
            body.replaceChildren(items.length ? h('div', {class: 'people brief'}, items.slice(0, BRIEF).map(person)) : notice(t(none)));
            all.hidden = !items.length;
        } catch (e) { body.replaceChildren(failed(e, load)); }
    };
    load();
    return {el, size: n => { el.querySelector('.label').textContent = sized(c, n); }};
};

/** フォロワーとフォロー中の一覧 */
export const circle = ({params: [name, kind]}) => {
    const c = CIRCLES.find(x => x[0] === kind), link = h('a', {class: 'plain', href: `/users/${name}`}, name), head = h('div', {class: 'person'}, face({name}, 44), h('h1', {class: 'display'}, link));
    const nav = tabs(t('circle'), CIRCLES.map(x => [x[0], t(x[1])]), kind, k => `/users/${name}/${k}`), el = h('div', {class: 'page'});
    el.append(h('header', {class: 'opening'}, head, nav), pager(offset => get(`/users/${name}/${kind}`, {offset}), {kind: 'people', render: person, auto: true, ghosts: () => crowd(24), empty: notice(t(c[3]))}).el);
    let gone = false;
    get(`/users/${name}`).then(u => { if (gone) return; head.firstChild.replaceWith(face(u, 44)); link.textContent = u.name; }, e => { if (!gone && e.status === 404) el.replaceChildren(failed(e)); });
    sizes(name).then(n => { if (!gone) CIRCLES.forEach((x, i) => { nav.children[i].textContent = sized(x, n); }); });
    return {title: t(c[4], {name}), name: 'circle', el, dispose: () => { gone = true; }};
};

export const user = ({params: [name]}) => {
    const head = h('header', {class: 'opening'}, h('h1', {class: 'display'}, name)), follow = h('button', {class: 'btn', hidden: true}), talk = h('div', {class: 'slot narrow'});
    const near = CIRCLES.map(x => glimpse(name, x)), links = CIRCLES.map(x => h('a', {href: `/users/${name}/${x[0]}`}, t(x[1])));
    let on = false, gone = false, c = null;
    sizes(name).then(n => { if (!gone) CIRCLES.forEach((x, i) => { near[i].size(n); links[i].textContent = sized(x, n); }); });
    const draw = () => { follow.textContent = t(on ? 'follow.on' : 'follow'); follow.setAttribute('aria-pressed', String(on)); };
    const state = async u => {
        follow.hidden = u?.name.toLowerCase() === name.toLowerCase(); on = false; draw();
        if (!u || follow.hidden) return;
        const names = await scratch.following().catch(() => []);
        if (!gone && account.user === u) { on = names.some(n => n.toLowerCase() === name.toLowerCase()); draw(); }
    };
    follow.addEventListener('click', () => withAccount(t('follow.why', {name}), async () => {
        follow.disabled = true;
        try { on = await scratch.follow(name, !on); draw(); } catch (e) { toast(e.message); } finally { follow.disabled = false; }
    }));
    get(`/users/${name}`).then(u => {
        if (gone) return;
        head.replaceChildren(h('div', {class: 'person'}, face(u, 64), h('div', null, h('h1', {class: 'display'}, u.name), h('p', {class: 'meta'}, u.team && h('span', null, t('team')), u.country && h('span', null, u.country), u.joined && h('span', null, t('user.joined', {when: ago(u.joined)})), links)), follow));
        const about = [[t('user.about'), u.bio], [t('user.work'), u.status]].filter(([, s]) => s.trim());
        if (about.length) head.append(h('div', {class: 'about'}, about.map(([title, s]) => h('div', null, h('h2', {class: 'label'}, title), h('p', {class: 'prose'}, plain(s, {tags: false}))))));
        c = comments('users', u.name); talk.append(c.el);
    }, e => { if (!gone) head.replaceChildren(failed(e)); });
    state(account.user);
    const undo = account.onchange(state);
    return {
        title: name, name: 'user', dispose: () => { gone = true; undo(); c?.dispose(); },
        el: h('div', {class: 'page'}, head, section(t('user.projects'), pager(offset => get(`/users/${name}/projects`, {offset}), {empty: notice(t('user.projects.none'))}).el), section(t('user.favorites'), pager(offset => get(`/users/${name}/favorites`, {offset}), {empty: notice(t('user.favorites.none'))}).el), near.map(x => x.el), talk)
    };
};

export const studio = ({params: [id]}) => {
    const head = h('header', {class: 'opening'}, h('h1', {class: 'display'}, t('studio'))), talk = h('div', {class: 'slot narrow'});
    let gone = false, c = null;
    get(`/studios/${id}`).then(s => {
        if (gone) return;
        document.title = `${titleOf(s)} - tonewarp`;
        head.replaceChildren(h('div', {class: 'split'}, h('div', null, h('h1', {class: 'display'}, titleOf(s)), h('p', {class: 'meta'}, h('span', null, t('projects.n', {n: count(s.projects)})), h('span', null, t('followers.n', {n: count(s.followers)}))), s.about && h('p', {class: 'prose'}, plain(s.about))), thumb(s.thumb, true)));
        c = comments('studios', id, {open: s.comments}); talk.append(c.el);
    }, e => { if (!gone) head.replaceChildren(failed(e)); });
    return {title: t('studio'), name: 'studio', el: h('div', {class: 'page'}, head, section(t('studio.projects'), pager(offset => get(`/studios/${id}/projects`, {offset}), {render: x => card(x)}).el), talk), dispose: () => { gone = true; c?.dispose(); }};
};
