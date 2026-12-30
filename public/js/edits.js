// 自分の作品の文を直すときの、書きかけと、直したばかりの記録。どちらもこのブラウザーにだけ残す
const read = (box, key) => { try { return JSON.parse(box().getItem(key)) || {}; } catch { return {}; } };
const write = (box, key, v) => { try { box().setItem(key, JSON.stringify(v)); } catch { /* 使えない設定。覚えないだけで動く */ } };
const tab = () => sessionStorage, disk = () => localStorage;

const DRAFTS = 'tonewarp:drafts', EDITS = 'tonewarp:edits', DAY = 864e5;
/** 直した直後は、Scratch の返事がまだ古いことがある。この間は、保存したときに返ってきた文を見せる */
const JUST = 3 * 60e3;

/** 書きかけ。やめても、失敗しても、ほかのページへ移っても残る。タブを閉じると消える */
export const drafts = {
    /** @returns {{text: string, base: string} | undefined} base: 書き始めたときの Scratch の文 */
    get: (id, field) => read(tab, DRAFTS)[`${id}:${field}`],
    set (id, field, draft) { const all = read(tab, DRAFTS); delete all[`${id}:${field}`]; write(tab, DRAFTS, Object.fromEntries([...Object.entries(all).slice(-9), [`${id}:${field}`, draft]])); },
    drop (id, field) { const all = read(tab, DRAFTS); delete all[`${id}:${field}`]; write(tab, DRAFTS, all); }
};

/** 直したばかりの作品。サーバーに、この時刻より後に Scratch から読んだものを頼む */
export const edits = {
    after: (id, now = Date.now()) => { const e = read(disk, EDITS)[id]; return e && now - e.saved < DAY ? e.at : undefined; },
    /** @param {{instructions: string, notes: string}} p */
    apply: (id, p, now = Date.now()) => { const e = read(disk, EDITS)[id]; return e && now - e.saved < JUST ? {...p, ...e.text} : p; },
    /** @param {number} at Scratch の時計での時刻 */
    saved (id, text, at, now = Date.now()) {
        const all = Object.fromEntries(Object.entries(read(disk, EDITS)).filter(([, e]) => now - e.saved < DAY)), old = all[id];
        all[id] = {at, saved: now, text: {...(old && now - old.saved < JUST ? old.text : {}), ...text}};
        write(disk, EDITS, all);
    }
};
