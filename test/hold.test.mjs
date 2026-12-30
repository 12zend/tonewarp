// 一時停止と全体の音量。本物の ttw と、本物の進み具合の管理 (Pacer) を、手で進める時計で動かす。音は、つなぎ方と値だけを見る
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {after, before, test} from 'node:test';
import {Core} from '../public/vendor/ttw/web/core.js';
import {readVar} from '../public/vendor/ttw/web/host.js';
import {Pacer} from '../public/vendor/ttw/web/pace.js';
import {Player} from '../public/vendor/ttw/web/player.js';
import {master, pausable} from '../public/js/hold.js';
import {SAMPLES} from '../tools/sample-projects.mjs';

const wasm = await WebAssembly.compile(fs.readFileSync(new URL('../public/vendor/ttw/dist/ttw.wasm', import.meta.url)));
const lit = x => [1, [10, String(x)]], B = (opcode, next, inputs = {}, fields = {}, topLevel = false) => ({opcode, next, parent: null, inputs, fields, shadow: false, topLevel, ...(topLevel ? {x: 0, y: 0} : {})});
/** 旗から2秒待って「済」を1にする。別のスクリプトは「回数」を数え、「時間」にタイマーを入れ続ける。「日」は 2000年からの日数 */
const PROJECT = structuredClone(SAMPLES.walk);
Object.assign(PROJECT.targets[0], {variables: {済: ['済', 0], 回数: ['回数', 0], 時間: ['時間', 0], 日: ['日', 0]}}); PROJECT.monitors = [];
PROJECT.targets[1].blocks = {
    a: B('event_whenflagclicked', 'a0', {}, {}, true), a0: B('data_setvariableto', 'a1', {VALUE: lit(0)}, {VARIABLE: ['済', '済']}), a1: B('control_wait', 'a2', {DURATION: lit(2)}), a2: B('data_setvariableto', null, {VALUE: lit(1)}, {VARIABLE: ['済', '済']}),
    b: B('event_whenflagclicked', 'b1', {}, {}, true), b1: B('control_forever', null, {SUBSTACK: [2, 'b2']}), b2: B('data_changevariableby', 'b3', {VALUE: lit(1)}, {VARIABLE: ['回数', '回数']}),
    b3: B('data_setvariableto', 'b4', {VALUE: [3, 't', [10, '']]}, {VARIABLE: ['時間', '時間']}), t: B('sensing_timer', null), b4: B('data_setvariableto', null, {VALUE: [3, 'd', [10, '']]}, {VARIABLE: ['日', '日']}), d: B('sensing_dayssince2000', null)
};

/** 手で進める時計と画面の更新 */
let ms = 1000, day = 1.7e12, frames = new Map(), id = 0;
const real = {perf: performance.now, date: Date.now, raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame};
before(() => {
    performance.now = () => ms; Date.now = () => day + ms;
    globalThis.requestAnimationFrame = f => { frames.set(++id, f); return id; }; globalThis.cancelAnimationFrame = i => frames.delete(i);
});
after(() => { performance.now = real.perf; Date.now = real.date; globalThis.requestAnimationFrame = real.raf; globalThis.cancelAnimationFrame = real.caf; });
const pass = secs => { for (let i = 0; i < Math.round(secs * 60); i++) { ms += 1000 / 60; const l = [...frames.values()]; frames.clear(); for (const f of l) f(ms); } };

const open = async t => {
    const p = new Player(), log = [];
    // 画面の変わらないフレームでは、これが進むまで同じフレームの中を回り続けるので、本物の時間を渡す
    let from = 0;
    // 本物の Player から、絵だけを除いたもの
    p.audio = {destination: 'speaker', state: 'running', suspend: async () => { log.push('suspend'); }, resume: async () => { log.push('resume'); }};
    p.draw = () => {}; p.renderer = {behind: () => 0};
    p.core = await Core.load(wasm, new TextEncoder().encode(JSON.stringify(PROJECT)), {js_now: () => p.pacer.now(), js_elapsed: s => (s ? (from = real.perf.call(performance), 0) : real.perf.call(performance) - from)});
    p.core.info.costumes.forEach((_, i) => p.core.rt.set_skin(i, 48, 48, 24, 24, 1, 1));
    p.core.rt.ready();
    const get = name => readVar(p.core, p.core.info.vars.findIndex(v => v[1] === name));
    t.after(() => p.pacer.dispose());
    return {p, get, log};
};
const near = (a, b, by = 0.06) => assert.ok(Math.abs(a - b) <= by, `${a} と ${b}`);

test('一時停止: ブロックも「○秒待つ」もタイマーも止まり、続きから動く', async t => {
    const {p, get, log} = await open(t), hold = pausable(p);
    p.play(); p.greenFlag(); pass(1.5);
    near(get('時間'), 1.5); assert.equal(get('済'), 0);
    const n = get('回数'), at = get('時間');
    log.length = 0; hold.set(true); hold.set(true);
    assert.equal(hold.on, true); pass(10);
    assert.deepEqual([get('回数'), get('時間'), get('済')], [n, at, 0], '10秒たっても何も変わらない');
    hold.set(false); assert.equal(hold.on, false);
    pass(0.3); assert.ok(get('回数') > n); near(get('時間'), 1.8); assert.equal(get('済'), 0, '残りの0.5秒はまだ');
    pass(0.4); assert.equal(get('済'), 1); near(get('時間'), 2.2);
    await new Promise(r => setImmediate(r)); assert.deepEqual(log, ['suspend', 'resume'], '音の出口も止めて、動かす');
});
test('一時停止: 何度止めても、短く止めても、時間は合う', async t => {
    const {p, get} = await open(t), hold = pausable(p);
    p.play(); p.greenFlag();
    for (let i = 0; i < 8; i++) { pass(0.2); hold.set(true); pass(i % 2 ? 0.05 : 3); hold.set(false); }
    pass(0.1); near(get('時間'), 1.7, 0.15); assert.equal(get('済'), 0);
    pass(0.6); assert.equal(get('済'), 1);
});
test('一時停止: 止めている間に端末が眠っても、作品の時間は飛ばない', async t => {
    const {p, get} = await open(t), hold = pausable(p);
    p.play(); p.greenFlag(); pass(1); hold.set(true);
    // 眠っている間、performance.now() は進まないことがある
    day += 3600e3; hold.set(false); pass(0.5);
    near(get('時間'), 1.5); assert.equal(get('済'), 0);
});
test('一時停止: 止めたまま旗を押すと、始めから動く。遅らせていた時計も今に戻る', async t => {
    const {p, get} = await open(t), hold = pausable(p);
    p.play(); p.greenFlag(); pass(1); hold.set(true); pass(5);
    hold.restart(); p.greenFlag(); assert.equal(hold.on, false); pass(0.5);
    near(get('時間'), 0.5); assert.equal(get('済'), 0);
    near(get('日') * 86400, (Date.now() - Date.UTC(2000, 0, 1)) / 1000);
});
test('全体の音量: 作品の音は、作品の音量を掛けたあと、1つの出口を通る', () => {
    // 本物の Player の鳴らし方を、つなぎ方だけ覚える音の装置で動かす
    const node = kind => ({kind, gain: {value: 1, setValueAtTime (v) { this.value = v; }, exponentialRampToValueAtTime () {}}, pan: {value: 0}, playbackRate: {value: 1}, frequency: {value: 0}, to: null, connect (x) { return (this.to = x); }, start () {}, stop () {}});
    const made = [], make = kind => () => { const x = node(kind); made.push(x); return x; };
    const speaker = {kind: 'speaker'};
    class Audio { get destination () { return speaker; } createGain = make('gain'); createBufferSource = make('source'); createStereoPanner = make('pan'); createOscillator = make('osc'); currentTime = 0; }
    const p = new Player(); p.audio = new Audio(); p.playing = new Set(); p.sounds = [{duration: 2}];
    const set = master(p), out = made[0], host = p.host();
    assert.equal(out.to, speaker);
    set(40); assert.equal(out.gain.value, 0.4);
    assert.equal(host.js_play(0, 1, 50, 0, 0), 2);
    const [source] = made.filter(x => x.kind === 'source'); assert.equal(source.to.gain.value, 0.5, '作品の音量は50%のまま'); assert.equal(source.to.to.to, out);
    host.js_sound(1, 1, 80, 0, 0); assert.deepEqual([source.to.gain.value, out.gain.value], [0.8, 0.4], '作品が音量を変えても、全体の音量は変わらない');
    host.js_note(0, 60, 1, 100); assert.equal(made.at(-1).to.to, out, '楽器の音も同じ出口');
    set(0); assert.equal(out.gain.value, 0);
    p.audio = null; assert.doesNotThrow(() => master(p)(50));
    p.pacer.dispose();
});
