// safe.js (STEP2・3): 金庫の表示。img/ の画像を順に切り替えて、扉が開く動きを見せる。
//   setSafe('closed') 閉まっている / setSafe('open') 開く / setSafe('denied') 赤く光って開かない
const OPEN_FRAMES = 29;        // open00.webp 〜 open28.webp
const FRAME_MS = 55;           // 1枚を見せる時間
const safeCanvas = document.getElementById('safe');
const safeImg = (name) => { const i = new Image(); i.src = `../img/${name}.webp`; return i; };
const safeImages = {
    closed: safeImg('closed'),
    denied: safeImg('denied'),
    open: Array.from({ length: OPEN_FRAMES }, (_, i) => safeImg(`open${String(i).padStart(2, '0')}`)),
};
let safeTurn = 0;              // 新しい動きが始まったら、前の動きを止めるための番号

async function showSafe(img) {
    try { await img.decode(); } catch (e) { return; }
    safeCanvas.getContext('2d').drawImage(img, 0, 0);
}
async function setSafe(state) {
    const turn = ++safeTurn;
    safeCanvas.classList.toggle('shake', state === 'denied');
    safeCanvas.setAttribute('aria-label', state === 'open' ? '開いた金庫' : '閉まっている金庫');
    if (state !== 'open') return showSafe(safeImages[state]);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return showSafe(safeImages.open[OPEN_FRAMES - 1]);
    const start = performance.now();
    for (;;) {
        const i = Math.min(OPEN_FRAMES - 1, Math.floor((performance.now() - start) / FRAME_MS));
        await showSafe(safeImages.open[i]);
        if (turn !== safeTurn || i === OPEN_FRAMES - 1) return;
        await new Promise(requestAnimationFrame);
    }
}
setSafe('closed');
