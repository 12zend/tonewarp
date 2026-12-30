// コメントを読む・送る
import {account, withAccount} from './account.js';
import {get, post} from './api.js';
import {face, pager} from './cards.js';
import {ago, h, icon, notice, toast} from './dom.js';
import {comment as rich} from './richtext.js';

const MAX = 500;

/**
 * 送る欄。送れなかったときは、書いた文を残す
 * @param {{path: string, parent?: number, to?: number | null, label: string, onsent: (c: object) => void, focus?: boolean}} opt
 */
export const composer = ({path, parent, to, label, onsent, focus}) => {
    const text = h('textarea', {rows: 2, placeholder: label, 'aria-label': label}), left = h('span', {class: 'left'}, String(MAX)), send = h('button', {class: 'btn go', disabled: true}, '送信');
    const error = h('p', {class: 'form-error', role: 'alert'}), who = h('span', {class: 'who'});
    const size = () => [...text.value.trim()].length;
    let busy = false;
    const check = () => { const n = size(); left.textContent = String(MAX - n); left.classList.toggle('over', n > MAX); send.disabled = busy || !n || n > MAX; };
    text.addEventListener('input', check);
    const form = h('form', {class: 'composer', onsubmit: async e => {
        e.preventDefault();
        if (busy || !size() || size() > MAX) return;
        await withAccount('コメントは、あなたの Scratch アカウントで送られます。', async () => {
            busy = true; check(); error.textContent = ''; send.textContent = '送信中';
            try {
                const {comment} = await post(path, {content: text.value, parent: parent ?? null, to: to ?? null});
                text.value = ''; onsent(comment); toast('コメントを送りました。');
            } catch (x) { error.textContent = x.message; } finally { busy = false; send.textContent = '送信'; check(); }
        });
    }}, text, h('div', {class: 'row'}, who, left, send), error);
    const name = u => { who.textContent = u ? `${u.name} として送信` : 'つなぐと送信できます'; };
    name(account.user);
    form.dispose = account.onchange(name);
    if (focus) requestAnimationFrame(() => text.focus());
    return form;
};

/** @param {'projects' | 'studios'} kind */
export const comments = (kind, id, {open = true, title = 'コメント'} = {}) => {
    const base = `/${kind}/${id}/comments`, undo = [];
    const one = (c, root) => {
        const replies = h('div', {class: 'replies'}), box = h('div');
        let shown = false;
        const show = () => {
            if (shown) return;
            shown = true; more?.remove();
            replies.append(pager(offset => get(`${base}/${c.id}/replies`, {offset}), {kind: 'thread', render: x => one(x, c), empty: h('span')}).el);
        };
        const more = !root && c.replies > 0 && h('button', {class: 'link', onclick: show}, `返信 ${c.replies} 件を見る`);
        const answer = open && h('button', {class: 'link', onclick: () => {
            if (box.firstChild) { box.firstChild.dispose(); box.replaceChildren(); return; }
            const form = composer({path: base, parent: (root || c).id, to: c.author.id, label: `${c.author.name} さんに返信`, focus: true, onsent: x => { form.dispose(); box.replaceChildren(); (root ? el.parentElement : replies).append(one(x, root || c)); }});
            undo.push(form.dispose); box.append(form);
        }}, icon('reply'), '返信');
        const el = h('article', {class: 'comment', id: `comment-${c.id}`}, h('a', {href: `/users/${c.author.name}`, tabindex: '-1', 'aria-hidden': 'true'}, face(c.author, root ? 28 : 36)),
            h('div', null, h('p', {class: 'comment-head'}, h('a', {href: `/users/${c.author.name}`}, c.author.name), c.author.team && h('span', {class: 'badge'}, 'Scratch チーム'), h('time', {datetime: c.at}, ago(c.at))), h('p', {class: 'comment-text'}, rich(c.html)), h('div', {class: 'row'}, answer, more), box, replies));
        return el;
    };
    const list = pager(offset => get(base, {offset}), {kind: 'thread', render: c => one(c, null), empty: notice('コメントはまだありません', open ? '最初の感想を書いてみませんか。' : '')});
    const form = open ? composer({path: base, label: '感想を書く', onsent: c => { list.list.prepend(one(c, null)); list.el.querySelector('.notice')?.remove(); }}) : h('p', {class: 'fine'}, 'ここではコメントが閉じられています。');
    if (form.dispose) undo.push(form.dispose);
    return {el: h('section', {class: 'section comments'}, h('h2', null, title), form, list.el), dispose: () => { for (const f of undo) f(); }, first: list.first};
};
