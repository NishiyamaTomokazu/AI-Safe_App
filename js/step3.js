// step3.js (STEP3 LEDと連動): 顔認証の結果で、AI クロックの動きを変える。
// 「もし〜なら」は、顔認証の結果を使って画面側で判定する。選ばれた側のブロックだけを、
// AI-1_App と同じ形で AI クロックへ転送し、続けて実行コマンドを送る (マイコンのプログラムは変えなくてよい)。
//   転送データ: [230, 2, ...ブロックのバイト列, 231, 250]
//     cmd_led    → [130, R, G, B, 秒×4, 次のアドレス]
//     cmd_sound1 → [150, 次のアドレス]   終わると [150, 1] が返ってくる
//     cmd_loop   → [190, 回数, 中身の先頭アドレス] … 中身 … [191, 次のアドレス]
const comm = window.parent.comm;
const HID_HELLO_WAIT_MS = 3000;   // WebHID で [252] を送ってから、マイコンの動作が終わるまで待つ時間
const TRANSFER_WAIT_MS = 500;     // 転送が終わってから、実行コマンドを送るまでの時間
const SOUND_WAIT_MS = 5000;       // サウンドの終わりの合図を待つ最長の時間
const MAX_PROGRAM_BYTES = 250;    // アドレスが1バイトに収まる長さ

const LED_COLORS = {
    red: [255, 0, 0], green: [0, 255, 0], blue: [0, 0, 255],
    yellow: [255, 255, 0], purple: [255, 0, 255], cyan: [0, 255, 255],
    white: [255, 255, 255], off: [0, 0, 0],
};

const authBtn = document.getElementById('auth-btn');
const connectBtn = document.getElementById('connect-btn');
const statusEl = document.getElementById('device-status');
const ledEl = document.getElementById('led');
let isRunning = false, isConnecting = false;

// ===== 接続 =====
function updateStatus() {
    statusEl.textContent = comm.connected ? '接続中' : '未接続';
    statusEl.title = comm.connected ? comm.productName : '';
    statusEl.className = comm.connected ? 'on' : '';
    connectBtn.disabled = comm.connected || isConnecting;
}
window.addEventListener('comm-status', updateStatus);

connectBtn.addEventListener('click', async () => {
    isConnecting = true;
    updateReady();
    try {
        if (await comm.connect()) {
            await comm.sendHello();
            if (comm.mode === 'hid') await wait(HID_HELLO_WAIT_MS);
        } else {
            say(comm.mode === 'fsk' ? 'マイクの使用を許可してから、もう一度接続しよう' : '教材に接続できませんでした');
        }
        await faceCam.ensure();   // iPad では、マイクを使い始めるとカメラが止まることがある
    } catch (e) {
        console.error('接続エラー:', e);
        say('教材に接続できませんでした');
    } finally {
        isConnecting = false;
        updateReady(false);
    }
});

function updateReady(withMessage = true) {
    updateStatus();
    authBtn.disabled = !faceCam.on || !faceCam.registered || isRunning || isConnecting;
    if (!withMessage) return;
    if (!faceCam.registered) say('先に STEP1 で顔を登録しよう');
    else if (faceCam.on) say('顔認証をすると、下のプログラムが動きます');
}
window.addEventListener('camera-ready', () => updateReady());
window.addEventListener('camera-stopped', () => updateReady(false));
updateReady();

// ===== Blockly =====
const SAVE_KEY = 'face-safe-program';
window.addEventListener('load', () => {
    window.workspace = Blockly.inject('blocklyDiv', {
        toolbox: document.getElementById('toolbox'),
        renderer: 'zelos',
        theme: Blockly.Theme.defineTheme('safe', {
            base: Blockly.Themes.Zelos,
            componentStyles: {
                workspaceBackgroundColour: '#ffffff', flyoutBackgroundColour: '#e4e6ea', flyoutOpacity: 1,
                scrollbarColour: '#b4bac4',
            },
        }),
        zoom: { startScale: 0.7 },
        move: { scrollbars: true, drag: true, wheel: true },
        sounds: false
    });
    // 作ったプログラムは、ほかのタブへ行って戻っても残るようにする
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(SAVE_KEY)); } catch (e) { /* 保存できない設定のとき */ }
    Blockly.serialization.workspaces.load(saved || defaultBlocksJsonStep3, workspace);
    workspace.addChangeListener((e) => {
        if (e.isUiEvent) return;
        try { sessionStorage.setItem(SAVE_KEY, JSON.stringify(Blockly.serialization.workspaces.save(workspace))); } catch (err) { /* 同上 */ }
    });
    new ResizeObserver(() => Blockly.svgResize(workspace)).observe(document.getElementById('blocklyDiv'));
});

// ===== 実行するブロックを選ぶ =====
// 「もし〜なら」を顔認証の結果で判定し、選ばれた側のブロックだけを順に並べる
function selectBlocks(first, isOwner) {
    const list = [];
    for (let b = first; b; b = b.getNextBlock()) {
        if (b.type === 'cmd_if_else') {
            list.push(...selectBlocks(b.getInputTargetBlock(isOwner ? 'DO' : 'ELSE'), isOwner));
        } else if (b.type === 'cmd_loop') {
            const body = selectBlocks(b.getInputTargetBlock('DO'), isOwner);
            if (body.length) list.push({ block: b, count: Number(b.getFieldValue('COUNT')), body });
        } else {
            list.push({ block: b });
        }
    }
    return list;
}

function hasEmptyCondition() {
    const start = workspace.getBlocksByType('cmd_start')[0];
    return start.getDescendants().some(b => b.type === 'cmd_if_else' && !b.getInputTargetBlock('COND'));
}

// ===== 転送用のバイト列にする =====
const sizeOf = (item) => item.body ? 5 + item.body.reduce((n, x) => n + sizeOf(x), 0) : item.block.type === 'cmd_led' ? 6 : 2;

// addr: 並びの先頭のアドレス、exitAddr: 並びが終わった後に進むアドレス
function toBytes(list, addr, exitAddr) {
    const bytes = [];
    list.forEach((item, i) => {
        const end = addr + sizeOf(item);
        const next = i < list.length - 1 ? end : exitAddr;
        const b = item.block;
        if (item.body) {
            bytes.push(190, item.count, addr + 3, ...toBytes(item.body, addr + 3, end - 2), 191, next);
        } else if (b.type === 'cmd_led') {
            bytes.push(130, ...LED_COLORS[b.getFieldValue('COLOR')], Math.round(Number(b.getFieldValue('TIME')) * 4), next);
        } else if (b.type === 'cmd_sound1') {
            bytes.push(150, next);
        }
        addr = end;
    });
    return bytes;
}
function buildProgram(list) {
    const end = 2 + list.reduce((n, x) => n + sizeOf(x), 0);   // 先頭の 230, 2 の後ろ = アドレス2 から
    return [230, 2, ...toBytes(list, 2, end), 231, 250];
}

// ===== 画面でも同じ動きを見せる =====
function showLed(color) {
    const [r, g, b] = LED_COLORS[color];
    ledEl.style.setProperty('--led', color === 'off' ? '' : `rgb(${r}, ${g}, ${b})`);
    ledEl.classList.toggle('on', color !== 'off');
}

// サウンドの終わりの合図 [150, 1] を待つ。つないでいないときは1秒待つ
function waitSoundEnd() {
    if (!comm.connected) return wait(1000);
    return new Promise((resolve) => {
        let prev = 0;
        const done = () => { clearTimeout(timer); window.removeEventListener('comm-byte', listener); resolve(); };
        const listener = (e) => { if (prev === 150 && e.detail.value === 1) done(); prev = e.detail.value; };
        const timer = setTimeout(done, SOUND_WAIT_MS);
        window.addEventListener('comm-byte', listener);
    });
}
async function simulate(list) {
    for (const { block, count, body } of list) {
        workspace.highlightBlock(block.id);
        if (body) {
            for (let i = 0; i < count; i++) await simulate(body);
        } else if (block.type === 'cmd_led') {
            showLed(block.getFieldValue('COLOR'));
            await wait(Number(block.getFieldValue('TIME')) * 1000);
            showLed('off');
        } else {
            await waitSoundEnd();
        }
    }
}

// ===== 顔認証 → 金庫 → プログラム =====
authBtn.addEventListener('click', async () => {
    if (hasEmptyCondition()) return say('「もし〜なら」に「本人の顔」をはめよう');
    isRunning = true;
    updateReady(false);
    document.getElementById('blocklyDiv').classList.add('locked');   // 動いている間は変えられないようにする
    setSafe('closed');
    say('顔を調べています…');
    try {
        const result = await authenticate();
        if (result === 'stopped') return;
        if (result === 'none') return say('正面の顔をはかれませんでした');
        const isOwner = result === 'ok';
        setSafe(isOwner ? 'open' : 'denied');
        say(isOwner ? '本人と判定。金庫が開きました！' : 'ちがう人と判定。金庫は開きません', result);

        const start = workspace.getBlocksByType('cmd_start')[0];
        const list = selectBlocks(start.getNextBlock(), isOwner);
        if (!list.length) return;
        const program = buildProgram(list);
        if (program.length > MAX_PROGRAM_BYTES) return say('ブロックが多すぎます。数を減らそう');
        if (comm.connected) {
            await comm.send(program);
            await wait(TRANSFER_WAIT_MS);
            comm.sendRun().catch(e => console.error('実行コマンドの送信エラー:', e));
        }
        await simulate(list);
    } catch (e) {
        console.error('実行エラー:', e);
        say('送信できませんでした。接続を確かめよう');
    } finally {
        workspace.highlightBlock(null);
        showLed('off');
        document.getElementById('blocklyDiv').classList.remove('locked');
        isRunning = false;
        updateReady(false);
    }
});
