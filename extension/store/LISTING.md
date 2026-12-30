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
このブラウザーの Scratch のログインを、非公式サイト tonewarp (tonewarp.kobajin.com) で使えるようにする拡張機能です。

tonewarp は、Scratch に共有された作品を探して遊べるサイトです。この拡張機能を入れると、パスワードを入力せずに、tonewarp からあなたの Scratch アカウントで次のことができます。

・コメントを送る
・好き、お気に入りを付ける
・作者をフォローする
・フォロー中の人の新作を見る

■ 渡す情報
Scratch のログイン情報 (scratchsessionsid という Cookie の値) を、tonewarp.kobajin.com のサーバーに HTTPS で送ります。パスワードではありませんが、持っている人があなたとして Scratch を使える、大切な情報です。

・拡張機能の画面で内容を読み、同意するまで、何も読み取らず、何も送りません
・サーバーが暗号化し、あなたのブラウザーの Cookie に入れます。14日で期限が切れます。サーバーには保存しません
・上に書いた機能のほかには使いません。広告には使わず、売りません

■ やめるとき
拡張機能のアイコンを押して「接続をやめる」を選びます。同意とアクセスの許可が消え、tonewarp からログアウトします。

■ 使い方
1. Scratch にログインしておきます
2. tonewarp.kobajin.com で「ログイン」→「Scratch のログインで続ける」を押します
3. 開いた画面を読んで、渡すかどうかを決めます

tonewarp とこの拡張機能は、Scratch 財団とも Scratch チームとも関係のない、非公式のものです。ソースコードは GitHub で公開しています (GPL-3.0)。
```

## 詳しい説明 (English)

```
Lets the unofficial site tonewarp (tonewarp.kobajin.com) use the Scratch login in this browser.

tonewarp is a site for finding and playing projects shared on Scratch. With this extension you can do the following from tonewarp with your own Scratch account, without typing your password:

- Send comments
- Love and favorite projects
- Follow creators
- See new projects from people you follow

WHAT IS SHARED
Your Scratch login (the value of the cookie named scratchsessionsid) is sent over HTTPS to the server of tonewarp.kobajin.com. It is not your password, but it is sensitive: anyone who holds it can use Scratch as you.

- Nothing is read or sent until you have read the extension's screen and agreed
- The server encrypts it and puts it in a cookie in your browser that expires after 14 days. It is not stored on the server
- It is used only for the features above. It is not used for ads and is not sold

TO STOP
Click the extension's icon and choose "Disconnect". This withdraws your consent and the site access, and logs you out of tonewarp.

The tonewarp site is in Japanese. tonewarp and this extension are unofficial and are not affiliated with the Scratch Foundation or the Scratch Team. The source code is on GitHub (GPL-3.0).
```

## プライバシー欄

**単一用途 (Single purpose)**

```
With the user's consent, pass the Scratch login of this browser to one website, tonewarp.kobajin.com, so the user can log in there and act on Scratch with their own account.
```

**権限が必要な理由**

`cookies`

```
Reads one cookie, scratchsessionsid on scratch.mit.edu, which is the user's Scratch login. Passing this login to tonewarp is the single purpose of the extension. It is read only after the user agrees on the extension's own screen. No other cookie is read, and no cookie is written.
```

`storage`

```
Stores that the user has agreed (and to which site), and, after the user disconnects, a mark that the site still has to be logged out. The login itself is never stored by the extension.
```

ホストへのアクセス (`https://scratch.mit.edu/*` と `https://tonewarp.kobajin.com/*`)

```
scratch.mit.edu (optional, requested when the user agrees): required by the cookies API to read the login cookie of that site. No script runs on Scratch pages.
tonewarp.kobajin.com (content script): receives the user's click on the site's log-in button and sends the login to that site's server. The extension runs on no other site.
```

**リモートコード:** いいえ、使っていません

**収集するデータ:** 次の2つにチェックを付けます。項目の名前は画面の表示に従ってください。

- **認証情報 (Authentication information):** Scratch のログインの Cookie を送るため
- **個人を特定できる情報 (Personally identifiable information):** Scratch のユーザー名、ユーザー番号、アイコンの場所がサイトから返り、拡張機能がページに渡すため

ウェブ履歴、位置情報、健康、金融は扱いません。コメントの本文は拡張機能を通りません (サイトから送られます)。

その下の証明 (データを売らない、用途の外に使わない、信用の審査に使わない) は、今のコードと合っています。付けるかどうかは、公開する本人が読んで決めてください。

## テスト手順 (Test instructions)

```
The site is in Japanese. A Scratch account (scratch.mit.edu) is needed only for step 4.

1. Open https://tonewarp.kobajin.com and click "ログイン" (log in) at the top right, then "Scratch のログインで続ける" (continue with Scratch login).
2. The extension opens its consent screen (in English or Japanese, following the browser language). It shows what is shared, where it goes and why. No cookie has been read at this point.
3. Click "Do not share": the site shows that nothing was shared.
4. Log in to scratch.mit.edu, repeat step 1, click "Agree and share" and allow access to scratch.mit.edu. The site shows your Scratch username at the top right.
5. Click the extension's icon, then "Disconnect". Consent and site access are removed and the site logs you out.

Source code: https://github.com/12zend/tonewarp (folder "extension"). The package is not minified.
```
