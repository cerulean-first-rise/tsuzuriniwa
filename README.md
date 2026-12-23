# novel-game-engine
ノベルゲーム作成エンジン

## フェーズ0

接続・保存確認用ページのみ。作品や画像は扱いません。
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
lintはBiome、単体テストはVitest、E2EはPlaywright（4173番を使用）。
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
