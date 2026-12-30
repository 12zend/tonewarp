// 履歴と、このサイトについて
import {hasExtension} from '../account.js';
import {card} from '../cards.js';
import {config} from '../config.js';
import {h, notice, toast} from '../dom.js';
import {store} from '../store.js';
import {genres} from './home.js';

export const history = () => {
    const list = h('div', {class: 'grid'}), clear = h('button', {class: 'btn', onclick: () => {
        if (!confirm('遊んだ記録・好きなジャンル・おすすめを、この端末からすべて消します。元には戻せません。')) return;
        store.clear(); draw(); toast('記録を消しました。');
    }}, '記録をすべて消す');
    const draw = () => {
        const items = store.history();
        list.className = items.length ? 'grid' : '';
        list.replaceChildren(...(items.length ? items.map(r => card(r.card)) : [notice('まだ何も遊んでいません', '遊んだ作品がここに並び、おすすめのもとになります。', h('a', {class: 'btn go', href: '/'}, 'おすすめを見る'))]));
    };
    draw();
    return {title: '履歴', el: h('div', {class: 'page'}, h('h1', null, '履歴と好み'), h('p', {class: 'fine'}, 'ここにある記録は、この端末のブラウザーの中だけにあります。tonewarp のサーバーにも Scratch にも送りません。'),
        h('section', {class: 'section'}, h('h2', null, '好きなジャンル'), genres()), h('section', {class: 'section'}, h('div', {class: 'section-head'}, h('h2', null, '遊んだ作品'), clear), list)), onreturn: draw};
};

const REPO = 'https://github.com/12zend/tonewarp';
const out = (href, text) => h('a', {href, target: '_blank', rel: 'noopener'}, text);
export const about = () => ({
    title: 'tonewarp について',
    el: h('div', {class: 'page prose-page'}, h('h1', null, 'tonewarp について'),
        h('p', null, 'Scratch に共有された作品を、別の実行環境 TurboTurboWarp で動かし、あなたの遊び方に合わせて次の1本をすすめるサイトです。'),
        h('p', null, 'Scratch 財団や Scratch チームが作ったものではなく、承認も受けていません。作品とコメントは、それぞれの作者のものです。'),
        h('h2', null, 'おすすめの仕組み'),
        h('p', null, '遊んだ時間、付けた「好き」や「お気に入り」、選んだジャンルから好みを計算し、Scratch の検索や注目作品から集めた候補を並べ替えます。計算はこの端末の中で行い、遊んだ記録はどこにも送りません。候補を探すために、好みのタグや作者の名前で検索はします。'),
        h('p', null, h('a', {href: '/history'}, '記録を見る・消す')),
        h('h2', {id: 'connect'}, 'Scratch のアカウントをつなぐ'),
        h('p', null, 'コメント・好き・お気に入り・フォローは、あなたの Scratch アカウントで Scratch に送られ、Scratch の画面にもそのまま出ます。Scratch のコミュニティ・ガイドラインは、ここでも同じように当てはまります。'),
        h('p', null, 'ブラウザーは安全のため、あるサイトのログイン状態を別のサイトに見せません。そこで、Scratch にログインしているブラウザーからログイン情報を受け渡す、小さな拡張機能「tonewarp connect」を用意しています。', hasExtension() && h('strong', null, 'このブラウザーには入っています。')),
        !hasExtension() && h('ol', null, h('li', null, out(REPO, 'tonewarp のリポジトリ'), ' を手元に置き、', h('code', null, `npm run build:extension -- ${location.origin}`), ' を実行します。'), h('li', null, 'Chrome か Edge で ', h('code', null, 'chrome://extensions'), ' を開き、「デベロッパー モード」を入れます。'), h('li', null, '「パッケージ化されていない拡張機能を読み込む」で、できた ', h('code', null, 'extension/dist'), ' を選びます。'), h('li', null, 'このページを読み込み直し、右上の「つなぐ」を押します。')),
        h('p', null, 'ログイン情報は、暗号化した Cookie としてこのブラウザーに置きます。サーバーには残さず、ページのスクリプトからも読めません。14日たつか、ログアウトすると消えます。'),
        h('h2', null, '動かない作品'),
        h('p', null, 'Scratch 2 より前の形式の作品は、まだ動かせません。クラウド変数は保存されず、音楽・翻訳・カメラなどのブロックは簡単な代わりで動くか、動きません。そのときは、Scratch の公式プレイヤーに切り替えられます。'),
        h('h2', null, 'ライセンスと部品'),
        h('ul', null, h('li', null, 'tonewarp: GPL-3.0。', out(REPO, 'ソースコード')), h('li', null, out('https://github.com/TurboTurbowarp/1', 'TurboTurboWarp'), ' (GPL-3.0): 作品の実行と描画'), h('li', null, out('https://github.com/TurboWarp/scratch-svg-renderer', 'scratch-svg-renderer'), ' (MPL-2.0) と ', out('https://github.com/TurboWarp/scratch-render-fonts', 'scratch-render-fonts'), ' (Apache-2.0、OFL-1.1): ベクター画像と文字'), h('li', null, out('https://github.com/TimMcCool/scratchattach', 'scratchattach'), ' (MIT): Scratch との通信のお手本')),
        config.demo && h('p', {class: 'fine'}, 'いまはデモです。表示している作品と人は架空で、送ったものはどこにも届きません。'))
});
