# tonewarp

Scratch に共有された作品を探し、[TurboTurboWarp](https://github.com/TurboTurbowarp/1) で動かし、好みに合う次の1本を見つけるサイトです。あなたの Scratch アカウントで、コメント・好き・お気に入り・フォローも送れます。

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

ブラウザーは、scratch.mit.edu のログイン状態を別のサイトのページに見せません。そのため、ログインを受け渡す小さな拡張機能を用意しています。

```sh
npm run build:extension                                # 手元 (http://localhost:8787) 用
npm run build:extension -- https://tonewarp.example    # 公開した場所用
```

できた `extension/dist` を、Chrome か Edge の `chrome://extensions` →「デベロッパー モード」→「パッケージ化されていない拡張機能を読み込む」で選びます。画面の「ログイン」を押すと、初めてのときは拡張機能が、渡すものと使い道を示して同意を求めます。1度ログインすると、次からは自動でログインします。やめるときは、拡張機能のアイコンから「接続をやめる」を選びます。

Chrome ウェブストアに出すための ZIP は `npm run package:extension` で作れます。手順は [extension/store](extension/store/README.md) にあります。

- 拡張機能は、組み立てたときに決めた1つの場所にしかログイン情報を渡しません。ページのスクリプトにも見せません
- サーバーは、受け取ったログイン情報が誰のものかを Scratch に確かめ、暗号化して HttpOnly の Cookie に入れます。サーバーには残しません。扱う情報の全体は `public/privacy.html` にあります
- `PASSWORD_LOGIN=1` にすると、ユーザー名とパスワードでのログインも使えます。利用者のパスワードがサーバーを通るので、既定では切ってあります

## Cloudflare Pages で公開する

Cloudflare のダッシュボードで Pages のプロジェクトを作り、このリポジトリをつないで、次のように設定します。

| 項目 | 値 |
| --- | --- |
| フレームワーク プリセット | なし |
| ビルドコマンド | `exit 0` |
| ビルド出力ディレクトリ | `public` |
| ルートディレクトリ | 空欄 (リポジトリの一番上) |
| 環境変数 `SESSION_SECRET` | 32文字以上のランダムな文字列。「暗号化」を選ぶ |

`SESSION_SECRET` は次のコマンドで作れます。プレビューも使うなら、本番とプレビューの両方に入れます。変えると全員がログアウトになります。`PUBLIC_ORIGIN` は要りません (届いた URL から決まります)。

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

1. デプロイできたら、`https://＜プロジェクト名＞.pages.dev/check` を開きます。サーバーとブラウザーから Scratch に届くかを、読むだけで確かめます。NG と 403 が出たら、Scratch が Cloudflare からの通信を断っています
2. 拡張機能を、公開した URL 用に作り直して読み込みます

   ```sh
   npm run build:extension -- https://＜プロジェクト名＞.pages.dev
   ```

3. 環境変数を後から変えたときは、もう一度デプロイすると反映されます

画面のファイルは Pages がそのまま配り、`/api/` だけを `functions/` の Pages Functions が受けます。無料プランの Functions は1日10万回までです。手元で同じ形を試すには `npx wrangler pages dev public` を使います (`SESSION_SECRET` は `.dev.vars` に書く)。

Node のサーバーと比べて弱くなること:

- **回数の制限**: 実行環境ごとに数えるので、続けて送る人やログインの総当たりを止める力が弱くなります。独自ドメインなら、Cloudflare の WAF のレート制限を足せます。`PASSWORD_LOGIN` は切ったままをすすめます
- **キャッシュ**: 公開情報だけを、同じ拠点の中で分け合います。Node より Scratch に聞く回数が増えます
- **フォローの状態**: 変えた直後に読み込み直すと、1分ほど前の状態が見えることがあります。コメントの一覧は15秒ほどです

## 自分のサーバーで公開する

- `PUBLIC_ORIGIN` (https) と `SESSION_SECRET` を必ず設定する
- 中継サーバー (nginx など) の後ろに置くなら `TRUST_PROXY=1`。直接公開するなら設定しない
- 起動したら `/check` で Scratch に届くかを確かめる

どちらの場合も、GPL-3.0 なので、利用者がソースコードを手に入れられるようにする (画面の「tonewarp について」からこのリポジトリへつないである)

## 仕組み

| 場所 | 役目 |
| --- | --- |
| `server/` | Scratch API の中継。決めた宛先と操作だけを通し、応答を覚え、送りすぎを防ぐ。npm の依存なし。`main.js` と `static.js` 以外は Cloudflare でも動く |
| `functions/` | Cloudflare Pages での入口 |
| `public/js/` | 画面。組み立てのいらない ES モジュール |
| `public/_headers` | Pages が画面のファイルに付けるヘッダー。`npm run headers` で作り直す |
| `public/js/recommend.js` | おすすめの計算 (通信も画面も触らない) |
| `public/sw.js` | 公開の API と作品の素材を覚える Service Worker |
| `public/vendor/ttw/` | 同梱した TurboTurboWarp と、SVG・フォントの部品。`npm run vendor` で取り込み直す |
| `extension/` | ログインを受け渡す拡張機能 |
| `tools/mock-scratch.mjs` | デモとテストで使う偽の Scratch |

**おすすめ**: 遊んだ時間・好き・お気に入り・選んだジャンルから、タグ・題名の言葉・作者の重みを作ります。伸びている作品、注目作品、好みのタグ、よく見る作者、フォロー中の人から候補を集め、近さ・出来の良さ・新しさで並べ、似たものが続かないように散らします。6つに1つは、好みから遠い良作を混ぜます。計算は端末の中で行い、記録はどこにも送りません。

**キャッシュ**: 前回のおすすめをすぐ出し、裏で作り直します。Scratch の応答はサーバー、ブラウザー、Service Worker の3か所で覚えます。作品の素材は名前が中身のハッシュなので、1度取れば取り直しません。カーソルを合わせた作品は、本体を先に取りに行きます。

**コメントの安全**: Scratch が返す HTML はそのまま使わず、文字・Scratch 内のリンク・絵文字だけを拾って組み立て直します。

## できないこと

- Scratch 2 より前の形式の作品は動かせません。画面から Scratch の公式プレイヤーに切り替えられます
- クラウド変数は保存も共有もされません。音楽・翻訳・カメラなどのブロックは、簡単な代わりで動くか、動きません
- プロフィールへのコメント、メッセージの通知、作品の編集と投稿はありません

## テスト

```sh
npm install && npm test
```

本物のサーバー・画面のコード・ttw を偽の Scratch につないで、検索からコメント送信まで動かします。見た目、WebGL の描画、音は対象外なので、実際のブラウザーで確かめてください。

## ライセンス

GPL-3.0-only。TurboTurboWarp (GPL-3.0-only) を同梱しているため、全体を同じ条件で配ります。

同梱しているもの: [scratch-svg-renderer](https://github.com/TurboWarp/scratch-svg-renderer) (MPL-2.0)、[scratch-render-fonts](https://github.com/TurboWarp/scratch-render-fonts) (Apache-2.0、OFL-1.1)。版は `public/vendor/ttw/VERSIONS.txt` にあります。Scratch との通信は [scratchattach](https://github.com/TimMcCool/scratchattach) (MIT) の実装を手本にしました (コードは写していません)。
