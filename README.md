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
    face.js             顔認識 (顔を見つける → 位置を調べる → 128個の数字にする → 比べる)
    model.js            学習済みモデルと計算エンジン (編集しない)
  face_view.js          カメラの表示と顔認証 (全STEP共通)
  safe.js               金庫の表示 (扉が開く動き)
  blockly_config.js     ブロックの定義と初期配置
  stepN.js              各STEPのスクリプト (pages/stepN.html と1対1)
img/                    金庫の画像 (closed 閉 / denied 失敗 / open00〜28 開く動き)
pages/
  step1.html  顔を登録
  step2.html  金庫を開ける
  step3.html  LEDと連動
vendor/blockly.min.js   AI-1_App と同じファイル
sw.js                   インターネットなしで使うための保存
```

## STEP3 の動き

「もし〜なら」は画面側で判定し、選ばれた側のブロックだけを AI-1_App と同じ形
`[230, 2, …, 231, 250]` で転送してから、`comm.sendRun()` で実行する。
AIクロックが転送直後の実行コマンドを受け取れないときは、`js/step3.js` の `TRANSFER_WAIT_MS` を長くする。

## 調整する値

| 値 | 場所 |
|---|---|
| 合格ラインの初期値 (55) | `js/face/camera.js` の `passLine` |
| 金庫が開くまでの連続合格回数 (3) | `js/face_view.js` の `MATCH_COUNT` |
| 登録でとる回数 (5) | `js/step1.js` の `SHOTS` |

## ローカルで動かす

AI-1_App と同じく、`index.html` を直接開かず HTTP サーバー経由で開く。カメラは https か localhost でのみ動く。

## 使用モデル

face-api.js / @vladmandic/face-api (MIT License) のモデルを圧縮したもの。`js/face/LICENSE-models.txt` を参照。
