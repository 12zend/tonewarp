// プロフィールのコメント。Scratch は、昔のページの部品をそのまま HTML で返す。
// 画面には入れない別の文書として読み、要る値だけを拾って、ほかのコメントと同じ形にする
import {config} from './config.js';
import {makeShapes} from './shape.js';

const shape = makeShapes({hosts: config});
/** 部品の中の改行と字下げは、見た目には出ないもの */
export const tidy = html => String(html || '').replace(/\s+/g, ' ').trim();

const read = (el, parent) => {
    const box = el.querySelector('.comment'), id = box?.getAttribute('data-comment-id'), who = box?.querySelector('[data-comment-user]')?.getAttribute('data-comment-user');
    if (!/^\d{1,15}$/.test(id || '') || !/^[\w-]{1,30}$/.test(who || '')) return null;
    // 番号は「返信」のボタンか、顔の絵の場所から分かる。Scratch チームの人は、名前に * が付く
    const user = box.querySelector('[data-commentee-id]')?.getAttribute('data-commentee-id') || /\/user\/(\d+)_/.exec(box.querySelector('img.avatar')?.getAttribute('src') || '')?.[1];
    return {id, parent_id: parent, content: tidy(box.querySelector('.content')?.innerHTML), datetime_created: box.querySelector('.time')?.getAttribute('title') || '', author: {id: user, username: who, scratchteam: !!box.querySelector('.name')?.textContent.includes('*')}};
};
/** @returns {object[]} shape.comment の形。thread に、その返信 */
export const profileComments = html => {
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html'), out = [];
    for (const li of doc.querySelectorAll('li.top-level-reply:not(.removed)')) {
        const c = read(li, null);
        if (!c) continue;
        const thread = [...li.querySelectorAll('li.reply:not(.removed)')].map(x => read(x, c.id)).filter(Boolean).map(shape.comment);
        out.push({...shape.comment({...c, reply_count: thread.length}), thread});
    }
    return out;
};
