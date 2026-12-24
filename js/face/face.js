// ============================================================
// 顔を見分ける計算 (face.js)
//   カメラの画像 → ①顔を見つける → ②468か所の点の位置を調べる
//                → ③長さの比率をはかる → ④登録した顔の比率とくらべる
// ①②は MediaPipe (Google) の学習済みモデルを使う。
// ③④はふつうの計算で、「だれの顔か」を学習したモデルは使っていない。
// すべて端末の中だけで計算する。画像は外に送らない。
// ============================================================
const Face = (() => {
  let X, U8, F32, base = 0, nets;
  const views = () => { U8 = new Uint8Array(X.memory.buffer); F32 = new Float32Array(X.memory.buffer); };
  const fl = n => X.alloc(n * 4);

  // url: model.bin の場所。中身は [3つの長さ][計算エンジン(速い版)][同(古い端末用)][計算の順番][圧縮した重み]
  async function load(url) {
    if (nets) return;
    const res = await fetch(url);
    if (!res.ok) throw new Error('モデルを読み込めませんでした');
    const file = new Uint8Array(await res.arrayBuffer()), [n1, n2, n3] = new Uint32Array(file.buffer, 0, 3);
    const engine = async (from, to) => (await WebAssembly.instantiate(file.slice(from, to))).instance.exports;
    try { X = await engine(12, 12 + n1); } catch { X = await engine(12 + n1, 12 + n1 + n2); }
    const h = 12 + n1 + n2 + 3 & ~3, plan = JSON.parse(new TextDecoder().decode(file.subarray(h, h + n3)));
    const raw = file.subarray(h + n3); let p = 0;
    X.mem_reset(0);
    const floats = (n, room = n) => { const a = fl(room); views(); U8.set(raw.subarray(p, p += n * 4), a); return a; };
    // 圧縮された重みを1層ずつ展開する
    const layer = (nin, co, bits, block) => {
      const wide = block ? co + 15 & ~15 : co, W = fl(nin * wide), S = fl(co), at = p; p += co * 4;
      const B = floats(co, wide), mark = X.alloc(0), n = Math.ceil(nin * co * bits / 8), Q = X.alloc(n); views();
      U8.set(raw.subarray(at, at + co * 4), S); U8.set(raw.subarray(p, p += n), Q); p = p + 3 & ~3;
      X.unpack(Q, S, nin, co, bits, block, W); X.mem_reset(mark);
      return { W, B };
    };
    for (const net of Object.values(plan)) {
      const ch = { 0: 3 };                 // それぞれの途中結果のチャンネル数
      for (const o of net.ops) {
        const [kind, a, b, k] = o;
        if (kind === 'c') { o.w = layer(k * k * ch[a], o[6], o[7], 1); ch[b] = o[6]; }
        else if (kind === 'd') { o.w = layer(k * k, ch[a], 8, 0); ch[b] = ch[a]; }
        else if (kind === 'p') { o.w = floats(ch[a]); ch[b] = ch[a]; }
        else if (kind === 'r') { o.w = fl(ch[a]); views(); F32.fill(0, o.w / 4, o.w / 4 + ch[a]); ch[b] = ch[a]; }
        else if (kind === 'a') ch[o[3]] = Math.max(ch[a], ch[b]);
        else ch[b] = ch[a];
      }
    }
    if (p !== raw.length) throw new Error('モデルの長さが合いません');
    base = X.alloc(0); nets = plan;
  }

  // 計算の順番どおりに層を計算する。t = {p:場所, n:縦横の大きさ, c:チャンネル数}
  function run(net, first) {
    const T = { 0: first };
    for (const o of net.ops) {
      const [kind, a, b, k, s, same] = o, t = T[a];
      if (kind === 'c' || kind === 'd') {
        const n = same ? Math.ceil(t.n / s) : (t.n - k) / s + 1 | 0, pad = same ? Math.max((n - 1) * s + k - t.n, 0) >> 1 : 0, c = kind === 'c' ? o[6] : t.c, q = fl(n * n * c);
        if (kind === 'c') X.conv(t.p, t.n, t.n, t.c, o.w.W, o.w.B, k, s, pad, n, n, c, q); else X.dw(t.p, t.n, t.n, c, o.w.W, o.w.B, k, s, pad, n, n, q);
        T[b] = { p: q, n, c };
      } else if (kind === 'p' || kind === 'r') { X.prelu(t.p, o.w, t.n * t.n, t.c); T[b] = t; }
      else if (kind === 'a') { let u = T[b], v = t; if (v.c > u.c) [u, v] = [v, u]; const q = fl(u.n * u.n * u.c); X.add(v.p, v.c, u.p, u.c, q, u.n * u.n); T[o[3]] = { p: q, n: u.n, c: u.c }; }
      else { const n = t.n / 2, q = fl(n * n * t.c); X.maxpool(t.p, t.n, t.n, t.c, 2, 2, n, n, q); T[b] = { p: q, n, c: t.c }; }
    }
    views();
    return net.out.map(i => F32.subarray(T[i].p / 4, T[i].p / 4 + T[i].n * T[i].n * T[i].c));
  }

  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  // 絵を size×size にして数値の並びに変える。draw で描き方を指定
  function input(size, mean, draw) {
    cv.width = cv.height = size; cx.fillStyle = '#000'; cx.fillRect(0, 0, size, size); draw(cx);
    const px = cx.getImageData(0, 0, size, size).data;
    X.mem_reset(base); const q = X.alloc(px.length), o = fl(size * size * 3); views(); U8.set(px, q);
    X.prep(q, size * size, mean, mean, mean, o); return { p: o, n: size, c: 3 };
  }
  const sig = v => 1 / (1 + Math.exp(-v));

  // ① いちばん大きく写っている顔をさがす
  function detect(src, W, H) {
    const N = 128, sc = N / Math.max(W, H), dx = (N - W * sc) / 2, dy = (N - H * sc) / 2;
    const [s16, s8, b16, b8] = run(nets.detect, input(N, 127.5, c => c.drawImage(src, dx, dy, W * sc, H * sc)));
    let best = null;
    for (const [S, B, g, k] of [[s16, b16, 16, 2], [s8, b8, 8, 6]]) for (let i = 0; i < S.length; i++) {
      const score = sig(S[i]); if (score < .5) continue;
      const cell = i / k | 0, ax = (cell % g + .5) / g * N, ay = ((cell / g | 0) + .5) / g * N, o = i * 16;
      const at = j => [(B[o + j] + ax - dx) / sc, (B[o + j + 1] + ay - dy) / sc];
      const size = B[o + 2] / sc, rank = score * size;
      if (!best || rank > best.rank) best = { rank, score, center: at(0), size, eyeR: at(4), eyeL: at(6) };
    }
    return best;
  }

  // ② 顔の468か所の点の位置を、奥行きもふくめて調べる
  function mesh(src, W, H, [mx, my], size, angle) {
    const N = 192, k = N / size, c = Math.cos(angle) * k, s = Math.sin(angle) * k;
    // 顔がまっすぐになるように回してから切り抜く
    const [P, F] = run(nets.mesh, input(N, 0, g => { g.setTransform(c, -s, s, c, N / 2 - c * mx - s * my, N / 2 + s * mx - c * my); g.drawImage(src, 0, 0, W, H); g.setTransform(1, 0, 0, 1, 0, 0); }));
    const pts = [], q = k * k;
    for (let i = 0; i < 468; i++) { const x = P[3 * i] - N / 2, y = P[3 * i + 1] - N / 2; pts.push([mx + (c * x - s * y) / q, my + (s * x + c * y) / q, P[3 * i + 2] / k]); }
    return { pts, score: F[0] };
  }
  const turn = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  function analyze(src, W, H) {
    const d = detect(src, W, H); if (!d) return null;
    let m = mesh(src, W, H, d.center, d.size * 1.5, turn(d.eyeR, d.eyeL));
    // 見つけた点を使って切り抜きをそろえ、もう一度調べると正確になる
    const box = p => { const x = p.map(q => q[0]), y = p.map(q => q[1]), a = Math.min(...x), b = Math.min(...y); return { x: a, y: b, w: Math.max(...x) - a, h: Math.max(...y) - b }; };
    const b = box(m.pts);
    m = mesh(src, W, H, [b.x + b.w / 2, b.y + b.h / 2], Math.max(b.w, b.h) * 1.5, turn(m.pts[33], m.pts[263]));
    return m.score > 0 ? { box: box(m.pts), pts: m.pts } : null;
  }

  // ③ はかる場所。長さは「顔の幅を100としたとき」の値にする
  //   lines: はかる線 [[始まりの点], [終わりの点]]。点が複数あるときは、そのまん中を使う。線が2本なら平均する
  //   range: 同じ人でもこのくらいはずれる、という目安。小さいほど、わずかなちがいも見のがさない
  const EYE_R = [33, 133], EYE_L = [362, 263], MOUTH = [61, 291];
  const MEASURES = [
    { name: '顔の長さ',       range: 4.0,  lines: [[[10], [152]]] },
    { name: 'あごの幅',       range: 0.9,  lines: [[[172], [397]]] },
    { name: '目と目の間',     range: 0.8,  lines: [[EYE_R, EYE_L]] },
    { name: '目の横幅',       range: 0.35, lines: [[[33], [133]], [[362], [263]]] },
    { name: 'まゆから目まで', range: 0.85, lines: [[[105], EYE_R], [[334], EYE_L]] },
    { name: '鼻の長さ',       range: 1.4,  lines: [[[168], [2]]] },
    { name: '鼻の幅',         range: 1.2,  lines: [[[129], [358]]] },
    { name: '目から口まで',   range: 2.5,  lines: [[[...EYE_R, ...EYE_L], MOUTH]] },
    { name: '口の幅',         range: 3.2,  lines: [[[61], [291]]] },
  ];
  const middle = (pts, ids) => [0, 1, 2].map(k => ids.reduce((s, i) => s + pts[i][k], 0) / ids.length);
  const length = (pts, a, b) => Math.hypot(...middle(pts, a).map((v, k) => v - middle(pts, b)[k]));   // 奥行きもふくめた長さ
  function measure(pts) {
    const width = length(pts, [234], [454]);
    return MEASURES.map(m => m.lines.reduce((s, [a, b]) => s + length(pts, a, b), 0) / m.lines.length / width * 100);
  }
  // 何回かはかった値の平均
  const average = list => list[0].map((_, k) => list.reduce((s, v) => s + v[k], 0) / list.length);

  // 顔が正面からどれだけ横を向いているか (度)
  const sideways = pts => Math.abs(Math.atan2(pts[454][2] - pts[234][2], Math.hypot(pts[454][0] - pts[234][0], pts[454][1] - pts[234][1]))) * 180 / Math.PI;

  // ④ 似ている度 (0〜100)。それぞれの場所のずれが range の何倍かを調べ、その平均が大きいほど点を引く
  const STRICT = 40;                       // ずれの平均が range と同じとき、何点引くか
  function similarity(a, b) {
    const gap = MEASURES.reduce((s, m, k) => s + Math.abs(a[k] - b[k]) / m.range, 0) / MEASURES.length;
    return Math.max(0, Math.round(100 - STRICT * gap));
  }
  return { load, analyze, measure, average, sideways, similarity, MEASURES };
})();
