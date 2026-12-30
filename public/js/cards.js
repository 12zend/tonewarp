// 作品の見出しと、その並べ方。
//   lead   左に大きく1つ、右に2つ。一覧の最初に置く
//   index  2列の見出し。小さな絵と題名を並べる
import {ago, count, failed, h, notice} from './dom.js';
import {has, t} from './i18n.js';
import {prefetch} from './load.js';

export const face = (user, size = 32) => {
    const letter = h('span', {class: 'face', style: `--size:${size}px`, 'aria-hidden': 'true'}, (user?.name || '?')[0].toUpperCase());
    if (user?.avatar) { const img = h('img', {src: user.avatar, alt: '', width: size, height: size, loading: 'lazy', decoding: 'async'}); img.addEventListener('error', () => img.remove());
        // 透けたアイコンの下に、代わりの文字が見えないようにする
        img.addEventListener('load', () => letter.classList.add('has-img')); letter.append(img); }
    return letter;
};
export const thumb = (src, eager = false) => {
    const box = h('div', {class: 'thumb'}), img = h('img', {src, alt: '', width: 480, height: 360, loading: eager ? 'eager' : 'lazy', decoding: 'async'});
    img.addEventListener('error', () => img.remove());
    box.append(img);
    return box;
};

/** 題名。空の作品もある */
export const titleOf = x => x.title || t('untitled');

/**
 * @param {object} c 作品
 * @param {{why?: {kind: string, name?: string}, onhide?: () => void, eager?: boolean, when?: boolean}} [opt]
 */
export const card = (c, {why, onhide, eager, when} = {}) => {
    const el = h('article', {class: 'card'},
        thumb(c.thumb, eager),
        h('div', {class: 'card-body'},
            h('h3', null, h('a', {class: 'cover', href: `/projects/${c.id}`}, titleOf(c))),
            h('p', {class: 'meta'}, c.author && h('a', {class: 'by', href: `/users/${c.author.name}`}, c.author.name), c.loves > 0 && h('span', null, t('love.n', {n: count(c.loves)})), when && c.shared && h('span', null, ago(c.shared))),
            why && has(`why.${why.kind}`) && h('p', {class: 'why'}, t(`why.${why.kind}`, why)),
            onhide && h('button', {class: 'link hide', 'aria-label': t('hide.of', {title: titleOf(c)}), onclick: onhide}, t('hide'))));
    // 開きそうになったら、本体を先に取りに行く
    let timer;
    el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') timer = setTimeout(() => prefetch(c.id), 180); });
    el.addEventListener('pointerleave', () => clearTimeout(timer));
    return el;
};
export const skeleton = n => Array.from({length: n}, () => h('div', {class: 'card is-loading', 'aria-hidden': 'true'}, h('div', {class: 'thumb'}), h('div', {class: 'card-body'}, h('i'), h('i'))));

/** 人。押すとその人のページへ */
export const person = u => h('a', {class: 'human', href: `/users/${u.name}`}, face(u, 44), h('span', null, u.name));
export const crowd = n => Array.from({length: n}, () => h('div', {class: 'human is-loading', 'aria-hidden': 'true'}, h('span', {class: 'face', style: '--size:44px'}), h('i')));

/** 最初の3つを大きく、残りを2列に */
export const compose = els => [h('div', {class: 'lead'}, els.slice(0, 3)), els.length > 3 && h('div', {class: 'index'}, els.slice(3))].filter(Boolean);

/** @param {{more?: [string, string], id?: string, action?: Element}} [opt] more: [行き先, 文字] */
export const section = (title, body, {more, id, action} = {}) => h('section', {class: 'section', id}, h('div', {class: 'section-head'}, h('h2', {class: 'label'}, title), action, more && h('a', {class: 'ghost', href: more[0]}, more[1])), body);
export const index = (items, opt) => h('div', {class: 'index'}, items.map(c => card(c, opt)));

/**
 * 続きを読める並び。load(offset) → {items, next}
 * @param {{render?: (x: object) => Element, empty?: Element, kind?: string, auto?: boolean, lead?: boolean, ghosts?: () => Element[]}} [opt]
 *   ghosts: 最初の1ページを待つ間に置くもの
 *   auto: 下まで来たら続きを勝手に読む。下に別のものがあるページでは、たどり着けなくなるので使わない / lead: 最初の3つを大きく見せる
 */
export const pager = (load, {render = x => card(x, {when: true}), empty = notice(t('nothing')), kind = 'index', auto = false, lead = false, ghosts = kind === 'index' ? () => skeleton(lead ? 7 : 6) : () => []} = {}) => {
    const top = lead && h('div', {class: 'lead'}), list = h('div', {class: kind}), foot = h('div', {class: 'more'}), el = h('div', {class: 'pager'}, top, list, foot), known = new Set();
    let next = 0, busy = false;
    const put = els => { const n = top ? Math.max(0, 3 - top.children.length) : 0; if (n) top.append(...els.slice(0, n)); list.append(...els.slice(n)); };
    const more = async () => {
        if (busy || next === null) return;
        busy = true; seen?.disconnect();
        const first = next === 0 && !known.size, wait = first ? ghosts() : [];
        put(wait); foot.replaceChildren(...(first ? [] : [h('p', {class: 'fine', role: 'status'}, t('loading'))]));
        try {
            const d = await load(next);
            // ページの間に順番が変わると、同じものがもう一度来る
            const fresh = d.items.filter(x => !known.has(x.id ?? x.name) && known.add(x.id ?? x.name));
            for (const w of wait) w.remove();
            put(fresh.map(render));
            next = d.next;
            foot.replaceChildren(...(next === null ? (known.size ? [] : [empty]) : [h('button', {class: 'btn', onclick: more}, t('more'))]));
            if (next !== null) seen?.observe(foot);
        } catch (e) {
            for (const w of wait) w.remove();
            foot.replaceChildren(failed(e, more));
        } finally { busy = false; }
    };
    const seen = auto && globalThis.IntersectionObserver ? new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) more(); }, {rootMargin: '500px'}) : null;
    return {el, list, first: more(), more};
};
