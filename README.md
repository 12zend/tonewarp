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

できた `extension/dist` を、Chrome か Edge の `chrome://extensions` →「デベロッパー モード」→「パッケージ化されていない拡張機能を読み込む」で選びます。あとは画面の「つなぐ」を押すだけです。1度つなぐと、次からは自動でつながります。

- 拡張機能は、組み立てたときに決めた1つの場所にしかログイン情報を渡しません。ページのスクリプトにも見せません
- サーバーは、受け取ったログイン情報が誰のものかを Scratch に確かめ、暗号化して HttpOnly の Cookie に入れます。サーバーには残しません
- `PASSWORD_LOGIN=1` にすると、ユーザー名とパスワードでのログインも使えます。利用者のパスワードがサーバーを通るので、既定では切ってあります

## 公開するとき

- `PUBLIC_ORIGIN` (https) と `SESSION_SECRET` を必ず設定する
- 中継サーバー (nginx など) の後ろに置くなら `TRUST_PROXY=1`。直接公開するなら設定しない
- GPL-3.0 なので、利用者がソースコードを手に入れられるようにする (画面の「tonewarp について」からこのリポジトリへつないである)

## 仕組み

| 場所 | 役目 |
| --- | --- |
| `server/` | Scratch API の中継。決めた宛先と操作だけを通し、応答を覚え、送りすぎを防ぐ。npm の依存なし |
| `public/js/` | 画面。組み立てのいらない ES モジュール |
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
