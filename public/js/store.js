// この端末の中だけに残すもの: 遊んだ記録・好きなジャンル・前回のおすすめ。サーバーには送らない
const KEY = 'tonewarp:v1', RECS = 'tonewarp:recs3';
const MAX = 300;

const read = (key, or) => { try { return JSON.parse(localStorage.getItem(key)) ?? or; } catch { return or; } };
const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* いっぱい、または使えない設定。覚えないだけで動く */ } };

const load = () => {
    const s = read(KEY, {});
    return {
        records: Array.isArray(s.records) ? s.records.filter(r => r?.card?.id && Array.isArray(r.card.tags)) : [],
        interests: Array.isArray(s.interests) ? s.interests.filter(x => typeof x === 'string') : [], asked: !!s.asked, connect: !!s.connect
    };
};
let state = load();
// 理由が日本語の文で入っていた頃のもの
try { localStorage.removeItem('tonewarp:recs2'); } catch { /* 使えない設定 */ }
const save = () => write(KEY, state);
// 別のタブで変わったら読み直す
globalThis.addEventListener?.('storage', e => { if (e.key === KEY || e.key === null) state = load(); });

/** 保存する分だけ。説明文などは残さない */
const slim = c => ({id: c.id, title: c.title, author: c.author && {id: c.author.id, name: c.author.name, avatar: c.author.avatar}, thumb: c.thumb, views: c.views, loves: c.loves, faves: c.faves, remixes: c.remixes, shared: c.shared, modified: c.modified, tags: c.tags.slice(0, 8), remixOf: c.remixOf ?? null});

const recordOf = (card, now) => {
    let r = state.records.find(x => x.card.id === card.id);
    if (!r) state.records.push(r = {card: slim(card), first: now, last: now, opens: 0, secs: 0});
    // 一覧から来た札は項目が少ないことがある。詳しい方を残す
    else if (card.tags.length >= r.card.tags.length) r.card = slim(card);
    return r;
};
const trim = () => {
    if (state.records.length <= MAX) return;
    state.records.sort((a, b) => b.last - a.last);
    state.records.length = MAX;
};

export const store = {
    /** 新しい順。hide だけの記録は含まない */
    history: () => state.records.filter(r => r.opens).sort((a, b) => b.last - a.last),
    records: () => state.records,
    interests: () => state.interests,
    asked: () => state.asked,
    opened (card, now = Date.now()) { const r = recordOf(card, now); r.opens++; r.last = now; delete r.hide; trim(); save(); },
    played (card, secs, now = Date.now()) { if (secs < 1) return; const r = recordOf(card, now); r.secs = Math.min(36000, r.secs + Math.round(secs)); r.last = now; save(); },
    marked (card, kind, on, now = Date.now()) { const r = recordOf(card, now); if (on) r[kind] = 1; else delete r[kind]; save(); },
    hide (card, now = Date.now()) { const r = recordOf(card, now); r.hide = 1; r.last = now; trim(); save(); },
    unhide (card) { const r = state.records.find(x => x.card.id === card.id); if (r) { delete r.hide; if (!r.opens) state.records.splice(state.records.indexOf(r), 1); save(); } },
    setInterests (tags) { state.interests = [...new Set(tags)]; state.asked = true; save(); },
    remove (id) { state.records = state.records.filter(r => r.card.id !== id); save(); },
    clear () { state.records = []; state.interests = []; state.asked = false; save(); try { localStorage.removeItem(RECS); } catch { /* 無い */ } },
    /** 拡張機能で1度つないだら、次からは自動でつなぐ */
    autoConnect: () => state.connect,
    setAutoConnect (on) { state.connect = on; save(); },
    recs: () => { const r = read(RECS, null); return r && Array.isArray(r.items) && r.items.every(x => x?.card?.id) ? r : null; },
    setRecs (items, now = Date.now()) { write(RECS, {at: now, items: items.map(({card, why}) => ({card: slim(card), why}))}); }
};
