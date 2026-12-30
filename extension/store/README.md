# tonewarp connect をストアに出す

Chrome ウェブストアへの提出の手順です。条件は2026年12月30日に Google の文書で確かめました。変わることがあるので、画面の表示が違うときは画面のほうに従ってください。

**審査に通るとは限りません。** 先に「通らないかもしれない理由」を読んでください。

| ファイル | 中身 |
| --- | --- |
| `extension/package/tonewarp-connect-＜版＞.zip` | 提出するもの。`npm run package:extension` で作る (リポジトリには入れない) |
| [LISTING.md](LISTING.md) | 掲載文、権限の理由、プライバシー欄の答え、審査の人への説明 |
| `images/promo-440x280.png` | 小さいプロモーション画像 (任意) |
| [公開中のプライバシーポリシー](https://tonewarp.kobajin.com/privacy) | もとのファイルは `public/privacy.html` |

## 出す前に

1. `public/privacy.html` の「公開前に記入」2か所を、問い合わせ用のメールアドレスに書き換えて公開する。だれでも見られるので、専用のアドレスをすすめます
2. `npm run package:extension` を実行する (Node.js 22.2 以降)。連絡先が仮のままなら注意が出ます
3. `chrome://extensions` でデベロッパー モードをオンにし、`extension/package/unpacked` を読み込んで、本物の Chrome で確かめる
   - ログインを押すと、確認画面が別のタブで開く。「使わない」を選ぶとログインしない
   - 「同意して使う」を押すと Chrome が Scratch の2つのサイトの許可を求め、許可すると元のページでログインが終わる
   - **自分の作品で**、好き・お気に入り・コメントを1つずつ送り、Scratch のほうで見て、付いているかを確かめる。取り消しも試す。フォローは、フォローしてよい相手で試す
   - アイコンから「接続をやめる」を押すと、tonewarp がログアウトする
   - 0.2.0 までの版が入っていたら、先に削除する。同時に入れると、どちらが動くか分からなくなります
4. 掲載画像を撮る (次の節)

## 撮る掲載画像

1枚以上が必須、5枚まで。**1280×800** (または 640×400)、角丸も余白もなし。加工した架空の画面は使わないでください。

1. **確認画面**: アイコンを押して開く画面。何を使うかの表とボタンが入るようにする。これが1枚目
2. **ログインの画面**: tonewarp で「ログイン」を押し、「Scratch のログインで続ける」が出ているところ
3. **やめる画面**: 同意した後にアイコンを押し、「接続をやめる」が出ているところ

撮り方: そのページで F12 → `Ctrl+Shift+M` (Mac は `Cmd+Shift+M`) → 大きさを 1280 × 800、倍率 (DPR) を 1 にする → `Ctrl+Shift+P` で「スクリーンショットをキャプチャ」(Capture screenshot) を選ぶ。

ほかの人の作品の絵、Scratch のロゴやキャラクターが大きく写らない場面にしてください。

## 本人がすること

ここからは、アカウントの持ち主だけができる操作です。

1. [デベロッパー ダッシュボード](https://chrome.google.com/webstore/devconsole)に、公開に使う Google アカウントで入る。メールアドレスは後から変えられません。2段階認証が必要です
2. デベロッパー契約とポリシーを読んで同意し、登録料 (1回だけ) を払う。金額は公式の文書に書かれていないので、画面で確かめてください。契約には、Google と契約を結べる法定年齢であることという条件があります
3. **アカウント**: 公開者名を入れ、連絡先のメールアドレスを確認し、取引業者 (トレーダー) かどうかを自分で申告する
4. **新しいアイテムを追加**から ZIP をアップロードする
5. **ストアの掲載情報**と**プライバシー**に、LISTING.md の内容を写す。プライバシーポリシーの URL は `https://tonewarp.kobajin.com/privacy`
6. プライバシー欄の最後にある証明のチェックは、文を読んで、正しいと思えたら自分で付ける
7. **配布地域と公開範囲**: 最初は「限定公開」がおすすめです。検索には出ず、URL を知っている人だけが入れられます。審査は公開と同じです
8. **審査のため送信**を押す。自動で公開したくなければ、確認の画面でチェックを外す。審査の後、30日以内に公開します

審査は多くが数日、長いと数週間です。`cookies` は、サイトへのアクセスと組み合わさると詳しく見られる権限です。

## 送り方と、確かめたこと

拡張機能が、公式の画面と同じ口に、同じ印を付けて送ります。形は、公式サイトのソース ([scratch-www](https://github.com/scratchfoundation/scratch-www)) と、ストアで公開されている拡張機能 [Scratch Addons](https://github.com/ScratchAddons/ScratchAddons) のソースを読んで合わせました (コードは写していません)。

| 操作 | 送り先 | 根拠 |
| --- | --- | --- |
| ログインの確認 | `scratch.mit.edu/session/` | 両方にある |
| コメント | `api.scratch.mit.edu/proxy/comments/…` | 両方にある。Scratch Addons も拡張機能から送っている |
| 好き・お気に入り | `api.scratch.mit.edu/proxy/projects/…` | 公式サイトにある。拡張機能から送った例は確かめていない |
| フォロー | `scratch.mit.edu/site-api/users/followers/…` | scratchattach にある。同じ `site-api` へは Scratch Addons が拡張機能から送っている |

- ログインの Cookie はブラウザーが付け、合札 (`scratchcsrftoken`) とトークン (`x-token`) は拡張機能が見出しに入れます
- 書き込みには Scratch のページからの `Referer` が要るので、`declarativeNetRequest` で、この拡張機能の通信にだけ付けます。`Origin` は `chrome-extension://…` のままで、書き換えません
- **本物の Scratch への送信と、本物の Chrome での動きは確かめていません。** 偽の Scratch では、これらの印がそろわないと断る形で試しています。断られる操作があっても、サーバー経由に切り替わることはなく、画面に理由が出ます

## 通らないかもしれない理由

- **ログインを使う拡張機能であること。** ログイン情報は外へ出なくなりましたが、`cookies` と、よそのサイトへの送信を組み合わせるので、詳しく見られます
- **Scratch の規約。** [利用規約](https://mitscratch.freshdesk.com/en/support/solutions/articles/4000219182)は、自動化されたツールの利用などを禁じています。この拡張機能が当たるかは Scratch の判断です。`Referer` を付けて送ることも、Scratch が許しているとは確かめられていません。審査とは別に、利用者のアカウントが止められたり、公開の中止を求められたりする可能性があります。確かめる方法は、Scratch に問い合わせることだけです
- **Scratch の名前。** 名前とアイコンには使わず、説明の中で相手を指すときだけ使い、非公式と書いています。Scratch の商標の決まりは厳しいので、ロゴやキャラクターを足さないでください
- **役目が小さいこと。** 1つのサイトを助けるだけなので、サイトが止まっていると「動かない」とされます。審査の間はサイトを動かしておいてください

## 更新するとき

`extension/manifest.json` の `version` を上げ、`npm run package:extension` で作り直して、同じアイテムに新しいパッケージとしてアップロードします。更新のたびに審査があります。

扱うもの・使い道を変えるときは、`background.js` と `panel.js` の `TERMS` の先頭の番号、`_locales` の文、`public/privacy.html`、LISTING.md を一緒に直します。番号を変えると、全員にもう一度同意を求めます。

### tonewarp.org に移すとき

**ドメインを買って、自分のサイトが動いてから**行います。買う前に入れると、先に取った別の人のサイトが、利用者のアカウントで操作を頼めてしまいます。

1. `package.json` の `package:extension` にある URL を `https://tonewarp.org` に変え、`version` を上げる。LISTING.md と、このファイルの URL も直す
2. 新しいサイトで `/privacy` と `/check` が開くことを確かめてから提出し、ダッシュボードのプライバシーポリシーの URL も変える
3. 審査が終わるまで、古いサイトを動かしておく。拡張機能に頼めるサイトは1つだけなので、更新が届いたら古いサイトを新しいサイトへ転送する

利用者の側では、アクセスするサイトが変わるので、Chrome が新しい許可を求め、**認めるまで拡張機能は止まります**。その後、頼めるサイトが変わったので、この拡張機能の確認画面でももう一度同意をもらいます。先に使っている人が多いほど手間が増えるので、ストアに出すのは tonewarp.org に移ってからにする手もあります。

## 確かめた文書

[ポリシー](https://developer.chrome.com/docs/webstore/program-policies/policies) / [ユーザーデータ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) / [Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use) / [2026年の変更](https://developer.chrome.com/blog/cws-policy-updates-2026) / [画像](https://developer.chrome.com/docs/webstore/images) / [登録](https://developer.chrome.com/docs/webstore/register) / [アカウント](https://developer.chrome.com/docs/webstore/set-up-account) / [取引業者](https://developer.chrome.com/docs/webstore/program-policies/trader-disclosure) / [契約](https://developer.chrome.com/webstore/terms) / [公開](https://developer.chrome.com/docs/webstore/publish) / [審査](https://developer.chrome.com/docs/webstore/review-process) / [更新](https://developer.chrome.com/docs/webstore/update) / [許可の警告](https://developer.chrome.com/docs/extensions/develop/concepts/permission-warnings) / [却下の理由](https://developer.chrome.com/docs/webstore/troubleshooting)
