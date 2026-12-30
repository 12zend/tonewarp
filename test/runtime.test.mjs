// 同梱した ttw が、この作品データを実際に組み立てて動かせること (描画と音は含まない)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {Core} from '../public/vendor/ttw/web/core.js';
import {readState, readVar, unsupported} from '../public/vendor/ttw/web/host.js';
import {matrix} from '../tools/svg-shims.js';
import {SAMPLES} from '../tools/sample-projects.mjs';

const wasm = await WebAssembly.compile(fs.readFileSync(new URL('../public/vendor/ttw/dist/ttw.wasm', import.meta.url)));
const run = async (name, frames, act = () => {}) => {
    let now = 1e12, from = 0;
    // js_elapsed: 画面が変わらないフレームでは、ここが進むまで同じフレームの中を回り続ける
    const c = await Core.load(wasm, new TextEncoder().encode(JSON.stringify(SAMPLES[name])), {js_now: () => now, js_elapsed: start => (start ? (from = performance.now(), 0) : performance.now() - from)});
    c.info.costumes.forEach((_, i) => c.rt.set_skin(i, 48, 48, 24, 24, 1, 1));
    c.rt.ready(); c.rt.green_flag();
    for (let i = 0; i < frames; i++) { act(c, i); now += 1000 / 30; c.rt.step(); }
    return c;
};

test('spiral: 毎フレーム1回ずつ進む', async () => {
    const c = await run('spiral', 60);
    assert.deepEqual([c.info.width, c.info.height], [480, 360]);
    assert.equal(readVar(c, c.info.vars.findIndex(v => v[1] === '角度')), 420);
});
test('walk: 矢印キーで動く', async () => {
    const c = await run('walk', 20, (k, i) => { if (i === 5) k.rt.on_key(...k.send('right arrow'), 1); if (i === 15) k.rt.on_key(...k.send('right arrow'), 0); });
    const s = readState(c).find(x => x.sprite === 1);
    assert.equal(s.x, 60); assert.equal(s.y, 0);
});
test('chase: マウスに近づく', async () => {
    const c = await run('chase', 90, k => k.rt.on_mouse(100, -50, 0, 1));
    const s = readState(c).find(x => x.sprite === 1);
    assert.ok(Math.abs(s.x - 100) < 1 && Math.abs(s.y + 50) < 1, `${s.x}, ${s.y}`);
});
test('対応していないブロックを見つける', () => {
    for (const p of Object.values(SAMPLES)) assert.deepEqual(unsupported(p), []);
    const p = structuredClone(SAMPLES.walk);
    p.targets[1].blocks.z = {opcode: 'music_playDrumForBeats', inputs: {}, fields: {}, shadow: false};
    assert.deepEqual(unsupported(p), ['music_playDrumForBeats']);
});
test('SVG の変形に使う行列', () => {
    const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);
    const p = matrix.applyToPoint(matrix.compose(matrix.translate(10, 20), matrix.rotateDEG(90), matrix.scale(2)), {x: 1, y: 0});
    near(p.x, 10); near(p.y, 22);
    const q = matrix.applyToPoint(matrix.rotateDEG(180, 5, 5), {x: 0, y: 0});
    near(q.x, 10); near(q.y, 10);
    assert.equal(matrix.toString(matrix.identity()), 'matrix(1,0,0,1,0,0)');
});
