// 置いたサーバーから Scratch に届くかを確かめる。読むだけで、何も送らない
import {get} from '../api.js';
import {h} from '../dom.js';
import {t} from '../i18n.js';
import {loadProject, Unsupported} from '../load.js';

const meaning = s => t(s === 403 || s === 401 ? 'check.403' : s === 429 ? 'check.429' : s >= 500 ? 'check.500' : s === 200 ? 'check.200' : 'check.0');

export const check = () => {
    const list = h('ul', {class: 'checks'}), sum = h('p', {role: 'status'}, t('check.busy')), again = h('button', {class: 'btn', disabled: true, onclick: () => run()}, t('check.again'));
    const stop = new AbortController();
    const line = (ok, name, note) => list.append(h('li', {'data-ok': String(ok)}, h('strong', null, ok ? 'OK' : 'NG'), h('span', null, name, note && h('span', {class: 'fine'}, note))));
    const run = async () => {
        again.disabled = true; list.replaceChildren(); sum.textContent = t('check.busy');
        let bad = 0;
        const add = (ok, name, note) => { if (!ok) bad++; line(ok, name, note); };
        try {
            const {project, items} = await get('/check', null, stop.signal);
            add(true, t('check.server'));
            for (const x of items) add(x.ok, t(x.kind === 'list' ? 'check.list' : 'check.project'), x.ok ? null : `${meaning(x.status)}${x.status ? ` (${x.status})` : ''}`);
            if (project) {
                try { await loadProject(project, {signal: stop.signal}); add(true, t('check.data')); } catch (e) {
                    if (e instanceof Unsupported) add(true, t('check.body')); else add(false, t('check.data'), meaning(e.status));
                }
            }
        } catch (e) { if (e.name === 'AbortError') return; add(false, t('check.server'), e.message); }
        sum.textContent = bad ? t('check.bad', {n: bad}) : t('check.good');
        again.disabled = false;
    };
    const ready = run();
    return {title: t('check'), name: 'check', live: true, ready, dispose: () => stop.abort(), el: h('div', {class: 'page prose-page'}, h('h1', {class: 'display'}, t('check')), h('p', null, t('check.lede')), sum, list, h('div', {class: 'row'}, again))};
};
