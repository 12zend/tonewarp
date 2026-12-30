// 作品の「使い方」と「メモとクレジット」。自分の作品なら、ここで書き直せる
import {account, scratch} from './account.js';
import {h, toast} from './dom.js';
import {drafts, edits} from './edits.js';
import {t} from './i18n.js';
import {plain} from './richtext.js';

/** Scratch の画面と同じ上限 */
const MAX = 5000;
const lines = s => s.replace(/\r\n?/g, '\n');
const same = (a, b) => a?.toLowerCase() === b?.toLowerCase();

/**
 * 1つの欄
 * @param {{id: number, author: {name: string} | null}} p
 * @param {boolean} secret 共有していない作品。直した文を、このブラウザーに残さない
 * @param {'instructions' | 'description'} field Scratch での名前。description は「メモとクレジット」
 */
const block = (p, field, title, first, secret) => {
    let text = first, form = null, busy = false;
    const words = h('p', {class: 'prose'}), edit = h('button', {class: 'link', type: 'button', hidden: true, 'aria-label': t('edit.of', {what: title}), onclick: () => open()}, t('edit'));
    const el = h('div', null, h('div', {class: 'notes-head'}, h('h2', {class: 'label'}, title), edit), words);
    const owner = () => !!p.author && same(account.user?.name, p.author.name);
    const draw = () => {
        const mine = owner();
        edit.hidden = !mine || !!form; words.hidden = !!form; el.hidden = !text.trim() && !mine && !form;
        words.classList.toggle('empty', !text.trim());
        words.replaceChildren(...(text.trim() ? plain(text) : [t('edit.empty')]));
    };
    const close = () => { form?.remove(); form = null; draw(); };

    const open = async () => {
        if (busy) return;
        busy = true; edit.disabled = true;
        let base;
        try {
            // 上書きになるので、書き始める前に Scratch の今の文を読む
            const now = await scratch.text(p.id);
            base = now[field]; text = base;
        } catch (e) { toast(e.message); return; } finally { busy = false; edit.disabled = false; }

        const draft = drafts.get(p.id, field), kept = draft && draft.text !== lines(base);
        const area = h('textarea', {rows: 8, 'aria-label': title}), left = h('span', {class: 'left'}), error = h('p', {class: 'form-error', role: 'alert'}), note = h('div', {class: 'edit-note'});
        const save = h('button', {class: 'btn'}, t('edit.save'));
        area.value = kept ? draft.text : base;
        const changed = () => area.value !== lines(base);
        const check = () => { const n = MAX - area.value.length; left.textContent = String(n); left.classList.toggle('over', n < 0); save.disabled = busy || n < 0; };
        const keep = () => { if (changed()) drafts.set(p.id, field, {text: area.value, base}); else drafts.drop(p.id, field); };
        /** Scratch のほうの文も変わっていたとき。両方を見せて、選んでもらう */
        const clash = now => note.replaceChildren(h('p', {class: 'fine'}, t('edit.clash')), h('p', {class: 'prose quote', tabindex: '0'}, now || t('edit.empty')), reset);
        const reset = h('button', {class: 'link', type: 'button', onclick: () => { area.value = base; drafts.drop(p.id, field); note.replaceChildren(); check(); area.focus(); }}, t('edit.reset'));
        area.addEventListener('input', () => { check(); keep(); });
        form = h('form', {class: 'composer', onsubmit: async e => {
            e.preventDefault();
            if (busy || area.value.length > MAX) return;
            if (!changed()) { drafts.drop(p.id, field); close(); return; }
            busy = true; check(); area.readOnly = true; error.textContent = ''; save.textContent = t('edit.saving');
            try {
                const d = await scratch.describe(p.id, field, area.value, base);
                text = d.text; drafts.drop(p.id, field); if (!secret) edits.saved(p.id, {[field === 'description' ? 'notes' : field]: d.text}, d.at);
                close(); edit.focus(); toast(t('edit.saved'));
            } catch (x) {
                error.textContent = x.message;
                if (x.code === 'conflict') { base = x.now; text = base; clash(base); }
                keep();
            } finally { busy = false; area.readOnly = false; save.textContent = t('edit.save'); check(); }
        }}, area, note, h('div', {class: 'row'}, h('button', {class: 'ghost', type: 'button', onclick: () => { if (busy) return; const unsaved = changed(); keep(); close(); edit.focus(); if (unsaved) toast(t('edit.kept')); }}, t('edit.cancel')), left, save), error);
        if (kept && draft.base !== base) clash(base); else if (kept) note.append(h('p', {class: 'fine'}, t('edit.restored')), reset);
        el.append(form); draw(); check(); area.focus();
    };
    draw();
    return {el, draw, close};
};

/** @param {object} p shape.project の形 */
export const describe = (p, {secret = false} = {}) => {
    const all = [block(p, 'instructions', t('project.how'), p.instructions, secret), block(p, 'description', t('project.notes'), p.notes, secret)];
    const el = h('div', {class: 'notes'}, all.map(b => b.el));
    // ログアウトしたら閉じる。書きかけは残る
    const undo = account.onchange(u => { for (const b of all) if (u) b.draw(); else b.close(); });
    return {el, dispose: undo};
};
