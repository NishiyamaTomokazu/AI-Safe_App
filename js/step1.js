// step1.js (STEP1 顔を登録): 顔を5回とって、特徴の数字を登録する。
const SHOTS = 5;               // 何回とるか
const SHOT_INTERVAL_MS = 500;  // とる間隔
const MIN_FACE_SIZE = 90;      // これより小さい顔はとらない (640x480 の中での幅)
const TIMEOUT_MS = 15000;

const registerBtn = document.getElementById('register-btn');

window.addEventListener('camera-ready', () => {
    registerBtn.disabled = false;
    say(faceCam.registered.length ? '登録できています' : '顔をまん中に写して、「顔を登録」を押そう');
    if (faceCam.registered.length) registerBtn.textContent = '登録しなおす';
});

window.addEventListener('camera-stopped', () => { registerBtn.disabled = true; });

registerBtn.addEventListener('click', async () => {
    registerBtn.disabled = true;
    isBusy = true;
    setHud('scan');
    const list = [], start = performance.now();
    say('顔をゆっくり左右に動かそう');
    while (faceCam.on && list.length < SHOTS && performance.now() - start < TIMEOUT_MS) {
        face = faceCam.analyze(true);
        if (!face) say('顔が見つかりません');
        else if (face.box.w < MIN_FACE_SIZE) say('もう少し近づこう');
        // 1回目と大きくちがう顔は、別の人かもしれないので使わない
        else if (!list.length || faceCam.distance(list[0], face.desc) < 0.6) {
            list.push(face.desc);
            hud.progress = list.length / SHOTS;
            say(`顔をゆっくり左右に動かそう　${list.length} / ${SHOTS}`);
        }
        await wait(SHOT_INTERVAL_MS);
    }
    isBusy = false;
    if (!faceCam.on) return;          // とちゅうでカメラを止めた
    registerBtn.disabled = false;
    if (list.length < SHOTS) {
        setHud('ng');
        return say('登録できませんでした。明るい所で、もう一度やってみよう', 'ng');
    }
    setHud('ok');
    faceCam.register(list);
    registerBtn.textContent = '登録しなおす';
    say('登録できました！', 'ok');
});
