# ストアに写す内容

名前と短い説明は ZIP の中の `_locales` から入ります。直すときは ZIP を作り直します。

- **カテゴリ:** ツール (Tools)
- **言語:** 日本語 (英語の掲載文も足せる)
- **ホームページ:** `https://tonewarp.kobajin.com/about`
- **サポート:** `https://github.com/12zend/tonewarp/issues`
- **プライバシーポリシー:** `https://tonewarp.kobajin.com/privacy`
- **成人向け:** いいえ

## 詳しい説明 (日本語)

```
非公式サイト tonewarp (tonewarp.kobajin.com) で押したコメントや「好き」を、このブラウザーの Scratch のログインで、Scratch に直接送る拡張機能です。

tonewarp は、Scratch に共有された作品を探して遊べるサイトです。この拡張機能を入れると、パスワードを入力せずに、tonewarp からあなたの Scratch アカウントで次のことができます。

・コメントを送る
・好き、お気に入りを付ける
・作者をフォローする
・フォロー中の人の新作を見る

■ 情報の扱い
・ログイン情報を tonewarp のサーバーに渡すことはありません。拡張機能が通信する相手は Scratch だけです
・Scratch からユーザー名、ユーザー番号、操作に要るトークンを受け取り、送信に要る Cookie (scratchcsrftoken) を読みます。パスワードは読みません
・tonewarp のページに渡すのは、ユーザー名と番号、操作の結果、フォロー中の人とその新作の一覧だけです
・拡張機能の画面で内容を読み、同意するまで、何も読み取らず、何も送りません
・上に書いた機能のほかには使いません。広告には使わず、売りません

■ 勝手に送らないために
・送るのは、あなたが tonewarp の画面を押したときだけです
・できる操作は決まっていて、短い時間にたくさん送ろうとすると止まります

■ やめるとき
拡張機能のアイコンを押して「接続をやめる」を選びます。同意とアクセスの許可が消え、tonewarp からログアウトします。

■ 使い方
1. Scratch にログインしておきます
2. tonewarp.kobajin.com で「ログイン」→「Scratch のログインで続ける」を押します
3. 開いた画面を読んで、使うかどうかを決めます

tonewarp とこの拡張機能は、Scratch 財団とも Scratch チームとも関係のない、非公式のものです。ソースコードは GitHub で公開しています (GPL-3.0)。
```

## 詳しい説明 (English)

```
Sends the comments and loves you press on the unofficial site tonewarp (tonewarp.kobajin.com) straight to Scratch, using the Scratch login in this browser.

tonewarp is a site for finding and playing projects shared on Scratch. With this extension you can do the following from tonewarp with your own Scratch account, without typing your password:

- Send comments
- Love and favorite projects
- Follow creators
- See new projects from people you follow

YOUR DATA
- Your login is never given to the tonewarp server. The extension talks only to Scratch
- It gets your username, user number and an action token from Scratch, and reads the cookie Scratch requires for sending (scratchcsrftoken). It does not read your password
- The tonewarp page gets only your username and number, the results, and the list of people you follow and their new projects
- Nothing is read or sent until you have read the extension's screen and agreed
- It is used only for the features above. It is not used for ads and is not sold

NOTHING IS SENT BY ITSELF
- Actions are sent only when you press something on tonewarp
- Only a fixed list of actions is possible, and sending many in a short time is stopped

TO STOP
Click the extension's icon and choose "Disconnect". This withdraws your consent and the site access, and logs you out of tonewarp.

The tonewarp site is in Japanese. tonewarp and this extension are unofficial and are not affiliated with the Scratch Foundation or the Scratch Team. The source code is on GitHub (GPL-3.0).
```

## プライバシー欄

**単一用途 (Single purpose)**

```
Let the user act on Scratch with their own account (comment, love, favorite, follow, and see new projects from people they follow) from one website, tonewarp.kobajin.com. The extension sends these actions directly from the browser to Scratch.
```

**権限が必要な理由**

`cookies`

```
Reads one cookie, scratchcsrftoken on scratch.mit.edu. Scratch requires its value in a request header when a comment, love, favorite or follow is sent. No other cookie is read, and no cookie is written. The value is only sent back to Scratch.
```

`storage`

```
Stores that the user has agreed (and for which site). Session storage holds the type and time of recent actions so that the extension can stop too many actions in a short time. No login data is stored.
```

`declarativeNetRequestWithHostAccess`

```
Sets the Referer header to https://scratch.mit.edu/ on the extension's own write requests to Scratch, because Scratch rejects writes without it and an extension cannot set this header with fetch. The single rule applies only to requests started by this extension, only to scratch.mit.edu and its subdomains, and never to web pages. Nothing is blocked or redirected.
```

ホストへのアクセス (`https://scratch.mit.edu/*`、`https://api.scratch.mit.edu/*`、`https://tonewarp.kobajin.com/*`)

```
scratch.mit.edu and api.scratch.mit.edu (optional, requested when the user agrees): the extension sends the user's actions to these two hosts and reads the results. No script runs on Scratch pages.
tonewarp.kobajin.com (content script): receives the user's request from the page and returns the result. The extension accepts requests from no other site.
```

**リモートコード:** いいえ、使っていません

**収集するデータ:** 次の3つにチェックを付けます。サーバーに送らなくても、拡張機能が扱うものは申告します。項目の名前は画面の表示に従ってください。

- **認証情報 (Authentication information):** Scratch のログインを使い、トークンと scratchcsrftoken を扱うため
- **個人を特定できる情報 (Personally identifiable information):** Scratch のユーザー名とユーザー番号を受け取るため
- **個人的な通信 (Personal communications):** 利用者が書いたコメントを Scratch に送るため

ウェブ履歴、位置情報、健康、金融は扱いません。

その下の証明 (データを売らない、用途の外に使わない、信用の審査に使わない) は、今のコードと合っています。付けるかどうかは、公開する本人が読んで決めてください。

## テスト手順 (Test instructions)

```
The site is in Japanese. A Scratch account (scratch.mit.edu) is needed only for step 4.

1. Open https://tonewarp.kobajin.com and click "ログイン" (log in) at the top right, then "Scratch のログインで続ける" (continue with Scratch login).
2. The extension opens its consent screen (in English or Japanese, following the browser language). It shows what is used, what for and where it goes. Nothing has been read at this point.
3. Click "Do not use": the site shows that it is not connected.
4. Log in to scratch.mit.edu, repeat step 1, click "Agree and use" and allow access to the two Scratch hosts. The site shows your Scratch username at the top right.
5. Open any project on the site and press "好き" (love). The extension sends it directly to api.scratch.mit.edu; the site's own server receives no account data (see the network log of the extension's service worker).
6. Click the extension's icon, then "Disconnect". Consent and site access are removed and the site logs you out.

Source code: https://github.com/12zend/tonewarp (folder "extension"). The package is not minified.
```
