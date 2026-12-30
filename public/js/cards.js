// 作品の札と、その並び
import {ago, count, failed, h, icon, notice} from './dom.js';
import {prefetch} from './load.js';

export const face = (user, size = 28) => {
    const letter = h('span', {class: 'face', style: `--size:${size}px`, 'aria-hidden': 'true'}, (user?.name || '?')[0].toUpperCase());
    if (user?.avatar) { const img = h('img', {src: user.avatar, alt: '', width: size, height: size, loading: 'lazy', decoding: 'async'}); img.addEventListener('error', () => img.remove()); letter.append(img); }
    return letter;
};
export const thumb = (src, eager = false) => {
    const box = h('div', {class: 'thumb'}), img = h('img', {src, alt: '', width: 480, height: 360, loading: eager ? 'eager' : 'lazy', decoding: 'async'});
    img.addEventListener('error', () => { img.remove(); box.classList.add('is-blank'); });
    box.append(img);
    return box;
};

/**
 * @param {object} c 作品
 * @param {{why?: {kind: string, text: string}, onhide?: () => void, eager?: boolean, when?: boolean}} [opt]
 */
export const card = (c, {why, onhide, eager, when} = {}) => {
    const el = h('article', {class: 'card'},
        thumb(c.thumb, eager),
        h('div', {class: 'card-body'},
            why && h('p', {class: 'why', 'data-kind': why.kind}, why.text),
            h('h3', null, h('a', {class: 'cover', href: `/projects/${c.id}`}, c.title)),
            h('p', {class: 'meta'}, c.author && h('a', {class: 'by', href: `/users/${c.author.name}`}, c.author.name), c.loves > 0 && h('span', null, icon('heart'), h('span', {class: 'sr'}, '好き '), count(c.loves)), when && c.shared && h('span', null, ago(c.shared)))
        ),
        onhide && h('button', {class: 'hide', 'aria-label': `${c.title} をおすすめに出さない`, title: 'おすすめに出さない', onclick: onhide}, icon('close')));
    // 開きそうになったら、本体を先に取りに行く
    let timer;
    el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') timer = setTimeout(() => prefetch(c.id), 180); });
    el.addEventListener('pointerleave', () => clearTimeout(timer));
    return el;
};
export const skeleton = n => Array.from({length: n}, () => h('div', {class: 'card is-loading', 'aria-hidden': 'true'}, h('div', {class: 'thumb'}), h('div', {class: 'card-body'}, h('i'), h('i'))));

export const section = (title, body, {link, id} = {}) => h('section', {class: 'section', id}, h('div', {class: 'section-head'}, h('h2', null, title), link && h('a', {href: link[0]}, link[1])), body);
export const shelf = (items, opt) => h('div', {class: 'shelf', role: 'group', tabindex: '0', 'aria-label': opt?.label}, items.map(c => card(c, opt)));

/**
 * 続きを読める並び。load(offset) → {items, next}
 * @param {{render?: (x: object) => Element, empty?: Element, kind?: string, auto?: boolean}} [opt] auto: 下まで来たら続きを勝手に読む。下に別のものがあるページでは、たどり着けなくなるので使わない
 */
export const pager = (load, {render = x => card(x, {when: true}), empty = notice('まだ何もありません'), kind = 'grid', auto = false} = {}) => {
    const list = h('div', {class: kind}), foot = h('div', {class: 'more'}), el = h('div', null, list, foot), known = new Set();
    let next = 0, busy = false;
    const more = async () => {
        if (busy || next === null) return;
        busy = true; seen?.disconnect();
        const first = next === 0 && !known.size, wait = first && kind === 'grid' ? skeleton(12) : [];
        list.append(...wait); foot.replaceChildren(...(first ? [] : [h('p', {role: 'status'}, '読み込み中')]));
        try {
            const d = await load(next);
            // ページの間に順番が変わると、同じものがもう一度来る
            const fresh = d.items.filter(x => !known.has(x.id) && known.add(x.id));
            for (const w of wait) w.remove();
            list.append(...fresh.map(render));
            next = d.next;
            foot.replaceChildren(...(next === null ? (known.size ? [] : [empty]) : [h('button', {class: 'btn', onclick: more}, 'もっと見る')]));
            if (next !== null) seen?.observe(foot);
        } catch (e) {
            for (const w of wait) w.remove();
            foot.replaceChildren(failed(e, more));
        } finally { busy = false; }
    };
    const seen = auto && globalThis.IntersectionObserver ? new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) more(); }, {rootMargin: '500px'}) : null;
    return {el, list, first: more(), more};
};
