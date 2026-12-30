# エディタの組み立て

`public/vendor/editor/` は、[TurboTurboWarp/scratch-gui](https://github.com/TurboTurboWarp/scratch-gui) (GPL-3.0) に、ここにある変更を重ねて組み立てたものです。

```sh
git clone https://github.com/TurboTurboWarp/scratch-gui
cd scratch-gui
git checkout 6a18c191e518a0d4e042ffd635a9c7ad58bbe74c
npm ci
cd ../tonewarp
node tools/build-editor.mjs ../scratch-gui
```

できたものを手で直さないでください。次に組み立てたときに消えます。

| 場所 | 役目 |
| --- | --- |
| `webpack.config.js` | 元の設定から、要る分だけを組み立てる |
| `overlay/playground/tonewarp.jsx` | 入口。外側のページ (`public/js/editor.js`) に、作品を開く・今の中身を渡すなどの口を渡す |
| `overlay/playground/tonewarp.css`、`overlay/lib/themes/` | 配色を tonewarp の白と黒に合わせ、明暗の切り替えについていく。色の値は `lib/themes/tone.js` |
| `overlay/lib/detect-locale.js` | 言語を tonewarp に合わせる |
| `overlay/containers/extension-library.jsx` | 公式の Scratch にもある拡張機能だけを出す |
| `overlay/compiler/compile.js` | 文字列からプログラムを作る方式を止める。CSP で `unsafe-eval` を許さないため |

元の版を上げるときは、`overlay/` のファイルが元の役目と合っているかを見比べてください。
