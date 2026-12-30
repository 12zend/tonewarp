// Chrome ウェブストアに出す ZIP を作る: npm run package:extension
// 操作を頼めるサイトの URL は package.json の package:extension に1か所だけ書いてある
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {build, FILES} from './build-extension.mjs';

/** 時刻を入れないので、中身が同じなら ZIP も同じになる */
export const zip = files => {
    const parts = [], index = [];
    let at = 0;
    for (const [name, data] of files) {
        const n = Buffer.from(name), body = zlib.deflateRawSync(data, {level: 9}), meta = Buffer.alloc(26);
        // 展開に要る版 2.0・名前は UTF-8・deflate・1980-01-01
        meta.writeUInt16LE(20, 0); meta.writeUInt16LE(0x800, 2); meta.writeUInt16LE(8, 4); meta.writeUInt16LE(0x21, 8);
        meta.writeUInt32LE(zlib.crc32(data), 10); meta.writeUInt32LE(body.length, 14); meta.writeUInt32LE(data.length, 18); meta.writeUInt16LE(n.length, 22);
        const head = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), meta, n, body]), tail = Buffer.alloc(14);
        tail.writeUInt32LE(at, 10);
        index.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), meta, tail, n]));
        parts.push(head); at += head.length;
    }
    const list = Buffer.concat(index), end = Buffer.alloc(22);
    end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
    return Buffer.concat([...parts, list, end]);
};
export const pack = (site, out) => {
    const dir = path.join(out, 'unpacked');
    if (!site?.startsWith('https://')) throw new Error('ストアに出すときは、サイトの URL を https にしてください');
    const origin = build(site, dir), {version} = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    const file = path.join(out, `tonewarp-connect-${version}.zip`);
    fs.writeFileSync(file, zip(FILES.map(f => [f, fs.readFileSync(path.join(dir, f))])));
    return {origin, version, file};
};
if (process.argv[1] === import.meta.filename) {
    const root = path.join(import.meta.dirname, '..');
    try {
        const {origin, version, file} = pack(process.argv[2], path.join(root, 'extension/package'));
        console.log(`${origin} 専用の ${version} を作りました: ${path.relative(root, file)}`);
        if (fs.readFileSync(path.join(root, 'public/privacy.html'), 'utf8').includes('公開前に記入')) console.warn('注意: public/privacy.html の連絡先がまだ仮のままです。出す前に書き換えてください。');
    } catch (e) { console.error(e.code === 'ERR_INVALID_URL' ? 'URL が正しくありません' : e.message); process.exitCode = 1; }
}
