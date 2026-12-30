// 他の人が書いた文章を、安全な部品だけで組み立て直す
import {h} from './dom.js';
import {config} from './config.js';

const TOKEN = /(https?:\/\/[^\s<>"'）」]+)|([@＠][\w-]{3,20}(?![\w-]))|([#＃][\p{L}\p{N}][\p{L}\p{N}\p{M}_ー-]{0,29})/gu;

/** Scratch の URL → tonewarp の中の場所。それ以外は null */
export const inside = url => {
    let u;
    try { u = new URL(url, 'https://scratch.mit.edu'); } catch { return null; }
    if (!/^https?:$/.test(u.protocol) || !/^(www\.)?scratch\.mit\.edu$/.test(u.hostname)) return null;
    const m = /^\/(projects|studios|users)\/([\w-]+)/.exec(u.pathname);
    return m && (m[1] === 'users' || /^\d+$/.test(m[2])) ? `/${m[1]}/${m[2]}` : null;
};

/** 説明文など、ただの文字。@名前・#タグ・Scratch の URL だけをリンクにする。ほかの URL は、飛び先が分からないので文字のまま */
export const plain = (text, {tags = true} = {}) => {
    const out = [];
    let at = 0;
    for (const m of text.matchAll(TOKEN)) {
        const before = text[m.index - 1], [all, url, name, tag] = m;
        const href = url ? inside(url) : before && /[\p{L}\p{N}_/]/u.test(before) ? null : name ? `/users/${name.slice(1)}` : tags && tag ? `/explore?tag=${encodeURIComponent(tag.slice(1))}` : null;
        if (!href) continue;
        out.push(text.slice(at, m.index), h('a', {href}, all));
        at = m.index + all.length;
    }
    out.push(text.slice(at));
    return out.filter(x => x !== '');
};

/** 絵文字の置き場所。古い口の HTML では、前に別の道が付くことがある */
const EMOJI = /\/images\/emoji\/[\w-]+\.(png|gif|svg)$/;
/** コメントの本文。Scratch が返す HTML から、文字・リンク・絵文字だけを拾う */
export const comment = html => {
    const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html'), out = [];
    const walk = node => {
        for (const n of node.childNodes) {
            if (n.nodeType === 3) { out.push(...plain(n.data, {tags: false})); continue; }
            if (n.nodeType !== 1) continue;
            const tag = n.localName;
            if (tag === 'br') out.push(h('br'));
            else if (tag === 'a') { const href = inside(n.getAttribute('href') || ''); out.push(href ? h('a', {href}, n.textContent) : n.textContent); }
            else if (tag === 'img') {
                let path = '';
                try { const u = new URL(n.getAttribute('src') || '', 'https://scratch.mit.edu'); if (/(^|\.)scratch\.mit\.edu$/.test(u.hostname)) path = EMOJI.exec(u.pathname)?.[0] || ''; } catch { /* 絵文字ではない */ }
                const alt = n.getAttribute('alt') || '';
                out.push(path ? h('img', {class: 'emoji', src: config.scratch + path, alt, width: 22, height: 22, loading: 'lazy'}) : alt);
            } else if (!['script', 'style', 'iframe', 'object', 'template'].includes(tag)) walk(n);
        }
    };
    walk(doc.body);
    return out;
};
