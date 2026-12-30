// エディタ (TurboTurboWarp/scratch-gui) を、tonewarp に載せる形に組み立て直す。先に clone して、部品を入れておく:
//   git clone https://github.com/TurboTurboWarp/scratch-gui && cd scratch-gui && git checkout <下の COMMIT> && npm ci
// 使い方: node tools/build-editor.mjs <scratch-gui>
//
// 元のファイルは書き換えない。写しを作り、editor/overlay/ のものを重ねてから組み立てる。結果は public/vendor/editor/
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const COMMIT = '6a18c191e518a0d4e042ffd635a9c7ad58bbe74c';
const from = process.argv[2] && path.resolve(process.argv[2]);
if (!from) { console.error('使い方: node tools/build-editor.mjs <scratch-gui>'); process.exit(1); }
const git = (...a) => execFileSync('git', ['-C', from, ...a], {encoding: 'utf8'}).trim();
if (git('rev-parse', 'HEAD') !== COMMIT) throw new Error(`scratch-gui は ${COMMIT} にしてください`);
if (git('status', '--porcelain', '--', 'src', 'webpack.config.js')) throw new Error('scratch-gui に、元と違うファイルがあります');

const top = path.join(import.meta.dirname, '..'), out = path.join(top, 'public/vendor/editor'), work = fs.mkdtempSync(path.join(os.tmpdir(), 'tonewarp-editor-'));
for (const f of ['src', 'package.json', 'webpack.config.js']) fs.cpSync(path.join(from, f), path.join(work, f), {recursive: true});
fs.symlinkSync(path.join(from, 'node_modules'), path.join(work, 'node_modules'));
fs.cpSync(path.join(top, 'editor/overlay'), path.join(work, 'src'), {recursive: true});
fs.copyFileSync(path.join(top, 'editor/webpack.config.js'), path.join(work, 'webpack.tonewarp.js'));
execFileSync(process.execPath, ['node_modules/webpack/bin/webpack.js', '--bail', '--config', 'webpack.tonewarp.js', '--json=stats.json'], {cwd: work, stdio: 'inherit', env: {...process.env, NODE_ENV: 'production', CI: '1', ROOT: '/vendor/editor/', ROUTING_STYLE: 'none'}});

// --- 使っている部品の、ライセンスと著作権の表示を集める ---
const stats = JSON.parse(fs.readFileSync(path.join(work, 'stats.json'))), used = new Set();
const walk = list => { for (const m of list || []) { for (const x of `${m.name} ${m.nameForCondition || ''}`.matchAll(/node_modules\/((?:(?:@[^\/]+\/)?[^\/!?|"' ]+\/node_modules\/)*(?:@[^\/]+\/)?[^\/!?|"' ]+)/g)) used.add(x[1]); walk(m.modules); } };
walk(stats.modules);
const LOADERS = /(^|\/)(babel|css|style|postcss|raw|arraybuffer|base64|file|url|html-webpack|webpack)(-loader|-plugin)?$/;
const notes = [...used].filter(n => !LOADERS.test(n)).sort().map(n => {
    const dir = path.join(from, 'node_modules', n), pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json')));
    const files = fs.readdirSync(dir).filter(f => /^(licen[cs]e|copying|notice|trademark)/i.test(f) && fs.statSync(path.join(dir, f)).isFile());
    return `${'='.repeat(72)}\n${pkg.name} ${pkg.version} (${typeof pkg.license === 'string' ? pkg.license : pkg.license?.type || pkg.licenses?.map(l => l.type).join(', ') || '?'})\n${files.map(f => `\n--- ${f}\n${fs.readFileSync(path.join(dir, f), 'utf8').trim()}\n`).join('')}`;
});
const readme = fs.readFileSync(path.join(from, 'README.md'), 'utf8'), mit = /```\n(Copyright \(c\) 2016, Massachusetts[^]*?)```/.exec(readme)[1];

fs.rmSync(out, {recursive: true, force: true});
fs.cpSync(path.join(work, 'build'), out, {recursive: true});
fs.copyFileSync(path.join(from, 'LICENSE'), path.join(out, 'LICENSE.txt'));
fs.writeFileSync(path.join(out, 'NOTICE.txt'), `tonewarp のエディタ / The tonewarp editor

TurboTurboWarp/scratch-gui ${COMMIT}
  https://github.com/TurboTurboWarp/scratch-gui
に、tonewarp の editor/overlay/ の変更を重ねて組み立てたもの。GPL-3.0 (LICENSE.txt)。
Built from the source above with the changes in editor/overlay/ of https://github.com/12zend/tonewarp . Licensed under GPL-3.0 (LICENSE.txt).
組み立て方 / How to build: https://github.com/12zend/tonewarp/tree/main/editor

最初のキャラクターの絵は Twemoji (https://twemoji.twitter.com/) を元にしたもの。CC BY 4.0 https://creativecommons.org/licenses/by/4.0/
The default sprite is based on Twemoji, licensed under CC BY 4.0.

scratch-gui の元のライセンス。The original license of scratch-gui, which must be retained:

${mit}
${fs.readFileSync(path.join(from, 'TRADEMARK'), 'utf8').trim()}


同梱している部品 / Bundled packages

${notes.join('\n')}`);
fs.rmSync(work, {recursive: true, force: true});
const size = fs.readdirSync(out, {recursive: true, withFileTypes: true}).filter(f => f.isFile()).map(f => fs.statSync(path.join(f.parentPath, f.name)).size);
console.log(`public/vendor/editor: ${size.length} ファイル, ${(size.reduce((a, b) => a + b, 0) / 1e6).toFixed(1)} MB, 部品 ${notes.length}`);
