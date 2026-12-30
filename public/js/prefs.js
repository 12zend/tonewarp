// 見え方の設定。と音量。どれもこの端末にだけ残す。色を塗り替えるのは boot.js
const write = (key, v) => { try { localStorage.setItem(key, v); } catch { /* 覚えられない設定 */ } };

/** 言語は、文を全部組み立て直すので、ページを読み込み直す */
export const setLang = l => { if (l === document.documentElement.lang) return; write('tonewarp:lang', l); location.reload(); };
/** @param {'light' | 'dark'} t 選ぶまでは、端末に合わせている */
export const setTheme = t => { write('tonewarp:theme', t); dispatchEvent(new Event('tonewarp:theme')); };
/** 作品ページの音量 (0〜100)。作品が自分で決める音量とは別に、全体に掛かる */
export const volume = () => { let v = null; try { v = localStorage.getItem('tonewarp:volume'); } catch { /* 読めない設定 */ } return /^\d{1,3}$/.test(v) ? Math.min(100, +v) : 100; };
export const setVolume = v => write('tonewarp:volume', String(v));
