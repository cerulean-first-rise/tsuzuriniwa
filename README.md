# novel-game-engine
ノベルゲーム作成エンジン

## 綴り庭（仮称） | iPhone向けMVP検証版

本人用プレビューのルートで作品棚が開きます。URLはチャットに掲載します。
フェーズ0の確認ページは /probe.html に残し、別のDBを使用します。

1. Safariの通常タブで作品を作成すると、「無題の章」の編集画面が開きます。章一覧へ戻ると追加・改名ができます。章カードの主要部分をタップすると編集画面が開きます。
2. 空の章では表示済みの原稿欄に貼り付けて「ブロック化」を押します。空白だけの行は除き、行頭の空白を除いた最初の文字が「なら会話、ほかは地の文に自動分割します。ブロックが1件でもある章では「＋ 原稿を貼り付け」で追記すると未設定の1件になります。本文をタップすると手動で「改行分割」「位置分割」ができます。
3. 章一覧の「人物・顔グラ管理」で人物を登録します。画像を選び、列数・行数を指定して登録し、マスと人物を選んで表情名を登録します。通常の写真なら1×1を使えます。
4. 会話をタップし「顔グラ未設定」から人物・表情を選び、完了します。表示名は個別編集できます。同じ作品内なら章を移動しても顔グラを連続貼り付けできます。
5. 「装飾」で最初と最後の文字をタップします。1文字なら同じ文字を2回。既存の装飾はタップで編集します。
6. 読者画面からスクロール表示に切り替え、任意の本文をタップしてページに戻ります。編集画面で「保存済み」を確認して再読み込みし、作品棚の「続きから編集」で復帰します。

### 表情配置プリセット

1. 「人物・顔グラ管理」で人物と元画像を選び、画像上のマスをタップして表情名とカテゴリを入力します。次のマスに移るときに登録操作は不要です。空欄は未使用です。
2. 画像下の件数を確認し、プリセット名を入力して「プリセットを保存」を押します。すでに個別登録した表情も対象です。同じマスに複数ある場合は最後に登録した名前とカテゴリを使います。
3. 別の人物や画像を選び、保存した配置を選んで「プリセットを読み込む」を押します。入力を置き換える確認が出たら、必要に応じてキャンセルできます。画像上のマスを選んで名前やカテゴリを修正できます。
4. 「表情を登録」で選択中の1マスを、「8件を一括登録」など件数付きのボタンで入力中のマスをまとめて登録します。配置の保存・読み込みだけでは表情は登録されません。入力中の内容は管理画面を離れると消えます。

列・行が違う画像には読み込めません。同じ人物の表情名が1件でも重なる場合は一括登録を中止します。4列×2行の2枚目に別名の8件を登録すれば計16件になります。プリセットを修正するには、同じ列数・行数の画像に読み込み、画像上のマスを選んで直し、対象名付きの更新ボタンで確定します。元の配置を残すには名前を変えて「別名で保存」を押します。登録済みの表情には影響しません。

### 保存と制約

- 検証用データを使ってください。バックアップ・復元は未実装です。大切な原稿・元画像の控えをアプリ外に保管してください。
- 作品は同じ端末・ブラウザ・プロファイル・オリジンの IndexedDB に保存します。外部送信、同期、作品公開、完全オフライン起動はありません。URLのホスト変更、プライベートブラウズ、サイトデータ削除・端末容量不足に注意してください。
- 本文と表示名は約500msの入力停止後に保存し、アプリ内の移動・構造編集では保存成功を待ちます。原稿取り込み、章名、人物・表情のフォームはボタンで確定します。未確定のまま閉じたり強制終了すると入力は失われます。
- 同時編集は避けてください。別タブで更新されると古い画面からの保存を拒否します。入力を別途控えてから読み直してください。容量エラーではデータを消さずに空き容量を確保して再試行します。
- 「元に戻す」「やり直す」の対象はブロック編集の直近50操作です。作品棚に戻ると履歴と顔グラのコピーが消えます。プリセットを含む画像・人物管理と作品設定は履歴対象外です。
- 最近のSafariなど Intl.Segmenter、IndexedDB、画像デコードに対応する環境を使用してください。大容量画像や長編での限界は実機確認が必要です。

## 構築とテスト

[開発状況・検証結果](docs/DEVELOPMENT_STATUS.md)を参照してください。

Node.js 24.22.3、npm 11.19.1、Linux、クラウド配信用に Python 3.12 を使用。
React、TypeScript strict、Vite、CSS、Dexie（IndexedDB）を採用しています。

```sh
npm ci
npx playwright install chromium webkit
npm run lint
npm test
npm run build
npm run e2e
```

OS依存ライブラリが不足する場合は、対応Linuxで管理権限を確認し
`npx playwright install-deps chromium webkit` を実行します。
lintはBiome、単体テストはVitest、E2EはPlaywright（4174番を使用）。
buildには型チェックを含みます。単独実行は `npm run typecheck`。
開発時は `npm run dev`。同一の信頼できるLANから確認する場合のみ
`npm run dev -- --host 0.0.0.0 --port 5173 --strictPort` を使用し、
ファイアウォールでLAN内からの接続が許可された状態で
iPhoneから `http://<開発機のLAN内IP>:5173/` を開きます。
終了時は Ctrl+C で停止します。LANのHTTPでは一部の安全な接続専用APIが使えません。
クラウドでは下記の認証付きHTTPSを使います。

### Codex Cloud での起動

HTTP 3000 が本人用に設定済みで空いていることを確認し、ビルド後にリポジトリ直下で実行します。

```sh
/usr/bin/python3 -IS /run/codex/preview.py start 3000 python3 -m http.server 3000 --bind 0.0.0.0 --directory dist
```

環境の復帰時にも再起動する設定です。ランチャーがない場合は
`python3 -m http.server 3000 --bind 0.0.0.0 --directory dist` を手動起動します。
環境情報の HTTP 3000 のURLを使います。ソース変更後は再ビルドしてください。
停止するときは `/usr/bin/python3 -IS /run/codex/preview.py forget 3000` で
再起動登録を解除し、起動した配信プロセスを確認して停止します。

### Debian 13 amd64 で sudo がない場合

今回のCloudでWebKitに不足したライブラリは以下の手順で作業領域に展開できます。
新しい空ディレクトリを使い、システムへのインストールは行いません。
E2Eはビルド後に実行します。

```sh
libs=$(mktemp -d /workspace/webkit.XXXXXX)
(
  set -e
  cd "$libs"
  mkdir -p lists/partial
  apt-get -o Dir::State::Lists="$PWD/lists" update
  apt-get -o Dir::State::Lists="$PWD/lists" download libgtk-4-1 libgraphene-1.0-0 libharfbuzz-icu0 libmanette-0.2-0 libhyphen0 libgles2 libcairo-script-interpreter2 libhidapi-hidraw0
  for file in *.deb; do dpkg-deb -x "$file" local; done
)
export PLAYWRIGHT_BROWSERS_PATH="$libs/browsers"
mkdir -p "$PLAYWRIGHT_BROWSERS_PATH"
cp -r ~/.cache/ms-playwright/webkit-2413 "$PLAYWRIGHT_BROWSERS_PATH/"
ln -s ~/.cache/ms-playwright/chromium_headless_shell-1260 "$PLAYWRIGHT_BROWSERS_PATH/"
ln -s "$libs"/local/usr/lib/x86_64-linux-gnu/lib*.so.* "$PLAYWRIGHT_BROWSERS_PATH/webkit-2413/minibrowser-wpe/lib/"
PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1 npm run e2e
```

WebKit起動時にライブラリ検索パスが上書きされるため、専用コピーにリンクを追加しています。
この場合のみシステム全体の事前依存チェックを省略し、実ブラウザのテストで確認します。
ブラウザの番号は現在のロックファイルに対応します。
