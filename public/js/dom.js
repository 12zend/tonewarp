// 画面の組み立て。文字は必ずテキストとして入れる (innerHTML は使わない)
import {lang, t} from './i18n.js';

const SVG = 'http://www.w3.org/2000/svg';

/**
 * h('a', {class: 'x', href: '/', onclick: f}, '文字', 要素, [配列], null)
 * props のうち on で始まるものはイベント、それ以外は属性。true は空の属性、false と null は付けない
 */
export const h = (tag, props, ...children) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
        if (v === null || v === undefined || v === false) continue;
        if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (k === 'value') el.value = v;
        else el.setAttribute(k, v === true ? '' : v);
    }
    add(el, children);
    return el;
};
export const add = (el, children) => {
    for (const c of children.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c);
    return el;
};

const ICONS = {search: 'M11 4 A7 7 0 1 0 11 18 A7 7 0 1 0 11 4 Z M16 16 L20.5 20.5', up: 'M12 19 V6 M6 12 L12 6 L18 12', look: 'M12 4 A8 8 0 1 0 12 20 A8 8 0 1 0 12 4 Z M12 4 V20 M12 8 H19 M12 12 H20 M12 16 H19'};
/** 飾りのアイコン。検索の入力欄と、文字の入らない狭い画面の上の帯だけで使い、ほかは文字だけにする。意味は隣の文字か aria-label で伝える */
export const icon = name => {
    const s = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', `icon i-${name}`); s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', ICONS[name]); s.append(p);
    return s;
};

const compact = new Intl.NumberFormat(lang, {notation: 'compact', maximumFractionDigits: 1});
export const count = n => compact.format(n || 0);

const UNITS = [['year', 31536e6], ['month', 2592e6], ['week', 6048e5], ['day', 864e5], ['hour', 36e5], ['minute', 6e4]];
const relative = new Intl.RelativeTimeFormat(lang, {numeric: 'auto'});
export const ago = (iso, now = Date.now()) => {
    const d = Date.parse(iso) - now;
    if (!Number.isFinite(d)) return '';
    for (const [u, ms] of UNITS) if (Math.abs(d) >= ms) return relative.format(Math.trunc(d / ms), u);
    return t('now');
};

let timer;
/** 画面の下に短く知らせる */
export const toast = text => {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = text; el.classList.add('on');
    clearTimeout(timer);
    timer = setTimeout(() => el.classList.remove('on'), 4000);
};

/** 読み込み中・失敗・空の表示。retry を渡すとやり直しのボタンが付く */
export const notice = (title, body, ...actions) => h('div', {class: 'notice'}, h('p', {class: 'notice-title'}, title), body && h('p', null, body), actions.length > 0 && h('div', {class: 'row'}, actions));
export const failed = (e, retry) => notice(t('failed'), e?.message || t('api.broken'), retry && h('button', {class: 'btn', onclick: retry}, t('retry')));
