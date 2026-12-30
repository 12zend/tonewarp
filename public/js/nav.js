// ページの移動と、検索の入力欄。移動の中身は main.js が入れる
import {h, icon} from './dom.js';
import {t} from './i18n.js';
import {inside} from './richtext.js';

export const nav = {go: () => {}, /** 別の作りのページ (エディタ) へ */ leave: href => location.assign(href)};

/** 入力 → 行き先。Scratch の URL はそのページ、#タグ はタグの一覧、ほかは検索 */
export const destination = text => {
    const q = text.trim();
    if (!q) return null;
    if (/^https?:\/\//i.test(q)) { const at = inside(q); if (at) return at; }
    const tag = /^[#＃]([^\s#＃]+)$/.exec(q)?.[1];
    return tag ? `/explore?tag=${encodeURIComponent(tag)}` : `/search?q=${encodeURIComponent(q)}`;
};

/** @param {{class: string, value?: string, hint: string, send?: boolean}} opt send: 送るボタンを付ける */
export const searchBox = ({class: name, value = '', hint, send}) => {
    const box = h('input', {type: 'search', name: 'q', placeholder: hint, 'aria-label': t('box.label'), autocomplete: 'off', enterkeyhint: 'search', maxlength: 200, value});
    return h('form', {class: name, role: 'search', onsubmit: e => {
        e.preventDefault();
        const to = destination(box.value);
        if (to) { box.blur(); nav.go(to); } else box.focus();
    }}, icon('search'), box, send && h('button', {'aria-label': t('box.go')}, icon('up')));
};
