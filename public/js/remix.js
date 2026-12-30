// 作品のページの「リミックス」。今の中身のまま自分の作品として写し、続きをエディタで直す。写しは共有していない状態で始まる
import {withAccount} from './account.js';
import {h, toast} from './dom.js';
import {t} from './i18n.js';
import {assetsOf, Unsupported} from './load.js';
import {nav} from './nav.js';
import {send} from './save.js';

/** @param {{id: number, title: string}} p @param {() => Promise<{files: Map<string, Uint8Array>, project: object}>} files */
export const remixButton = (p, files) => {
    const b = h('button', {class: 'btn', type: 'button'}, t('remix'));
    b.addEventListener('click', () => withAccount(t('remix.why'), async () => {
        b.disabled = true; b.textContent = t('remix.busy');
        try {
            const {files: all, project} = await files();
            // 素材は、もう Scratch にある
            const {id} = await send({kind: 'remix', project: p.id, title: p.title || t('untitled'), json: new TextDecoder().decode(all.get('project.json')), known: new Set(assetsOf(project)), base: project});
            nav.leave(`/projects/editor#${id}`);
        } catch (e) { toast(e instanceof Unsupported ? t('remix.old') : e.code ? e.message : t('sb3.failed')); b.disabled = false; b.textContent = t('remix'); }
    }));
    return b;
};
