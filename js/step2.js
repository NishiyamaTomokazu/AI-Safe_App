// step2.js (STEP2 金庫を開ける): 登録した顔と比べて、合格なら金庫を開ける。
const authBtn = document.getElementById('auth-btn');
const lineEl = document.getElementById('pass-line');
const scoreBar = document.getElementById('score-bar');

let lastScore = 0;

function showLine() {
    lineEl.value = faceCam.passLine;
    document.getElementById('line-num').textContent = faceCam.passLine;
    scoreBar.classList.toggle('pass', lastScore >= faceCam.passLine);
}
lineEl.addEventListener('input', () => { faceCam.passLine = Number(lineEl.value); showLine(); });
showLine();

function showScore(score) {
    lastScore = score;
    document.getElementById('score-num').textContent = score;
    scoreBar.style.width = `calc(8px + (100% - 16px) * ${score / 100})`;
    scoreBar.classList.toggle('pass', score >= faceCam.passLine);
}

function ready() {
    const can = faceCam.on && faceCam.registered.length > 0;
    authBtn.disabled = !can;
    if (!faceCam.registered.length) say('先に STEP1 で顔を登録しよう');
    else if (can) say('「顔認証スタート」を押して、カメラを見よう');
}
window.addEventListener('camera-ready', ready);
window.addEventListener('camera-stopped', () => { authBtn.disabled = true; });
ready();

authBtn.addEventListener('click', async () => {
    authBtn.disabled = true;
    setSafe('closed');
    say('顔を調べています…');
    const result = await authenticate(showScore);
    if (!faceCam.on) return;
    setSafe({ ok: 'open', ng: 'denied', none: 'closed' }[result]);
    say({ ok: '本人です。金庫が開きました！', ng: 'ちがう人です。金庫は開きません', none: '顔が見つかりませんでした' }[result], result);
    authBtn.disabled = false;
});
