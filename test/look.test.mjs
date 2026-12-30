// 配色と言語: 描く前に決まること、読める濃さであること、文言の抜けがないこと
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const read = p => fs.readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8');
/** boot.js だけを動かす */
const boot = ({saved = {}, dark = false, languages = ['ja'], path = '/', search = '', blocked = false} = {}) => {
    const metas = {}, on = {}, media = {matches: dark, addEventListener: (_, f) => { media.change = f; }}, root = {dataset: {}, lang: ''};
    vm.runInNewContext(read('js/boot.js'), {
        document: {documentElement: root, querySelector: s => ({setAttribute: (_, v) => { metas[/name="([\w-]+)"/.exec(s)[1]] = v; }})}, matchMedia: () => media, navigator: {languages}, location: {pathname: path, search}, URLSearchParams,
        localStorage: {getItem: k => { if (blocked) throw new Error('使えない'); return saved[k] ?? null; }}, addEventListener: (k, f) => { on[k] = f; }
    });
    return {root, metas, media, on, saved};
};

test('配色: 選んでいなければ端末に合わせ、端末が変わればついていく', () => {
    const x = boot({dark: true});
    assert.deepEqual([x.root.dataset.theme, x.metas['theme-color'], x.metas['color-scheme']], ['dark', '#111111', 'dark']);
    x.media.matches = false; x.media.change(); assert.equal(x.root.dataset.theme, 'light');
});
test('配色: 選んだものが端末より優先。別のタブで変えても、保存できない設定でも動く', () => {
    const x = boot({saved: {'tonewarp:theme': 'light'}, dark: true}); assert.equal(x.root.dataset.theme, 'light');
    x.saved['tonewarp:theme'] = 'dark'; x.on.storage({key: 'tonewarp:theme'}); assert.equal(x.root.dataset.theme, 'dark');
    delete x.saved['tonewarp:theme']; x.on['tonewarp:theme'](); assert.equal(x.root.dataset.theme, 'dark', '端末に合わせる');
    assert.equal(boot({blocked: true}).root.dataset.theme, 'light');
});
test('配色: 描く前に決まる。boot.js は CSS より前にあり、後回しにしない', () => {
    for (const f of ['index.html', 'privacy.html']) {
        const html = read(f), at = html.indexOf('<script src="/js/boot.js"></script>');
        assert.ok(at > html.indexOf('name="theme-color"') && at < html.indexOf('/style.css'), f);
    }
});

/** 色の比 (WCAG)。透ける色は下の色に重ねてから比べる */
const rgb = (s, under) => { const n = s.replace('#', ''), l = n.length < 6 ? [...n].map(c => c + c) : n.match(/../g), [r, g, b, a = 255] = l.map(x => parseInt(x, 16)); return under ? [r, g, b].map((v, i) => v * a / 255 + under[i] * (1 - a / 255)) : [r, g, b]; };
const light = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
test('配色: 明るいほうも暗いほうも、文字が読める濃さになっている', () => {
    const css = read('style.css'), vars = s => Object.fromEntries([...s.matchAll(/--([\w-]+): ([^;]+);/g)].map(m => [m[1], m[2]]));
    const day = vars(/^:root \{([\s\S]*?)\n\}/m.exec(css)[1]), night = vars(/^:root\[data-theme=dark\] \{([\s\S]*?)\n\}/m.exec(css)[1]);
    for (const k of Object.keys(night)) assert.ok(day[k], k);
    for (const k of ['obsidian', 'graphite', 'smoke', 'paper', 'ash', 'hairline', 'whisper', 'edge', 'press', 'select', 'veil', 'shadow']) assert.ok(night[k], `暗いほうに無い: ${k}`);
    for (const [name, v] of [['light', day], ['dark', night]]) {
        const paper = rgb(v.paper), ash = rgb(v.ash);
        for (const [what, a, b, min] of [['本文', v.obsidian, paper, 7], ['灰色の上の本文', v.obsidian, ash, 7], ['補足', v.graphite, paper, 4.5], ['灰色の上の補足', v.graphite, ash, 4.5], ['黒いボタン', v.paper, rgb(v.obsidian), 7], ['黒いボタンを指したとき', v.paper, rgb(v.press), 7], ['選んだ文字', v.obsidian, rgb(v.select, paper), 7], ['押せないボタン', v.smoke, paper, 3], ['緑の旗', v.flag, paper, 3], ['停止', v.halt, paper, 3]]) {
            const x = ratio(rgb(a), b); assert.ok(x >= min, `${name} ${what}: ${x.toFixed(2)}`);
        }
    }
    // 決まった色を直に書いてよいのは、Scratch の画面の中だけ
    const rest = css.replace(/^:root[\s\S]*?\n\}/gm, '').split('\n').filter(l => /#[0-9a-f]{3,8}\b|rgb\(/.test(l) && !/^\.(mon|layer|stage|stage-wrap:fullscreen|official|start)\b/.test(l));
    assert.deepEqual(rest, []);
});
