// 再生画面。TurboTurboWarp を載せる
import {h} from './dom.js';
import {config} from './config.js';
import {loadProject, Unsupported} from './load.js';

const KEYS = {
    ' ': 'space', ArrowLeft: 'left arrow', ArrowUp: 'up arrow', ArrowRight: 'right arrow', ArrowDown: 'down arrow', Enter: 'enter', Backspace: 'backspace', Delete: 'delete',
    Shift: 'shift', CapsLock: 'caps lock', ScrollLock: 'scroll lock', Control: 'control', Escape: 'escape', Insert: 'insert', Home: 'home', End: 'end', PageUp: 'page up', PageDown: 'page down'
};
/** 裏で試し運転する時間 (ms)。緑の旗を押す前に済ませておくと、始めから速い */
const REHEARSE = 1500;

/** 実行環境は、作品を開くときに初めて読む */
let engine;
const ttw = () => engine ||= (async () => {
    const [{Player}, {Monitors}, {unsupported}, {warmUp}, module] = await Promise.all([
        import('/vendor/ttw/web/player.js'), import('/vendor/ttw/web/monitors.js'), import('/vendor/ttw/web/host.js'), import('/vendor/ttw/web/warmup.js'), WebAssembly.compileStreaming(fetch('/vendor/ttw/dist/ttw.wasm'))
    ]);
    warmUp(module).catch(() => {});
    return {Player, Monitors, unsupported, module};
})().catch(e => { engine = null; throw e; });

/** 描画に要る WebGL2 が使えるか。画面の無い環境や、GPU の機能を切ったブラウザーでは使えない */
const canDraw = () => {
    try {
        const gl = document.createElement('canvas').getContext('webgl2');
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
        return !!gl;
    } catch { return false; }
};
/** 失敗した段階 → 画面に出す言葉。報告を読んだだけで、どこで止まったかが分かるようにする */
const reason = (step, e) => {
    if (step === 'draw') return 'このブラウザーでは WebGL2 が使えないため、作品を表示できません。設定で「ハードウェア アクセラレーション」をオンにすると動くことがあります。';
    if (e.status === 404 || e.status === 403) return 'この作品は動かせません。非公開か、削除されたのかもしれません。';
    const detail = e.status ? `HTTP ${e.status}` : String(e.message || e.name || '').slice(0, 120);
    return `${{engine: '実行環境を読み込めませんでした。', data: '作品のデータを取得できませんでした。', build: '作品を組み立てられませんでした。'}[step]}${detail ? ` (${detail})` : ''}`;
};

/** 動きに関わる注意書き */
export const caveats = (project, unsupported) => {
    const out = [], bad = unsupported(project);
    if (bad.length) out.push('一部のブロック (音楽・翻訳・カメラなど) は、簡単な代わりで動くか、動きません。');
    if (Object.values(project.targets.find(t => t.isStage)?.variables || {}).some(v => v[2] === true)) out.push('クラウド変数は保存も共有もされません。ランキングやオンライン対戦は動きません。');
    return out;
};

/**
 * @param {{id: number, title: string}} card
 * @param {{user?: {name: string} | null, onstart?: () => void, ontime?: (secs: number) => void, load?: typeof loadProject, runtime?: typeof ttw}} [opt] ontime: 動かしていた秒数を、区切りごとに知らせる
 */
export const createStage = (card, {user = null, onstart = () => {}, ontime = () => {}, load = loadProject, runtime = ttw} = {}) => {
    const stop = new AbortController(), off = {signal: stop.signal};
    let player = null, canvas = null, monitors = null, raf = 0, size = [480, 360], down = false, running = false, since = 0, gone = false;

    const layer = h('div', {class: 'layer'}), note = h('div', {class: 'stage-note', role: 'status'}, '準備中');
    const bar = h('div', {class: 'stage-progress', 'aria-hidden': 'true'}, h('i'));
    const reply = h('input', {type: 'text', autocomplete: 'off', 'aria-label': '答え'}), question = h('label');
    const ask = h('form', {class: 'ask', hidden: true}, question, reply, h('button', {class: 'btn'}, '答える'));
    const big = h('button', {class: 'start', hidden: true, disabled: true}, h('span', {class: 'btn go'}, '始める'));
    const stage = h('div', {class: 'stage', tabindex: '-1'}, layer, note, bar, ask, big);
    const go = h('button', {class: 'btn', disabled: true}, '最初から'), halt = h('button', {class: 'btn', disabled: true}, '止める');
    const full = h('button', {class: 'btn', disabled: true}, '全画面'), info = h('span', {class: 'meter'});
    const pads = h('div', {class: 'pads'}, ...[['left arrow', '←', '左'], ['up arrow', '↑', '上'], ['down arrow', '↓', '下'], ['right arrow', '→', '右']].map(([k, mark, label]) => h('button', {'data-key': k, 'aria-label': `${label}キー`}, mark)), h('button', {'data-key': 'space', class: 'wide'}, 'スペース'));
    const extra = h('div', {class: 'stage-extra'});
    const wrap = h('div', {class: 'stage-wrap'}, stage), el = h('section', {class: 'player', 'aria-label': '再生画面'}, wrap, h('div', {class: 'stage-bar'}, go, halt, full, info), pads, extra);

    // --- 大きさ ---
    const layout = () => {
        const [W, H] = size, big = document.fullscreenElement === wrap;
        const width = big ? innerWidth : el.clientWidth || 480, height = big ? innerHeight : Math.max(220, innerHeight - 156);
        const k = Math.max(0.1, Math.min(width / W, height / H));
        stage.style.width = `${W * k}px`; stage.style.height = `${H * k}px`;
        layer.style.width = `${W}px`; layer.style.height = `${H}px`; layer.style.transform = `scale(${k})`;
        if (!player) return;
        const d = Math.min(3, devicePixelRatio || 1);
        canvas.width = Math.round(W * k * d); canvas.height = Math.round(H * k * d);
        player.renderer.invalidate(); player.draw();
    };
    const watch = globalThis.ResizeObserver ? new ResizeObserver(() => requestAnimationFrame(layout)) : null;
    watch?.observe(el);
    addEventListener('resize', layout, off);
    document.addEventListener('fullscreenchange', layout, off);

    // --- 遊んだ時間 ---
    const tick = () => { if (!since) return; const secs = (performance.now() - since) / 1000; since = running && !document.hidden ? performance.now() : 0; ontime(secs); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) tick(); else if (running) since = performance.now(); }, off);
    addEventListener('pagehide', tick, off);

    const official = (text, primary) => {
        const show = () => {
            tick(); running = false; since = 0;
            closePlayer();
            wrap.replaceChildren(h('iframe', {class: 'official', src: `${config.scratch}/projects/${card.id}/embed`, title: `${card.title} (Scratch 公式プレイヤー)`, allow: 'autoplay; fullscreen', allowfullscreen: true}));
            el.classList.add('is-official');
            extra.replaceChildren(h('p', {class: 'fine'}, 'Scratch の公式プレイヤーで表示しています。表示されないときは、', h('a', {href: `${config.scratch}/projects/${card.id}`, target: '_blank', rel: 'noopener'}, 'Scratch で開いて'), 'ください。'));
        };
        return h('button', {class: primary ? 'btn' : 'link', onclick: show}, text);
    };

    // --- 操作 ---
    const focus = () => stage.focus({preventScroll: true});
    const start = () => {
        if (!player) return;
        big.hidden = true; running = true;
        if (!since) since = performance.now();
        player.greenFlag(); focus(); onstart();
    };
    go.addEventListener('click', start); big.addEventListener('click', start);
    halt.addEventListener('click', () => { player?.stop(); tick(); running = false; since = 0; });
    full.addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); else wrap.requestFullscreen?.().then(focus, () => {}); });
    ask.addEventListener('submit', e => { e.preventDefault(); const v = reply.value; reply.value = ''; focus(); player?.answer(v); });

    const point = e => {
        if (!player) return;
        const b = canvas.getBoundingClientRect();
        player.mouse(((e.clientX - b.left) / b.width - 0.5) * size[0], (0.5 - (e.clientY - b.top) / b.height) * size[1], down);
    };
    stage.addEventListener('pointerdown', e => {
        if (!player || !big.hidden || ![canvas, layer, stage].includes(e.target)) return;
        down = true;
        try { canvas.setPointerCapture(e.pointerId); } catch { /* 合成されたイベント */ }
        focus(); point(e);
    });
    addEventListener('pointermove', point, off);
    for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { if (down) { down = false; point(e); } }, off);
    stage.addEventListener('contextmenu', e => e.preventDefault());

    /** 物理キー → 送った名前。Shift を先に離しても、対応する名前で離す */
    const held = new Map();
    const press = (code, name) => { held.set(code, name); player?.key(name, true); };
    const release = code => { const name = held.get(code); if (name) { held.delete(code); player?.key(name, false); } };
    stage.addEventListener('keydown', e => {
        if (!player || !big.hidden || e.metaKey || e.target === reply || e.target.type === 'range' || e.key === 'Tab') return;
        const name = KEYS[e.key] || ([...e.key].length === 1 ? e.key : null);
        if (!name) return;
        press(e.code || e.key, name);
        if (!e.ctrlKey && !e.altKey) e.preventDefault();
    });
    addEventListener('keyup', e => release(e.code || e.key), off);
    const releaseAll = () => { for (const c of [...held.keys()]) release(c); };
    addEventListener('blur', releaseAll, off);
    stage.addEventListener('focusout', e => { if (!stage.contains(e.relatedTarget)) releaseAll(); });
    for (const b of pads.children) {
        const k = b.dataset.key;
        b.addEventListener('pointerdown', e => { e.preventDefault(); press(`pad ${k}`, k); });
        for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => release(`pad ${k}`));
        b.addEventListener('contextmenu', e => e.preventDefault());
    }

    const closePlayer = () => {
        cancelAnimationFrame(raf);
        const p = player;
        player = null;
        p?.dispose(); canvas?.remove(); layer.replaceChildren();
    };

    const open = async () => {
        let step = 'draw';
        try {
            if (!canDraw()) throw new Error('WebGL2 が使えない');
            const at = (name, job) => job.catch(e => { step = name; throw e; });
            const [rt, {files, project}] = await Promise.all([at('engine', runtime()), at('data', load(card.id, {signal: stop.signal, progress: (n, all) => { note.textContent = all ? `素材を読み込み中 ${n} / ${all}` : '準備中'; bar.firstChild.style.transform = `scaleX(${all ? n / all : 0})`; }}))]);
            if (gone) return;
            step = 'build';
            note.textContent = '組み立て中';
            const cv = h('canvas');
            const p = await rt.Player.load(rt.module, files, cv, {rehearse: REHEARSE, ask: q => {
                const was = !ask.hidden;
                ask.hidden = q === null;
                if (q === null) { if (was && document.activeElement === reply) focus(); return; }
                question.textContent = q; reply.value = ''; reply.focus({preventScroll: true});
            }});
            if (gone) { p.dispose(); return; }
            player = p; canvas = cv; size = [p.width, p.height];
            if (user) p.rt.set_username(...p.core.send(user.name));
            stage.prepend(cv);
            note.textContent = ''; bar.hidden = true;
            monitors = new rt.Monitors(layer, p);
            layout(); monitors.update();
            go.disabled = halt.disabled = full.disabled = big.disabled = false; big.hidden = false;
            const made = `組み立て ${(p.core.times.codegen + p.core.times.engine).toFixed(0)} ms`;
            info.textContent = made;
            let n = 0, busy = 0, from = performance.now();
            p.onstep = () => {
                n++; busy += p.pacer.cost;
                const now = performance.now();
                if (now - from < 1000) return;
                info.textContent = `${Math.round(n * 1000 / (now - from))} fps ・ 1フレーム ${(busy / n).toFixed(1)} ms ・ ${made}`;
                n = 0; busy = 0; from = now;
            };
            const show = () => { if (player !== p) return; raf = requestAnimationFrame(show); monitors.update(); };
            raf = requestAnimationFrame(show);
            p.play();
            const notes = caveats(project, rt.unsupported);
            if (notes.length) extra.replaceChildren(h('p', {class: 'fine'}, notes.join(' '), ' ', official('公式プレイヤーで開く')));
        } catch (e) {
            if (gone || e.name === 'AbortError') return;
            if (!(e instanceof Unsupported)) console.error(e);
            closePlayer(); bar.hidden = true;
            note.replaceChildren(h('p', null, e instanceof Unsupported ? `${e.message} TurboTurboWarp ではまだ動かせません。` : reason(step, e)), official('公式プレイヤーで開く', true));
        }
    };

    return {
        el, layout,
        ready: open(),
        dispose () { if (gone) return; tick(); gone = true; running = false; stop.abort(); watch?.disconnect(); closePlayer(); }
    };
};
