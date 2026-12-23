// face_view.js (全STEP共通): カメラの表示と、顔認証の流れ
const faceCam = window.parent.faceCam;
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const MATCH_COUNT = 3;       // 続けて何回合格したら「本人」とするか
const MISMATCH_COUNT = 10;   // 続けて何回不合格なら「ちがう人」とするか
const MIN_SCAN_MS = 1200;    // 読み取りの動きを見せるため、最低これだけは調べ続ける
const NO_FACE_MS = 15000;    // 顔が見つからないとき、あきらめるまでの時間

let face = null;             // 最後に見つけた顔
let isBusy = false;          // 登録・認証の間は、表示用の顔さがしを休む

const camCanvas = document.getElementById('cam');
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

// 平均的な顔の68点 (カメラを始める前の絵に使う) と、点と点を結ぶ線の組み合わせ
const MEAN_FACE = [[-1.14,0.02],[-1.12,0.34],[-1.06,0.62],[-1.01,0.89],[-0.92,1.18],[-0.76,1.42],[-0.59,1.58],[-0.35,1.75],[0.0,1.83],[0.35,1.75],[0.59,1.58],[0.76,1.42],[0.92,1.18],[1.01,0.89],[1.06,0.62],[1.12,0.34],[1.14,0.02],[-0.9,-0.26],[-0.77,-0.34],[-0.6,-0.38],[-0.43,-0.36],[-0.29,-0.31],[0.29,-0.31],[0.43,-0.36],[0.6,-0.38],[0.77,-0.34],[0.9,-0.26],[0.0,0.03],[0.0,0.26],[0.0,0.46],[0.0,0.63],[-0.2,0.74],[-0.11,0.76],[0.0,0.79],[0.11,0.76],[0.2,0.74],[-0.68,-0.01],[-0.58,-0.06],[-0.44,-0.06],[-0.3,0.02],[-0.43,0.06],[-0.57,0.05],[0.3,0.02],[0.44,-0.06],[0.58,-0.06],[0.68,-0.01],[0.57,0.05],[0.43,0.06],[-0.43,1.09],[-0.29,1.03],[-0.09,1.0],[0.0,1.02],[0.09,1.0],[0.29,1.03],[0.43,1.09],[0.29,1.23],[0.15,1.31],[0.0,1.33],[-0.15,1.31],[-0.29,1.23],[-0.41,1.09],[-0.13,1.08],[0.0,1.09],[0.13,1.08],[0.41,1.09],[0.13,1.17],[0.0,1.18],[-0.13,1.17]];
const MESH_LINES = [[0,1],[0,17],[0,36],[1,2],[1,3],[1,36],[1,41],[2,3],[2,31],[2,41],[3,4],[3,31],[3,48],[4,5],[4,48],[5,6],[5,48],[5,59],[6,7],[6,59],[7,8],[7,58],[7,59],[8,9],[8,56],[8,57],[8,58],[9,10],[9,55],[9,56],[10,11],[10,55],[11,12],[11,54],[11,55],[12,13],[12,54],[13,14],[13,15],[13,35],[13,54],[14,15],[14,35],[14,46],[15,16],[15,45],[15,46],[16,26],[16,45],[17,18],[17,36],[18,19],[18,36],[18,37],[19,20],[19,37],[20,21],[20,22],[20,23],[20,24],[20,37],[20,38],[21,22],[21,27],[21,38],[21,39],[22,23],[22,27],[22,42],[22,43],[23,24],[23,43],[23,44],[24,25],[24,44],[25,26],[25,44],[25,45],[26,45],[27,28],[27,39],[27,42],[28,29],[28,39],[28,40],[28,42],[28,47],[29,30],[29,31],[29,35],[29,40],[29,47],[30,31],[30,32],[30,33],[30,34],[30,35],[31,32],[31,40],[31,41],[31,48],[31,49],[31,50],[32,33],[32,50],[33,34],[33,50],[33,51],[33,52],[34,35],[34,52],[35,46],[35,47],[35,52],[35,53],[35,54],[36,37],[36,41],[37,38],[37,41],[38,39],[38,40],[38,41],[39,40],[40,41],[42,43],[42,47],[43,44],[43,46],[43,47],[44,45],[44,46],[45,46],[46,47],[48,49],[48,59],[48,60],[49,50],[49,59],[49,60],[49,61],[50,51],[50,61],[50,62],[51,52],[51,62],[52,53],[52,62],[52,63],[53,54],[53,55],[53,63],[53,64],[54,55],[54,64],[55,56],[55,63],[55,64],[55,65],[56,57],[56,65],[56,66],[57,58],[57,66],[58,59],[58,66],[58,67],[59,60],[59,61],[59,67],[61,62],[61,67],[62,63],[62,65],[62,66],[62,67],[63,65],[65,66],[66,67]];

// 始める前の絵だけに使う、おでこの点と線 (68番〜76番の点)
const FOREHEAD = [[-0.98, -0.62], [-0.72, -1.02], [-0.38, -1.24], [0, -1.31], [0.38, -1.24], [0.72, -1.02], [0.98, -0.62], [-0.3, -0.8], [0.3, -0.8]];
const FOREHEAD_LINES = [[0, 68], [68, 69], [69, 70], [70, 71], [71, 72], [72, 73], [73, 74], [74, 16], [17, 68], [18, 68], [18, 69], [19, 69], [19, 75], [69, 75],
    [70, 75], [71, 75], [20, 75], [21, 75], [26, 74], [25, 74], [25, 73], [24, 73], [24, 76], [73, 76], [72, 76], [71, 76], [23, 76], [22, 76], [75, 76], [21, 76]];

const g = camCanvas.getContext('2d');
let shown = null;      // 表示中の68点。見つけた位置へなめらかに動かす
let alpha = 0;         // 網目のこさ

function drawMesh(pts, color, strength, sweepY, height, lines = MESH_LINES) {
    for (const [a, b] of lines) {
        const [x1, y1] = pts[a], [x2, y2] = pts[b];
        // 上下に動く光の線に近いほど明るくする
        const near = sweepY === null ? 0 : Math.max(0, 1 - Math.abs((y1 + y2) / 2 - sweepY) / (height * 0.22));
        g.strokeStyle = `rgba(${color},${Math.min(1, strength + near * 0.8)})`;
        g.lineWidth = 0.8 + near * 0.9;
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    }
    g.fillStyle = `rgba(${color},${Math.min(1, strength * 2.2)})`;
    for (const [x, y] of pts) { g.beginPath(); g.arc(x, y, 1.9, 0, 7); g.fill(); }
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
    g.strokeStyle = `rgba(${color},${alpha})`; g.lineWidth = 4; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
        g.beginPath(); g.moveTo(cx + dx * n, cy); g.lineTo(cx, cy); g.lineTo(cx, cy + dy * n); g.stroke();
    }
    g.lineCap = 'butt';
}

function drawCamera(t) {
    requestAnimationFrame(drawCamera);
    const k = camCanvas.width / 640;
    g.setTransform(k, 0, 0, k, 0, 0);
    const f = faceCam.on && faceCam.grab();
    if (!f) {
        shown = null; alpha = 0;
        // カメラを始める前: 顔の網目の絵
        const bg = g.createRadialGradient(320, 200, 20, 320, 220, 420);
        bg.addColorStop(0, '#ffffff'); bg.addColorStop(1, '#dde2ea');
        g.fillStyle = bg; g.fillRect(0, 0, 640, 480);
        const sweep = 200 + Math.sin(t / 900) * 180;
        drawMesh([...MEAN_FACE, ...FOREHEAD].map(([x, y]) => [320 + x * 112, 185 + y * 112]), HUD_COLOR.idle, 0.4, sweep, 330, [...MESH_LINES, ...FOREHEAD_LINES]);
        return;
    }
    if (performance.now() > hud.until) setHud('idle');
    g.setTransform(-k, 0, 0, k, 640 * k, 0);             // 鏡のように左右を反対にする
    g.drawImage(f, 0, 0);
    g.setTransform(k, 0, 0, k, 0, 0);

    if (face) {
        const to = face.pts.map(([x, y]) => [640 - x, y]);
        const far = !shown || Math.hypot(shown[30][0] - to[30][0], shown[30][1] - to[30][1]) > 120;
        shown = far ? to : shown.map(([x, y], i) => [x + (to[i][0] - x) * 0.35, y + (to[i][1] - y) * 0.35]);
        alpha = Math.min(1, alpha + 0.12);
    } else {
        alpha = Math.max(0, alpha - 0.08);
    }
    if (!shown || !alpha) return;

    const xs = shown.map(p => p[0]), ys = shown.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = y0 + h * 0.42, r = Math.max(w, h) * 0.78;
    const color = HUD_COLOR[hud.mode];
    if (hud.mode === 'idle') {
        if (faceCam.showMesh) drawMesh(shown, color, 0.45 * alpha, null, h);
        drawCorners(x0 - w * 0.14, y0 - h * 0.34, w * 1.28, h * 1.44, color);
        return;
    }
    // 顔のまわりを白くして、顔を目立たせる
    g.fillStyle = `rgba(240,242,246,${0.72 * alpha})`;
    g.beginPath(); g.rect(0, 0, 640, 480); g.arc(cx, cy, r, 0, Math.PI * 2, true); g.fill();
    const sweep = hud.mode === 'scan' ? cy + Math.sin(t / 260) * r * 0.85 : null;
    if (faceCam.showMesh) drawMesh(shown, color, (hud.mode === 'scan' ? 0.45 : 0.7) * alpha, sweep, h);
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
        if (faceCam.on && !isBusy && !document.hidden) face = faceCam.analyze(false);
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

// ===== 顔認証 =====
// 結果: 'ok' 本人 / 'ng' ちがう人 / 'none' 顔が見つからない / 'stopped' とちゅうでカメラを止めた
// onScore(似ている度) は、顔を調べるたびに呼ばれる
async function authenticate(onScore = () => {}) {
    isBusy = true;
    setHud('scan');
    const start = performance.now();
    let ok = 0, ng = 0, seen = start, result = null;
    while (!result) {
        if (!faceCam.on) { result = 'stopped'; break; }
        face = faceCam.analyze(true);
        const now = performance.now();
        if (face) {
            seen = now;
            const score = faceCam.similarity(face.desc);
            onScore(score);
            if (score >= faceCam.passLine) { ok++; ng = 0; } else { ng++; ok = 0; }
        } else {
            ok = 0;
        }
        hud.progress = Math.min((now - start) / MIN_SCAN_MS, Math.max(ok / MATCH_COUNT, ng / MISMATCH_COUNT), 1);
        if (now - seen > NO_FACE_MS) result = 'none';
        else if (now - start >= MIN_SCAN_MS && ok >= MATCH_COUNT) result = 'ok';
        else if (now - start >= MIN_SCAN_MS && ng >= MISMATCH_COUNT) result = 'ng';
        await wait(60);
    }
    isBusy = false;
    setHud(result === 'ok' || result === 'ng' ? result : 'idle');
    return result;
}
