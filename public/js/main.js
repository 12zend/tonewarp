// 入口: 上の帯・ページの切り替え・Service Worker
import {account, openDialog, signOut, startAccount} from './account.js';
import {face} from './cards.js';
import {config} from './config.js';
import {h, icon, notice} from './dom.js';
import {inside} from './richtext.js';
import {home} from './pages/home.js';
import {explore, search, studio, user} from './pages/lists.js';
import {about, history as past} from './pages/more.js';
import {check} from './pages/check.js';
import {project} from './pages/project.js';

const ROUTES = [
    [/^\/$/, home], [/^\/explore$/, explore], [/^\/search$/, search], [/^\/history$/, past], [/^\/about$/, about], [/^\/check$/, check],
    [/^\/projects\/(\d+)$/, project], [/^\/users\/([\w-]+)$/, user], [/^\/studios\/(\d+)$/, studio]
];
const main = document.getElementById('main');

// --- ページの切り替え ---
/** 戻ったときに、そのまま見せるページ。遊ぶ画面は動き続けると困るので残さない */
const kept = new Map(), KEEP = 6;
let now = null, serial = 0;
history.scrollRestoration = 'manual';

const leave = () => {
    if (!now) return;
    now.y = scrollY;
    if (now.page.live) now.page.dispose?.();
    else {
        kept.set(now.key, now);
        for (const [k, v] of kept) { if (kept.size <= KEEP) break; v.page.dispose?.(); kept.delete(k); }
    }
};
const show = ({key, back = false}) => {
    leave();
    const path = location.pathname.replace(/(.)\/+$/, '$1'), old = back ? kept.get(key) : null;
    if (old) {
        kept.delete(key); now = old;
        main.replaceChildren(old.page.el); scrollTo(0, old.y); old.page.onreturn?.();
    } else {
        let page = null;
        for (const [re, make] of ROUTES) { const m = re.exec(path); if (m) { page = make({params: m.slice(1), query: new URLSearchParams(location.search)}); break; } }
        page ||= {title: '見つかりません', el: h('div', {class: 'page'}, notice('このページはありません', null, h('a', {class: 'btn', href: '/'}, 'トップへ')))};
        now = {key, page, y: 0};
        main.replaceChildren(page.el);
        const target = location.hash && document.getElementById(location.hash.slice(1));
        if (target) target.scrollIntoView(); else scrollTo(0, 0);
    }
    document.title = now.page.title ? `${now.page.title} - tonewarp` : 'tonewarp';
    for (const a of document.querySelectorAll('#top a[data-nav]')) { if (a.pathname === path) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
    box.value = path === '/search' ? new URLSearchParams(location.search).get('q') || '' : '';
};
export const go = (href, {replace = false} = {}) => {
    const url = new URL(href, location.href), key = replace && history.state?.key ? history.state.key : `${Date.now()}-${++serial}`;
    if (!replace && url.href === location.href) { scrollTo({top: 0, behavior: 'smooth'}); return; }
    if (replace) kept.delete(key);
    history[replace ? 'replaceState' : 'pushState']({key}, '', url);
    show({key});
    if (!replace) main.focus({preventScroll: true});
};
addEventListener('popstate', e => {
    // ページの中の移動 (#…) では作り直さない
    if (!e.state?.key) { history.replaceState({key: now.key}, ''); return; }
    show({key: e.state.key, back: true});
});
document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.origin !== location.origin) return;
    if (a.hash && a.pathname === location.pathname && a.search === location.search) return;
    e.preventDefault();
    go(a.href, {replace: a.hasAttribute('data-replace')});
});

// --- 上の帯 ---
const box = h('input', {type: 'search', name: 'q', placeholder: '作品を検索、または Scratch の URL', 'aria-label': '作品を検索', autocomplete: 'off', enterkeyhint: 'search', maxlength: 200});
const me = h('div', {class: 'me'});
const drawMe = u => me.replaceChildren(...(u ? [h('details', {class: 'menu'}, h('summary', {'aria-label': `${u.name} のメニュー`}, face(u, 32)), h('div', {class: 'menu-body'}, h('a', {href: `/users/${u.name}`}, u.name), h('button', {onclick: signOut}, icon('out'), 'ログアウト')))] : [h('button', {class: 'btn', onclick: () => openDialog()}, 'つなぐ')]));
account.onchange(drawMe); drawMe(null);
document.addEventListener('click', e => { const m = me.querySelector('details[open]'); if (m && (!m.contains(e.target) || e.target.closest('.menu-body'))) m.open = false; });
document.getElementById('top').append(
    h('a', {class: 'logo', href: '/', 'data-nav': true, 'aria-label': 'tonewarp トップ'}, h('img', {src: '/icon.svg', alt: '', width: 28, height: 28}), h('span', null, 'tonewarp')),
    h('form', {class: 'search', role: 'search', onsubmit: e => {
        e.preventDefault();
        const q = box.value.trim();
        if (!q) { box.focus(); return; }
        box.blur();
        go((/^https?:\/\//i.test(q) && inside(q)) || `/search?q=${encodeURIComponent(q)}`);
    }}, icon('search'), box),
    h('nav', {'aria-label': 'メイン'}, h('a', {href: '/explore', 'data-nav': true}, icon('compass'), h('span', null, 'さがす')), h('a', {href: '/history', 'data-nav': true}, icon('clock'), h('span', null, '履歴'))), me);
document.getElementById('foot').append(h('p', null, 'Scratch 公式のサイトではありません。'), h('nav', {'aria-label': 'フッター'}, h('a', {href: '/about'}, 'tonewarp について'), h('a', {href: config.scratch, target: '_blank', rel: 'noopener'}, 'Scratch')));
if (config.demo) document.body.prepend(h('p', {class: 'demo'}, 'デモ: 作品と人は架空です。送ったものはどこにも届きません。'));

// --- 始める ---
const key = history.state?.key || `${Date.now()}-0`;
history.replaceState({key}, '');
// 拡張機能の合図は、ページの読み込みの初めに付く
startAccount();
show({key});
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
