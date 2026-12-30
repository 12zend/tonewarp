// 既定の色 (red) を、tonewarp の白と黒に置き換える。明るいほうと暗いほうで値が変わるものは、CSS の変数で分ける (tonewarp.css)
const guiColors = {
    'motion-primary': 'var(--tone-ink)',
    'motion-primary-transparent': 'var(--tone-veil)',
    'motion-tertiary': 'var(--tone-ink)',

    'looks-secondary': 'var(--tone-ink)',
    'looks-transparent': 'var(--tone-ring)',
    'looks-light-transparent': 'var(--tone-wash)',
    'looks-secondary-dark': 'var(--tone-press)',

    'extensions-primary': 'var(--tone-ink)',
    'extensions-tertiary': 'var(--tone-press)',
    'extensions-transparent': 'var(--tone-ring)',
    'extensions-light': 'var(--tone-wash)',

    'drop-highlight': 'var(--tone-mid)',

    'menu-bar-background': 'var(--tone-bar)',
    'menu-bar-foreground': '#ffffff',
    'ui-modal-header-background': 'var(--tone-bar)'
};

const blockColors = {
    checkboxActiveBackground: '#666666',
    checkboxActiveBorder: '#4d4d4d'
};

export {guiColors, blockColors};
