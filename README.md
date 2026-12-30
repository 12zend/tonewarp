# tonewarp

Scratch に共有された作品を探し、[TurboTurboWarp](https://github.com/TurboTurbowarp/1) で動かし、好みに合う次の1本を見つけるサイトです。あなたの Scratch アカウントで、コメント・好き・お気に入り・フォローを送り、自分の作品の「使い方」と「メモとクレジット」も直せます。画面は日本語と英語、明るい配色と暗い配色に対応しています。

Scratch 財団や Scratch チームとは関係のない、非公式のサイトです。

## 動かす

Node.js 22 以降だけで動きます。組み立ても `npm install` も要りません (テストをするときだけ `npm install`)。

```sh
npm run demo     # 偽の Scratch で画面を試す。何を送っても誰にも届かない
npm start        # 本物の Scratch につなぐ
```

どちらも http://localhost:8787 で開きます。設定は `.env.example` を `.env` に写して書きます。

本物の Scratch と話が通じるかは `npm run check:live` で確かめられます (読むだけで、送信もログインもしません)。

## Scratch のログインを使う

ブラウザーは、scratch.mit.edu のログインを別のサイトのページに使わせません。そのため、操作を代わりに送る小さな拡張機能を用意しています。

```sh
npm run build:extension                                # 手元 (http://localhost:8787) 用
npm run build:extension -- https://tonewarp.example    # 公開した場所用
```

できた `extension/dist` を、Chrome か Edge の `chrome://extensions` →「デベロッパー モード」→「パッケージ化されていない拡張機能を読み込む」で選びます。画面の「ログイン」を押すと、初めてのときは拡張機能が、使うものと使い道を示して同意を求めます。1度ログインすると、次からは自動でログインします。やめるときは、拡張機能のアイコンから「接続をやめる」を選びます。

コメント・好き・お気に入り・フォローと、自分の作品の文の編集は、拡張機能がこのブラウザーから Scratch に直接送ります。エディタで作った作品の保存、リミックス、共有も同じです。「私の作品」(`/mystuff`) と、共有していない自分の作品も、拡張機能が Scratch から直接受け取ります。**ログイン情報はサーバーに渡りません。** サーバーにはアカウントの口がなく、公開情報を読む通信しか受け付けません。

- 共有していない作品は `/mystuff/project#番号` で、そのエディタは `/projects/editor#番号` で開きます。`#` の後ろはサーバーに届きません。内容は履歴やおすすめに入れず、ブラウザーのキャッシュにも残しません
- 拡張機能ができる操作は、`extension/background.js` の `READS` と `WRITES` と `STEPS` にあるものだけです。値を検査し、URL は拡張機能の中で組み立てます
- 頼めるのは、組み立てたときに決めた1つの場所だけです。ページに返すのは、名前と結果だけです
- 送る操作は、利用者がそのページを押したときだけ受け付けます。1分に20回、コメントは10分に20回、作品の作成と保存と共有は合わせて10分に30回で止めます
- 扱う情報の全体は `public/privacy.html` にあります

拡張機能 0.2.0 までの版は、ログイン情報をサーバーに渡す作りだったので、もう動きません。0.3.0 ではプロフィールへのコメントと作品の文の編集が、0.4.0 では「私の作品」が、0.5.0 では作品の保存、リミックス、共有が使えません。新しい版に入れ替えてください。

人に渡すための ZIP は `npm run package:extension` で作れます。

## エディタ

「作る」(`/projects/editor`) と「中を見る」(`/projects/番号/editor`) は、[TurboTurboWarp/scratch-gui](https://github.com/TurboTurboWarp/scratch-gui) を枠 (iframe) に入れて開きます。枠の中は作品を直すだけで、Scratch に送るのは、外側の帯のボタンを押したときだけです。作り直し方は `editor/README.md` にあります。

保存は、送るものを決めた券をもらう → 素材を全部 → 作品の本体 → 読み直して確かめる → サムネイル、の順です。

- 開いた後に Scratch のほうの作品が変わっていたら、上書きしません
- 上書きの前に、開いたときの中身を「復元ポイント」としてこのブラウザーに残します
- 作った作品とリミックスは、共有していない状態で始まります。共有は、だれでも見られるようになることを見せて、もう一度押してもらってから送ります

## Cloudflare Pages で公開する

Cloudflare のダッシュボードで Pages のプロジェクトを作り、このリポジトリをつないで、次のように設定します。

| 項目 | 値 |
| --- | --- |
| フレームワーク プリセット | なし |
| ビルドコマンド | `exit 0` |
| ビルド出力ディレクトリ | `public` |
| ルートディレクトリ | 空欄 (リポジトリの一番上) |
| 環境変数 | なし |

前の版で入れた `SESSION_SECRET` は、もう使いません。消してかまいません。

1. デプロイできたら、`https://＜プロジェクト名＞.pages.dev/check` を開きます。サーバーとブラウザーから Scratch に届くかを、読むだけで確かめます。NG と 403 が出たら、Scratch が Cloudflare からの通信を断っています
2. 拡張機能を、公開した URL 用に作り直して読み込みます

   ```sh
   npm run build:extension -- https://＜プロジェクト名＞.pages.dev
   ```


スクリプトや絵などのファイルは Pages がそのまま配り、`/api/` と画面のページ (`public/_routes.json` に書いた場所) だけを `functions/` の Pages Functions が受けます。ページを通すのは、リンクを貼ったときの埋め込みに使う題名とサムネイルを HTML に入れるためです。使い切ったときもページを出し続けるには、Cloudflare の設定の Runtime で Fail open を選びます。無料プランの Functions は1日10万回までです。手元で同じ形を試すには `npx wrangler pages dev public` を使います。

Node のサーバーと比べて弱くなること:

- **回数の制限**: 実行環境ごとに数えるので、続けて読む人を止める力が弱くなります。独自ドメインなら、Cloudflare の WAF のレート制限を足せます
- **キャッシュ**: 公開情報だけを、同じ拠点の中で分け合います。Node より Scratch に聞く回数が増えます

## 自分のサーバーで公開する

- `PUBLIC_ORIGIN` (https) を設定する
- 中継サーバー (nginx など) の後ろに置くなら `TRUST_PROXY=1`。直接公開するなら設定しない
- 起動したら `/check` で Scratch に届くかを確かめる

どちらの場合も、GPL-3.0 なので、利用者がソースコードを手に入れられるようにする (画面の「tonewarp について」からこのリポジトリへつないである)

## 仕組み

| 場所 | 役目 |
| --- | --- |
| `server/` | Scratch の公開情報の中継。決めた宛先の読み取りだけを通し、応答を覚え、聞きすぎを防ぐ。npm の依存なし。`main.js` と `static.js` 以外は Cloudflare でも動く。`card.js` は、リンクの埋め込みに使う題名とサムネイル (Open Graph) を作る |
| `functions/` | Cloudflare Pages での入口 |
| `public/js/` | 画面。組み立てのいらない ES モジュール |
| `public/js/text/` | 画面の文。日本語と英語。足りない鍵があるとテストが落ちる |
| `public/js/boot.js` | 描く前に、配色と言語を決める |
| `public/_headers` | Pages が画面のファイルに付けるヘッダー。`npm run headers` で作り直す |
| `public/js/pages/lists.js` | さがす、検索、利用者、フォロワーとフォロー中、スタジオ |
| `public/js/hold.js` | 一時停止と全体の音量。同梱した ttw は変えずに、外から時計と音の出口を扱う |
| `public/js/recommend.js` | おすすめの計算 (通信も画面も触らない) |
| `public/sw.js` | 公開の API と作品の素材を覚える Service Worker |
| `public/vendor/lucide/` | 太陽、月、ハート、星、音量のアイコン ([Lucide](https://lucide.dev)、ISC) のライセンス |
| `public/vendor/ttw/` | 同梱した TurboTurboWarp と、SVG・フォントの部品。`npm run vendor` で取り込み直す |
| `public/vendor/editor/` | 組み立て済みのエディタ。`tools/build-editor.mjs` で作り直す。使っている部品のライセンスは `NOTICE.txt` |
| `editor/` | エディタに重ねる変更と、組み立ての設定 |
| `extension/` | Scratch のログインで操作を送る拡張機能 |
| `tools/mock-scratch.mjs` | デモとテストで使う偽の Scratch |

**おすすめ**: 遊んだ時間・好き・お気に入り・選んだジャンルから、タグ・題名の言葉・作者の重みを作ります。伸びている作品、注目作品、好みのタグ、よく見る作者、フォロー中の人から候補を集め、近さ・出来の良さ・新しさで並べ、似たものが続かないように散らします。6つに1つは、好みから遠い良作を混ぜます。計算は端末の中で行い、記録はどこにも送りません。

**キャッシュ**: 前回のおすすめをすぐ出し、裏で作り直します。Scratch の応答はサーバー、ブラウザー、Service Worker の3か所で覚えます。作品の素材は名前が中身のハッシュなので、1度取れば取り直しません。カーソルを合わせた作品は、本体を先に取りに行きます。

**コメントの安全**: Scratch が返す HTML はそのまま使わず、文字・Scratch 内のリンク・絵文字だけを拾って組み立て直します。

## できないこと

- Scratch 2 より前の形式の作品は動かせません。画面から Scratch の公式プレイヤーに切り替えられます
- クラウド変数は保存も共有もされません。音楽・翻訳・カメラなどのブロックは、簡単な代わりで動くか、動きません
- 一時停止して再開すると、「2000年からの日数」は止めていた分だけ遅れます。旗を押すと元に戻ります。「現在の時・分・秒」は遅れません
- メッセージの通知、共有をやめること、作品を消すことはできません。Scratch のほうで行います
- エディタでは、TurboWarp の外部の拡張機能は使えません。クラウド変数は動きません

## テスト

```sh
npm install && npm test
```

本物のサーバー・画面のコード・ttw を偽の Scratch につないで、検索からコメント送信、作品の保存まで動かします。エディタの枠の中だけは代わりのものです。見た目、WebGL の描画、音は対象外なので、実際のブラウザーで確かめてください。

## ライセンス

GPL-3.0-only。TurboTurboWarp (GPL-3.0-only) を同梱しているため、全体を同じ条件で配ります。エディタの元になった scratch-gui の著作権の表示 (Massachusetts Institute of Technology) と、使っている部品のライセンスは `public/vendor/editor/NOTICE.txt` にあります。

一時停止と音量の仕組みは、[TurboTurboWarp の scratch-gui](https://github.com/TurboTurboWarp/scratch-gui) (GPL-3.0) と、その中の [Scratch Addons](https://scratchaddons.com) (GPL-3.0、Jeffalo・GarboMuffin・samq64・DNin01 ほか) のアドオンをもとに、作品ページ用に書き直したものです。

同梱しているもの: [scratch-svg-renderer](https://github.com/TurboWarp/scratch-svg-renderer) (MPL-2.0)、[scratch-render-fonts](https://github.com/TurboWarp/scratch-render-fonts) (Apache-2.0、OFL-1.1)。版は `public/vendor/ttw/VERSIONS.txt` にあります。Scratch との通信は [scratchattach](https://github.com/TimMcCool/scratchattach) (MIT) の実装を手本にしました (コードは写していません)。
