// score.js (STEP2・3 共通): 「似ている度」の棒と、「合格ライン」のスライダー
// 合格ラインは faceCam.passLine に入る。STEP2 と STEP3 で同じ値を使う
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

// 前の人の結果を消す
function clearScore() {
    lastScore = 0;
    document.getElementById('score-num').textContent = '―';
    scoreBar.style.width = '0';
}

function showScore(score) {
    lastScore = score;
    document.getElementById('score-num').textContent = score;
    scoreBar.style.width = `calc(8px + (100% - 16px) * ${score / 100})`;
    scoreBar.classList.toggle('pass', score >= faceCam.passLine);
}
