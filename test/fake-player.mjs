// 絵と音の代わりに何もしない Player。作品そのものは本物の ttw で動く
import {Core} from '../public/vendor/ttw/web/core.js';
import {Pacer} from '../public/vendor/ttw/web/pace.js';

export class Player {
    static async load (module, files, canvas, opt = {}) {
        const p = new Player();
        let from = 0;
        // 時計だけ本物を使う。進めるのはテスト
        p.pacer = new Pacer({}); p.pacer.dispose(); p.pacer.cost = 1; p.pacer.stop = () => { p.playing = false; };
        p.sound = []; p.audio = {destination: 'speaker', createGain: () => (p.out = {gain: {value: 1}, connect () {}}), suspend: async () => { p.sound.push('suspend'); }, resume: async () => { p.sound.push('resume'); }};
        p.core = await Core.load(module, files.get('project.json'), {js_now: () => p.pacer.now(), js_elapsed: s => (s ? (from = performance.now(), 0) : performance.now() - from), js_ask: (at, n, show) => opt.ask(show ? p.core.text(at, n) : null)});
        p.canvas = canvas; p.width = p.core.info.width; p.height = p.core.info.height; p.pointer = [0, 0]; p.files = files; p.log = [];
        p.core.info.costumes.forEach((_, i) => p.core.rt.set_skin(i, 48, 48, 24, 24, 1, 1));
        p.core.rt.ready();
        p.renderer = {invalidate () {}};
        Player.last = p;
        return p;
    }
    get rt () { return this.core.rt; }
    draw () {}
    play () { this.playing = true; }
    step (n = 1) { for (let i = 0; i < n; i++) this.rt.step(); this.onstep?.(); }
    greenFlag () { this.rt.green_flag(); }
    stop () { this.rt.stop_all(); }
    key (name, on) { this.log.push([name, on]); this.rt.on_key(...this.core.send(name), on ? 1 : 0); }
    mouse (x, y, down) { this.log.push(['mouse', Math.round(x), Math.round(y), down]); this.rt.on_mouse(x, y, down ? 1 : 0, 1); }
    answer (s) { this.rt.on_answer(...this.core.send(s)); }
    dispose () { this.gone = true; }
}
