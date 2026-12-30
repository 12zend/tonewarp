// Scratch のアカウントの状態と、アカウントを使う操作。送るのは拡張機能 (scratch.js)。サーバーは関わらない
import {config} from './config.js';
import {h, toast} from './dom.js';
import {ask, hasExtension, hasOldExtension, whenEnded} from './scratch.js';
import {makeShapes} from './shape.js';
import {store} from './store.js';

export {hasExtension};
const shape = makeShapes({hosts: config});
let user = null;
const listeners = new Set();
export const account = {
    get user () { return user; },
    /** @returns {() => void} やめる */
    onchange (f) { listeners.add(f); return () => listeners.delete(f); }
};
const set = u => { if (u?.name === user?.name) return; user = u; for (const f of [...listeners]) f(user); };

const connect = async opt => { const {id, name} = await ask('me', {}, opt), u = {id, name, avatar: shape.face(id)}; set(u); return u; };
/** 操作を頼む。ログインが切れていたら、画面もログアウトに合わせる */
const act = async (action, args) => {
    try { return await ask(action, {...args, as: user?.name}); } catch (e) {
        if (['signedout', 'banned', 'consent'].includes(e.code)) set(null);
        if (e.code === 'changed') await connect({quiet: true}).catch(() => set(null));
        throw e;
    }
};
let follows = null;
export const scratch = {
    feed: async () => ({items: shape.cards(await act('feed'))}),
    /** フォロー中の人の名前。10分は聞き直さない */
    following: () => {
        if (follows?.name !== user?.name || Date.now() - follows.at > 6e5) { const mine = follows = {name: user?.name, at: Date.now(), list: act('following')}; mine.list.catch(() => { if (follows === mine) follows = null; }); }
        return follows.list;
    },
    mine: project => act('mine', {project}),
    /** @param {'love' | 'favorite'} kind */
    mark: async (kind, project, on) => (await act(kind, {project, on})).on,
    follow: async (name, on) => { follows = null; return (await act('follow', {name, on})).on; },
    /** @param {'project' | 'studio'} kind */
    comment: async (kind, id, {content, parent = null, to = null}) => shape.comment(await act('comment', {kind, id, content, parent, to}))
};

export const startAccount = async () => {
    // 前にログインしたことがあるなら、黙ってつなぎ直す
    if (store.autoConnect() && hasExtension()) await connect({quiet: true}).catch(() => {});
};
export const signOut = () => {
    store.setAutoConnect(false); set(null);
    toast('ログアウトしました。Scratch のほうはログインしたままです');
};
whenEnded(() => { store.setAutoConnect(false); set(null); });

/** つながっていればすぐ、いなければつないでもらってから f を呼ぶ */
export const withAccount = async (why, f) => { if (user || await openDialog(why)) return f(user); };

export const openDialog = why => new Promise(finish => {
    const error = h('p', {class: 'form-error', role: 'alert'});
    let ok = false;
    const login = async e => {
        const button = e.currentTarget;
        button.disabled = true; error.textContent = '';
        try {
            const u = await connect({onwait: () => { error.textContent = '拡張機能の確認画面を開きました。読んで決めると、ここに戻ります。'; }});
            ok = true; store.setAutoConnect(true); toast(`${u.name} でログインしました`); dialog.close();
        } catch (x) {
            error.replaceChildren(x.message, ...(x.code === 'signedout' ? [' ', h('a', {href: `${config.scratch}/login`, target: '_blank', rel: 'noopener'}, 'Scratch を開く')] : []));
        } finally { button.disabled = false; }
    };
    const way = hasExtension()
        ? h('div', {class: 'way'}, h('p', null, config.demo ? 'デモです。架空のアカウント demo_user で試せます。何を送っても誰にも届きません。' : 'このブラウザーの Scratch のログインを使い、拡張機能が Scratch に直接送ります。ログイン情報は tonewarp のサーバーに渡りません。'),
            h('button', {class: 'btn go wide', type: 'button', onclick: login}, 'Scratch のログインで続ける'))
        : h('div', {class: 'way'}, h('h3', null, hasOldExtension() ? '拡張機能を新しくしてください' : '拡張機能を使う'),
            h('p', null, hasOldExtension() ? '入っている tonewarp connect は古い版で、もう使えません。新しい版に入れ替えてください。' : 'tonewarp connect を入れると、このブラウザーの Scratch のログインをそのまま使えます。', h('a', {href: '/about#connect'}, '入れ方')));
    const dialog = h('dialog', {class: 'dialog', 'aria-labelledby': 'account-title'},
        h('button', {class: 'ghost dialog-close', type: 'button', onclick: () => dialog.close()}, '閉じる'),
        h('h2', {id: 'account-title'}, 'Scratch アカウントでログイン'), h('p', null, why || 'コメント、好き、お気に入り、フォローに使います。'), way, error);
    dialog.addEventListener('close', () => { dialog.remove(); finish(ok); });
    dialog.addEventListener('click', e => { if (e.target === dialog || e.target.closest?.('a[href^="/"]')) dialog.close(); });
    document.body.append(dialog);
    dialog.showModal();
});
