// コメントを読む・送る
import {account, scratch, withAccount} from './account.js';
import {get} from './api.js';
import {face, pager} from './cards.js';
import {ago, h, notice, toast} from './dom.js';
import {t} from './i18n.js';
import {profileComments} from './profile-comments.js';
import {comment as rich} from './richtext.js';

const MAX = 500;

/**
 * 送る欄。送れなかったときは、書いた文を残す
 * @param {{kind: 'project' | 'studio' | 'user', id: number | string, parent?: number, to?: number | null, label: string, onsent: (c: object) => void, focus?: boolean}} opt
 */
export const composer = ({kind, id, parent, to, label, onsent, focus}) => {
    const text = h('textarea', {rows: 2, placeholder: label, 'aria-label': label}), left = h('span', {class: 'left'}, String(MAX)), send = h('button', {class: 'btn', disabled: true}, t('comment.send'));
    const error = h('p', {class: 'form-error', role: 'alert'}), who = h('span', {class: 'who'});
    const size = () => [...text.value.trim()].length;
    let busy = false;
    const check = () => { const n = size(); left.textContent = String(MAX - n); left.classList.toggle('over', n > MAX); send.disabled = busy || !n || n > MAX; };
    text.addEventListener('input', check);
    const form = h('form', {class: 'composer', onsubmit: async e => {
        e.preventDefault();
        if (busy || !size() || size() > MAX) return;
        await withAccount(t('comment.why'), async () => {
            busy = true; check(); error.textContent = ''; send.textContent = t('comment.sending');
            try {
                const comment = await scratch.comment(kind, id, {content: text.value, parent, to});
                text.value = ''; onsent(comment); toast(t('comment.sent'));
            } catch (x) { error.textContent = x.message; } finally { busy = false; send.textContent = t('comment.send'); check(); }
        });
    }}, text, h('div', {class: 'row'}, who, left, send), error);
    const name = u => { who.textContent = u ? t('comment.as', {name: u.name}) : t('comment.login'); };
    name(account.user);
    form.dispose = account.onchange(name);
    if (focus) requestAnimationFrame(() => text.focus());
    return form;
};

/**
 * @param {'projects' | 'studios' | 'users'} kind
 * @param {number | string} id 利用者のときは名前
 */
export const comments = (kind, id, {open = true, title = t('comments')} = {}) => {
    const base = `/${kind}/${id}/comments`, place = {kind: kind.slice(0, -1), id: kind === 'users' ? id : Number(id)}, undo = [];
    /** 1ページ分を読む。プロフィールだけは、数え方と形が違い、返信も一緒に来る */
    const load = async at => { const d = await get(base, kind === 'users' ? {page: at} : {offset: at}); return kind === 'users' ? {items: profileComments(d.html), next: d.next} : d; };
    const loadReplies = async (c, offset) => (c.thread ? {items: c.thread, next: null} : get(`${base}/${c.id}/replies`, {offset}));
    const one = (c, root) => {
        const replies = h('div', {class: 'replies'}), box = h('div');
        let shown = false;
        const show = () => {
            if (shown) return;
            shown = true; more?.remove();
            replies.append(pager(offset => loadReplies(c, offset), {kind: 'thread', render: x => one(x, c), empty: h('span')}).el);
        };
        const more = !root && c.replies > 0 && h('button', {class: 'link', onclick: show}, t('comment.replies', {n: c.replies}));
        const answer = open && h('button', {class: 'link', onclick: () => {
            if (box.firstChild) { box.firstChild.dispose(); box.replaceChildren(); return; }
            const form = composer({...place, parent: (root || c).id, to: c.author.id, label: t('comment.to', {name: c.author.name}), focus: true, onsent: x => { form.dispose(); box.replaceChildren(); (root ? el.parentElement : replies).append(one(x, root || c)); }});
            undo.push(form.dispose); box.append(form);
        }}, t('comment.reply'));
        const el = h('article', {class: 'comment', id: `comment-${c.id}`}, h('a', {href: `/users/${c.author.name}`, tabindex: '-1', 'aria-hidden': 'true'}, face(c.author, 32)),
            h('div', null, h('p', {class: 'comment-head'}, h('a', {href: `/users/${c.author.name}`}, c.author.name), c.author.team && h('span', {class: 'team'}, t('team')), h('time', {datetime: c.at}, ago(c.at))), h('p', {class: 'comment-text'}, rich(c.html)), h('div', {class: 'row'}, answer, more), box, replies));
        return el;
    };
    const list = pager(load, {kind: 'thread', render: c => one(c, null), empty: notice(t('comments.none'))});
    const form = open ? composer({...place, label: t('comment.write'), onsent: c => { list.list.prepend(one(c, null)); list.el.querySelector('.notice')?.remove(); }}) : h('p', {class: 'fine'}, t('comments.closed'));
    if (form.dispose) undo.push(form.dispose);
    return {el: h('section', {class: 'section comments'}, h('h2', {class: 'label'}, title), form, list.el), dispose: () => { for (const f of undo) f(); }, first: list.first};
};
