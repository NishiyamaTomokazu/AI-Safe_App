// step1.js (STEP1 顔を登録): 正面の顔を何回もはかって、比率の平均を登録する。
const REGISTER_COUNT = 25;       // 何回はかるか
const REGISTER_MS = 3000;        // 最低これだけの時間はかける

const registerBtn = document.getElementById('register-btn');

window.addEventListener('camera-ready', () => {
    registerBtn.disabled = false;
    say(faceCam.registered ? '登録できています' : '正面を向いて、「顔を登録」を押そう');
    if (faceCam.registered) registerBtn.textContent = '登録しなおす';
});
window.addEventListener('camera-stopped', () => { registerBtn.disabled = true; });

registerBtn.addEventListener('click', async () => {
    registerBtn.disabled = true;
    const values = await measureFace(REGISTER_COUNT, REGISTER_MS);
    if (values === 'stopped') return;
    registerBtn.disabled = false;
    if (values === 'none') {
        setHud('ng');
        return say('登録できませんでした。明るい所で、もう一度やってみよう', 'ng');
    }
    faceCam.register(values);
    setHud('ok');
    registerBtn.textContent = '登録しなおす';
    say('登録できました！', 'ok');
});
