// 拡張機能「tonewarp connect」に頼んで、Scratch のアカウントを使う。
// 拡張機能がこのブラウザーから Scratch に直接送る。ログイン情報はページにもサーバーにも来ない
import {config} from './config.js';
import {has, t} from './i18n.js';

const failure = ({code, reason, now}) => Object.assign(new Error(code === 'rejected' ? t(has(`no.${reason}`) ? `no.${reason}` : 'no.other') : t(has(`ext.${code}`) ? `ext.${code}` : 'ext.broken')), {code, reason, now});

const version = () => document.documentElement.dataset.tonewarpConnect;
export const hasExtension = () => config.demo || Number(version()) >= 2;
/** 後から足した操作 → それができる版 */
const SINCE = {profileComment: 3, text: 3, describe: 3, stuff: 4, own: 4, begin: 5, asset: 5, content: 5, picture: 5, share: 5};
/** ログイン情報をサーバーに渡していた頃の版。もう使わない */
export const hasOldExtension = () => version() === '1';

const viaExtension = (action, args, {quiet = false, onwait = () => {}} = {}) => new Promise((ok, ng) => {
    const id = crypto.randomUUID(), late = ms => setTimeout(() => done(ng, failure({code: 'late'})), ms);
    let timer = late(action === 'content' ? 3e5 : action === 'asset' ? 9e4 : 60000);
    const listen = e => {
        const d = e.data;
        if (e.source !== window || e.origin !== location.origin || d?.source !== 'tonewarp-connect' || d.id !== id) return;
        // 拡張機能が、使ってよいかを別のタブで聞いている。読んで決めてもらうので、長く待つ
        if (d.waiting) { clearTimeout(timer); timer = late(6e5); onwait(); return; }
        if (d.error) done(ng, failure(d.error)); else done(ok, d.data);
    };
    const done = (f, v) => { clearTimeout(timer); removeEventListener('message', listen); f(v); };
    addEventListener('message', listen);
    postMessage({source: 'tonewarp-page', type: 'call', id, action, args, quiet}, location.origin);
});
/** @param {string} action extension/background.js の READS と WRITES と STEPS にある名前 */
export const ask = async (action, args = {}, opt = {}) => {
    if (!config.demo && Number(version()) < SINCE[action]) throw failure({code: 'old'});
    return config.demo ? (await import('./demo-account.js')).answer(action, args) : viaExtension(action, args, opt);
};
/** 拡張機能で「接続をやめる」が押された */
export const whenEnded = f => addEventListener('message', e => { if (e.source === window && e.origin === location.origin && e.data?.source === 'tonewarp-connect' && e.data.ended) f(); });
