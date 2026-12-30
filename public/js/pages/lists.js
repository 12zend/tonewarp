// さがす・検索・利用者・スタジオ
import {account, withAccount} from '../account.js';
import {del, get, post} from '../api.js';
import {card, face, pager, section, thumb} from '../cards.js';
import {comments} from '../comments.js';
import {ago, count, failed, h, notice, toast} from '../dom.js';
import {searchBox} from '../nav.js';
import {plain} from '../richtext.js';
import {GENRES, studioCard} from './home.js';

const tabs = (label, list, now, href) => h('nav', {class: 'tabs', 'aria-label': label}, list.map(([k, name]) => h('a', {class: 'ghost', href: href(k), 'aria-current': k === now ? 'page' : null, 'data-replace': true}, name)));
const pick = (q, name, list) => (list.some(([k]) => k === q.get(name)) ? q.get(name) : list[0][0]);
const url = (path, q) => { const s = new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString(); return path + (s ? `?${s}` : ''); };

export const explore = ({query}) => {
    const modes = [['trending', '急上昇'], ['popular', '人気'], ['recent', '新しい']], mode = pick(query, 'mode', modes), tag = (query.get('tag') || '').slice(0, 60);
    const known = GENRES.find(([t]) => t === tag);
    return {
        title: tag ? `#${tag}` : 'さがす', name: 'explore',
        el: h('div', {class: 'page'}, h('header', {class: 'opening'}, h('h1', {class: 'display'}, known ? known[1] : tag ? `#${tag}` : 'すべての作品'),
            h('nav', {class: 'chips', 'aria-label': 'ジャンル'}, [['', 'すべて'], ...(tag && !known ? [[tag, `#${tag}`]] : []), ...GENRES].map(([t, name]) => h('a', {class: 'btn chip', href: url('/explore', {tag: t, mode}), 'aria-current': t === tag ? 'page' : null, 'data-replace': true}, name))),
            tabs('並び順', modes, mode, k => url('/explore', {tag, mode: k}))),
            pager(offset => get('/explore', {tag, mode, offset}), {auto: true, lead: true}).el)
    };
};

export const search = ({query}) => {
    const q = (query.get('q') || '').trim().slice(0, 100), types = [['projects', '作品'], ['studios', 'スタジオ']], type = pick(query, 'type', types), modes = [['popular', '人気'], ['trending', '急上昇']], mode = pick(query, 'mode', modes);
    const id = /^\d{1,12}$/.exec(q)?.[0], name = /^@?([\w-]{3,20})$/.exec(q)?.[1];
    return {
        title: q ? `「${q}」の検索` : '検索', name: 'search',
        el: h('div', {class: 'page'}, h('header', {class: 'opening'}, h('h1', {class: 'sr'}, q ? `「${q}」の検索` : '検索'), searchBox({class: 'prompt', value: q, hint: '作品名、#タグ、Scratch の URL', send: true}),
            q && h('div', {class: 'filters'}, tabs('種類', types, type, k => url('/search', {q, type: k})), type === 'projects' && tabs('並び順', modes, mode, k => url('/search', {q, type, mode: k})),
                (id || name) && h('a', {class: 'ghost jump', href: id ? `/projects/${id}` : `/users/${name}`}, id ? `作品番号 ${id} を開く` : `ユーザー ${name} を開く`))),
            q && pager(offset => get('/search', {q, type, mode, offset}), {auto: true, render: type === 'studios' ? studioCard : undefined, empty: notice(`「${q}」は見つかりませんでした`, '英語の言葉にすると見つかることがあります。')}).el)
    };
};

export const user = ({params: [name]}) => {
    const head = h('header', {class: 'opening'}, h('h1', {class: 'display'}, name)), follow = h('button', {class: 'btn', hidden: true});
    let on = false, gone = false;
    const draw = () => { follow.textContent = on ? 'フォロー中' : 'フォロー'; follow.setAttribute('aria-pressed', String(on)); };
    const state = async u => {
        follow.hidden = u?.name.toLowerCase() === name.toLowerCase(); on = false; draw();
        if (!u || follow.hidden) return;
        const {names} = await get('/me/following').catch(() => ({names: []}));
        if (!gone && account.user === u) { on = names.some(n => n.toLowerCase() === name.toLowerCase()); draw(); }
    };
    follow.addEventListener('click', () => withAccount(`${name} をフォローするにはログインが必要です。`, async () => {
        follow.disabled = true;
        try { ({on} = await (on ? del : post)(`/users/${name}/follow`)); draw(); } catch (e) { toast(e.message); } finally { follow.disabled = false; }
    }));
    get(`/users/${name}`).then(u => {
        if (gone) return;
        head.replaceChildren(h('div', {class: 'person'}, face(u, 64), h('div', null, h('h1', {class: 'display'}, u.name), h('p', {class: 'meta'}, u.team && h('span', null, 'Scratch チーム'), u.country && h('span', null, u.country), u.joined && h('span', null, `${ago(u.joined)}に登録`))), follow));
        const about = [['私について', u.bio], ['取り組んでいること', u.status]].filter(([, t]) => t.trim());
        if (about.length) head.append(h('div', {class: 'about'}, about.map(([t, s]) => h('div', null, h('h2', {class: 'label'}, t), h('p', {class: 'prose'}, plain(s, {tags: false}))))));
    }, e => { if (!gone) head.replaceChildren(failed(e)); });
    state(account.user);
    const undo = account.onchange(state);
    return {
        title: name, name: 'user', dispose: () => { gone = true; undo(); },
        el: h('div', {class: 'page'}, head, section('共有している作品', pager(offset => get(`/users/${name}/projects`, {offset}), {empty: notice('共有している作品はありません')}).el), section('お気に入り', pager(offset => get(`/users/${name}/favorites`, {offset}), {empty: notice('お気に入りはありません')}).el))
    };
};

export const studio = ({params: [id]}) => {
    const head = h('header', {class: 'opening'}, h('h1', {class: 'display'}, 'スタジオ')), talk = h('div', {class: 'slot narrow'});
    let gone = false, c = null;
    get(`/studios/${id}`).then(s => {
        if (gone) return;
        document.title = `${s.title} - tonewarp`;
        head.replaceChildren(h('div', {class: 'split'}, h('div', null, h('h1', {class: 'display'}, s.title), h('p', {class: 'meta'}, h('span', null, `作品 ${count(s.projects)}`), h('span', null, `フォロワー ${count(s.followers)}`)), s.about && h('p', {class: 'prose'}, plain(s.about))), thumb(s.thumb, true)));
        c = comments('studios', id, {open: s.comments}); talk.append(c.el);
    }, e => { if (!gone) head.replaceChildren(failed(e)); });
    return {title: 'スタジオ', name: 'studio', el: h('div', {class: 'page'}, head, section('作品', pager(offset => get(`/studios/${id}/projects`, {offset}), {render: x => card(x)}).el), talk), dispose: () => { gone = true; c?.dispose(); }};
};
