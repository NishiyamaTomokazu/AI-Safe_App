// camera.js (親画面 index.html で読み込む)
// カメラと、登録した顔のデータを持つ。各ページからは window.parent.faceCam を使う。
//   await faceCam.start();       カメラを始める (失敗すると、理由を書いた Error を投げる)
//   faceCam.stop();              カメラを止める
//   faceCam.grab();              今の映像を 640x480 の canvas に写して返す
//   faceCam.analyze(true);       顔を調べる。{ box, pts, desc } または null
//   faceCam.registered           登録した顔の特徴 (128個の数字) の配列
//   faceCam.similarity(desc);    登録した顔とどれだけ似ているか (0〜100)
const faceCam = (() => {
    const W = 640, H = 480;
    const video = document.getElementById('camera-video');
    const frame = document.createElement('canvas');
    frame.width = W; frame.height = H;
    const ctx = frame.getContext('2d', { willReadFrequently: true });

    // 特徴の数字だけを保存する (画像は保存しない)。タブを閉じると消える
    const KEY = 'face-safe-registered';
    let registered = [];
    try { registered = JSON.parse(sessionStorage.getItem(KEY)) || []; } catch (e) { /* 保存できない設定のとき */ }

    const ERRORS = {
        NotAllowedError: 'カメラの使用を許可してください。',
        NotFoundError: 'カメラが見つかりません。',
        NotReadableError: 'ほかのアプリがカメラを使っています。',
    };

    async function open() {
        if (!navigator.mediaDevices) throw new Error('https:// で始まるアドレスで開いてください。');
        try {
            video.srcObject = await navigator.mediaDevices.getUserMedia({
                audio: false, video: { facingMode: 'user', width: { ideal: W }, height: { ideal: H } },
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
        async start() { await open(); await Face.load(); this.on = true; },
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
        // 映像のまん中を 4:3 に切り取る
        grab() {
            if (!video.srcObject) return null;
            const vw = video.videoWidth, vh = video.videoHeight;
            if (!vw) return null;
            const s = Math.min(vw / 4, vh / 3), w = s * 4, h = s * 3;
            ctx.drawImage(video, (vw - w) / 2, (vh - h) / 2, w, h, 0, 0, W, H);
            return frame;
        },
        analyze(needDesc) { return this.grab() ? Face.analyze(frame, W, H, needDesc) : null; },
        distance: (a, b) => Face.distance(a, b),
        get registered() { return registered; },
        register(list) {
            registered = list;
            try { sessionStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* 保存できない設定のとき */ }
        },
        similarity: (desc) => Math.max(0, ...registered.map(r => Math.round((1 - Face.distance(r, desc)) * 100))),
        showMesh: true,    // 顔の網目を表示するか
        passLine: 55,      // 合格ライン。似ている度がこれ以上なら本人とする (STEP2 で変えられる)
    };
})();
window.faceCam = faceCam;
document.addEventListener('visibilitychange', () => { if (!document.hidden) faceCam.ensure().catch(() => {}); });
