// sw.js (本体): 直下の sw.js から読み込まれる。ファイルの場所は index.html から見た書き方にする
// 一度開けば、次からはインターネットなしでも使えるようにする。
// js/face/model.bin・vendor・img のファイルを差し替えたときだけ、下の番号を変える
const CACHE = 'face-safe-11';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon.png', 'css/style.css', 'vendor/blockly.min.js',
    'js/comm/comm.js', 'js/comm/fsk.js', 'js/comm/hid.js', 'js/face/model.bin', 'js/face/face.js', 'js/face/mesh_data.js', 'js/face/camera.js',
    'js/config.js', 'js/face_view.js', 'js/safe.js', 'js/score.js', 'js/blockly_config.js', 'js/step1.js', 'js/step2.js', 'js/step3.js',
    'pages/step1.html', 'pages/step2.html', 'pages/step3.html',
    'img/closed.webp', 'img/denied.webp',
    ...Array.from({ length: 29 }, (_, i) => `img/open${String(i).padStart(2, '0')}.webp`)];
const isBig = (url) => /(\/model\.bin|\/blockly\.min\.js|\.webp)$/.test(new URL(url).pathname);

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', (e) => e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('face-safe-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', (e) => {
    const req = e.request;
    if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
    const store = (r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return r; };
    const saved = () => caches.open(CACHE).then(c => c.match(req, { ignoreSearch: true }));
    // 大きいファイルは保存した物を優先。ほかは新しい物を優先し、つながらなければ保存した物を使う
    e.respondWith(isBig(req.url)
        ? saved().then(r => r || fetch(req).then(store))
        : fetch(req, { cache: 'no-cache' }).then(store).catch(saved));
});
