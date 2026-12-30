// 拡張機能を組み立てる: node tools/build-extension.mjs [tonewarp の URL]
// できた extension/dist を、Chrome か Edge の「パッケージ化されていない拡張機能を読み込む」で選ぶ
import fs from 'node:fs';
import path from 'node:path';

/** @param {string} site 渡す相手。ここ以外には決して渡さない */
export const build = (site, out) => {
    const u = new URL(site), local = ['localhost', '127.0.0.1'].includes(u.hostname);
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) throw new Error('https の URL (手元で試すときは http://localhost) を渡してください');
    const dir = path.join(import.meta.dirname, '../extension');
    fs.mkdirSync(out, {recursive: true});
    for (const f of ['background.js', 'content.js']) fs.writeFileSync(path.join(out, f), fs.readFileSync(path.join(dir, f), 'utf8').replaceAll('__ORIGIN__', u.origin));
    fs.writeFileSync(path.join(out, 'manifest.json'), `${JSON.stringify({
        manifest_version: 3, name: 'tonewarp connect', version: '0.1.0', description: `このブラウザーの Scratch のログインを ${u.host} で使えるようにします。`,
        permissions: ['cookies'], host_permissions: ['https://scratch.mit.edu/*'], background: {service_worker: 'background.js'},
        // 番号 (ポート) は書けないので、content.js の中で確かめる
        content_scripts: [{matches: [`${u.protocol}//${u.hostname}/*`], js: ['content.js'], run_at: 'document_start'}]
    }, null, 2)}\n`);
    return u.origin;
};
if (process.argv[1] === import.meta.filename) {
    const out = path.join(import.meta.dirname, '../extension/dist');
    try { console.log(`${build(process.argv[2] || 'http://localhost:8787', out)} 専用の拡張機能を作りました: ${out}`); } catch (e) { console.error(e.code === 'ERR_INVALID_URL' ? 'URL が正しくありません' : e.message); process.exitCode = 1; }
}
