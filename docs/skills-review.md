# PlayWeb で参照する3D制作スキルの点検

2026-12-22 に v264 と v265 作業ツリーを確認。対象は .agents/skills/ 以下の geometry、lighting、materials、textures、shaders の5件。いずれも [CloudAI-X/threejs-skills の固定版](https://github.com/CloudAI-X/threejs-skills/tree/0e181866f095b5f06d005133876e926515390d95) を出典とするプロジェクト用の文書で、Three.js 公式の配布物ではない。

- 各ディレクトリには SKILL.md と MIT の LICENSE.txt だけがある。10ファイルは通常の非実行ファイルで、シンボリックリンクはない。導入時の e833ebd と両作業ツリーの内容が一致した。
- 固定したコミットの GitHub 上の本文と手元の英語部分を再照合した。照明は WebGPU 等を含む最初の箇条書きを省略し、次の2項目を抜粋。他の4件も採用した節の抜粋が一致した。日本語の説明、r185に合わせた運用と参照リンクはこのプロジェクトで追記した。MIT文面の Git blob は a8252c8e6798c6867144edbfb5bbd8df80743d00 で一致した。
- 5件の説明・コード例・リンクを全文確認。認証情報の収集、シェルの実行、追加インストール、外部送信、指示の乗っ取りを求める記述を認めなかった。Unicode 制御・書式文字の検査で改行等以外の隠し文字なし。本体やオフライン資産一覧からの読み込みもない。
- HDRLoader.js は [Three.js r185](https://github.com/mrdoob/three.js/blob/r185/examples/jsm/loaders/HDRLoader.js) の公式配布ファイルと Git blob 087b4c5caa835a251672afc31d2038bf9d84d964 が一致した。広場で使う写真素材は Poly Haven の配布メタデータとサイズと照合値を確認した。
- 上記は対象ファイルの静的点検。配布元の他のファイル、後日の更新、端末全体の安全性は対象外。次に更新するときも、出典のコミットを固定し、追加ファイルと内容の差分を確認する。

## 参照した元ファイルの Git blob

| 文書 | Git blob |
|---|---|
| threejs-geometry | 7c1f17b11aa345f94face1ec7033c45b560dc8b2 |
| threejs-lighting | 49370e6e1c9a73096e3089c78246b826fb572cdf |
| threejs-materials | 550a83cd4febc2ee458962deb0da4d67da3b9d13 |
| threejs-shaders | 6659866c82ce64cf8b3d8d739aef4b1e25556d1c |
| threejs-textures | dd12ee9f94300c6674bae586288e5d7c030b8ef0 |
