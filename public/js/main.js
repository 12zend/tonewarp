// 入口: 上の帯・ページの切り替え・Service Worker
import {account, openDialog, signOut, startAccount} from './account.js';
import {face} from './cards.js';
import {config} from './config.js';
import {h, icon, notice} from './dom.js';
import {lang, t} from './i18n.js';
import {nav, searchBox} from './nav.js';
import {home} from './pages/home.js';
import {explore, search, studio, user} from './pages/lists.js';
import {about, history as past} from './pages/more.js';
import {check} from './pages/check.js';
import {setLang, setTheme, theme} from './prefs.js';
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
        page ||= {title: t('missing.title'), name: 'missing', el: h('div', {class: 'page'}, notice(t('missing'), null, h('a', {class: 'btn', href: '/'}, t('missing.home'))))};
        now = {key, page, y: 0};
        main.replaceChildren(page.el);
        const target = location.hash && document.getElementById(location.hash.slice(1));
        if (target) target.scrollIntoView(); else scrollTo(0, 0);
    }
    document.body.dataset.page = now.page.name;
    document.title = now.page.title ? `${now.page.title} - tonewarp` : 'tonewarp';
    for (const a of document.querySelectorAll('#top a[data-nav]')) { if (a.pathname === path) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
    box.value = '';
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
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.origin !== location.origin || a.pathname === '/privacy') return;
    if (a.hash && a.pathname === location.pathname && a.search === location.search) return;
    e.preventDefault();
    go(a.href, {replace: a.hasAttribute('data-replace')});
});

nav.go = go;

// --- 上の帯と下の帯 ---
const finder = searchBox({class: 'search', hint: t('search')}), box = finder.querySelector('input');
const me = h('div', {class: 'me'});
const drawMe = u => me.replaceChildren(u ? h('details', {class: 'menu'}, h('summary', {class: 'ghost', 'aria-label': t('menu.of', {name: u.name})}, face(u, 24), h('span', null, u.name)), h('div', {class: 'menu-body'}, h('a', {class: 'ghost', href: `/users/${u.name}`}, t('profile')), h('button', {class: 'ghost', onclick: signOut}, t('logout')))) : h('button', {class: 'btn', onclick: () => openDialog()}, t('login')));
account.onchange(drawMe); drawMe(null);
/** 1つだけ選ぶボタンの並び */
const choice = (title, list, now, onpick) => {
    const all = list.map(([v, name]) => h('button', {class: 'ghost', 'aria-pressed': String(v === now), onclick: () => { for (const [i, b] of all.entries()) b.setAttribute('aria-pressed', String(list[i][0] === v)); onpick(v); }}, name));
    return h('div', {role: 'group', 'aria-label': title}, h('p', {class: 'label'}, title), all);
};
const look = h('details', {class: 'menu look'}, h('summary', {class: 'ghost', 'aria-label': t('look.label')}, icon('look'), h('span', null, t('look'))),
    h('div', {class: 'menu-body'}, choice(t('theme'), [['', t('theme.auto')], ['light', t('theme.light')], ['dark', t('theme.dark')]], theme(), setTheme),
        // 言語の名前は、どちらの画面でもその言語で書く
        choice(t('language'), [['ja', h('span', {lang: 'ja'}, '日本語')], ['en', h('span', {lang: 'en'}, 'English')]], lang, setLang)));
const menus = () => document.querySelectorAll('#top details[open]');
// 配色は、見比べながら選べるように開いたままにする
document.addEventListener('click', e => { for (const m of menus()) if (!m.contains(e.target) || (m !== look && e.target.closest('.menu-body'))) m.open = false; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') for (const m of menus()) { m.open = false; m.firstChild.focus(); } });
document.getElementById('top').append(
    h('a', {class: 'wordmark', href: '/', 'data-nav': true}, 'tonewarp'),
    h('nav', {'aria-label': t('main')}, h('a', {class: 'ghost', href: '/explore', 'data-nav': true}, t('explore')), h('a', {class: 'ghost', href: '/history', 'data-nav': true}, t('history'))),
    h('div', {class: 'tools'}, finder, h('a', {class: 'ghost to-search', href: '/search', 'aria-label': t('search')}, icon('search')), look, me));
const links = (title, list) => h('div', null, h('p', null, title), h('ul', null, list.map(([href, text]) => h('li', null, h('a', /^http/.test(href) ? {href, target: '_blank', rel: 'noopener'} : {href}, text)))));
document.getElementById('foot').append(h('div', {class: 'foot'},
    links(t('foot.projects'), [['/explore', t('mode.trending')], ['/explore?mode=popular', t('mode.popular')], ['/explore?mode=recent', t('mode.recent')], ['/history', t('history')]]),
    links('tonewarp', [['/about', t('about')], ['/about#connect', t('foot.connect')], ['/check', t('check')], ['/privacy', t('privacy')], ['https://github.com/12zend/tonewarp', t('foot.source')]]),
    links('Scratch', [[config.scratch, 'Scratch'], [`${config.scratch}/community_guidelines`, t('foot.guidelines')]]),
    h('p', {class: 'legal'}, t('foot.legal'))));
if (config.demo) document.body.prepend(h('p', {class: 'demo'}, t('demo')));

// --- 始める ---
document.querySelector('.skip').textContent = t('skip');
const key = history.state?.key || `${Date.now()}-0`;
history.replaceState({key}, '');
// 拡張機能の合図は、ページの読み込みの初めに付く
startAccount();
show({key});
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
