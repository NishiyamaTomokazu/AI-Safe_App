// face_view.js (全STEP共通): カメラの表示と、顔認証の流れ
const faceCam = window.parent.faceCam;
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const Face = window.parent.Face;
const SCAN_COUNT = 12;       // 認証のとき、何回はかって平均するか
const MIN_SCAN_MS = 1500;    // 読み取りの動きを見せるため、最低これだけは調べ続ける
const NO_FACE_MS = 15000;    // 正面の顔が見つからないとき、あきらめるまでの時間
const MIN_FACE_RATIO = 0.25; // 顔の幅が、カメラ画像の幅と高さの短い方のこの割合より小さいときは、はからない
const MAX_SIDEWAYS = 14;     // これより横を向いているときは、はからない (度)

let face = null;             // 最後に見つけた顔
let isBusy = false;          // 登録・認証の間は、表示用の顔さがしを休む

const camCanvas = document.getElementById('cam');
// カメラの表示の大きさ。js/config.js の値を使う。線がきれいに見えるように、中は2倍の細かさで描く
camCanvas.width = CAMERA_WIDTH * 2;
camCanvas.height = CAMERA_HEIGHT * 2;
document.documentElement.style.setProperty('--cam-width', `${CAMERA_WIDTH}px`);
document.documentElement.style.setProperty('--cam-ratio', `${CAMERA_WIDTH} / ${CAMERA_HEIGHT}`);
// 描くときの座標。画像の大きさを変えても線や輪のつり合いが同じになるように、短い方を480とする
const UNIT = Math.min(CAMERA_WIDTH, CAMERA_HEIGHT) / 480;
const VIEW_W = CAMERA_WIDTH / UNIT, VIEW_H = CAMERA_HEIGHT / UNIT;
const THICK = Math.max(1, 0.7 / UNIT);      // 小さく表示するときは、線を少し太くする
const camStart = document.getElementById('cam-start');
const messageEl = document.getElementById('message');
// tone: '' ふつう / 'ok' 緑 / 'ng' 赤
const say = (text, tone = '') => { messageEl.textContent = text; messageEl.className = 'message ' + tone; };

// ===== 顔の上に重ねる表示 =====
// mode: 'idle' 待っている / 'scan' 調べている / 'ok' 成功 / 'ng' 失敗、progress: 進みぐあい (0〜1)
const hud = { mode: 'idle', progress: 0, until: 0 };
function setHud(mode, progress = 0) {
    hud.mode = mode;
    hud.progress = progress;
    hud.until = mode === 'ok' || mode === 'ng' ? performance.now() + 4000 : Infinity;   // 結果の色は4秒で戻す
}
const HUD_COLOR = { idle: '64,96,245', scan: '64,96,245', ok: '0,184,98', ng: '235,47,66' };

const g = camCanvas.getContext('2d');
let shown = null;      // 表示中の468点。見つけた位置へなめらかに動かす
let alpha = 0;         // 網目のこさ

function strokeLines(pts, lines, color, width) {
    g.strokeStyle = color; g.lineWidth = width * THICK;
    g.beginPath();
    for (const [a, b] of lines) { g.moveTo(pts[a][0], pts[a][1]); g.lineTo(pts[b][0], pts[b][1]); }
    g.stroke();
}
function drawMesh(pts, color, strength, sweepY, height) {
    strokeLines(pts, MESH_LINES, `rgba(${color},${strength * 0.5})`, 0.6);
    strokeLines(pts, OUTLINE, `rgba(${color},${strength})`, 1.4);
    if (sweepY === null) return;
    // 上下に動く光の線に近い所を明るくする
    const near = MESH_LINES.filter(([a]) => Math.abs(pts[a][1] - sweepY) < height * 0.09);
    strokeLines(pts, near, `rgba(${color},0.9)`, 1.2);
}

// はかっている場所を、だいだい色の線で示す
function drawMeasures(pts) {
    const at = (ids) => [0, 1].map(k => ids.reduce((s, i) => s + pts[i][k], 0) / ids.length);
    g.strokeStyle = g.fillStyle = `rgba(255,140,0,${alpha})`; g.lineWidth = 2.5 * THICK;
    for (const m of Face.MEASURES) for (const [a, b] of m.lines) {
        const p = at(a), q = at(b);
        g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke();
        for (const [x, y] of [p, q]) { g.beginPath(); g.arc(x, y, 3 * THICK, 0, 7); g.fill(); }
    }
}

function drawRing(x, y, r, color, t) {
    const spin = hud.mode === 'scan' ? t / 1400 : 0;
    g.lineWidth = 2;
    for (let i = 0; i < 72; i++) {                       // 目盛り
        const a = i / 72 * Math.PI * 2 + spin, len = i % 6 ? 6 : 13;
        g.strokeStyle = `rgba(${color},${(i % 6 ? 0.35 : 0.9) * alpha})`;
        g.beginPath();
        g.moveTo(x + Math.cos(a) * (r + 10), y + Math.sin(a) * (r + 10));
        g.lineTo(x + Math.cos(a) * (r + 10 + len), y + Math.sin(a) * (r + 10 + len));
        g.stroke();
    }
    g.strokeStyle = `rgba(${color},${0.25 * alpha})`;
    g.lineWidth = 6;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
    const p = hud.mode === 'scan' ? hud.progress : 1;    // 進みぐあい
    g.strokeStyle = `rgba(${color},${alpha})`;
    g.shadowColor = `rgb(${color})`; g.shadowBlur = 16;
    g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); g.stroke();
    g.shadowBlur = 0;
}

function drawCorners(x, y, w, h, color) {
    const n = Math.min(w, h) * 0.18;
    g.strokeStyle = `rgba(${color},${alpha})`; g.lineWidth = 4 * THICK; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
        g.beginPath(); g.moveTo(cx + dx * n, cy); g.lineTo(cx, cy); g.lineTo(cx, cy + dy * n); g.stroke();
    }
    g.lineCap = 'butt';
}

function drawCamera(t) {
    requestAnimationFrame(drawCamera);
    const k = camCanvas.width / VIEW_W;
    g.setTransform(k, 0, 0, k, 0, 0);
    const f = faceCam.on && faceCam.grab();
    if (!f) {
        shown = null; alpha = 0;
        // カメラを始める前: 顔の網目の絵
        const bg = g.createRadialGradient(VIEW_W / 2, 200, 20, VIEW_W / 2, 220, 420);
        bg.addColorStop(0, '#ffffff'); bg.addColorStop(1, '#dde2ea');
        g.fillStyle = bg; g.fillRect(0, 0, VIEW_W, VIEW_H);
        const sweep = 200 + Math.sin(t / 900) * 180;
        drawMesh(BASE_FACE.map(([x, y]) => [VIEW_W / 2 + x * 330, 190 + y * 330]), HUD_COLOR.idle, 0.6, sweep, 330);
        return;
    }
    if (performance.now() > hud.until) setHud('idle');
    g.setTransform(-k, 0, 0, k, camCanvas.width, 0);             // 鏡のように左右を反対にする
    g.drawImage(f, 0, 0, VIEW_W, VIEW_H);
    g.setTransform(k, 0, 0, k, 0, 0);

    if (face) {
        const to = face.pts.map(([x, y]) => [VIEW_W - x / UNIT, y / UNIT]);
        const far = !shown || Math.hypot(shown[1][0] - to[1][0], shown[1][1] - to[1][1]) > 120;
        shown = far ? to : shown.map(([x, y], i) => [x + (to[i][0] - x) * 0.35, y + (to[i][1] - y) * 0.35]);
        alpha = Math.min(1, alpha + 0.12);
    } else {
        alpha = Math.max(0, alpha - 0.08);
    }
    if (!shown || !alpha) return;

    const xs = shown.map(p => p[0]), ys = shown.map(p => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
    const cx = x0 + w / 2, cy = y0 + h / 2, r = Math.max(w, h) * 0.62;
    const color = HUD_COLOR[hud.mode];
    if (hud.mode === 'idle') {
        if (faceCam.showMesh) drawMesh(shown, color, 0.6 * alpha, null, h);
        drawCorners(x0 - w * 0.12, y0 - h * 0.1, w * 1.24, h * 1.2, color);
        return;
    }
    // 顔のまわりを白くして、顔を目立たせる
    g.fillStyle = `rgba(240,242,246,${0.72 * alpha})`;
    g.beginPath(); g.rect(0, 0, VIEW_W, VIEW_H); g.arc(cx, cy, r, 0, Math.PI * 2, true); g.fill();
    const sweep = hud.mode === 'scan' ? cy + Math.sin(t / 260) * r * 0.85 : null;
    if (faceCam.showMesh) drawMesh(shown, color, 0.7 * alpha, sweep, h);
    drawMeasures(shown);
    if (sweep !== null) {
        const half = Math.sqrt(Math.max(0, r * r - (sweep - cy) ** 2));
        const grad = g.createLinearGradient(cx - half, 0, cx + half, 0);
        grad.addColorStop(0, `rgba(${color},0)`); grad.addColorStop(0.5, `rgba(${color},${alpha})`); grad.addColorStop(1, `rgba(${color},0)`);
        g.fillStyle = grad; g.fillRect(cx - half, sweep - 1.5, half * 2, 3);
    }
    drawRing(cx, cy, r, color, t);
}
async function watchFace() {
    for (;;) {
        if (faceCam.on && !isBusy && !document.hidden) face = faceCam.analyze();
        await wait(150);
    }
}

// ===== カメラを始める・止める、網目の表示 =====
const camStop = document.getElementById('cam-stop');
const meshSwitch = document.getElementById('mesh-switch');
camStop.disabled = true;
meshSwitch.checked = faceCam.showMesh;      // ほかの STEP で選んだ設定を引きつぐ
meshSwitch.addEventListener('change', () => { faceCam.showMesh = meshSwitch.checked; });

// 登録・認証のとちゅうで止めたときは、それぞれの処理が faceCam.on を見て中止する
camStop.addEventListener('click', () => {
    faceCam.stop();
    face = null;
    setHud('idle');
    camStart.style.display = '';
    camStart.disabled = false;
    camStop.disabled = true;
    say('カメラを止めました');
    window.dispatchEvent(new Event('camera-stopped'));
});

function onCameraReady() {
    camStart.style.display = 'none';
    camStop.disabled = false;
    window.dispatchEvent(new Event('camera-ready'));
}
camStart.addEventListener('click', async () => {
    camStart.disabled = true;
    say('カメラを準備しています…');
    try {
        await faceCam.start();
        onCameraReady();
    } catch (e) {
        say(e.message, 'ng');
        camStart.disabled = false;
    }
});
window.addEventListener('load', () => {
    if (faceCam.on) onCameraReady();
    requestAnimationFrame(drawCamera);
    watchFace();
});

// ===== 顔の比率をはかる =====
// 正面の顔を count 回はかって、平均を返す。
//   onStep(ここまでの平均, 回数) は、はかるたびに呼ばれる
//   返すもの: 9個の数字 / 'none' 顔が見つからない / 'stopped' とちゅうでカメラを止めた
async function measureFace(count, minMs, onStep = () => {}) {
    isBusy = true;
    setHud('scan');
    const list = [], start = performance.now();
    let seen = start, result = null;
    while (!result) {
        face = faceCam.analyze();
        const now = performance.now();
        if (!face) say('顔をまん中に写そう');
        else if (face.box.w < Math.min(CAMERA_WIDTH, CAMERA_HEIGHT) * MIN_FACE_RATIO) say('もう少し近づこう');
        else if (Face.sideways(face.pts) > MAX_SIDEWAYS) say('正面を向こう');
        else {
            seen = now;
            list.push(Face.measure(face.pts));
            say('そのまま動かないで…');
            onStep(Face.average(list), list.length);
        }
        hud.progress = Math.min((now - start) / minMs, list.length / count, 1);
        if (list.length >= count && now - start >= minMs) result = Face.average(list);
        else if (now - seen > NO_FACE_MS) result = 'none';
        await wait(60);
        if (!faceCam.on) result = 'stopped';
    }
    isBusy = false;
    setHud('idle');
    return result;
}

// ===== 顔認証 =====
// 結果: 'ok' 本人 / 'ng' ちがう人 / 'none' 顔が見つからない / 'stopped' とちゅうでカメラを止めた
// onScore(似ている度, 今の顔の比率) は、顔をはかるたびに呼ばれる
async function authenticate(onScore = () => {}) {
    const values = await measureFace(SCAN_COUNT, MIN_SCAN_MS, (v) => onScore(Face.similarity(faceCam.registered, v), v));
    if (typeof values === 'string') return values;
    const result = Face.similarity(faceCam.registered, values) >= faceCam.passLine ? 'ok' : 'ng';
    setHud(result);
    return result;
}
