// 作品を Scratch に送る。送るのは拡張機能 (scratch.js)。ここは、送る前の確かめと、送る順番を受け持つ。
// 順番は、券をもらう → 素材を全部 → 作品の本体 → サムネイル → 共有。途中で失敗しても、Scratch にある元の作品は変わらない
import {scratch} from './account.js';
import {t} from './i18n.js';
import {assetsOf} from './load.js';

/** Scratch の上限 (extension/background.js の MOST と同じ) */
const MOST = {asset: 10 * 2 ** 20, json: 5 * 2 ** 20};
/** 公式の Scratch にもある拡張機能 */
const OFFICIAL = ['pen', 'music', 'videoSensing', 'faceSensing', 'text2speech', 'translate', 'makeymakey', 'microbit', 'ev3', 'boost', 'wedo2', 'gdxfor'];

const problem = (key, params) => Object.assign(new Error(t(key, params)), {code: 'unready'});
const utf8 = s => new TextEncoder().encode(s);

/** 作品の本体の印。書き方の違いは除く。拡張機能の markOf と同じ作り方 */
export const markOf = async text => {
    let same = text;
    try { same = JSON.stringify(JSON.parse(text)); } catch { /* Scratch 3 より前の形式 */ }
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(same)))].map(x => x.toString(16).padStart(2, '0')).join('');
};
/** 公式の Scratch では開けなくなるもの */
const strange = p => [...(p.extensions || []).filter(x => !OFFICIAL.includes(x)), ...(p.customFonts?.length ? ['font'] : []), ...(p.targets.some(x => Object.values(x.blocks).some(b => b?.opcode === 'procedures_return')) ? ['return'] : [])];

/**
 * 送ってよい中身かを確かめ、送る素材を選ぶ
 * @param {Record<string, Uint8Array>} files 素材の名前 → 中身
 * @param {Set<string>} known もう Scratch にある素材
 * @param {object} [base] 開いたときの作品。もとから入っていたものは、とがめない
 */
export const inspect = (json, files, known, base) => {
    let p = null;
    try { p = JSON.parse(json); } catch { /* 下で断る */ }
    if (!p?.targets?.some(x => x.isStage)) throw problem('save.no.empty');
    if (utf8(json).length > MOST.json) throw problem('save.no.big');
    const before = base?.targets?.some(x => x.blocks) ? strange(base) : [];
    if (strange(p).some(x => !before.includes(x))) throw problem('save.no.foreign');
    const names = assetsOf(p).filter(n => !known.has(n));
    if (names.some(n => !files[n]?.length)) throw problem('save.no.lost');
    if (names.some(n => files[n].length > MOST.asset)) throw problem('save.no.asset');
    return names;
};
const base64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };

/**
 * @param {object} o
 * @param {'create' | 'save' | 'copy' | 'remix'} o.kind
 * @param {number | null} o.project 保存する作品、または元にする作品
 * @param {() => Promise<void>} [o.prepare] 送り始める直前にすること。失敗したら送らない
 * @param {() => Promise<Blob>} [o.picture] サムネイルにする絵
 * @param {string[]} [o.marks] 上書きしてよい中身の印。Scratch にあるものがどれとも違えば、送らない
 * @param {boolean} [o.share] 続けて共有もする
 * @returns {Promise<{id: number, title: string, marks: string[], checked: boolean, share: null | {error?: Error, at?: number}}>}
 */
export const send = async ({kind, project = null, title, json, files = {}, known = new Set(), base, marks = [], prepare = async () => {}, picture, share = false, onstep = () => {}}) => {
    const names = inspect(json, files, known, base);
    onstep(t('save.busy'));
    // 押した印は数秒で消える。時間のかかることより先に、券をもらう
    const ticket = await scratch.begin({kind, project, assets: names, share});
    await prepare();
    for (const [i, name] of names.entries()) {
        onstep(t('save.assets', {n: i + 1, all: names.length}));
        await scratch.step('asset', {ticket, name, data: base64(files[name])});
        known.add(name);
    }
    onstep(t('save.busy'));
    const done = await scratch.step('content', {ticket, json, title: title.trim().slice(0, 100) || t('untitled'), before: marks});
    if (picture) try { await scratch.step('picture', {ticket, data: base64(new Uint8Array(await (await picture()).arrayBuffer()))}); } catch { /* 作品は保存できている */ }
    let out = null;
    if (share) { onstep(t('share.busy')); out = await scratch.step('share', {ticket}).catch(error => ({error})); }
    return {...done, share: out};
};
/** 保存してある作品を、そのまま共有する */
export const publish = async project => { const ticket = await scratch.begin({kind: 'share', project, assets: [], share: true}); return scratch.step('share', {ticket}); };
