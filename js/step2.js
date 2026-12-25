// step2.js (STEP2 金庫を開ける): 登録した顔と比率をくらべて、合格なら金庫を開ける。
const authBtn = document.getElementById('auth-btn');

// はかった場所ごとに、登録した顔とのずれを見せる
const tableBody = document.getElementById('measure-rows');
function showTable(values) {
    tableBody.innerHTML = Face.MEASURES.map((m, k) => {
        const base = faceCam.registered ? faceCam.registered[k] : null, now = values ? values[k] : null;
        const gap = base !== null && now !== null ? Math.abs(now - base) / m.range : 0;   // 1 = 同じ人でもよくあるずれ
        const num = (v) => v === null ? '―' : v.toFixed(1);
        return `<tr><th>${m.name}</th><td>${num(base)}</td><td>${num(now)}</td><td><div class="gap"><i class="${gap > 1 ? 'big' : ''}" style="width:${Math.min(100, gap * 33)}%"></i></div></td></tr>`;
    }).join('');
}
showTable(null);

function ready() {
    const can = faceCam.on && !!faceCam.registered;
    authBtn.disabled = !can;
    if (!faceCam.registered) say('先に STEP1 で顔を登録しよう');
    else if (can) say('「顔認証スタート」を押して、カメラを見よう');
}
window.addEventListener('camera-ready', ready);
window.addEventListener('camera-stopped', () => { authBtn.disabled = true; });
ready();

authBtn.addEventListener('click', async () => {
    authBtn.disabled = true;
    setSafe('closed');
    clearScore();
    showTable(null);
    say('顔を調べています…');
    const result = await authenticate((score, values) => { showScore(score); showTable(values); });
    if (result === 'stopped') return;
    setSafe({ ok: 'open', ng: 'denied', none: 'closed' }[result]);
    say({ ok: '本人と判定。金庫が開きました！', ng: 'ちがう人と判定。金庫は開きません', none: '正面の顔を認識できませんでした' }[result], result);
    authBtn.disabled = false;
});
