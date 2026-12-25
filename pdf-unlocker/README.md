# PDF Unlocker

HTML/CSS/JavaScriptとWebAssemblyだけで動作するPDF編集制限解除ツールです。

## GitHub Pagesへの公開

1. GitHub上で新規公開リポジトリ（例: pdf-unlocker）を作成。
2. このフォルダの中身をリポジトリのルートにすべてアップロード。vendor/を含めてください（.nojekyllは任意です）。
3. Settings → Pages → Build and deployment → Source を Deploy from a branch に設定。
4. Branch を main、フォルダを / (root) にして Save。
5. 公開URL（https://ユーザー名.github.io/pdf-unlocker/ など）が表示されます。

npmやサーバー側プログラムは不要です。相対パスで構成しているので、GitHub Pagesのプロジェクトサイトでも利用できます。

## ローカルで利用

index.htmlを直接開くのではなく、このフォルダをターミナルで開いて次のコマンドを実行してください。

    python -m http.server 8000

ブラウザで http://localhost:8000/ を開きます。

## 動作と制約

- PDFのデータはサーバーへ送信せず、専用Web Worker内で処理します。
- 標準のパスワード暗号化を対象とします。閲覧用パスワードがなければ空欄にしてください。
- 複数ファイルは順番に処理されます。パスワード欄は今回処理するファイル共通です。異なる場合は個別に処理してください。
- 変換後に暗号化状態・ページ数・PDF構造を確認します。ただし、描画やすべての機能が完全に一致する保証はありません。
- 電子署名や認証署名は変換により無効化される場合があります。暗号化を伴わない制限（認証署名など）は解除対象外です。
- ブラウザのメモリ容量によって、大きなPDFは処理できない場合があります。
- 編集権限を持つ文書に利用してください。
- 元ファイルは変更されません。出力は _unlocked.pdf という名前になります。

## 使用ライブラリ

@arshad-shah/qpdf-wasm 0.1.0 (qpdf 12.2.0) を同梱しています。
https://github.com/arshad-shah/qpdf-wasm
https://github.com/qpdf/qpdf

ライブラリのライセンスと第三者ライセンスは vendor/LICENSE と vendor/THIRD_PARTY_LICENSES を確認してください。

## 動作確認

開発時に Chromium のヘッドレスブラウザで、サブディレクトリ配信・複数ファイル選択・編集制限のみのPDF・暗号化なしPDF・閲覧パスワード付きPDF・誤ったパスワードの拒否・再試行・ダウンロードを確認しました。生成PDFの暗号化なし、ページ数、テキスト抽出結果も検証しています。アプリによる外部ドメインへのリクエストは観測されませんでした。GitHub Pages上での公開確認や、すべてのPDF形式・ブラウザでの検証は未実施です。
