// 履歴と、このサイトについて
import {hasExtension} from '../account.js';
import {index, section} from '../cards.js';
import {config} from '../config.js';
import {h, notice, toast} from '../dom.js';
import {store} from '../store.js';
import {genres} from './home.js';

export const history = () => {
    const list = h('div'), clear = h('button', {class: 'ghost', onclick: () => {
        if (!confirm('履歴、選んだジャンル、おすすめをこの端末から消します。元に戻せません。')) return;
        store.clear(); draw(); toast('履歴を消しました');
    }}, '履歴を消す');
    const taste = h('div');
    const draw = () => {
        const items = store.history();
        clear.hidden = !store.records().length && !store.interests().length;
        taste.replaceChildren(genres(() => { clear.hidden = false; }));
        list.replaceChildren(items.length ? index(items.map(r => r.card)) : notice('遊んだ作品はまだありません', null, h('a', {class: 'btn', href: '/explore'}, '作品をさがす')));
    };
    draw();
    return {title: '履歴', name: 'history', onreturn: draw, el: h('div', {class: 'page'},
        h('header', {class: 'opening'}, h('h1', {class: 'display'}, '履歴'), h('p', {class: 'lede'}, 'この端末にだけ保存され、おすすめを選ぶのに使います。')),
        section('遊んだ作品', list, {action: clear}), section('おすすめに出したいジャンル', taste))};
};

const REPO = 'https://github.com/12zend/tonewarp';
const out = (href, text) => h('a', {href, target: '_blank', rel: 'noopener'}, text);
export const about = () => ({
    title: 'tonewarp について', name: 'about',
    el: h('div', {class: 'page prose-page'}, h('h1', {class: 'display'}, 'tonewarp について'),
        h('p', {class: 'lede'}, 'Scratch の作品を TurboTurboWarp で動かす、非公式のサイトです。'),
        h('p', null, 'Scratch 財団と Scratch チームは関わっていません。作品とコメントの権利は、それぞれの作者にあります。'),
        h('h2', null, 'おすすめ'),
        h('p', null, '遊んだ時間、「好き」と「お気に入り」、選んだジャンルをもとに、この端末の中で順番を決めています。履歴はサーバーに送りません。ただし、候補を探すときに、よく遊ぶタグや作者の名前で検索します。'),
        h('p', null, h('a', {href: '/history'}, '履歴を見る')),
        h('h2', {id: 'connect'}, 'Scratch のログインを使う'),
        h('p', null, 'コメント、好き、お気に入り、フォローは、あなたの Scratch アカウントから送信され、Scratch にもそのまま表示されます。Scratch のコミュニティ・ガイドラインを守って使ってください。'),
        h('p', null, 'ブラウザーは、Scratch のログイン状態を別のサイトに見せません。そのため、ログインを受け渡す拡張機能 tonewarp connect が必要です。', hasExtension() && 'このブラウザーには入っています。', '初めて使うときに、渡すものと使い道を示して、渡してよいかを聞きます。'),
        !hasExtension() && h('ol', null, h('li', null, out(REPO, 'リポジトリ'), 'をダウンロードし、', h('code', null, `npm run build:extension -- ${location.origin}`), ' を実行します。'), h('li', null, 'Chrome か Edge で ', h('code', null, 'chrome://extensions'), ' を開き、「デベロッパー モード」をオンにします。'), h('li', null, '「パッケージ化されていない拡張機能を読み込む」で ', h('code', null, 'extension/dist'), ' を選びます。'), h('li', null, 'このページを読み込み直し、右上の「ログイン」を押します。')),
        h('p', null, 'ログイン情報は暗号化して、このブラウザーの Cookie に保存します。サーバーには残しません。14日たつか、ログアウトすると消えます。くわしくは', h('a', {href: '/privacy'}, 'プライバシーポリシー'), 'にあります。'),
        h('h2', null, '動かない作品'),
        h('p', null, 'Scratch 2 以前の形式は動きません。クラウド変数は保存されず、音楽、翻訳、カメラなどのブロックは正しく動かないことがあります。そのときは Scratch の公式プレイヤーに切り替えられます。'),
        h('h2', null, 'ライセンス'),
        h('p', null, 'tonewarp は GPL-3.0 で公開しています。', out(REPO, 'ソースコード')),
        h('ul', null, h('li', null, out('https://github.com/TurboTurbowarp/1', 'TurboTurboWarp'), '、GPL-3.0'), h('li', null, out('https://github.com/TurboWarp/scratch-svg-renderer', 'scratch-svg-renderer'), '、MPL-2.0'), h('li', null, out('https://github.com/TurboWarp/scratch-render-fonts', 'scratch-render-fonts'), '、Apache-2.0 と OFL-1.1'), h('li', null, out('https://github.com/TimMcCool/scratchattach', 'scratchattach'), '、MIT。Scratch との通信方法を参考にしました')),
        config.demo && h('p', {class: 'fine'}, 'これはデモです。作品と人は架空です。'))
});
