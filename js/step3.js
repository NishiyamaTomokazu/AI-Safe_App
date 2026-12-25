// step3.js (STEP3 LEDと連動): 顔認証の結果で、教材の LED の色と点灯時間を変える。
// 「もし 本人の顔 なら」は、顔認証の結果を使って画面側で判定する。選ばれた側の LED の命令だけを、
// AI-1_App と同じ形で教材へ転送し、続けて実行コマンドを送る (マイコンのプログラムは変えなくてよい)。
//   転送データ: [230, 2, 130, R, G, B, 秒×4, 次のアドレス, 231, 250]
const comm = window.parent.comm;
const HID_HELLO_WAIT_MS = 3000;   // WebHID で [252] を送ってから、マイコンの動作が終わるまで待つ時間
const TRANSFER_WAIT_MS = 500;     // 転送が終わってから、実行コマンドを送るまでの時間

const LED_COLORS = {
    red: [255, 0, 0], green: [0, 255, 0], blue: [0, 0, 255],
    yellow: [255, 255, 0], purple: [255, 0, 255], cyan: [0, 255, 255], white: [255, 255, 255],
};

const authBtn = document.getElementById('auth-btn');
const connectBtn = document.getElementById('connect-btn');
const deleteBtn = document.getElementById('delete-btn');
let isRunning = false, isConnecting = false;

// ===== ボタンと案内 =====
function updateButtons() {
    connectBtn.disabled = comm.connected || isConnecting;
    connectBtn.textContent = comm.connected ? '接続中' : '教材に接続';
    deleteBtn.disabled = !faceCam.registered || isRunning;
    authBtn.disabled = !faceCam.on || !faceCam.registered || isRunning || isConnecting;
}
// 次にすることを、「教材に接続」のとなりに出す
function showGuide() {
    if (!faceCam.registered) say('先に STEP1 で顔を登録しよう');
    else if (!comm.connected) say('まずここを押そう！');
    else if (!faceCam.on) say('「カメラをはじめる」を押そう');
    else say('「顔認証スタート」を押そう');
}
window.addEventListener('comm-status', () => {
    updateButtons();
    if (!isRunning && !isConnecting) showGuide();
});
window.addEventListener('camera-ready', () => { updateButtons(); showGuide(); });
window.addEventListener('camera-stopped', updateButtons);
updateButtons();
showGuide();

// ===== 登録した顔のデータを消す =====
deleteBtn.addEventListener('click', () => {
    faceCam.register(null);
    clearScore();
    setSafe('closed');
    updateButtons();
    say('データを削除しました。もう一度使うときは、STEP1 で登録しよう');
});

// ===== 接続 =====
connectBtn.addEventListener('click', async () => {
    isConnecting = true;
    updateButtons();
    say('接続しています…');
    let error = '';
    try {
        if (await comm.connect()) {
            await comm.sendHello();
            if (comm.mode === 'hid') await wait(HID_HELLO_WAIT_MS);
        } else {
            error = comm.mode === 'fsk' ? 'マイクの使用を許可してから、もう一度押そう' : '教材に接続できませんでした';
        }
        await faceCam.ensure();   // iPad では、マイクを使い始めるとカメラが止まることがある
    } catch (e) {
        console.error('接続エラー:', e);
        error = '教材に接続できませんでした';
    } finally {
        isConnecting = false;
        updateButtons();
        if (error) say(error, 'ng'); else showGuide();
    }
});

// ===== Blockly =====
const SAVE_KEY = 'face-safe-program-2';
const blocklyDiv = document.getElementById('blocklyDiv');

// プログラム全体がちょうど入る大きさにして、左上から並べる
function fitProgram() {
    Blockly.svgResize(workspace);
    const box = workspace.getBlocksBoundingBox(), pad = 12;
    const w = blocklyDiv.clientWidth - pad * 2, h = blocklyDiv.clientHeight - pad * 2;
    if (w <= 0 || h <= 0) return;
    const scale = Math.min(w / (box.right - box.left), h / (box.bottom - box.top), 1.1);
    workspace.setScale(scale);
    workspace.translate(pad - box.left * scale, pad - box.top * scale);
}

window.addEventListener('load', () => {
    window.workspace = Blockly.inject('blocklyDiv', {
        renderer: 'zelos',
        move: { scrollbars: false, drag: false, wheel: false },
        zoom: { controls: false, wheel: false, pinch: false, minScale: 0.3, maxScale: 2 },
        contextMenu: false,
        trashcan: false,
        sounds: false
    });
    Blockly.serialization.workspaces.load(defaultBlocksJsonStep3, workspace);
    // 選んだ色と秒数は、ほかのタブへ行って戻っても残るようにする
    try {
        const saved = JSON.parse(sessionStorage.getItem(SAVE_KEY)) || {};
        for (const [id, v] of Object.entries(saved)) {
            workspace.getBlockById(id).setFieldValue(v.color, 'COLOR');
            workspace.getBlockById(id).setFieldValue(v.time, 'TIME');
        }
    } catch (e) { /* 保存できない設定のとき */ }
    workspace.addChangeListener((e) => {
        if (e.isUiEvent) return;
        const now = {};
        for (const id of ['led-yes', 'led-no']) now[id] = readLed(id);
        try { sessionStorage.setItem(SAVE_KEY, JSON.stringify(now)); } catch (err) { /* 同上 */ }
        fitProgram();
    });
    new ResizeObserver(fitProgram).observe(blocklyDiv);
});

function readLed(id) {
    const b = workspace.getBlockById(id);
    return { color: b.getFieldValue('COLOR'), time: Number(b.getFieldValue('TIME')) };
}

// ===== 顔認証 → 金庫 → LED =====
authBtn.addEventListener('click', async () => {
    isRunning = true;
    updateButtons();
    blocklyDiv.classList.add('locked');   // 動いている間は変えられないようにする
    Blockly.hideChaff();
    setSafe('closed');
    clearScore();
    say('顔を調べています…');
    try {
        const result = await authenticate(showScore);
        if (result === 'stopped') return;
        if (result === 'none') return say('正面の顔を認識できませんでした');
        const isOwner = result === 'ok';
        setSafe(isOwner ? 'open' : 'denied');
        say(isOwner ? '本人と判定。金庫が開きました！' : 'ちがう人と判定。金庫は開きません', result);

        const id = isOwner ? 'led-yes' : 'led-no', led = readLed(id);
        if (comm.connected) {
            await comm.send([230, 2, 130, ...LED_COLORS[led.color], Math.round(led.time * 4), 8, 231, 250]);
            await wait(TRANSFER_WAIT_MS);
            comm.sendRun().catch(e => console.error('実行コマンドの送信エラー:', e));
        }
        workspace.highlightBlock(id);     // 動いているブロックを光らせる
        await wait(led.time * 1000);
    } catch (e) {
        console.error('実行エラー:', e);
        say('送信できませんでした。接続を確かめよう', 'ng');
    } finally {
        workspace.highlightBlock(null);
        blocklyDiv.classList.remove('locked');
        isRunning = false;
        updateButtons();
    }
});
