# 数独日和

ブラウザで遊べる数独です。盤面のマスを選び、画面の数字ボタンかキーボードの 1–9 で入力します。矢印キーで移動し、Backspace・Delete・0 で消せます。

## 問題を共有する

「リンクをコピー」で現在の問題の URL を共有できます。たとえば `?seed=sunday` で開くと、いつでも同じ盤面が生成されます。URL に `seed` がない場合は、自動で生成されます。リンクを開くと初期盤面から始まります。

## GitHub Pages

ファイルを `main` にプッシュし、GitHub の **Settings → Pages** で **Deploy from a branch** を選び、`main` の `/(root)` を指定します。

ローカルで確認するには、リポジトリのルートから `python3 -m http.server 3000` を実行します。
