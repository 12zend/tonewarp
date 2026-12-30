// おすすめの計算・記録・Service Worker
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
import {affection, loveRate, makeProfile, rank, related, seeds, words} from '../public/js/recommend.js';

const NOW = Date.UTC(2026, 11, 30), DAY = 864e5;
const card = (id, tags, o = {}) => ({id, title: `作品${id}`, author: {id: 1, name: `u${id % 40}`}, thumb: '', views: 5000, loves: 400, faves: 300, remixes: 1, shared: new Date(NOW - 40 * DAY).toISOString(), modified: null, tags, remixOf: null, ...o});
const played = (c, o = {}) => ({card: c, opens: 2, secs: 400, last: NOW - DAY, first: NOW - DAY, ...o});
const pool = Array.from({length: 120}, (_, i) => ({card: card(100 + i, [['pen', 'music', 'game', 'art'][i % 4], 'all']), from: 'trending'}));
const tagsIn = list => list.slice(0, 12).reduce((m, {card: c}) => { m[c.tags[0]] = (m[c.tags[0]] || 0) + 1; return m; }, {});

test('よく遊んだタグの作品が上に来て、理由が付く。違うものも混ざる', () => {
    const p = makeProfile({records: [played(card(1, ['pen'])), played(card(2, ['pen']))], now: NOW}), out = rank(pool, p, {now: NOW}), t = tagsIn(out);
    assert.ok(t.pen >= 6, JSON.stringify(t));
    assert.ok(Object.keys(t).length >= 2, 'ほかのジャンルも混ざる');
    assert.ok(out.some(x => x.why.kind === 'tag' && x.why.name === 'pen') && out.some(x => x.why.kind === 'wander'));
    assert.equal(new Set(out.map(x => x.card.id)).size, out.length);
});
test('すぐ閉じたものより長く遊んだもの、古い記録より新しい記録が効く', () => {
    const c = card(1, ['x']);
    assert.ok(affection(played(c, {secs: 3, opens: 1}), NOW) < affection(played(c), NOW) / 5);
    assert.ok(affection(played(c, {last: NOW - 60 * DAY}), NOW) < affection(played(c), NOW) / 4);
    assert.ok(affection(played(c, {love: 1}), NOW) > affection(played(c), NOW));
    const p = makeProfile({records: [played(card(1, ['art']), {last: NOW - 90 * DAY}), played(card(2, ['music']))], now: NOW});
    assert.equal(seeds(p).tags[0], 'music');
});
test('遊んだばかりのもの・出さないと決めたものは出ない', () => {
    const p = makeProfile({records: [played(pool[0].card), {card: pool[4].card, hide: 1, opens: 0, secs: 0, last: NOW}], now: NOW}), ids = rank(pool, p, {now: NOW}).map(x => x.card.id);
    assert.ok(!ids.includes(100) && !ids.includes(104));
});
test('フォロー中の人が上がり、1人の作品で埋まらない', () => {
    const many = [...pool, ...Array.from({length: 20}, (_, i) => ({card: card(500 + i, ['game'], {author: {id: 2, name: 'Star'}, loves: 1400}), from: 'follow'}))];
    const out = rank(many, makeProfile({records: [], following: ['star'], now: NOW}), {now: NOW, count: 24}), mine = out.filter(x => x.card.author.name === 'Star');
    assert.equal(mine.length, 2); assert.equal(mine[0].why.kind, 'follow'); assert.ok(out.indexOf(mine[0]) < 3);
});
test('見た人が少ない作品の割合は、控えめに見る', () => {
    assert.ok(loveRate({views: 3, loves: 3}) < 0.12); assert.ok(loveRate({views: 10000, loves: 2000}) > 0.19);
});
test('壊れたデータでも落ちない / 候補が無ければ空', () => {
    const odd = {id: 1, title: '', author: null, thumb: '', views: 0, loves: 0, faves: 0, remixes: 0, shared: null, modified: 'x', tags: [], remixOf: null};
    assert.equal(rank([{card: odd, from: 'a'}, {card: odd, from: 'b'}], makeProfile({records: [], now: NOW}), {now: NOW}).length, 1);
    assert.deepEqual(rank([], makeProfile({records: []})), []);
});
test('次に遊ぶ: 自分自身は出ず、同じタグが多い', () => {
    const out = related(pool[1].card, pool, makeProfile({records: [], now: NOW}), {now: NOW});
    assert.ok(out.length === 12 && !out.some(c => c.id === pool[1].card.id));
    assert.ok(out.filter(c => c.tags[0] === 'music').length >= 6);
});
test('題名の言葉', () => { const w = words('猫とエレベーター Platformer 2 the すごい'); assert.ok(w.includes('エレベーター') && w.includes('platformer') && !w.includes('2')); });
test('計算の重さ: 候補400件で 100ms を大きく超えない', () => {
    const big = Array.from({length: 400}, (_, i) => ({card: card(i + 1, [`t${i % 30}`, `s${i % 7}`]), from: 'x'})), p = makeProfile({records: big.slice(0, 200).map(x => played(x.card)), now: NOW});
    rank(big, p, {now: NOW});
    const t = performance.now(); rank(big, p, {now: NOW}); assert.ok(performance.now() - t < 300, `${performance.now() - t}ms`);
});

// --- Service Worker ---
const worker = () => {
    const boxes = new Map(), on = {}, net = [], state = {answer: () => new Response('x'), now: Date.parse('2026-12-30T00:00:00Z')};
    const key = k => (typeof k === 'string' ? new URL(k, 'https://t.example/').href : k.url);
    const box = () => { const m = new Map(); return {m, match: async k => m.get(key(k))?.clone(), put: async (k, r) => { m.set(key(k), r); }, keys: async () => [...m.keys()].map(url => ({url})), delete: async k => m.delete(key(k)), addAll: async () => {}}; };
    const caches = {open: async n => { if (!boxes.has(n)) boxes.set(n, box()); return boxes.get(n); }, keys: async () => [...boxes.keys()], delete: async n => boxes.delete(n)};
    class D extends Date { static now () { return state.now; } }
    vm.runInNewContext(fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), {self: {addEventListener: (t, f) => { on[t] = f; }, skipWaiting () {}, clients: {claim () {}}}, caches, location: {origin: 'https://t.example'}, URL, Response, Headers, JSON, Promise, Date: D, fetch: async r => { net.push(r.url); return state.answer(r); }});
    const ask = async (url, o = {}) => {
        const jobs = []; let out;
        on.fetch({request: {url: new URL(url, 'https://t.example').href, method: 'GET', mode: 'cors', ...o}, respondWith: p => { out = p; }, waitUntil: p => jobs.push(p)});
        const res = out && await out; await Promise.all(jobs);
        return res;
    };
    return {ask, net, state, boxes, on};
};
const json = (data, o = {}) => new Response(JSON.stringify(data), {headers: {'cache-control': 'public, max-age=60', date: 'Wed, 30 Dec 2026 00:00:00 GMT', ...o}});

test('SW: 公開の API は2度目から待たずに出し、裏で新しくする。古すぎれば待つ', async () => {
    const w = worker(); let n = 0; w.state.answer = () => json({n: ++n});
    const n1 = async () => (await (await w.ask('/api/explore?mode=trending')).json()).n;
    assert.deepEqual([await n1(), await n1(), await n1()], [1, 1, 2]);
    w.state.now += 7 * 36e5; assert.equal(await n1(), 4);
    w.state.answer = () => { throw new TypeError('offline'); }; assert.equal(await n1(), 4, 'つながらなくても出る');
});
test('SW: アカウントの応答・コメント・送信には手を出さない。public でなければ覚えない', async () => {
    const w = worker(); w.state.answer = () => json({}, {'cache-control': 'no-store'});
    for (const u of ['/api/me', '/api/me/feed', '/api/projects/1/mine', '/api/projects/1/token', '/api/projects/1/comments']) assert.equal(await w.ask(u), undefined, u);
    assert.equal(await w.ask('/api/explore', {method: 'POST'}), undefined);
    await w.ask('/api/projects/1'); assert.equal([...w.boxes.values()].reduce((a, b) => a + b.m.size, 0), 0);
});
test('SW: 素材は1度だけ取る。画面は新しいものを優先し、だめなら覚えたもの', async () => {
    const w = worker(), a = `https://assets.scratch.mit.edu/internalapi/asset/${'a'.repeat(32)}.svg/get/`;
    await w.ask(a); await w.ask(a); assert.equal(w.net.length, 1);
    w.state.answer = () => new Response('new'); assert.equal(await (await w.ask('/js/main.js')).text(), 'new');
    await w.ask('/projects/5', {mode: 'navigate'});
    w.state.answer = () => { throw new TypeError('offline'); };
    assert.equal(await (await w.ask('/js/main.js')).text(), 'new'); assert.equal(await (await w.ask('/projects/9', {mode: 'navigate'})).text(), 'new');
});
test('デモのアカウント: 拡張機能の代わりに同じ形で答え、どこにも送らない', async () => {
    const {answer} = await import('../public/js/demo-account.js'), {makeShapes} = await import('../public/js/shape.js');
    const shape = makeShapes({hosts: {images: 'http://x'}}), real = globalThis.fetch, seen = [];
    globalThis.fetch = async (u, o) => { seen.push(o?.method || 'GET'); return new Response(JSON.stringify({items: [{id: 1, title: 'あ', author: {id: 2, name: 'nori-lab'}, tags: ['pen'], views: 3, loves: 1, shared: null}, {id: 2, title: 'い', author: {id: 3, name: 'other'}, tags: []}]})); };
    try {
        assert.equal((await answer('me', {})).name, 'demo_user');
        const [c, ...none] = shape.cards(await answer('feed', {})); assert.deepEqual([c.author.name, c.tags, none.length], ['nori-lab', ['pen'], 0]);
        await answer('love', {project: 5, on: true}); assert.deepEqual(await answer('mine', {project: 5}), {love: true, fave: false});
        assert.equal(shape.comment(await answer('comment', {content: '<b>', parent: null})).html, '&lt;b&gt;');
        assert.ok(seen.every(m => m === 'GET'));
    } finally { globalThis.fetch = real; }
});
