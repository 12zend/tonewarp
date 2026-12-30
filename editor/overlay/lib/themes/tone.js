// 画面の色を tonewarp の白と黒にする。絵の色を塗り替える仕組み (tw-recolor) が値をそのまま使うので、CSS の変数では書けない
const tone = (ink, press, veil, ring, wash, bar) => ({
    'motion-primary': ink,
    'motion-primary-transparent': veil,
    'motion-tertiary': ink,

    'looks-secondary': ink,
    'looks-transparent': ring,
    'looks-light-transparent': wash,
    'looks-secondary-dark': press,

    'extensions-primary': ink,
    'extensions-tertiary': press,
    'extensions-transparent': ring,
    'extensions-light': wash,

    'drop-highlight': '#a6a6a6',

    'menu-bar-background': bar,
    'menu-bar-foreground': '#ffffff',
    'ui-modal-header-background': bar
});

const light = {
    ...tone('#1f1f1f', '#000000', 'rgba(0, 0, 0, .6)', 'rgba(0, 0, 0, .25)', 'rgba(0, 0, 0, .08)', '#1f1f1f'),
    'ui-primary': '#f1f1f1',
    'ui-secondary': '#f7f7f7',
    'ui-tertiary': '#e4e4e4',
    'ui-modal-foreground': '#333333',
    'text-primary': '#333333',
    'text-primary-transparent': 'rgba(51, 51, 51, .75)',
    'badge-background': '#f1f1f1',
    'badge-border': '#d9d9d9',
    'fullscreen-accent': '#f1f1f1',
    'link-color': '#1f1f1f'
};
const dark = {
    ...tone('#8f8f8f', '#a6a6a6', 'rgba(0, 0, 0, .72)', 'rgba(255, 255, 255, .3)', 'rgba(255, 255, 255, .12)', '#232323'),
    'badge-background': '#232323',
    'badge-border': '#444444',
    'link-color': '#eeeeee'
};

export {light, dark};
