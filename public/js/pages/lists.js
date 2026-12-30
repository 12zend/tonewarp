// さがす・検索・利用者・スタジオ
import {account, withAccount} from '../account.js';
import {del, get, post} from '../api.js';
import {card, face, pager, section, thumb} from '../cards.js';
import {comments} from '../comments.js';
import {ago, count, failed, h, notice, toast} from '../dom.js';
import {plain} from '../richtext.js';
import {GENRES} from './home.js';

const tabs = (label, list, now, href) => h('nav', {class: 'tabs', 'aria-label': label}, list.map(([k, name]) => h('a', {href: href(k), 'aria-current': k === now ? 'page' : null, 'data-replace': true}, name)));
const pick = (q, name, list) => (list.some(([k]) => k === q.get(name)) ? q.get(name) : list[0][0]);
const url = (path, q) => { const s = new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString(); return path + (s ? `?${s}` : ''); };

export const explore = ({query}) => {
    const modes = [['trending', '伸びている'], ['popular', '人気'], ['recent', '新しい']], mode = pick(query, 'mode', modes), tag = (query.get('tag') || '').slice(0, 60);
    const known = GENRES.some(([t]) => t === tag);
    return {
        title: tag ? `#${tag}` : 'さがす',
        el: h('div', {class: 'page'}, h('h1', null, tag ? `#${tag}` : 'さがす'),
            h('nav', {class: 'chips', 'aria-label': 'ジャンル'}, [['', 'すべて'], ...(tag && !known ? [[tag, `#${tag}`]] : []), ...GENRES].map(([t, name]) => h('a', {class: 'chip', href: url('/explore', {tag: t, mode}), 'aria-current': t === tag ? 'page' : null, 'data-replace': true}, name))),
            tabs('並び順', modes, mode, k => url('/explore', {tag, mode: k})),
            pager(offset => get('/explore', {tag, mode, offset}), {auto: true}).el)
    };
};

const studioCard = s => h('article', {class: 'card studio'}, thumb(s.thumb), h('div', {class: 'card-body'}, h('h3', null, h('a', {class: 'cover', href: `/studios/${s.id}`}, s.title)), s.projects > 0 && h('p', {class: 'meta'}, `作品 ${count(s.projects)}`)));

export const search = ({query}) => {
    const q = (query.get('q') || '').trim().slice(0, 100), types = [['projects', '作品'], ['studios', 'スタジオ']], type = pick(query, 'type', types), modes = [['popular', '人気'], ['trending', '伸びている']], mode = pick(query, 'mode', modes);
    const id = /^\d{1,12}$/.exec(q)?.[0], name = /^@?([\w-]{3,20})$/.exec(q)?.[1];
    return {
        title: q ? `「${q}」の検索` : '検索',
        el: h('div', {class: 'page'}, h('h1', null, q ? `「${q}」` : '検索'),
            (id || name) && h('p', {class: 'jump'}, id && h('a', {href: `/projects/${id}`}, `作品番号 ${id} を開く`), !id && name && h('a', {href: `/users/${name}`}, `@${name} さんのページを開く`)),
            q && h('div', {class: 'row between'}, tabs('種類', types, type, k => url('/search', {q, type: k})), type === 'projects' && tabs('並び順', modes, mode, k => url('/search', {q, type, mode: k}))),
            q ? pager(offset => get('/search', {q, type, mode, offset}), {auto: true, render: type === 'studios' ? studioCard : undefined, empty: notice('見つかりませんでした', '言葉を短くするか、英語でも試してみてください。Scratch には英語の作品がたくさんあります。')}).el : notice('探したい言葉を入れてください'))
    };
};

export const user = ({params: [name]}) => {
    const head = h('div', {class: 'profile'}, h('h1', null, name)), follow = h('button', {class: 'btn', hidden: true});
    let on = false, gone = false;
    const draw = () => { follow.textContent = on ? 'フォロー中' : 'フォロー'; follow.setAttribute('aria-pressed', String(on)); };
    const state = async u => {
        follow.hidden = u?.name.toLowerCase() === name.toLowerCase(); on = false; draw();
        if (!u || follow.hidden) return;
        const {names} = await get('/me/following').catch(() => ({names: []}));
        if (!gone && account.user === u) { on = names.some(n => n.toLowerCase() === name.toLowerCase()); draw(); }
    };
    follow.addEventListener('click', () => withAccount(`${name} さんをフォローするには、アカウントが要ります。`, async () => {
        follow.disabled = true;
        try { ({on} = await (on ? del : post)(`/users/${name}/follow`)); draw(); } catch (e) { toast(e.message); } finally { follow.disabled = false; }
    }));
    get(`/users/${name}`).then(u => {
        if (gone) return;
        head.replaceChildren(face(u, 84), h('div', null, h('h1', null, u.name), h('p', {class: 'meta'}, u.team && h('span', {class: 'badge'}, 'Scratch チーム'), u.joined && `${ago(u.joined)}に参加`, u.country && h('span', null, u.country))), follow);
        const about = [['私について', u.bio], ['取り組んでいること', u.status]].filter(([, t]) => t.trim());
        head.after(...(about.length ? [h('div', {class: 'about'}, about.map(([t, s]) => h('div', null, h('h2', null, t), h('p', {class: 'prose'}, plain(s, {tags: false})))))] : []));
    }, e => { if (!gone) head.replaceChildren(failed(e)); });
    state(account.user);
    const undo = account.onchange(state);
    return {
        title: name, dispose: () => { gone = true; undo(); },
        el: h('div', {class: 'page'}, head, section('作品', pager(offset => get(`/users/${name}/projects`, {offset}), {empty: notice('共有している作品はありません')}).el), section('お気に入り', pager(offset => get(`/users/${name}/favorites`, {offset}), {empty: notice('お気に入りはまだありません')}).el))
    };
};

export const studio = ({params: [id]}) => {
    const head = h('div', {class: 'profile'}, h('h1', null, 'スタジオ')), talk = h('div');
    let gone = false, c = null;
    get(`/studios/${id}`).then(s => {
        if (gone) return;
        document.title = `${s.title} - tonewarp`;
        head.replaceChildren(h('div', {class: 'studio-face'}, thumb(s.thumb, true)), h('div', null, h('h1', null, s.title), h('p', {class: 'meta'}, h('span', null, `作品 ${count(s.projects)}`), h('span', null, `フォロワー ${count(s.followers)}`)), s.about && h('p', {class: 'prose'}, plain(s.about))));
        c = comments('studios', id, {open: s.comments}); talk.append(c.el);
    }, e => { if (!gone) head.replaceChildren(failed(e)); });
    return {title: 'スタジオ', el: h('div', {class: 'page'}, head, section('作品', pager(offset => get(`/studios/${id}/projects`, {offset}), {render: x => card(x)}).el), talk), dispose: () => { gone = true; c?.dispose(); }};
};
