// ============================================================
// 顔認識 (face.js)
//   カメラの画像 → ①顔を見つける → ②目・鼻の位置を調べる
//                → ③顔の特徴を128個の数字にする → ④数字どうしを比べる
// すべて端末の中だけで計算します。画像は外に送りません。
// ============================================================
const Face = (() => {
  let X, U8, F32, base = 0, net;
  const views = () => { U8 = new Uint8Array(X.memory.buffer); F32 = new Float32Array(X.memory.buffer); };
  const fl = n => X.alloc(n * 4);
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  async function load() {
    if (net) return;
    try { X = (await WebAssembly.instantiate(bytes(FACE_MODEL.simd))).instance.exports; }
    catch { X = (await WebAssembly.instantiate(bytes(FACE_MODEL.plain))).instance.exports; } // 古い端末用
    const raw = bytes(FACE_MODEL.weights); let p = 0;
    X.mem_reset(0);
    // 圧縮された重みを1層ずつ展開する
    const layer = (nin, co, bits, bias = true, block = 1) => {
      const W = fl(nin * (block ? (co + 15 & ~15) : co)), B = fl(co), S = fl(co);
      const n = Math.ceil(nin * co * bits / 8), Q = X.alloc(n); views();
      U8.set(raw.subarray(p, p += co * 4), S);
      if (bias) U8.set(raw.subarray(p, p += co * 4), B); else F32.fill(0, B / 4, B / 4 + co);
      U8.set(raw.subarray(p, p += n), Q); p = p + 3 & ~3;
      X.unpack(Q, S, nin, co, bits, block, W);
      X.mem_reset(S);                       // 展開に使った場所は返す
      return { W, B, co };
    };
    const sep = (ci, co) => ({ d: layer(9, ci, 8, false, 0), p: layer(ci, co, 8) });
    const pair = (ci, co) => [layer(9 * ci, co, 4), layer(9 * co, co, 4)];
    const det = [layer(27, 16, 8), ...[16, 32, 64, 128, 256].map(c => sep(c, c * 2)), layer(512, 25, 8)];
    const lm = [[layer(27, 32, 8), sep(32, 32), sep(32, 32)], [sep(32, 64), sep(64, 64), sep(64, 64)], [sep(64, 128), sep(128, 128), sep(128, 128)], layer(128, 136, 8)];
    const rec = { first: layer(147, 32, 8), blocks: [[32, 32], [32, 32], [32, 32], [32, 64, 1], [64, 64], [64, 64], [64, 64], [64, 128, 1], [128, 128], [128, 128], [128, 256, 1], [256, 256], [256, 256], [256, 256, 1]].map(([a, b, down]) => ({ c: pair(a, b), down })), fc: layer(256, 128, 8, false) };
    if (p !== raw.length) throw new Error('モデルの長さが合いません');
    base = X.alloc(0); net = { det, lm, rec };
  }

  // ---- 層の計算 (t = {p:場所, h, w, c}) ----
  const conv = (t, l, k, s, pad, oh, ow, act) => { const o = fl(oh * ow * l.co); X.conv(t.p, t.h, t.w, t.c, l.W, l.B, k, s, pad, oh, ow, l.co, act, o); return { p: o, h: oh, w: ow, c: l.co }; };
  const sepConv = (t, l, s, act) => {
    const oh = Math.ceil(t.h / s), ow = Math.ceil(t.w / s), o = fl(oh * ow * t.c);
    X.dw(t.p, t.h, t.w, t.c, l.d.W, s, s === 1 ? 1 : 0, oh, ow, o);
    return conv({ p: o, h: oh, w: ow, c: t.c }, l.p, 1, 1, 0, oh, ow, act);
  };
  const pool = (t, k, s, oh, ow) => { const o = fl(oh * ow * t.c); X.maxpool(t.p, t.h, t.w, t.c, k, s, oh, ow, o); return { p: o, h: oh, w: ow, c: t.c }; };
  const add = (a, b, relu) => { const n = a.h * a.w * a.c, o = fl(n); X.add(a.p, b.p, o, n, relu); return { ...a, p: o }; };

  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  // 絵を size×size にして数値の並びに変える。draw で描き方を指定
  function input(size, mean, draw) {
    cv.width = cv.height = size; cx.fillStyle = '#000'; cx.fillRect(0, 0, size, size); draw(cx);
    const px = cx.getImageData(0, 0, size, size).data;
    X.mem_reset(base); const q = X.alloc(px.length), o = fl(size * size * 3); views(); U8.set(px, q);
    X.prep(q, size * size, ...mean, o); return { p: o, h: size, w: size, c: 3 };
  }
  const M = [122.782, 117.001, 104.298], sig = v => 1 / (1 + Math.exp(-v));

  // ① いちばん大きく写っている顔の場所をさがす
  function detect(src, W, H) {
    const N = 224, sc = N / Math.max(W, H);
    let t = input(N, [117.001, 114.697, 97.404], c => c.drawImage(src, 0, 0, W * sc, H * sc));
    t = conv(t, net.det[0], 3, 1, 0, N - 2, N - 2, 2);
    for (let i = 1; i <= 5; i++) { t = pool(t, 2, 2, Math.ceil(t.h / 2), Math.ceil(t.w / 2)); t = sepConv(t, net.det[i], 1, 2); }
    t = pool(t, 2, 1, t.h, t.w); t = conv(t, net.det[6], 1, 1, 0, t.h, t.w, 0); views();
    const A = [[1.603231, 2.094468], [6.041143, 7.080126], [2.882459, 3.518061], [4.266906, 5.178857], [9.041765, 10.66308]], g = t.h, found = [];
    for (let y = 0; y < g; y++) for (let x = 0; x < g; x++) for (let a = 0; a < 5; a++) {
      const i = t.p / 4 + (y * g + x) * 25 + a * 5, score = sig(F32[i + 4]); if (score < .5) continue;
      const w = Math.exp(F32[i + 2]) * A[a][0] / g * N / sc, h = Math.exp(F32[i + 3]) * A[a][1] / g * N / sc;
      found.push({ score, w, h, x: (x + sig(F32[i])) / g * N / sc - w / 2, y: (y + sig(F32[i + 1])) / g * N / sc - h / 2 });
    }
    if (!found.length) return null;
    const best = found.reduce((a, b) => b.w * b.h * b.score > a.w * a.h * a.score ? b : a);
    // 同じ顔に重なった枠の中で、いちばん自信のあるものを選ぶ
    const cxy = b => [b.x + b.w / 2, b.y + b.h / 2], [bx, by] = cxy(best);
    return found.filter(b => { const [x, y] = cxy(b); return Math.hypot(x - bx, y - by) < best.w * .4; }).reduce((a, b) => b.score > a.score ? b : a);
  }

  // ② 顔の68か所の点（目・鼻・口・りんかく）の位置を調べる
  function landmarks(src, b) {
    const N = 112, s = N / Math.max(b.w, b.h), dx = (N - b.w * s) / 2, dy = (N - b.h * s) / 2;
    let t = input(N, M, c => c.drawImage(src, b.x, b.y, b.w, b.h, dx, dy, b.w * s, b.h * s));
    net.lm.slice(0, 3).forEach((d, i) => {
      const o1 = i ? sepConv(t, d[0], 2, 1) : conv(t, d[0], 3, 2, 0, 56, 56, 1);
      const o2 = sepConv(o1, d[1], 1, 0), o3 = sepConv(add(o1, o2, 1), d[2], 1, 0);
      t = add(o1, add(o2, o3, 0), 1);
    });
    const m = fl(128); X.mean(t.p, t.h * t.w, 128, m);
    const r = conv({ p: m, h: 1, w: 1, c: 128 }, net.lm[3], 1, 1, 0, 1, 1, 0); views();
    return Array.from({ length: 68 }, (_, i) => [b.x + (F32[r.p / 4 + 2 * i] * N - dx) / s, b.y + (F32[r.p / 4 + 2 * i + 1] * N - dy) / s]);
  }

  // ③ 顔の向きと大きさをそろえてから、特徴を128個の数字にする
  const REF = [[36, .1205750620789, .2137274526848], [39, .3340850613712, .2290642403242], [42, .6460604764104, .2289674387677], [45, .8595674595992, .2134981538014], [33, .4901123135679, .6277975316475]];
  function descriptor(src, pts, W, H) {
    const N = 150, k = REF.length, a = REF.map(r => pts[r[0]]), b = REF.map(r => [(r[1] + .25) / 1.5 * N, (r[2] + .25) / 1.5 * N]);
    const mid = v => [0, 1].map(i => v.reduce((s, q) => s + q[i], 0) / k), ma = mid(a), mb = mid(b);
    let c = 0, d = 0, n = 0;
    a.forEach((q, i) => { const x = q[0] - ma[0], y = q[1] - ma[1], u = b[i][0] - mb[0], v = b[i][1] - mb[1]; c += x * u + y * v; d += x * v - y * u; n += x * x + y * y; });
    c /= n; d /= n;
    let t = input(N, M, g => { g.setTransform(c, d, -d, c, mb[0] - c * ma[0] + d * ma[1], mb[1] - d * ma[0] - c * ma[1]); g.drawImage(src, 0, 0, W, H); g.setTransform(1, 0, 0, 1, 0, 0); });
    t = conv(t, net.rec.first, 7, 2, 0, 72, 72, 1); t = pool(t, 3, 2, 35, 35);
    for (const { c: [l1, l2], down } of net.rec.blocks) {
      if (!down) { const o = conv(conv(t, l1, 3, 1, 1, t.h, t.w, 1), l2, 3, 1, 1, t.h, t.w, 0); t = add(o, t, 1); continue; }
      const h = t.h - 3 >> 1, q = h + 1, o1 = conv(t, l1, 3, 2, 0, q, q, 1), o2 = conv(o1, l2, 3, 1, 1, q, q, 0);
      const G = Math.max(q, t.h >> 1), n = G * G * l2.co, o = fl(n); views(); F32.fill(0, o / 4, o / 4 + n);
      for (let y = 0; y < q; y++) F32.copyWithin(o / 4 + y * G * l2.co, o2.p / 4 + y * q * l2.co, o2.p / 4 + (y + 1) * q * l2.co);
      X.shortcut(t.p, t.h, t.w, t.c, o, G, G, l2.co);
      t = { p: o, h: G, w: G, c: l2.co }; X.add(o, fl0(n), o, n, 1);
    }
    const m = fl(256); X.mean(t.p, t.h * t.w, 256, m);
    const r = conv({ p: m, h: 1, w: 1, c: 256 }, net.rec.fc, 1, 1, 0, 1, 1, 0); views();
    return Array.from(F32.subarray(r.p / 4, r.p / 4 + 128));
  }
  const fl0 = n => { const p = fl(n); views(); F32.fill(0, p / 4, p / 4 + n); return p; };

  // ④ 2つの特徴の「ちがいの大きさ」。小さいほど似ている
  const distance = (a, b) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0));

  // まとめて実行。needDesc=false なら場所だけ調べる
  function analyze(src, W, H, needDesc = true) {
    const box = detect(src, W, H); if (!box) return null;
    const pts = landmarks(src, box);
    return { box, pts, desc: needDesc ? descriptor(src, pts, W, H) : null };
  }
  return { load, analyze, distance };
})();
