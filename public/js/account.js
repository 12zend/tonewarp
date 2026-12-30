// Scratch のアカウントとのつなぎ方
//   1. ブラウザー拡張「tonewarp connect」: このブラウザーの Scratch のログインをそのまま使う (基本)
//   2. ユーザー名とパスワード: サーバーの設定で許したときだけ
// ブラウザーの決まりで、ページだけでは scratch.mit.edu のログイン状態を読めないので、1 には拡張機能が要る
import {get, post, whenSignedOut} from './api.js';
import {config} from './config.js';
import {h, toast} from './dom.js';
import {store} from './store.js';

let user = null, passwordLogin = false;
const listeners = new Set();
export const account = {
    get user () { return user; },
    /** @returns {() => void} やめる */
    onchange (f) { listeners.add(f); return () => listeners.delete(f); }
};
const set = u => { if (u?.name === user?.name) return; user = u; for (const f of [...listeners]) f(user); };
whenSignedOut(() => set(null));

export const hasExtension = () => document.documentElement.dataset.tonewarpConnect === '1';
/** 拡張機能に、つなぐよう頼む。ログイン情報そのものはページには渡ってこない */
const viaExtension = ({quiet = false, onwait = () => {}} = {}) => new Promise((ok, ng) => {
    const id = crypto.randomUUID(), late = ms => setTimeout(() => done(ng, new Error('拡張機能から返事がありません。ページを読み込み直してください。')), ms);
    let timer = late(20000);
    const listen = e => {
        const d = e.data;
        if (e.source !== window || e.origin !== location.origin || d?.source !== 'tonewarp-connect' || d.id !== id) return;
        // 拡張機能が、渡してよいかを別のタブで聞いている。読んで決めてもらうので、長く待つ
        if (d.waiting) { clearTimeout(timer); timer = late(6e5); onwait(); return; }
        if (d.user) done(ok, d.user); else done(ng, Object.assign(new Error(d.message || 'つなげませんでした。'), {code: d.code}));
    };
    const done = (f, v) => { clearTimeout(timer); removeEventListener('message', listen); f(v); };
    addEventListener('message', listen);
    postMessage({source: 'tonewarp-page', type: 'connect', id, quiet}, location.origin);
});

export const startAccount = async () => {
    const me = await get('/me').catch(() => ({user: null})), u = me.user;
    passwordLogin = !!me.passwordLogin;
    set(u);
    // 前につないだことがあるなら、黙ってつなぎ直す
    if (!u && store.autoConnect() && hasExtension()) await viaExtension({quiet: true}).then(set, () => {});
};
// 拡張機能で「接続をやめる」が押された。Cookie はもう消えている
addEventListener('message', e => { if (e.source === window && e.origin === location.origin && e.data?.source === 'tonewarp-connect' && e.data.cleared) { store.setAutoConnect(false); startAccount(); } });
export const signOut = async () => {
    await post('/logout').catch(() => {});
    store.setAutoConnect(false); set(null);
    toast('ログアウトしました。Scratch のほうはログインしたままです');
};

/** つながっていればすぐ、いなければつないでもらってから f を呼ぶ */
export const withAccount = async (why, f) => { if (user || await openDialog(why)) return f(user); };

export const openDialog = why => new Promise(finish => {
    const error = h('p', {class: 'form-error', role: 'alert'});
    let ok = false;
    const attempt = async (button, f) => {
        button.disabled = true; error.textContent = '';
        try { const u = await f(); ok = true; set(u); toast(`${u.name} でログインしました`); dialog.close(); } catch (e) {
            error.replaceChildren(e.message, ...(e.code === 'signedout' ? [' ', h('a', {href: `${config.scratch}/login`, target: '_blank', rel: 'noopener'}, 'Scratch を開く')] : []));
        } finally { button.disabled = false; }
    };
    const extension = hasExtension()
        ? h('div', {class: 'way'}, h('p', null, 'このブラウザーで Scratch にログインしていれば、パスワードなしで続けられます。'),
            h('button', {class: 'btn go wide', type: 'button', onclick: e => attempt(e.currentTarget, async () => { const u = await viaExtension({onwait: () => { error.textContent = '拡張機能の確認画面を開きました。読んで決めると、ここに戻ります。'; }}); store.setAutoConnect(true); return u; })}, 'Scratch のログインで続ける'))
        : h('div', {class: 'way'}, h('h3', null, '拡張機能を使う'),
            h('p', null, 'tonewarp connect を入れると、このブラウザーの Scratch のログインをそのまま使えます。', h('a', {href: '/about#connect'}, '入れ方')));
    const name = h('input', {name: 'username', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true, maxlength: 30}), password = h('input', {name: 'password', type: 'password', autocomplete: 'current-password', required: true, maxlength: 200});
    const send = h('button', {class: hasExtension() ? 'btn wide' : 'btn go wide'}, 'ログイン');
    const form = passwordLogin && h('form', {class: 'way', onsubmit: e => { e.preventDefault(); attempt(send, async () => { const {user: u} = await post('/login', {username: name.value.trim(), password: password.value}); password.value = ''; return u; }); }},
        h('h3', null, 'ユーザー名とパスワード'),
        h('p', null, config.demo ? 'デモです。本物のパスワードは入れないでください。demo_user / demo-password で試せます。' : 'パスワードはこのサーバーを通って Scratch に届きます。保存はしません。'),
        h('label', null, 'Scratch のユーザー名', name), h('label', null, 'パスワード', password), send);
    const dialog = h('dialog', {class: 'dialog', 'aria-labelledby': 'account-title'},
        h('button', {class: 'ghost dialog-close', type: 'button', onclick: () => dialog.close()}, '閉じる'),
        h('h2', {id: 'account-title'}, 'Scratch アカウントでログイン'), h('p', null, why || 'コメント、好き、お気に入り、フォローに使います。'), extension, form, error);
    dialog.addEventListener('close', () => { dialog.remove(); finish(ok); });
    dialog.addEventListener('click', e => { if (e.target === dialog || e.target.closest?.('a[href^="/"]')) dialog.close(); });
    document.body.append(dialog);
    dialog.showModal();
});
