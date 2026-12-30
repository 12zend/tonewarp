// 配色の切り替え。押すたびに明暗が入れ替わる。絵と名前は、押した後にどうなるかを表す
import {h, icon} from './dom.js';
import {t} from './i18n.js';
import {setTheme} from './prefs.js';

const root = document.documentElement, dark = () => root.dataset.theme === 'dark';
export const shadeButton = () => {
    const b = h('button', {class: 'ghost tool shade', type: 'button', onclick: () => setTheme(dark() ? 'light' : 'dark')}, icon('sun'), icon('moon'));
    const name = () => { const x = t(dark() ? 'theme.light' : 'theme.dark'); b.setAttribute('aria-label', x); b.title = x; };
    name(); new MutationObserver(name).observe(root, {attributeFilter: ['data-theme']});
    return b;
};
