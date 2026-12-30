// 同梱しているものを取り込み直す。先に3つのリポジトリを手元に clone しておく:
//   https://github.com/TurboTurbowarp/1 / https://github.com/TurboWarp/scratch-svg-renderer / https://github.com/TurboWarp/scratch-render-fonts
// 使い方: node tools/vendor.mjs <ttw> <scratch-svg-renderer> <scratch-render-fonts>
//
// ttw の web/ は1文字も変えずに写す。ttw が使う dist/svg.js だけは、npm の依存を入れずにここで組み立てる
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [ttw, svg, fonts] = process.argv.slice(2).map(p => path.resolve(p));
if (!fonts) { console.error('使い方: node tools/vendor.mjs <ttw> <scratch-svg-renderer> <scratch-render-fonts>'); process.exit(1); }
const out = path.join(import.meta.dirname, '../public/vendor/ttw');
const commit = dir => execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
fs.rmSync(out, {recursive: true, force: true});
for (const d of ['web', 'dist', 'fonts']) fs.mkdirSync(path.join(out, d), {recursive: true});

for (const f of ['core', 'player', 'render', 'assets', 'rehearse', 'pace', 'wrap', 'monitors', 'sb3', 'host', 'warmup']) fs.copyFileSync(path.join(ttw, `web/${f}.js`), path.join(out, `web/${f}.js`));
fs.copyFileSync(path.join(ttw, 'dist/ttw.wasm'), path.join(out, 'dist/ttw.wasm'));
fs.copyFileSync(path.join(ttw, 'LICENSE'), path.join(out, 'LICENSE.txt'));

const FONTS = {'Sans Serif': 'NotoSans-Medium', Serif: 'SourceSerifPro-Regular', Handwriting: 'handlee-regular', Marker: 'Knewave', Curly: 'Griffy-Regular', Pixel: 'Grand9K-Pixel', Scratch: 'ScratchSavers_b2'};
for (const f of Object.values(FONTS)) fs.copyFileSync(path.join(fonts, `src/${f}.woff2`), path.join(out, `fonts/${f}.woff2`));
fs.copyFileSync(path.join(fonts, 'LICENSE.txt'), path.join(out, 'fonts/LICENSE.txt'));
fs.writeFileSync(path.join(out, 'fonts/OFL.txt'), new TextDecoder('latin1').decode(fs.readFileSync(path.join(fonts, 'OFL.txt'))));

// --- dist/svg.js ---
const NAMES = ['load-svg-string', 'serialize-svg-to-string', 'svg-element', 'font-converter', 'fixup-svg-string', 'transform-applier', 'tw-svg-sandbox', 'font-inliner'];
const modules = NAMES.map(n => `'./${n}': (require, module) => {\n${fs.readFileSync(path.join(svg, `src/${n}.js`), 'utf8')}\n}`).join(',\n');
fs.writeFileSync(path.join(out, 'dist/svg.js'), `// 自動生成 (tools/vendor.mjs)。直接書き換えないこと
// TurboWarp/scratch-svg-renderer ${commit(svg)} の src/ をまとめたもの (MPL-2.0。LICENSE-svg.txt)
import {matrix, purify, loadFonts} from './svg-shims.js';
const fonts = await loadFonts(${JSON.stringify(FONTS)});
const outside = {'transformation-matrix': matrix, dompurify: purify, './util/log': console, '@turbowarp/scratch-render-fonts': () => fonts};
const inside = {
${modules}
};
const made = {};
const require = name => {
    if (outside[name]) return outside[name];
    if (!made[name]) { made[name] = {exports: {}}; inside[name](require, made[name]); }
    return made[name].exports;
};
export const loadSvgString = require('./load-svg-string');
export const serializeSvgToString = require('./serialize-svg-to-string');
`);
fs.copyFileSync(path.join(import.meta.dirname, 'svg-shims.js'), path.join(out, 'dist/svg-shims.js'));
fs.copyFileSync(path.join(svg, 'LICENSE'), path.join(out, 'dist/LICENSE-svg.txt'));
fs.writeFileSync(path.join(out, 'VERSIONS.txt'), `TurboTurbowarp/1 ${commit(ttw)} (GPL-3.0-only)\nTurboWarp/scratch-svg-renderer ${commit(svg)} (MPL-2.0)\nTurboWarp/scratch-render-fonts ${commit(fonts)} (Apache-2.0、フォントは OFL-1.1 など)\n`);
console.log(fs.readFileSync(path.join(out, 'VERSIONS.txt'), 'utf8'));
