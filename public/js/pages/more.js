// 履歴と、このサイトについて
import {hasExtension} from '../account.js';
import {index, section} from '../cards.js';
import {config} from '../config.js';
import {h, notice, toast} from '../dom.js';
import {parts, t} from '../i18n.js';
import {store} from '../store.js';
import {genres} from './home.js';

export const history = () => {
    const list = h('div'), clear = h('button', {class: 'ghost', onclick: () => {
        if (!confirm(t('history.sure'))) return;
        store.clear(); draw(); toast(t('history.cleared'));
    }}, t('history.clear'));
    const taste = h('div');
    const draw = () => {
        const items = store.history();
        clear.hidden = !store.records().length && !store.interests().length;
        taste.replaceChildren(genres(() => { clear.hidden = false; }));
        list.replaceChildren(items.length ? index(items.map(r => r.card)) : notice(t('history.none'), null, h('a', {class: 'btn', href: '/explore'}, t('history.find'))));
    };
    draw();
    return {title: t('history'), name: 'history', onreturn: draw, el: h('div', {class: 'page'},
        h('header', {class: 'opening'}, h('h1', {class: 'display'}, t('history')), h('p', {class: 'lede'}, t('history.lede'))),
        section(t('history.played'), list, {action: clear}), section(t('home.genres'), taste))};
};

const REPO = 'https://github.com/12zend/tonewarp';
const out = (href, text) => h('a', {href, target: '_blank', rel: 'noopener'}, text);
const uses = [['https://github.com/TurboTurbowarp/1', 'TurboTurboWarp', 'GPL-3.0'], ['https://github.com/TurboWarp/scratch-svg-renderer', 'scratch-svg-renderer', 'MPL-2.0'], ['https://github.com/TurboWarp/scratch-render-fonts', 'scratch-render-fonts', t('about.fonts')], ['https://lucide.dev', 'Lucide', 'ISC'], ['https://scratchaddons.com', 'Scratch Addons', 'GPL-3.0'], ['https://github.com/TimMcCool/scratchattach', 'scratchattach', t('about.attach')]];
export const about = () => ({
    title: t('about'), name: 'about',
    el: h('div', {class: 'page prose-page'}, h('h1', {class: 'display'}, t('about')),
        h('p', {class: 'lede'}, t('about.lede')), h('p', null, t('about.rights')),
        h('h2', null, t('about.recs')), h('p', null, t('about.recs.text')), h('p', null, h('a', {href: '/history'}, t('about.recs.link'))),
        h('h2', {id: 'connect'}, t('about.connect')), h('p', null, t('about.connect.text')), h('p', null, t('about.connect.why')), hasExtension() && h('p', null, t('about.connect.here')),
        !hasExtension() && h('ol', null,
            h('li', null, parts('about.step1', {repo: out(REPO, t('about.repo')), code: h('code', null, `npm run build:extension -- ${location.origin}`)})), h('li', null, parts('about.step2', {code: h('code', null, 'chrome://extensions')})),
            h('li', null, parts('about.step3', {code: h('code', null, 'extension/dist')})), h('li', null, t('about.step4'))),
        h('p', null, parts('about.privacy', {link: h('a', {href: '/privacy'}, t('privacy'))})),
        h('h2', null, t('about.limits')), h('p', null, t('about.limits.text')),
        h('h2', null, t('about.license')), h('p', null, parts('about.license.text', {link: out(REPO, t('foot.source'))})),
        h('ul', null, uses.map(([href, name, license]) => h('li', null, parts('about.uses', {what: out(href, name), license})))),
        config.demo && h('p', {class: 'fine'}, t('about.demo')))
});
