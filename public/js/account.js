// Scratch のアカウントの状態と、アカウントを使う操作。送るのは拡張機能 (scratch.js)。サーバーは関わらない
import {config} from './config.js';
import {h, toast} from './dom.js';
import {t} from './i18n.js';
import {ask, hasExtension, hasOldExtension, whenEnded} from './scratch.js';
import {tidy} from './profile-comments.js';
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
    /** 自分の作品の、今の「使い方」(instructions) と「メモとクレジット」(description) */
    text: project => act('text', {project}),
    /** 私の作品。from は何ページ目か */
    stuff: async (shelf, sort, page) => { const d = await act('stuff', {shelf, sort, page}); return {items: d.items.map(shelf === 'studios' ? shape.mineStudio : shape.mine).filter(Boolean), next: d.next}; },
    /** 自分の作品1つ。共有していないものも読める */
    own: async project => { const d = await act('own', {project}); return {project: shape.project(d.project), shared: d.shared === true, token: d.token}; },
    /** @param {string} before 書き始めたときの文。Scratch の今の文と違えば、送らずに知らせる */
    describe: (project, field, text, before) => act('describe', {project, field, text, before}),
    /** 作品を作る・保存する・共有する前の券をもらう。続きは step で、その券を見せる (save.js) */
    begin: async args => (await act('begin', args)).ticket,
    /** @param {'asset' | 'content' | 'picture' | 'share'} name */
    step: (name, args) => act(name, args),
    /** @param {'love' | 'favorite'} kind */
    mark: async (kind, project, on) => (await act(kind, {project, on})).on,
    follow: async (name, on) => { follows = null; return (await act('follow', {name, on})).on; },
    /**
     * @param {'project' | 'studio' | 'user'} kind
     * @param {number | string} id 利用者のときは名前
     */
    comment: async (kind, id, {content, parent = null, to = null}) => {
        if (kind !== 'user') return shape.comment(await act('comment', {kind, id, content, parent, to}));
        const c = await act('profileComment', {name: id, content, parent, to});
        return shape.comment({...c, content: tidy(c.content)});
    }
};

let settle;
/** 開いたときの自動ログインが、できたか、できないと分かった */
export const settled = new Promise(r => { settle = r; });
export const startAccount = async () => {
    // 前にログインしたことがあるなら、黙ってつなぎ直す
    if (store.autoConnect() && hasExtension()) await connect({quiet: true}).catch(() => {});
    settle();
};
export const signOut = () => {
    store.setAutoConnect(false); set(null);
    toast(t('account.out'));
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
            const u = await connect({onwait: () => { error.textContent = t('account.asking'); }});
            ok = true; store.setAutoConnect(true); toast(t('account.done', {name: u.name})); dialog.close();
        } catch (x) {
            error.replaceChildren(x.message, ...(x.code === 'signedout' ? [' ', h('a', {href: `${config.scratch}/login`, target: '_blank', rel: 'noopener'}, t('account.scratch'))] : []));
        } finally { button.disabled = false; }
    };
    const way = hasExtension()
        ? h('div', {class: 'way'}, h('p', null, t(config.demo ? 'account.demo' : 'account.how')),
            h('button', {class: 'btn go wide', type: 'button', onclick: login}, t('account.go')))
        : h('div', {class: 'way'}, h('h3', null, t(hasOldExtension() ? 'account.old' : 'account.get')),
            h('p', null, t(hasOldExtension() ? 'account.old.text' : 'account.get.text'), ' ', h('a', {href: '/about#connect'}, t('account.get.link'))));
    const dialog = h('dialog', {class: 'dialog', 'aria-labelledby': 'account-title'},
        h('button', {class: 'ghost dialog-close', type: 'button', onclick: () => dialog.close()}, t('close')),
        h('h2', {id: 'account-title'}, t('account.title')), h('p', null, why || t('account.lede')), way, error);
    dialog.addEventListener('close', () => { dialog.remove(); finish(ok); });
    dialog.addEventListener('click', e => { if (e.target === dialog || e.target.closest?.('a[href^="/"]')) dialog.close(); });
    document.body.append(dialog);
    dialog.showModal();
});
