// 置いたサーバーから Scratch に届くかを確かめる。読むだけで、何も送らない
import {get} from '../api.js';
import {h} from '../dom.js';
import {loadProject, Unsupported} from '../load.js';

const meaning = s => (s === 403 || s === 401 ? 'Scratch がこのサーバーからの通信を断っています' : s === 429 ? 'Scratch に、混み合っていると言われました。数分おいてお試しください' : s >= 500 ? 'Scratch 側の不調かもしれません' : s === 200 ? '返事の形が思っていたものと違います' : 'つながりませんでした');

export const check = () => {
    const list = h('ul', {class: 'checks'}), sum = h('p', {role: 'status'}, '調べています'), again = h('button', {class: 'btn', disabled: true, onclick: () => run()}, 'もう一度調べる');
    const stop = new AbortController();
    const line = (ok, name, note) => list.append(h('li', {'data-ok': String(ok)}, h('strong', null, ok ? 'OK' : 'NG'), h('span', null, name, note && h('span', {class: 'fine'}, note))));
    const run = async () => {
        again.disabled = true; list.replaceChildren(); sum.textContent = '調べています';
        let bad = 0;
        const add = (ok, name, note) => { if (!ok) bad++; line(ok, name, note); };
        try {
            const {project, items} = await get('/check', null, stop.signal);
            add(true, 'tonewarp のサーバーと設定');
            for (const x of items) add(x.ok, x.name, x.ok ? null : `${meaning(x.status)}${x.status ? ` (${x.status})` : ''}`);
            if (project) {
                try { await loadProject(project, {signal: stop.signal}); add(true, '作品の本体と素材 (ブラウザーから直接)'); } catch (e) {
                    if (e instanceof Unsupported) add(true, '作品の本体 (ブラウザーから直接)'); else add(false, '作品の本体と素材 (ブラウザーから直接)', meaning(e.status));
                }
            }
        } catch (e) { if (e.name === 'AbortError') return; add(false, 'tonewarp のサーバーと設定', e.message); }
        sum.textContent = bad ? `${bad} 件うまくいきませんでした。` : 'Scratch につながっています。';
        again.disabled = false;
    };
    const ready = run();
    return {title: '接続の確認', name: 'check', live: true, ready, dispose: () => stop.abort(), el: h('div', {class: 'page prose-page'}, h('h1', {class: 'display'}, '接続の確認'), h('p', null, 'このサーバーとブラウザーから Scratch に届くかを調べます。読み込むだけなので、コメントなどを送信できるかまでは分かりません。'), sum, list, h('div', {class: 'row'}, again))};
};
