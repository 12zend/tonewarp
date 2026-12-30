// 自分の作品を sb3 ファイルに保存する。集めるのも、まとめるのも、このブラウザーの中だけ
import {h, toast} from './dom.js';
import {t} from './i18n.js';
import {assetsOf, loadProject, Unsupported} from './load.js';
import {zip} from '/vendor/ttw/web/sb3.js';

/** ファイル名に使えない文字を外す */
export const fileName = (title, id) => `${title.normalize('NFC').replace(/[\\/:*?"<>|\p{Cc}\p{Cf}]/gu, '_').replace(/^[\s.]+|[\s.]+$/g, '').slice(0, 100) || id}.sb3`;

/**
 * 再生のために集めたものを、保存でも使い回す
 * @param {number} id
 * @param {() => Promise<string>} [token] 共有していない作品の札をもらう
 */
export const supply = (id, token) => {
    let last = null;
    const load = async (_, opt) => { last = (async () => loadProject(id, {...opt, token: token && await token()}))(); return last; };
    return {load, files: () => (last ? last.catch(() => load(id)) : load(id))};
};

/** @param {{id: number, title: string}} p @param {() => ReturnType<typeof loadProject>} files */
export const saveButton = (p, files) => {
    const b = h('button', {class: 'ghost', type: 'button'}, t('sb3.save'));
    b.addEventListener('click', async () => {
        b.disabled = true; b.textContent = t('sb3.busy');
        try {
            const {files: all, project} = await files(), lost = assetsOf(project).filter(n => !all.has(n)).length;
            const url = URL.createObjectURL(new Blob([await zip(all)], {type: 'application/x.scratch.sb3'}));
            h('a', {href: url, download: fileName(p.title, p.id)}).click();
            setTimeout(() => URL.revokeObjectURL(url), 60e3);
            toast(lost ? t('sb3.lost', {n: lost}) : t('sb3.done'));
        } catch (e) { toast(e instanceof Unsupported ? t('sb3.old') : e.code ? e.message : t('sb3.failed')); } finally { b.disabled = false; b.textContent = t('sb3.save'); }
    });
    return b;
};
