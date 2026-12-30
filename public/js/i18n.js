// 画面の言葉。文は text/ja.js と text/en.js にあり、ここで選んで組み立てる。
// どちらの言語にするかは boot.js が描く前に決め、<html lang> に書いてある。変えたときはページを読み込み直す
import en from './text/en.js';
import ja from './text/ja.js';

export const lang = globalThis.document?.documentElement.lang === 'en' ? 'en' : 'ja';
const words = {ja, en}[lang], plural = new Intl.PluralRules(lang);

export const has = key => Object.hasOwn(words, key);
/** 数で形が変わる文は {one, other} で書いてある。params.n で選ぶ */
const find = (key, {n} = {}) => { const w = words[key]; return typeof w === 'object' ? w[plural.select(n)] ?? w.other : w ?? key; };
/** {名前} の所に要素も入れられる。h() にそのまま渡せる配列を返す */
export const parts = (key, params = {}) => find(key, params).split(/\{(\w+)\}/).map((s, i) => (i % 2 ? params[s] : s)).filter(x => x !== '');
export const t = (key, params) => parts(key, params).join('');
