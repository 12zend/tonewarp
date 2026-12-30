// 拡張機能「tonewarp connect」に頼んで、Scratch のアカウントを使う。
// 拡張機能がこのブラウザーから Scratch に直接送る。ログイン情報はページにもサーバーにも来ない
import {config} from './config.js';

const REJECTED = {
    isEmpty: 'コメントが空です。', isFlood: '続けて送るには早すぎます。30秒ほど待ってください。', isBad: 'Scratch の不適切な言葉の検査に引っかかりました。言い回しを変えてみてください。',
    hasChatSite: '監視されていないチャットへのリンクは送れません。', isSpam: '同じ内容を何度も送っているため、Scratch に断られました。', isMuted: 'あなたのアカウントは今、Scratch でコメントを止められています。',
    isUnconstructive: 'Scratch に、相手を傷つけるかもしれないと判断されました。言い回しを変えてみてください。', isDisallowed: 'ここではコメントが閉じられています。', isIPMuted: 'お使いの回線からのコメントが、Scratch で止められています。',
    isTooLong: 'コメントが長すぎます。', isNotPermitted: 'このアカウントではまだコメントできません。Scratch でメールアドレスを確認してください。'
};
const TEXT = {
    signedout: 'このブラウザーでは Scratch にログインしていません。Scratch でログインしてから、もう一度押してください。', banned: 'このアカウントは Scratch で停止されています。',
    consent: '拡張機能での確認がまだです。「ログイン」を押してください。', declined: '接続していません。ログイン情報は使っていません。', gesture: '時間がたったので、送っていません。もう一度押してください。',
    changed: 'Scratch のアカウントが変わっていたので、送っていません。名前を確かめて、もう一度押してください。', limit: '続けて送りすぎです。少し待ってからもう一度お試しください。', self: '自分はフォローできません。',
    denied: 'Scratch に断られました。このアカウントではできない操作かもしれません。', busy: 'Scratch が混み合っています。少し待ってからもう一度お試しください。', upstream: 'Scratch につながりませんでした。時間をおいてもう一度お試しください。',
    offline: 'Scratch につながりませんでした。インターネットの接続を確かめてください。', unsure: '返事がなく、Scratch に届いたか分かりません。送り直す前に、ページを読み込み直して確かめてください。',
    late: '拡張機能から返事がありません。ページを読み込み直してください。'
};
const failure = ({code, reason}) => Object.assign(new Error(code === 'rejected' ? REJECTED[reason] || 'Scratch がコメントを受け付けませんでした。' : TEXT[code] || '拡張機能がうまく動きませんでした。ページを読み込み直してください。'), {code, reason});

const version = () => document.documentElement.dataset.tonewarpConnect;
export const hasExtension = () => config.demo || version() === '2';
/** ログイン情報をサーバーに渡していた頃の版。もう使わない */
export const hasOldExtension = () => version() === '1';

const viaExtension = (action, args, {quiet = false, onwait = () => {}} = {}) => new Promise((ok, ng) => {
    const id = crypto.randomUUID(), late = ms => setTimeout(() => done(ng, failure({code: 'late'})), ms);
    let timer = late(60000);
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
/** @param {string} action extension/background.js の READS と WRITES にある名前 */
export const ask = async (action, args = {}, opt = {}) => (config.demo ? (await import('./demo-account.js')).answer(action, args) : viaExtension(action, args, opt));
/** 拡張機能で「接続をやめる」が押された */
export const whenEnded = f => addEventListener('message', e => { if (e.source === window && e.origin === location.origin && e.data?.source === 'tonewarp-connect' && e.data.ended) f(); });
