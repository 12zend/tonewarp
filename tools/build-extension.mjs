// 拡張機能を組み立てる: node tools/build-extension.mjs [tonewarp の URL]
// できた extension/dist を、Chrome か Edge の「パッケージ化されていない拡張機能を読み込む」で選ぶ
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.join(import.meta.dirname, '../extension');
/** 入れるファイルは、ここに書いたものだけ */
export const FILES = ['manifest.json', 'background.js', 'content.js', 'panel.html', 'panel.css', 'panel.js', '_locales/ja/messages.json', '_locales/en/messages.json', 'icons/16.png', 'icons/32.png', 'icons/48.png', 'icons/128.png'];

/** @param {string} site 操作を頼めるサイト。ここ以外からの頼みは受けない */
export const build = (site, out) => {
    const u = new URL(site), local = ['localhost', '127.0.0.1'].includes(u.hostname);
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) throw new Error('https の URL (手元で試すときは http://localhost) を渡してください');
    // 番号 (ポート) は matches に書けないので、content.js の中で確かめる
    const fill = {__ORIGIN__: u.origin, __HOST__: u.host, __MATCH__: `${u.protocol}//${u.hostname}/*`};
    fs.rmSync(out, {recursive: true, force: true});
    for (const f of FILES) {
        const from = path.join(DIR, f), to = path.join(out, f);
        fs.mkdirSync(path.dirname(to), {recursive: true});
        if (f.endsWith('.png')) fs.copyFileSync(from, to);
        else fs.writeFileSync(to, fs.readFileSync(from, 'utf8').replace(/__(ORIGIN|HOST|MATCH)__/g, k => fill[k]));
    }
    return u.origin;
};
if (process.argv[1] === import.meta.filename) {
    const out = path.join(DIR, 'dist');
    try { console.log(`${build(process.argv[2] || 'http://localhost:8787', out)} 専用の拡張機能を作りました: ${out}`); } catch (e) { console.error(e.code === 'ERR_INVALID_URL' ? 'URL が正しくありません' : e.message); process.exitCode = 1; }
}
