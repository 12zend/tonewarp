// 見え方の設定。どちらもこの端末にだけ残す。色を塗り替えるのは boot.js
const write = (key, v) => { try { localStorage.setItem(key, v); } catch { /* 覚えられない設定 */ } };

/** 言語は、文を全部組み立て直すので、ページを読み込み直す */
export const setLang = l => { if (l === document.documentElement.lang) return; write('tonewarp:lang', l); location.reload(); };
/** @param {'light' | 'dark'} t 選ぶまでは、端末に合わせている */
export const setTheme = t => { write('tonewarp:theme', t); dispatchEvent(new Event('tonewarp:theme')); };
