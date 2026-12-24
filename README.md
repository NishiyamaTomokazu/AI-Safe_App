# 顔認証金庫 (AI-Safe_App)

中学生向けの教材 (Webアプリ)。顔を登録し、顔認証で金庫を開け、AIクロックのLEDを光らせる。
フォルダ・通信・ブロックは AI-1_App に合わせてある。GitHub Pages で公開する。

## 構成

```
index.html              タブ + iframe の親画面。通信(comm)とカメラ(faceCam)を持つ
css/style.css
js/
  comm/                 通信。AI-1_App と同じファイル
  face/
    camera.js           カメラと、登録した顔のデータ
    face.js             顔を見つける → 点の位置を調べる → 比率をはかる → くらべる
    mesh_data.js        顔の網目の形 (編集しない)
    model.bin           学習済みモデルと計算エンジン (約0.8MB、編集しない)
  config.js             設定 (カメラ画像の幅と高さ)
  face_view.js          カメラの表示と顔認証 (全STEP共通)
  safe.js               金庫の表示 (扉が開く動き)
  score.js              似ている度の棒と、合格ラインのスライダー (STEP2・3 共通)
  blockly_config.js     ブロックの定義と初期配置
  sw.js                 インターネットなしで使うための保存 (本体)
  stepN.js              各STEPのスクリプト (pages/stepN.html と1対1)
img/                    金庫の画像 (closed 閉 / denied 失敗 / open00〜28 開く動き)
pages/
  step1.html  顔を登録
  step2.html  金庫を開ける
  step3.html  教材と連動
vendor/blockly.min.js   AI-1_App と同じファイル
sw.js                   js/sw.js を読み込むだけの1行 (index.html と同じ場所に必要)
```

## STEP3 の動き

プログラムの形は決まっていて、生徒が変えられるのは LED の色と秒数だけ。
「もし 本人の顔 なら」は画面側で判定し、選ばれた側の LED の命令だけを AI-1_App と同じ形
`[230, 2, 130, R, G, B, 秒×4, 8, 231, 250]` で転送してから、`comm.sendRun()` で実行する。
教材が転送直後の実行コマンドを受け取れないときは、`js/step3.js` の `TRANSFER_WAIT_MS` を長くする。

## 調整する値

| 値 | 場所 |
|---|---|
| カメラ画像の幅と高さ (320×240) | `js/config.js` の `CAMERA_WIDTH` と `CAMERA_HEIGHT` |
| 合格ラインの初期値 (65) | `js/face/camera.js` の `passLine` |
| はかる場所と、ずれの目安 | `js/face/face.js` の `MEASURES` |
| 認証ではかる回数 (12) | `js/face_view.js` の `SCAN_COUNT` |
| 登録ではかる回数 (25) | `js/step1.js` の `REGISTER_COUNT` |

## ローカルで動かす

AI-1_App と同じく、`index.html` を直接開かず HTTP サーバー経由で開く。カメラは https か localhost でのみ動く。

## 顔の見分け方

顔の幅を100として、9か所の長さ (顔の長さ・目と目の間・鼻の幅など) をはかり、登録した顔とのずれの平均から「似ている度」を出す。
はかる場所と計算は `js/face/face.js` の `MEASURES` と `similarity` にある。「だれの顔か」を学習したモデルは使っていない。

40人×10枚の写真 (AT&T Laboratories Cambridge の The Database of Faces) などで確かめた。まちがえることがあるので、実際のかぎには使わない。
`range` (同じ人でもずれる大きさの目安) は、この写真で調べた値をまるめたもの。写真はアプリに入れていない。

## 登録した顔のデータ

残すのは9個の数字だけで、顔の画像は残さず、外にも送らない。数字は `js/face/camera.js` の変数 `registered` に入れておくだけで、ブラウザには保存しない。
タブを閉じる・再読み込みする・ブラウザを終了すると消える。STEP の切り替えでは消えない。STEP3 の「データを削除する」でも消せる。

## 使用モデル

顔を見つける部品と、468か所の点の位置を調べる部品に、Google の MediaPipe (0.10.21) を使っている。ライセンスは Apache License 2.0。
重みを8ビットに圧縮し、計算エンジンと1つのファイル (`js/face/model.bin`) にまとめた。全文は `js/face/LICENSE-mediapipe.txt`。
