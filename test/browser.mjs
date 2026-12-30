// 画面のコードを Node で動かすための、にせのブラウザー (happy-dom)。見た目・WebGL・音は確かめられない
import {registerHooks} from 'node:module';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {Window} from 'happy-dom';

const root = path.join(import.meta.dirname, '../public');
registerHooks({
    resolve (name, ctx, next) {
        if (name === '/vendor/ttw/web/player.js') return next(pathToFileURL(path.join(import.meta.dirname, 'fake-player.mjs')).href, ctx);
        return next(name.startsWith('/vendor/') ? pathToFileURL(root + name).href : name, ctx);
    }
});

/** @param {Awaited<ReturnType<typeof import('./helper.mjs').boot>>} site */
export const browse = async (site, at = '/', {lang = 'ja'} = {}) => {
    const window = new Window({url: site.base + at, width: 1280, height: 900, settings: {disableJavaScriptEvaluation: true, disableJavaScriptFileLoading: true, disableCSSFileLoading: true, handleDisabledFileLoadingAsSuccess: true, navigation: {disableMainFrameNavigation: true, disableChildFrameNavigation: true}}});
    const html = await (await fetch(site.base + at)).text();
    window.document.write(html.replace(/<script type="module"[^>]*><\/script>/, ''));
    // boot.js は動かさないので、言語はここで決める
    window.document.documentElement.lang = lang;
    const w = window, set = (k, v) => Object.defineProperty(globalThis, k, {value: v, configurable: true, writable: true});
    for (const k of ['document', 'location', 'history', 'localStorage', 'sessionStorage', 'DOMParser', 'XMLSerializer', 'HTMLElement', 'Element', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'CustomEvent', 'MessageEvent', 'MutationObserver', 'navigator']) set(k, w[k]);
    for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent', 'requestAnimationFrame', 'cancelAnimationFrame', 'postMessage', 'scrollTo']) set(k, w[k].bind(w));
    for (const k of ['innerWidth', 'innerHeight', 'scrollY', 'devicePixelRatio']) Object.defineProperty(globalThis, k, {get: () => w[k], configurable: true});
    set('window', globalThis); set('confirm', () => true);
    w.Element.prototype.scrollIntoView = () => {};
    w.matchMedia ||= () => ({matches: false, addEventListener () {}});
    // 描画はしないので、WebGL2 はあることにだけする
    const gpu = {on: true};
    w.HTMLCanvasElement.prototype.getContext = kind => (kind === 'webgl2' && gpu.on ? {getExtension: () => null} : null);
    const real = globalThis.fetch;
    const seen = [], heard = [];
    set('fetch', async (url, opt = {}) => {
        const u = new URL(url, w.location.href), own = u.origin === site.base;
        seen.push(`${opt.method || 'GET'} ${u.pathname}${u.search}`);
        const res = await real(u, {...opt, headers: {...opt.headers, ...(own && site.jar.cookie ? {cookie: site.jar.cookie} : {}), ...(own && opt.method && opt.method !== 'GET' ? {origin: site.base} : {})}});
        const c = own && res.headers.getSetCookie()[0];
        if (own) heard.push(await res.clone().text());
        if (c) site.jar.cookie = /Max-Age=0/.test(c) ? '' : c.split(';')[0];
        return res;
    });
    /** 条件が成り立つまで待つ */
    const until = async (f, what = f.toString()) => {
        const end = Date.now() + 5000;
        for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error(`待っても成り立たない: ${what}\n${w.document.getElementById('main').textContent.slice(0, 400)}`); await new Promise(r => setTimeout(r, 10)); }
    };
    const $ = s => w.document.querySelector(s), $$ = s => [...w.document.querySelectorAll(s)];
    const button = text => $$('button').find(b => (b.textContent.trim() || b.getAttribute('aria-label')) === text || b.getAttribute('aria-label') === text);
    return {window, until, $, $$, button, seen, heard, gpu, text: () => $('#main').textContent, close: () => window.happyDOM.abort()};
};
