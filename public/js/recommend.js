// おすすめの計算。通信も画面も触らないので、そのままテストできる
//
//   1. この端末の記録から、好きなタグ・言葉・作者の重みを作る (profile)
//   2. 集めてきた候補に点を付ける: 好みとの近さ + 作者 + 出来の良さ + 新しさ − もう見たか
//   3. 似たものが続かないように並べ、ところどころに好みの外の良作を混ぜる
//   4. なぜ出したのかを1つ添える

const DAY = 864e5;
/** 記録の重みが半分になるまでの日数 */
const HALF = 21;
/** 内容を表さないタグ */
const NOISE = new Set(['all', 'everything', 'trending', 'popular', 'fyp', 'foryou', 'viral', 'explore', 'featured', 'remix', 'scratch', 'おすすめ', 'トレンド', '人気', '拡散希望']);

const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ja', {granularity: 'word'}) : null;
/** 題名の中の、意味のありそうな言葉 */
export const words = text => {
    const list = segmenter ? [...segmenter.segment(text)].filter(s => s.isWordLike).map(s => s.segment) : text.split(/[^\p{L}\p{N}]+/u);
    return [...new Set(list.map(w => w.normalize('NFKC').toLowerCase()).filter(w => w.length >= 2 && !/^\d+$/.test(w) && !/^[ぁ-ん]{1,2}$/.test(w) && !NOISE.has(w)))];
};
const features = card => {
    const v = new Map();
    for (const w of words(card.title)) v.set(`w:${w}`, 0.4);
    for (const t of card.tags) if (!NOISE.has(t)) v.set(`t:${t}`, 1);
    return v;
};

/** 1つの作品をどれだけ気に入ったか */
export const affection = (r, now) => {
    if (r.hide) return -3;
    // 開いてすぐ離れたものは、ほとんど数えない
    const play = r.secs < 8 ? 0.15 * Math.min(3, r.opens) : Math.min(3, Math.log2(1 + r.secs / 20)) + Math.min(1, (r.opens - 1) * 0.25);
    return (play + (r.love ? 3 : 0) + (r.fave ? 4 : 0)) * 0.5 ** ((now - r.last) / DAY / HALF);
};

/**
 * @param {{records: object[], interests?: string[], following?: string[], now?: number}} data
 */
export const makeProfile = ({records, interests = [], following = [], now = Date.now()}) => {
    const taste = new Map(), authors = new Map(), seen = new Map(), hidden = new Set();
    const bump = (m, k, x) => m.set(k, (m.get(k) || 0) + x);
    for (const r of records) {
        const a = affection(r, now);
        if (r.hide) hidden.add(r.card.id); else seen.set(r.card.id, r);
        for (const [k, x] of features(r.card)) bump(taste, k, x * a);
        if (r.card.author) bump(authors, r.card.author.name.toLowerCase(), a);
    }
    for (const t of interests) bump(taste, `t:${t}`, 2.5);
    return {taste, authors, seen, hidden, interests: new Set(interests), following: new Set(following.map(x => x.toLowerCase())), empty: ![...taste.values()].some(x => x > 0)};
};
const top = (m, n, prefix = '') => [...m].filter(([k, x]) => x > 0.3 && k.startsWith(prefix)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k.slice(prefix.length));
/** 候補を探すときに使うタグと作者 */
export const seeds = p => ({tags: top(p.taste, 5, 't:'), authors: top(p.authors, 3)});

/** 見た人のうち好きを押した割合。見た人が少ないうちは平均 (8%) に寄せる */
export const loveRate = c => (c.loves + 12) / (Math.max(c.views, c.loves) + 150);
const quality = c => (c.views ? Math.min(1, loveRate(c) / 0.22) * 0.65 + Math.min(1, Math.log10(c.views + 1) / 5) * 0.35 : 0.45);
const isGem = c => c.views >= 40 && c.views < 3000 && loveRate(c) > 0.14;

const cosine = (a, b) => {
    let dot = 0, x = 0, y = 0;
    for (const [k, v] of a) { x += v * v; if (b.has(k)) dot += v * b.get(k); }
    for (const v of b.values()) y += v * v;
    return dot ? dot / Math.sqrt(x * y) : 0;
};
/** 日ごとに少しだけ順番を変えるための、いつも同じ値になる揺らぎ */
const wobble = (id, seed) => { let x = Math.imul(id ^ seed, 0x9e3779b1); x ^= x >>> 15; x = Math.imul(x, 0x85ebca77); return ((x ^ x >>> 13) >>> 0) / 2 ** 32; };

/**
 * @param {{card: object, from: string}[]} found 候補。同じ作品が複数の所から来てよい
 * @param {ReturnType<typeof makeProfile>} profile
 * @returns {{card: object, why: {kind: string, text: string}}[]}
 */
export const rank = (found, profile, {count = 48, now = Date.now(), perAuthor = 2} = {}) => {
    /** @type {Map<number, {card: object, from: Set<string>}>} */
    const pool = new Map();
    for (const {card, from} of found) {
        const e = pool.get(card.id);
        if (!e) pool.set(card.id, {card, from: new Set([from])});
        // 数字やタグの多い方を使う
        else { e.from.add(from); if (card.views > e.card.views || card.tags.length > e.card.tags.length) e.card = {...card, author: card.author || e.card.author}; }
    }
    const list = [...pool.values()].filter(e => !profile.hidden.has(e.card.id)), seed = Math.floor(now / DAY);
    for (const e of list) e.v = features(e.card);
    // どこにでもある言葉は軽く、珍しい言葉は重く
    const df = new Map();
    for (const e of list) for (const k of e.v.keys()) df.set(k, (df.get(k) || 0) + 1);
    const weigh = v => new Map([...v].map(([k, x]) => [k, x * Math.log(1 + (list.length + 1) / ((df.get(k) || 0) + 1))]));
    const taste = weigh(profile.taste);
    for (const e of list) {
        const {card} = e, name = card.author?.name.toLowerCase(), r = profile.seen.get(card.id);
        e.w = weigh(e.v);
        e.like = profile.empty ? 0 : cosine(e.w, taste);
        e.author = name ? Math.max(-1, Math.min(1, (profile.authors.get(name) || 0) / 4)) : 0;
        e.follow = !!name && profile.following.has(name);
        e.quality = quality(card);
        const age = (now - Date.parse(card.shared || card.modified || 0)) / DAY;
        e.fresh = age >= 0 && age < 3650 ? 0.5 ** (age / 30) : 0;
        // 遊んだばかりのものは出さない。日がたてば少しずつ戻す
        e.seen = r ? Math.max(0.25, 0.5 ** ((now - r.last) / DAY / 30)) * (r.secs >= 8 || r.opens > 1 ? 2 : 1) : 0;
        e.score = 1.3 * e.like + 0.55 * e.author + (e.follow ? 0.35 : 0) + 0.5 * e.quality + 0.2 * e.fresh + (isGem(card) ? 0.12 : 0) - e.seen + 0.06 * wobble(card.id, seed);
    }
    const out = [], authors = new Map(), rest = new Set(list.sort((a, b) => b.score - a.score || a.card.id - b.card.id));
    const free = e => !e.card.author || (authors.get(e.card.author.name.toLowerCase()) || 0) < perAuthor + Math.floor(out.length / 24) * perAuthor;
    const near = e => { let m = 0; for (const o of out.slice(-8)) m = Math.max(m, cosine(e.w, o.w)); return m; };
    while (out.length < count && rest.size) {
        // 6つに1つは、好みから遠い良作
        const wander = !profile.empty && out.length % 6 === 4;
        let best = null, value = -Infinity, looked = 0;
        for (const e of rest) {
            if (e.seen >= 1.5 || !free(e)) continue;
            const x = wander ? e.quality + 0.3 * e.fresh - 1.5 * e.like - Math.max(0, e.author) - e.seen + 0.1 * wobble(e.card.id, seed + 1) : e.score - 0.45 * near(e);
            if (x > value) { value = x; best = e; }
            // 点の高い順に並んでいるので、上から見れば足りる
            if (!wander && ++looked >= 60) break;
        }
        if (!best) break;
        rest.delete(best); best.wander = wander;
        out.push(best);
        const name = best.card.author?.name.toLowerCase();
        if (name) authors.set(name, (authors.get(name) || 0) + 1);
    }
    return out.map(e => ({card: e.card, why: reason(e, taste, profile)}));
};

const reason = (e, taste, profile) => {
    if (e.follow) return {kind: 'follow', text: 'フォロー中の人の作品'};
    if (e.card.remixOf && profile.seen.has(e.card.remixOf)) return {kind: 'remix', text: '遊んだ作品のリミックス'};
    if (e.author > 0.25) return {kind: 'author', text: `${e.card.author.name} さんの作品をよく見ているので`};
    if (!e.wander && e.like > 0.08) {
        let best = '', x = 0;
        for (const [k, v] of e.w) { const y = v * (taste.get(k) || 0); if (k.startsWith('t:') && y > x) { x = y; best = k.slice(2); } }
        if (best) return {kind: 'tag', text: `#${best} が好きなあなたへ`};
    }
    if (isGem(e.card)) return {kind: 'gem', text: '見つけた人は少ないけれど好評'};
    if (e.wander) return {kind: 'wander', text: 'いつもと違う1本'};
    if (e.from.has('featured')) return {kind: 'featured', text: 'Scratch の注目作品'};
    if (e.from.has('trending')) return {kind: 'trending', text: 'いま伸びている'};
    return {kind: 'popular', text: 'よく遊ばれている'};
};

/** 1つの作品のとなりに出す「次に遊ぶ」。共通のタグ・作者・リミックスで選ぶ */
export const related = (card, found, profile, opt = {}) => {
    const p = makeProfile({records: [{card, opens: 1, secs: 200, last: opt.now ?? Date.now()}], now: opt.now});
    p.hidden = new Set([...profile.hidden, card.id]); p.seen = new Map([...profile.seen].filter(([id]) => id !== card.id));
    return rank(found, p, {count: 12, perAuthor: 4, ...opt}).map(({card: c}) => c);
};
