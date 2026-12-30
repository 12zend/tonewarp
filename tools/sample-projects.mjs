// デモとテストで動かす、小さな Scratch 3 の作品
const lit = x => [1, [10, String(x)]], v = n => [3, [12, n, n], [10, '']], r = id => [3, id, [10, '']], b = id => [2, id], F = n => [n, n];
const B = (opcode, next = null, inputs = {}, fields = {}, topLevel = false) => ({opcode, next, parent: null, inputs, fields, shadow: false, topLevel, ...(topLevel ? {x: 0, y: 0} : {})});
const HAT = next => B('event_whenflagclicked', next, {}, {}, true);
const svg = (w, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w}" viewBox="0 0 ${w} ${w}">${body}</svg>`;

export const ASSETS = {
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><rect width="480" height="360" fill="#14161b"/></svg>',
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa2.svg': svg(48, '<circle cx="24" cy="24" r="22" fill="#c8f031"/><circle cx="17" cy="20" r="4" fill="#14161b"/><circle cx="31" cy="20" r="4" fill="#14161b"/>')
};
const base = {lists: {}, broadcasts: {}, comments: {}, currentCostume: 0, sounds: [], volume: 100};
const make = ({blocks, variables = {}, monitors = [], extensions = []}) => ({
    targets: [
        {...base, isStage: true, name: 'Stage', layerOrder: 0, blocks: {}, variables, tempo: 60, videoState: 'off', videoTransparency: 50, textToSpeechLanguage: null,
            costumes: [{name: 'b', assetId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1', dataFormat: 'svg', md5ext: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1.svg', rotationCenterX: 240, rotationCenterY: 180}]},
        {...base, isStage: false, name: 'まる', layerOrder: 1, blocks, variables: {}, x: 0, y: 0, size: 100, direction: 90, visible: true, draggable: false, rotationStyle: 'all around',
            costumes: [{name: 'c', assetId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa2', dataFormat: 'svg', md5ext: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa2.svg', rotationCenterX: 24, rotationCenterY: 24}]}
    ],
    monitors, extensions, meta: {semver: '3.0.0', vm: '2.3.0', agent: ''}
});
const monitor = (id, x, y) => ({id, mode: 'default', opcode: 'data_variable', params: {VARIABLE: id}, spriteName: null, value: 0, width: 0, height: 0, x, y, visible: true, sliderMin: 0, sliderMax: 100, isDiscrete: true});

export const SAMPLES = {
    /** ペンで渦を描き続ける。「角度」が増えていく */
    spiral: make({
        extensions: ['pen'], variables: {角度: ['角度', 0]}, monitors: [monitor('角度', 5, 5)],
        blocks: {
            h: HAT('a'), a: B('pen_clear', 'a1'), a1: B('data_setvariableto', 'a2', {VALUE: lit(0)}, {VARIABLE: F('角度')}), a2: B('pen_setPenColorToColor', 'a3', {COLOR: [1, [9, '#c8f031']]}), a3: B('pen_setPenSizeTo', 'f', {SIZE: lit(3)}),
            f: B('control_forever', null, {SUBSTACK: b('s')}), s: B('data_changevariableby', 'g', {VALUE: lit(7)}, {VARIABLE: F('角度')}),
            g: B('motion_gotoxy', 'p', {X: r('x'), Y: r('y')}), p: B('pen_penDown', 'q'), q: B('pen_changePenColorParamBy', null, {COLOR_PARAM: [1, 'm'], VALUE: lit(1)}), m: {...B('pen_menu_colorParam', null, {}, {colorParam: ['color', null]}), shadow: true},
            x: B('operator_multiply', null, {NUM1: r('sin'), NUM2: r('rad')}), y: B('operator_multiply', null, {NUM1: r('cos'), NUM2: r('rad2')}),
            sin: B('operator_mathop', null, {NUM: v('角度')}, {OPERATOR: ['sin', null]}), cos: B('operator_mathop', null, {NUM: v('角度')}, {OPERATOR: ['cos', null]}),
            rad: B('operator_mod', null, {NUM1: r('d1'), NUM2: lit(170)}), d1: B('operator_divide', null, {NUM1: v('角度'), NUM2: lit(20)}),
            rad2: B('operator_mod', null, {NUM1: r('d2'), NUM2: lit(170)}), d2: B('operator_divide', null, {NUM1: v('角度'), NUM2: lit(20)})
        }
    }),
    /** マウスを追いかけ、クリックで点が入る */
    chase: make({
        variables: {点: ['点', 0]}, monitors: [monitor('点', 5, 5)],
        blocks: {
            h: HAT('a'), a: B('data_setvariableto', 'f', {VALUE: lit(0)}, {VARIABLE: F('点')}), f: B('control_forever', null, {SUBSTACK: b('g')}),
            g: B('motion_gotoxy', null, {X: r('x'), Y: r('y')}), x: B('operator_add', null, {NUM1: r('px'), NUM2: r('x1')}), px: B('motion_xposition'), x1: B('operator_divide', null, {NUM1: r('x2'), NUM2: lit(8)}), x2: B('operator_subtract', null, {NUM1: r('mx'), NUM2: r('px2')}), mx: B('sensing_mousex'), px2: B('motion_xposition'),
            y: B('operator_add', null, {NUM1: r('py'), NUM2: r('y1')}), py: B('motion_yposition'), y1: B('operator_divide', null, {NUM1: r('y2'), NUM2: lit(8)}), y2: B('operator_subtract', null, {NUM1: r('my'), NUM2: r('py2')}), my: B('sensing_mousey'), py2: B('motion_yposition'),
            c: B('event_whenthisspriteclicked', 'c1', {}, {}, true), c1: B('data_changevariableby', null, {VALUE: lit(1)}, {VARIABLE: F('点')})
        }
    }),
    /** 矢印キーで動く */
    walk: make({
        blocks: {
            h: HAT('a'), a: B('motion_gotoxy', 'f', {X: lit(0), Y: lit(0)}), f: B('control_forever', null, {SUBSTACK: b('i0')}),
            ...Object.fromEntries([['right arrow', 'changexby', 'DX', 6], ['left arrow', 'changexby', 'DX', -6], ['up arrow', 'changeyby', 'DY', 6], ['down arrow', 'changeyby', 'DY', -6]].flatMap(([key, op, k, n], i) => [
                [`i${i}`, B('control_if', i < 3 ? `i${i + 1}` : 'e', {CONDITION: b(`k${i}`), SUBSTACK: b(`m${i}`)})], [`k${i}`, B('sensing_keypressed', null, {KEY_OPTION: [1, `o${i}`]})],
                [`o${i}`, {...B('sensing_keyoptions', null, {}, {KEY_OPTION: [key, null]}), shadow: true}], [`m${i}`, B(`motion_${op}`, null, {[k]: lit(n)})]
            ])), e: B('motion_ifonedgebounce')
        }
    })
};
