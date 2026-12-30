// 拡張機能の3つの部品 (background・content・panel) を、代わりの chrome と偽の Scratch でつなぐ。
// Cookie・Origin・Referer は、本物の Chrome が付けるのと同じ決まりで付ける。本物の Chrome での動きは確かめられない
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {Window} from 'happy-dom';

/** ページのテストが fetch を差し替える前のもの */
const net = globalThis.fetch;
export const ACCESS = ['https://scratch.mit.edu/*', 'https://api.scratch.mit.edu/*', 'https://projects.scratch.mit.edu/*', 'https://assets.scratch.mit.edu/*'];
export const settle = () => new Promise(r => setTimeout(r, 20));

/**
 * @param {string} dir 組み立てた拡張機能
 * @param {string} fake 偽の Scratch の場所
 */
export const install = (dir, fake, {site, at = site, cookies = {}, agreed = true, allow = true, stored = agreed ? {agreed: `5 ${site}`} : {}, granted = agreed, page: own} = {}) => {
    const inbox = [], opened = [], sent = [], readCookies = [], heard = {}, short = {}, rules = [];
    const x = {inbox, opened, sent, readCookies, stored, short, cookies, granted, active: true, closed: 0, offline: false};
    const read = f => fs.readFileSync(path.join(dir, f), 'utf8'), words = JSON.parse(read('_locales/ja/messages.json'));
    const area = o => ({get: async k => ({[k]: o[k]}), set: async v => { Object.assign(o, structuredClone(v)); }, remove: async k => { delete o[k]; }, clear: async () => { for (const k of Object.keys(o)) delete o[k]; }});
    const storage = {local: area(stored), session: area(short)};
    const permissions = {contains: async p => { assert.deepEqual([...p.origins], ACCESS); return x.granted; }, request: async () => (x.granted = allow), remove: async () => { x.granted = false; return true; }};
    const tabs = {create: async o => { opened.push(o.url); }, query: async () => [{id: 7}], sendMessage: async (_, m) => { if (!heard.fromPanel) throw new Error('いない'); heard.fromPanel(m); }, update: async () => {}};
    const fetchScratch = async (url, o = {}) => {
        const u = new URL(url), method = o.method || 'GET', headers = {...o.headers};
        assert.ok(ACCESS.includes(`${u.origin}/*`) && x.granted, `許可のない通信: ${url}`);
        if (o.credentials === 'include') headers.cookie = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
        if (method !== 'GET') headers.origin = 'chrome-extension://ext';
        for (const {action, condition: c} of rules) if (c.requestMethods.includes(method.toLowerCase()) && c.requestDomains.some(d => u.hostname === d || u.hostname.endsWith(`.${d}`)) && c.initiatorDomains.includes('ext') && c.tabIds.includes(-1)) for (const r of action.requestHeaders) headers[r.header] = r.value;
        sent.push({method, url: String(url), headers, body: o.body});
        if (x.offline) throw new TypeError('Failed to fetch');
        const res = await net(fake + u.pathname + u.search, {method, headers, body: o.body, redirect: 'manual'});
        const made = /^(\w+)=([^;]*)/.exec(res.headers.getSetCookie()[0] || '');
        if (made) cookies[made[1]] = made[2];
        return res;
    };
    vm.runInNewContext(read('background.js'), {URL, URLSearchParams, AbortSignal, Date, TextEncoder, crypto, atob, setTimeout, fetch: fetchScratch, chrome: {
        runtime: {id: 'ext', getURL: p => `chrome-extension://ext/${p}`, onMessage: {addListener: f => { heard.background = f; }}}, action: {onClicked: {addListener: f => { x.icon = f; }}}, storage, permissions, tabs,
        declarativeNetRequest: {updateSessionRules: async o => { rules.splice(0, rules.length, ...o.addRules); }},
        cookies: {get: async q => { readCookies.push(q.name); return cookies[q.name] ? {value: cookies[q.name]} : null; }}
    }});

    const w = own?.window || {}, page = own?.document || {documentElement: {dataset: {}}};
    if (!own) { w.top = w; w.window = w; }
    const sender = {id: 'ext', frameId: 0, url: `${at}/projects/1`, tab: {id: 7}};
    vm.runInNewContext(read('content.js'), {
        window: w, document: page, location: {origin: at}, Map, navigator: {userActivation: {get isActive () { return x.active; }}},
        addEventListener: (k, f) => { heard.page = f; own?.listen(f); }, postMessage: (d, to) => { inbox.push({d: structuredClone(d), to}); own?.deliver(structuredClone(d)); },
        // 本物と同じく、受け渡しのたびに写しになる
        chrome: {runtime: {onMessage: {addListener: f => { heard.fromPanel = f; }}, sendMessage: m => new Promise((ok, ng) => { if (!heard.background(structuredClone(m), sender, v => ok(structuredClone(v)))) ng(new Error('断られた')); })}}
    });
    let n = 0;
    return Object.assign(x, {
        page, sender, background: heard.background,
        /** ページから頼む。返事を待って返す */
        call: async (action, args = {}, {quiet = false, event = {}} = {}) => {
            const id = `c${++n}`, seen = inbox.length;
            await heard.page?.({source: w, origin: at, data: {source: 'tonewarp-page', type: 'call', id, action, args, quiet}, ...event});
            return inbox.slice(seen).findLast(m => m.d.id === id)?.d;
        },
        until: async f => { for (let i = 0; i < 300; i++) { if (f()) return; await new Promise(r => setTimeout(r, 10)); } assert.fail(`待っても成り立たない: ${f}`); },
        /** 確認画面を開く */
        panel: async (search = '') => {
            const doc = new Window().document;
            doc.write(read('panel.html').replace(/<(script|link)[^>]*>(<\/script>)?/g, ''));
            const on = {};
            vm.runInNewContext(read('panel.js'), {document: doc, window: {close: () => { x.closed++; }}, location: {search}, URLSearchParams, addEventListener: (k, f) => { on[k] = f; }, chrome: {i18n: {getMessage: k => words[k]?.message ?? assert.fail(`文言がない: ${k}`), getUILanguage: () => 'ja'}, storage, permissions, tabs}});
            await settle();
            const $ = id => doc.getElementById(id);
            return {$, press: async id => { $(id).click(); await settle(); }, leave: () => on.pagehide(), text: () => doc.body.textContent};
        }
    });
};
