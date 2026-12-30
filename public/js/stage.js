// 再生画面。TurboTurboWarp を載せる
import {h, icon} from './dom.js';
import {parts, t} from './i18n.js';
import {config} from './config.js';
import {loadProject, Unsupported} from './load.js';
import {master, pausable} from './hold.js';
import {setVolume, volume} from './prefs.js';

const KEYS = {
    ' ': 'space', ArrowLeft: 'left arrow', ArrowUp: 'up arrow', ArrowRight: 'right arrow', ArrowDown: 'down arrow', Enter: 'enter', Backspace: 'backspace', Delete: 'delete',
    Shift: 'shift', CapsLock: 'caps lock', ScrollLock: 'scroll lock', Control: 'control', Escape: 'escape', Insert: 'insert', Home: 'home', End: 'end', PageUp: 'page up', PageDown: 'page down'
};
/** 裏で試し運転する時間 (ms)。旗を押す前に済ませておくと、始めから速い */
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
const reason = (step, e, secret) => {
    if (step === 'draw') return t('stage.no.gpu');
    if (!secret && (e.status === 404 || e.status === 403)) return t('stage.no.project');
    const detail = e.status ? `HTTP ${e.status}` : String(e.message || e.name || '').slice(0, 120);
    return `${t({engine: 'stage.no.engine', data: 'stage.no.data', build: 'stage.no.build'}[step])}${detail ? ` (${detail})` : ''}`;
};

/** 動きに関わる注意書き */
export const caveats = (project, unsupported) => {
    const out = [], bad = unsupported(project);
    if (bad.length) out.push(t('stage.partly'));
    if (Object.values(project.targets.find(t => t.isStage)?.variables || {}).some(v => v[2] === true)) out.push(t('stage.cloud'));
    return out;
};

/**
 * @param {{id: number, title: string}} card
 * @param {{user?: {name: string} | null, onstart?: () => void, ontime?: (secs: number) => void, secret?: boolean, load?: typeof loadProject, runtime?: typeof ttw, acts?: Node | null}} [opt] acts: 画面の右上に並べる、作品への操作 / ontime: 動かしていた秒数を、区切りごとに知らせる / secret: 共有していない作品。公式の埋め込みでは見られないので、Scratch のページを開く
 */
export const createStage = (card, {user = null, secret = false, onstart = () => {}, ontime = () => {}, load = loadProject, runtime = ttw, acts = null} = {}) => {
    const stop = new AbortController(), off = {signal: stop.signal};
    let player = null, canvas = null, monitors = null, raf = 0, hold = null, loud = () => {}, size = [480, 360], down = false, running = false, since = 0, gone = false, meter = () => {};

    const layer = h('div', {class: 'layer'}), note = h('div', {class: 'stage-note', role: 'status'}, t('stage.wait'));
    const bar = h('div', {class: 'stage-progress', 'aria-hidden': 'true'}, h('i'));
    const reply = h('input', {type: 'text', autocomplete: 'off', 'aria-label': t('stage.answer')}), question = h('label');
    const ask = h('form', {class: 'ask', hidden: true}, question, reply, h('button', {class: 'btn'}, t('stage.reply')));
    const big = h('button', {class: 'start', hidden: true, disabled: true, 'aria-label': t('stage.start'), title: t('stage.start')}, h('span', null, icon('flag')));
    const stage = h('div', {class: 'stage', tabindex: '-1'}, layer, note, bar, ask, big);
    const tool = (name, label) => h('button', {class: 'btn tool', disabled: true, 'aria-label': label, title: label}, icon(name)), go = tool('flag', t('stage.again')), pause = tool('pause', t('stage.pause')), halt = tool('halt', t('stage.stop'));
    const mute = h('button', {class: 'ghost tool'}), slide = h('input', {type: 'range', min: 0, max: 100, step: 5, 'aria-label': t('stage.volume')}), sound = h('div', {class: 'volume'}, mute, slide);
    const full = h('button', {class: 'btn', disabled: true}, t('stage.full')), info = h('span', {class: 'meter'});
    const pads = h('div', {class: 'pads'}, ...[['left arrow', '←', t('key.left')], ['up arrow', '↑', t('key.up')], ['down arrow', '↓', t('key.down')], ['right arrow', '→', t('key.right')]].map(([k, mark, label]) => h('button', {'data-key': k, 'aria-label': t('stage.key', {key: label})}, mark)), h('button', {'data-key': 'space', class: 'wide'}, t('key.space')));
    const extra = h('div', {class: 'stage-extra'});
    const wrap = h('div', {class: 'stage-wrap'}, stage), el = h('section', {class: 'player', 'aria-label': t('stage')}, h('div', {class: 'stage-tools'}, go, pause, halt, sound), acts, wrap, h('div', {class: 'stage-bar'}, full, info), pads, extra);

    // --- 大きさ ---
    /** 右上の操作が2段になった分の高さ。画面の下が隠れないように、その分だけ小さくする */
    const over = () => (acts && acts.offsetTop < wrap.offsetTop ? Math.max(0, acts.offsetHeight - 44) : 0);
    const layout = () => {
        const [W, H] = size, big = document.fullscreenElement === wrap;
        const width = big ? innerWidth : el.clientWidth || 480, height = big ? innerHeight : Math.max(220, innerHeight - 204 - over());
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
    document.addEventListener('visibilitychange', () => { if (document.hidden) tick(); else if (running && !hold?.on) since = performance.now(); }, off);
    addEventListener('pagehide', tick, off);

    const official = (text, primary) => {
        if (secret) return h('a', {class: primary ? 'btn' : 'link', href: `${config.scratch}/projects/${card.id}`, target: '_blank', rel: 'noopener'}, t('project.scratch'));
        const show = () => {
            tick(); running = false; since = 0;
            closePlayer();
            wrap.replaceChildren(h('iframe', {class: 'official', src: `${config.scratch}/projects/${card.id}/embed`, title: t('stage.official.title', {title: card.title || t('untitled')}), allow: 'autoplay; fullscreen', allowfullscreen: true}));
            el.classList.add('is-official');
            extra.replaceChildren(h('p', {class: 'fine'}, parts('stage.official.on', {link: h('a', {href: `${config.scratch}/projects/${card.id}`, target: '_blank', rel: 'noopener'}, t('stage.official.link'))})));
        };
        return h('button', {class: primary ? 'btn' : 'link', onclick: show}, text);
    };

    // --- 操作 ---
    const focus = () => stage.focus({preventScroll: true});
    /** 一時停止。止まるのは、ブロック・音・タイマー・「○秒待つ」のすべて */
    const rest = on => {
        if (!hold || on === hold.on) return;
        if (on) { releaseAll(); if (down) { down = false; player.mouse(...player.pointer, false); } }
        hold.set(on);
        const label = t(on ? 'stage.resume' : 'stage.pause');
        pause.replaceChildren(icon(on ? 'play' : 'pause')); pause.title = label; pause.setAttribute('aria-label', label);
        meter(on);
        if (on) { tick(); since = 0; } else if (running && !document.hidden) since = performance.now();
    };
    const start = () => {
        if (!player) return;
        rest(false); hold.restart();
        big.hidden = true; pause.disabled = false; running = true;
        if (!since) since = performance.now();
        player.greenFlag(); focus(); onstart();
    };
    go.addEventListener('click', start); big.addEventListener('click', start);
    halt.addEventListener('click', () => { player?.stop(); tick(); running = false; since = 0; rest(false); });
    pause.addEventListener('click', () => { rest(!hold.on); if (!hold.on) focus(); });
    document.addEventListener('keydown', e => {
        if (!e.altKey || (e.key?.toLowerCase() !== 'x' && e.code !== 'KeyX') || pause.disabled || !player || e.target.matches?.('textarea, input:not([type=range])')) return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (!e.repeat) rest(!hold.on);
    }, {capture: true, ...off});
    full.addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); else wrap.requestFullscreen?.().then(focus, () => {}); });
    ask.addEventListener('submit', e => { e.preventDefault(); const v = reply.value; reply.value = ''; focus(); player?.answer(v); });

    // --- 音量 ---
    /** 消音を解いたときに戻す音量 */
    let before = volume() || 100;
    const hear = v => {
        slide.value = v; slide.setAttribute('aria-valuetext', `${v}%`); slide.title = `${t('stage.volume')} ${v}%`;
        const label = t(v ? 'stage.mute' : 'stage.unmute');
        mute.replaceChildren(icon(v ? 'loud' : 'mute')); mute.title = label; mute.setAttribute('aria-label', label);
        loud(v);
    };
    slide.addEventListener('input', () => hear(+slide.value));
    slide.addEventListener('change', () => { const v = +slide.value; if (v) before = v; setVolume(v); });
    mute.addEventListener('click', () => { const v = +slide.value ? 0 : before; if (!v) before = +slide.value; hear(v); setVolume(v); });
    hear(volume());

    const point = e => {
        if (!player || hold.on) return;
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
    const press = (code, name) => { if (hold?.on) return; held.set(code, name); player?.key(name, true); };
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
        player = hold = null; loud = () => {}; pause.disabled = true;
        p?.dispose(); canvas?.remove(); layer.replaceChildren();
    };

    const open = async () => {
        let step = 'draw';
        try {
            if (!canDraw()) throw new Error('WebGL2');
            const at = (name, job) => job.catch(e => { step = name; throw e; });
            const [rt, {files, project}] = await Promise.all([at('engine', runtime()), at('data', load(card.id, {signal: stop.signal, progress: (n, all) => { note.textContent = all ? t('stage.assets', {n, all}) : t('stage.wait'); bar.firstChild.style.transform = `scaleX(${all ? n / all : 0})`; }}))]);
            if (gone) return;
            step = 'build';
            note.textContent = t('stage.build');
            const cv = h('canvas');
            const p = await rt.Player.load(rt.module, files, cv, {rehearse: REHEARSE, ask: q => {
                const was = !ask.hidden;
                ask.hidden = q === null;
                if (q === null) { if (was && document.activeElement === reply) focus(); return; }
                question.textContent = q; reply.value = ''; reply.focus({preventScroll: true});
            }});
            if (gone) { p.dispose(); return; }
            player = p; canvas = cv; hold = pausable(p); loud = master(p); loud(+slide.value); size = [p.width, p.height];
            if (user) p.rt.set_username(...p.core.send(user.name));
            stage.prepend(cv);
            note.textContent = ''; bar.hidden = true;
            monitors = new rt.Monitors(layer, p);
            layout(); monitors.update();
            go.disabled = halt.disabled = full.disabled = big.disabled = false; big.hidden = false;
            const made = t('stage.built', {ms: (p.core.times.codegen + p.core.times.engine).toFixed(0)});
            info.textContent = made;
            let n = 0, busy = 0, from = performance.now();
            meter = on => { info.textContent = on ? t('stage.paused') : made; n = 0; busy = 0; from = performance.now(); };
            p.onstep = () => {
                n++; busy += p.pacer.cost;
                const now = performance.now();
                if (now - from < 1000) return;
                info.textContent = t('stage.meter', {fps: Math.round(n * 1000 / (now - from)), ms: (busy / n).toFixed(1), built: made});
                n = 0; busy = 0; from = now;
            };
            const show = () => { if (player !== p) return; raf = requestAnimationFrame(show); monitors.update(); };
            raf = requestAnimationFrame(show);
            p.play();
            const notes = caveats(project, rt.unsupported);
            if (notes.length) extra.replaceChildren(h('p', {class: 'fine'}, notes.join(' '), ' ', official(t('stage.official'))));
        } catch (e) {
            if (gone || e.name === 'AbortError') return;
            if (!(e instanceof Unsupported)) console.error(e);
            closePlayer(); bar.hidden = true;
            note.replaceChildren(h('p', null, e instanceof Unsupported ? t('stage.no.old') : reason(step, e, secret)), official(t('stage.official'), true));
        }
    };

    return {
        el, layout,
        ready: open(),
        dispose () { if (gone) return; tick(); gone = true; running = false; stop.abort(); watch?.disconnect(); closePlayer(); }
    };
};
