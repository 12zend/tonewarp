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

const ICONS = {
    search: 'M11 4 A7 7 0 1 0 11 18 A7 7 0 1 0 11 4 Z M16 16 L20.5 20.5', up: 'M12 19 V6 M6 12 L12 6 L18 12',
    // 再生と停止。Scratch で見慣れた旗と八角形を、自分で描いたもの。色は文字に合わせる
    flag: 'M5 21 V4 C8 2.6 10.6 2.8 13 4.1 C15.4 5.4 17.6 5.5 20 4.4 V13.6 C17.6 14.7 15.4 14.6 13 13.3 C10.6 12 8 11.8 5 13.2', halt: 'M8.3 3 H15.7 L21 8.3 V15.7 L15.7 21 H8.3 L3 15.7 V8.3 Z',
    // 一時停止と再開。旗と停止に合わせて描いた
    pause: 'M5 4 H9.5 V20 H5 Z M14.5 4 H19 V20 H14.5 Z', play: 'M6.5 3.5 L20 12 L6.5 20.5 Z',
    // Lucide (https://lucide.dev) の sun、moon、heart、star、volume-2、volume-x。ISC、vendor/lucide/LICENSE.txt
    sun: 'M12 8 a4 4 0 1 0 0 8 a4 4 0 1 0 0 -8 M12 2 v2 M12 20 v2 M4.93 4.93 l1.41 1.41 M17.66 17.66 l1.41 1.41 M2 12 h2 M20 12 h2 M6.34 17.66 l-1.41 1.41 M19.07 4.93 l-1.41 1.41',
    moon: 'M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401',
    heart: 'M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5',
    loud: 'M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z M16 9a5 5 0 0 1 0 6 M19.364 18.364a9 9 0 0 0 0-12.728',
    mute: 'M11 4.702a.7.7 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.7.7 0 0 0 11 19.298z m5.5 9.798 5-5 m-5 0 5 5',
    star: 'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z'
};
/** アイコン。形だけで分かるもの (検索・旗・一時停止・停止・音量・配色・好き・お気に入り) にだけ使い、ほかは文字にする。意味は隣の文字か aria-label で伝える */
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
