// 画面の組み立て。文字は必ずテキストとして入れる (innerHTML は使わない)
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
    search: 'M10.5 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.300 15.300L20.500 20.500',
    flag: 'M6 21V4M6 5c4-2.500 7 2.500 13 0v9c-6 2.500-9-2.500-13 0',
    stop: 'M8.500 3.500h7l5 5v7l-5 5h-7l-5-5v-7z',
    full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    heart: 'M12 20S4 15 4 9.300A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.300C20 15 12 20 12 20z',
    star: 'M12 3.800l2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z',
    eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z',
    remix: 'M4 8h11a5 5 0 0 1 0 10h-3M4 8l4-4M4 8l4 4',
    reply: 'M4 11h10a6 6 0 0 1 6 6v2M4 11l5-5M4 11l5 5',
    link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700L12 17',
    compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.500 8.500l-2 5-5 2 2-5z',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.500 2',
    close: 'M6 6l12 12M18 6L6 18', out: 'M9 5H5v14h4M14 8l4 4-4 4M18 12H9', open: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
    up: 'M12 19V6M6 12l6-6 6 6', down: 'M12 5v13M6 12l6 6 6-6', left: 'M19 12H6M12 6l-6 6 6 6', right: 'M5 12h13M12 6l6 6-6 6'
};
/** 飾りのアイコン。意味は隣の文字か aria-label で伝える */
export const icon = name => {
    const s = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', `icon i-${name}`); s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', ICONS[name]); s.append(p);
    return s;
};

const compact = new Intl.NumberFormat('ja', {notation: 'compact', maximumFractionDigits: 1});
export const count = n => compact.format(n || 0);

const UNITS = [['year', 31536e6], ['month', 2592e6], ['week', 6048e5], ['day', 864e5], ['hour', 36e5], ['minute', 6e4]];
const relative = new Intl.RelativeTimeFormat('ja', {numeric: 'auto'});
export const ago = (iso, now = Date.now()) => {
    const d = Date.parse(iso) - now;
    if (!Number.isFinite(d)) return '';
    for (const [u, ms] of UNITS) if (Math.abs(d) >= ms) return relative.format(Math.trunc(d / ms), u);
    return 'たった今';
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
export const failed = (e, retry) => notice('読み込めませんでした', e?.message || '通信に失敗しました。', retry && h('button', {class: 'btn', onclick: retry}, 'もう一度読み込む'));
