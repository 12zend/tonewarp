// 共有の確認と、そのボタン。共有すると公開になるので、何が見えるようになるかを必ず見せてから送る
import {account} from './account.js';
import {h, toast} from './dom.js';
import {edits} from './edits.js';
import {t} from './i18n.js';
import {publish} from './save.js';

/**
 * 確かめの窓
 * @param {[string, unknown, string?][]} choices [文字, 選んだときの値, クラス]
 * @returns {Promise<unknown>} 閉じただけなら null
 */
export const choose = (title, body, choices) => new Promise(finish => {
    let picked = null;
    const dialog = h('dialog', {class: 'dialog', 'aria-labelledby': 'choose-title'}, h('h2', {id: 'choose-title'}, title), [body].flat().filter(Boolean).map(x => h('p', null, x)),
        h('div', {class: 'row'}, choices.map(([text, value, kind = 'btn']) => h('button', {class: kind, type: 'button', onclick: () => { picked = value; dialog.close(); }}, text)), h('button', {class: 'ghost', type: 'button', onclick: () => dialog.close()}, t('edit.cancel'))));
    dialog.addEventListener('close', () => { dialog.remove(); finish(picked); });
    document.body.append(dialog); dialog.showModal();
});
/** @param {string} title 作品の題名 @param {boolean} [dirty] 先に保存するものがある */
export const askShare = (title, dirty = false) => choose(t('share.ask', {title}), [t('share.what', {name: account.user.name}), t('share.check'), dirty && t('share.dirty'), t('share.undo')], [[t('share.go'), true, 'btn go']]);

/** 共有していない自分の作品のページに出すボタン @param {{id: number, title: string}} p */
export const shareButton = (p, done) => {
    const b = h('button', {class: 'btn', type: 'button'}, t('share'));
    b.addEventListener('click', async () => {
        if (!await askShare(p.title || t('untitled'))) return;
        b.disabled = true; b.textContent = t('share.busy');
        try { const {at} = await publish(p.id); edits.saved(p.id, {}, at); toast(t('share.done')); done(); } catch (e) { toast(e.message); b.disabled = false; b.textContent = t('share'); }
    });
    return b;
};
