// 作品の中身 (project.json と素材) を集める。Scratch の配信サーバーから直接取り、この端末に覚えておく
import {get as api} from './api.js';
import {config} from './config.js';
import {unzip} from '/vendor/ttw/web/sb3.js';

const BOX = 'tonewarp-projects', KEEP = 24, PARALLEL = 16;

/** ttw では動かせない形式 */
export class Unsupported extends Error {}

/** @param {{signal?: AbortSignal, secret?: boolean, tries?: number}} [opt] secret: Service Worker にもブラウザーにも覚えさせない */
const fetchBytes = async (url, {signal, secret = false, tries = 4} = {}) => {
    for (let i = 1; ; i++) {
        let error;
        try {
            const res = await fetch(url, {signal, credentials: 'omit', ...(secret ? {cache: 'no-store'} : {})});
            if (res.ok) return new Uint8Array(await res.arrayBuffer());
            error = Object.assign(new Error(`HTTP ${res.status}`), {status: res.status, final: res.status >= 400 && res.status < 500 && res.status !== 429});
        } catch (e) { error = e; }
        if (error.final || error.name === 'AbortError' || i >= tries) throw error;
        await new Promise(r => setTimeout(r, 400 * 2 ** i * (0.7 + Math.random() * 0.6)));
    }
};

const openBox = async () => { try { return await globalThis.caches?.open(BOX); } catch { return null; } };
const bodyAt = (id, token) => `${config.projects}/${id}?token=${encodeURIComponent(token)}`;
/** 作品の本体。更新日時が同じなら、覚えているものを使う */
const body = async (id, signal) => {
    const {token, modified} = await api(`/projects/${id}/token`, null, signal);
    const box = modified ? await openBox() : null, key = `/__project/${id}?at=${encodeURIComponent(modified)}`;
    const hit = await box?.match(key).catch(() => null);
    if (hit) return new Uint8Array(await hit.arrayBuffer());
    const data = await fetchBytes(bodyAt(id, token), {signal});
    if (box) {
        try {
            const old = (await box.keys()).filter(r => new URL(r.url).pathname === `/__project/${id}`);
            await Promise.all(old.map(r => box.delete(r)));
            await box.put(key, new Response(data));
            const all = await box.keys();
            await Promise.all(all.slice(0, Math.max(0, all.length - KEEP)).map(r => box.delete(r)));
        } catch { /* 覚えられなくても動く */ }
    }
    return data;
};

/** 開きそうな作品の本体だけを、先に取っておく */
export const prefetch = id => { if (!navigator.connection?.saveData && globalThis.caches) body(id).catch(() => {}); };

/** エディタに渡す本体。素材はエディタが自分で取る @param {string} [token] 自分の作品の札。あれば、サーバーには聞かず、どこにも覚えない */
export const loadBody = (id, {token} = {}) => (token ? fetchBytes(bodyAt(id, token), {secret: true}) : body(id));

/** 作品が使う素材のファイル名 */
export const assetsOf = project => [...new Set(project.targets.flatMap(t => [...t.costumes, ...t.sounds]).map(a => a.md5ext || `${a.assetId}.${a.dataFormat}`))].filter(n => /^[\w.-]+$/.test(n));

/**
 * token: 共有していない自分の作品の札。あれば、サーバーには何も聞かず、どこにも覚えない
 * @param {(done: number, all: number) => void} progress
 * @returns {Promise<{files: Map<string, Uint8Array>, project: object}>}
 */
export const loadProject = async (id, {signal, progress = () => {}, token} = {}) => {
    const secret = !!token, raw = secret ? await fetchBytes(bodyAt(id, token), {signal, secret}) : await body(id, signal);
    let files;
    if (raw[0] === 0x50 && raw[1] === 0x4b) {
        files = await unzip(raw);
        if (!files.has('project.json')) throw new Unsupported('Scratch 3 より前の形式');
    } else files = new Map([['project.json', raw]]);
    let project;
    try { project = JSON.parse(new TextDecoder().decode(files.get('project.json'))); } catch { throw new Unsupported('Scratch 3 より前の形式'); }
    if (!Array.isArray(project?.targets)) throw new Unsupported('Scratch 3 より前の形式');
    const names = assetsOf(project).filter(n => !files.has(n));
    let next = 0, done = 0;
    progress(0, names.length);
    await Promise.all(Array.from({length: Math.min(PARALLEL, names.length)}, async () => {
        while (next < names.length) {
            const name = names[next++];
            // 素材が消えている作品もある。その素材だけ無しで動かす
            try { files.set(name, await fetchBytes(`${config.assets}/internalapi/asset/${name}/get/`, {signal, secret})); } catch (e) { if (!e.final) throw e; }
            progress(++done, names.length);
        }
    }));
    return {files, project};
};
