// camera.js (親画面 index.html で読み込む)
// カメラと、登録した顔のデータを持つ。各ページからは window.parent.faceCam を使う。
//   await faceCam.start();       カメラを始める (失敗すると、理由を書いた Error を投げる)
//   faceCam.stop();              カメラを止める
//   faceCam.grab();              今の映像を、config.js の大きさの canvas に写して返す
//   faceCam.analyze();           顔を調べる。{ box, pts } または null
//   faceCam.registered           登録した顔の比率 (9個の数字)。登録していないときは null
const faceCam = (() => {
    const W = CAMERA_WIDTH, H = CAMERA_HEIGHT;   // js/config.js で決める
    const video = document.getElementById('camera-video');
    const frame = document.createElement('canvas');
    frame.width = W; frame.height = H;
    const ctx = frame.getContext('2d', { willReadFrequently: true });

    // 比率の数字だけを保存する (画像は保存しない)。タブを閉じると消える
    const KEY = 'face-safe-registered-3';
    let registered = null;
    try { registered = JSON.parse(sessionStorage.getItem(KEY)) || null; } catch (e) { /* 保存できない設定のとき */ }

    const ERRORS = {
        NotAllowedError: 'カメラの使用を許可してください。',
        NotFoundError: 'カメラが見つかりません。',
        NotReadableError: 'ほかのアプリがカメラを使っています。',
    };

    async function open() {
        if (!navigator.mediaDevices) throw new Error('https:// で始まるアドレスで開いてください。');
        try {
            video.srcObject = await navigator.mediaDevices.getUserMedia({
                audio: false, video: { facingMode: 'user', width: { ideal: Math.max(W, 640) }, height: { ideal: Math.max(H, 480) } },
            });
            await video.play();
        } catch (e) {
            throw new Error(ERRORS[e.name] || 'カメラを始められませんでした。');
        }
    }

    const live = () => {
        const t = video.srcObject && video.srcObject.getVideoTracks()[0];
        return !!t && t.readyState === 'live' && !t.muted;
    };

    return {
        on: false,
        async start() { await open(); await Face.load('js/face/model.bin'); this.on = true; },
        stop() {
            this.on = false;
            if (video.srcObject) video.srcObject.getTracks().forEach(t => t.stop());
            video.srcObject = null;
        },
        // マイクを使い始めたときなどにカメラが止まっていたら、始め直す
        async ensure() {
            if (!this.on) return;
            if (live()) await video.play().catch(() => {}); else await open();
        },
        // 映像のまん中を W:H の形に切り取り、W×H に縮める
        grab() {
            if (!video.srcObject) return null;
            const vw = video.videoWidth, vh = video.videoHeight;
            if (!vw) return null;
            const s = Math.min(vw / W, vh / H), w = s * W, h = s * H;
            ctx.drawImage(video, (vw - w) / 2, (vh - h) / 2, w, h, 0, 0, W, H);
            return frame;
        },
        analyze() { return this.grab() ? Face.analyze(frame, W, H) : null; },
        get registered() { return registered; },
        register(values) {
            registered = values;
            try { sessionStorage.setItem(KEY, JSON.stringify(values)); } catch (e) { /* 保存できない設定のとき */ }
        },
        showMesh: true,    // 顔の網目を表示するか
        passLine: 65,      // 合格ライン。似ている度がこれ以上なら本人とする (STEP2 で変えられる)
    };
})();
window.faceCam = faceCam;
document.addEventListener('visibilitychange', () => { if (!document.hidden) faceCam.ensure().catch(() => {}); });
