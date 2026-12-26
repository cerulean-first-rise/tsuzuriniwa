# 綴り庭の本文フォント

## 同梱内容

Fontsource が配布する下記パッケージの files/ から、japanese と latin の 400 normal WOFF2 をそのまま public/fonts/ に収録した。既存の npm ci と Vite のビルドで dist/fonts/ にコピーされる。フォント取得用の外部サービスや追加のビルド依存は使わない。

| 設定 | 配布元 | 日本語 bytes | 欧文 bytes | 合計 bytes |
|---|---|---:|---:|---:|
| 明朝体 | [Noto Serif JP 6.0.0](https://www.npmjs.com/package/@fontsource/noto-serif-jp/v/6.0.0) | 1,290,748 | 18,720 | 1,309,468 |
| ゴシック体 | [Noto Sans JP 6.0.0](https://www.npmjs.com/package/@fontsource/noto-sans-jp/v/6.0.0) | 966,728 | 12,956 | 979,684 |

2書体で2,289,152 bytes（約2.18 MiB、ライセンス類を除く）。日本語ファイルは各6,670符号位置、欧文は各218。日本語の全漢字や絵文字を網羅していない。例えば「髙」「﨑」「𠮷」や絵文字は端末の代替字形に依存し、端末に字形がない場合は欠字となり得る。原文の文字は置換しない。

初期書体はHTMLから先読みする。作品を開いた後と書体変更の保存後に、本文とは無関係な固定文字「庭A」で [FontFaceSet.load](https://developer.mozilla.org/en-US/docs/Web/API/FontFaceSet/load) を呼ぶ。文字サイズ変更だけでは再取得しない。APIには待機期限の指定がないため、表示側で5秒を上限とし、日本語・欧文が両方揃ったときだけ同梱書体に切り替える。待機中・失敗時は serif または sans-serif を使う。期限後や書体・作品の切替後に届く結果は無視する。CSSでは端末にインストールされた同名書体を優先せず、同じオリジンのファイルを指定する。読込失敗時は警告し、作品の閲覧と保存は維持する。

## ライセンスと作品出力

- 両書体とも SIL Open Font License 1.1。フォント単体の販売は禁止。ソフトや作品に同梱・埋め込み・再配布でき、作品の文章にOFLは適用されない。フォントのライセンスと著作権表示を維持する。改変・再サブセット化をする場合は予約名の条件を再確認する。
- [著作権表示](../public/fonts/NOTICE.txt)、[明朝体のライセンス](../public/fonts/noto-serif-jp-LICENSE.txt)、[ゴシック体のライセンス](../public/fonts/noto-sans-jp-LICENSE.txt) を配布物に含める。明朝の配布元LICENSEの表記とフォント内部の表示は異なるため両方を残した。
- 単一HTMLの場合、選択した書体の日本語・欧文だけを data URL として埋め込み、著作権表示と許諾文をHTML内の非表示のpre要素に収録する。Base64化後は明朝で約1.67 MiB、ゴシックで約1.25 MiBの増加を見込む。Web用ZIPではfonts/ にWOFF2、NOTICE.txtと選択書体の許諾文を同梱する。生成時に配信元から取得できなければ出力を中止する。閲覧時は同梱分だけを使用する。
- 保存用のバックアップは書体識別子と文字サイズのみを収録する。将来フォントを更新すると行頭が変わる可能性があるため、更新時にはAT-UI04・AT-TYPE01で既存原稿相当の合成文を再比較する。

## 再取得する場合

アプリの通常ビルドには不要。別の作業ディレクトリで各パッケージを個別に npm pack し、展開した package/files/ から該当4ファイル、package/LICENSE から各許諾文を取得する。パッケージのバージョンはどちらも6.0.0。下記は同梱ファイルのSHA-256。

```text
11e866f6205adaaf2cd99fc63ceaa5e66363a78f8ec96b8751a75e2b110a1d31  public/fonts/noto-sans-jp-japanese-400-normal.woff2
4dd61eaa68a1294cb53b64c9fd4d4a92e2404cf970e83dfeeba3b9718ad15eac  public/fonts/noto-sans-jp-latin-400-normal.woff2
c30cfbc440301afc451a211ef8a5ae804caa8f649e1476b9bd50244fa3709dc6  public/fonts/noto-serif-jp-japanese-400-normal.woff2
f7d5d1a9f4ec96199bd7e28f4382f8acd20468f85369f2a964458ddcf0da11ec  public/fonts/noto-serif-jp-latin-400-normal.woff2
```
