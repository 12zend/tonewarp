// scratch-svg-renderer が使う npm の部品のうち、ここで要る分だけの代わり
const {cos, sin, tan, PI} = Math;
const compose = (m, ...rest) => rest.reduce((p, q) => ({a: p.a * q.a + p.c * q.b, c: p.a * q.c + p.c * q.d, e: p.a * q.e + p.c * q.f + p.e, b: p.b * q.a + p.d * q.b, d: p.b * q.c + p.d * q.d, f: p.b * q.e + p.d * q.f + p.f}), m);
const translate = (x, y = 0) => ({a: 1, c: 0, e: x, b: 0, d: 1, f: y});

/** transformation-matrix */
export const matrix = {
    compose, translate,
    identity: () => ({a: 1, c: 0, e: 0, b: 0, d: 1, f: 0}),
    scale: (x, y = x) => ({a: x, c: 0, e: 0, b: 0, d: y, f: 0}),
    rotateDEG: (deg, x = 0, y = 0) => { const t = deg * PI / 180, m = {a: cos(t), c: -sin(t), e: 0, b: sin(t), d: cos(t), f: 0}; return x || y ? compose(translate(x, y), m, translate(-x, -y)) : m; },
    skewDEG: (x, y) => ({a: 1, c: tan(x * PI / 180), e: 0, b: tan(y * PI / 180), d: 1, f: 0}),
    applyToPoint: (m, p) => ({x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f}),
    toString: m => `matrix(${m.a},${m.b},${m.c},${m.d},${m.e},${m.f})`
};

/**
 * DOMPurify の代わり。大きさを測るために、スクリプトの動かない iframe に置く前に通す。知っている要素だけを残す。
 * 画面に出す絵は <img> として読むので、ここを通らない
 */
const KEEP = new Set('svg g defs symbol use path rect circle ellipse line polyline polygon text tspan textPath image linearGradient radialGradient stop clipPath mask pattern marker filter feGaussianBlur feOffset feBlend feColorMatrix feComposite feFlood feMerge feMergeNode title desc metadata'.split(' '));
export const purify = {
    sanitize (raw) {
        const doc = new DOMParser().parseFromString(raw, 'image/svg+xml'), root = doc.documentElement;
        if (root?.localName !== 'svg') return '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
        for (const el of [...root.querySelectorAll('*')]) if (!KEEP.has(el.localName)) el.remove();
        for (const el of [root, ...root.querySelectorAll('*')]) {
            for (const {name, value} of [...el.attributes]) {
                const link = /(^|:)href$/i.test(name);
                if (/^on/i.test(name) || (link && !/^\s*(#|data:image\/)/i.test(value))) el.removeAttribute(name);
            }
        }
        return new XMLSerializer().serializeToString(root);
    }
};

const asDataUrl = async url => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const b = new Uint8Array(await res.arrayBuffer());
    let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return `data:font/woff2;base64,${btoa(s)}`;
};
/** 名前 → @font-face。取れなかったフォントは無しで進む (文字は端末のフォントで出る) */
export const loadFonts = async files => Object.fromEntries((await Promise.all(Object.entries(files).map(async ([name, file]) => {
    try { return [name, `@font-face{font-family:"${name}";src:url("${await asDataUrl(new URL(`../fonts/${file}.woff2`, import.meta.url))}");}`]; } catch { return null; }
}))).filter(Boolean));
