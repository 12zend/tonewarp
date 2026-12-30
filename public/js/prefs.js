// 見え方の設定。どちらもこの端末にだけ残す。色を塗り替えるのは boot.js
const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, v) => { try { if (v) localStorage.setItem(key, v); else localStorage.removeItem(key); } catch { /* 覚えられない設定 */ } };

/** @returns {'light' | 'dark' | ''} 空は、端末に合わせる */
export const theme = () => { const t = read('tonewarp:theme'); return t === 'light' || t === 'dark' ? t : ''; };
/** 言語は、文を全部組み立て直すので、ページを読み込み直す */
export const setLang = l => { if (l === document.documentElement.lang) return; write('tonewarp:lang', l); location.reload(); };
export const setTheme = t => { write('tonewarp:theme', t); dispatchEvent(new Event('tonewarp:theme')); };
