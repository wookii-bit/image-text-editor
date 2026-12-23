// 디자인 이미지(단색 · 그러데이션 배경의 인쇄체 알파벳 · 숫자)용 글자 바꾸기 엔진
(function () {
  const FONTS = []; // {fam, label, weight, style}
  const SYSTEM = [
    ['Segoe UI', 'Segoe UI', 'Segoe UI Bold'], ['Calibri', 'Calibri', 'Calibri Bold'], ['Georgia', 'Georgia', 'Georgia Bold'],
    ['Verdana', 'Verdana', 'Verdana Bold'], ['Trebuchet MS', 'Trebuchet MS', 'Trebuchet MS Bold'], ['Tahoma', 'Tahoma', 'Tahoma Bold'],
    ['Impact', 'Impact', null], ['Helvetica Neue', 'Helvetica Neue', 'Helvetica Neue Bold'], ['Cambria', 'Cambria', 'Cambria Bold'],
  ];
  async function loadFonts() {
    const jobs = [];
    const add = (label, src, w, s) => {
      const fam = 'f' + jobs.length;
      const face = new FontFace(fam, src);
      jobs.push(face.load().then(() => { document.fonts.add(face); FONTS.push({ fam, label: label + (w === '700' ? ' Bold' : '') + (s === 'italic' ? ' Italic' : '') }); }).catch(() => {}));
    };
    for (const f of window.FONT_FILES) {
      const m = f.match(/^(.*)-latin-(\d+)-(normal|italic)\.woff2$/);
      const label = m[1].split('-').map(x => x[0].toUpperCase() + x.slice(1)).join(' ');
      add(label, `url(fonts/${f})`, m[2], m[3]);
    }
    for (const [label, reg, bold] of SYSTEM) { add(label, `local("${reg}")`, '400', 'normal'); if (bold) add(label, `local("${bold}")`, '700', 'normal'); }
    await Promise.all(jobs);
    FONTS.sort((a, b) => a.label.localeCompare(b.label));
  }

  let SS = 3;
  const big = document.createElement('canvas'), small = document.createElement('canvas');
  const bx = big.getContext('2d', { willReadFrequently: true }), sx = small.getContext('2d', { willReadFrequently: true });
  const mx = document.createElement('canvas').getContext('2d');
  function measure(fam, text) {
    mx.font = `200px ${fam}`; mx.textRendering = 'geometricPrecision';
    const m = mx.measureText(text);
    return { l: -m.actualBoundingBoxLeft / 200, r: m.actualBoundingBoxRight / 200, t: m.actualBoundingBoxAscent / 200, b: m.actualBoundingBoxDescent / 200, adv: m.width / 200 };
  }
  const width = (p, text) => measure(p.fam, text).adv * p.size + p.track * (text.length - 1);
  // 글자 모양(0~1)을 w×h 크기로 그린다. x = 시작점, y = 글자 밑선
  function alphaOf(p, text, w, h, ss) {
    SS = Math.max(1, Math.min(ss || 3, Math.floor(Math.sqrt(12e6 / (w * h)))));
    big.width = w * SS; big.height = h * SS;
    bx.textRendering = 'geometricPrecision'; bx.fillStyle = '#fff'; bx.textBaseline = 'alphabetic';
    bx.font = `${p.size * SS}px ${p.fam}`;
    mx.font = `200px ${p.fam}`; mx.textRendering = 'geometricPrecision';
    const ca = Math.cos(p.ang || 0), sa = Math.sin(p.ang || 0); bx.setTransform(ca, sa, -sa, ca, p.x * SS, p.y * SS);
    for (let i = 0; i < text.length; i++) {
      const adv = (mx.measureText(text.slice(0, i + 1)).width - mx.measureText(text[i]).width) / 200;
      bx.fillText(text[i], (adv * p.size + p.track * i) * SS, 0);
    }
    const src = bx.getImageData(0, 0, w * SS, h * SS).data, out = new Float32Array(w * h), W = w * SS;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) s += src[((y * SS + j) * W + x * SS + i) * 4 + 3];
      out[y * w + x] = s / (255 * SS * SS);
    }
    return out;
  }

  function solve(A, b) { // 작은 연립방정식
    const n = b.length; A = A.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < n; i++) {
      let k = i; for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[k][i])) k = j;
      [A[i], A[k]] = [A[k], A[i]]; const d = A[i][i] || 1e-9;
      for (let j = 0; j < n; j++) if (j !== i) { const f = A[j][i] / d; for (let c = i; c <= n; c++) A[j][c] -= f * A[i][c]; }
    }
    return A.map((r, i) => r[n] / (r[i] || 1e-9));
  }
  function fitBg(px, w, h, ok) { // 배경을 부드러운 색 변화로 맞춘다
    const N = 6, A = Array.from({ length: N }, () => new Array(N).fill(0)), B = [0, 1, 2].map(() => new Array(N).fill(0));
    const base = (x, y) => { const u = x / w - .5, v = y / h - .5; return [1, u, v, u * v, u * u, v * v]; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!ok[i]) continue; const b = base(x, y);
      for (let r = 0; r < N; r++) { for (let c = 0; c < N; c++) A[r][c] += b[r] * b[c]; for (let c = 0; c < 3; c++) B[c][r] += b[r] * px[i * 4 + c]; }
    }
    for (let r = 0; r < N; r++) A[r][r] += 1e-6;
    const k = B.map(b => solve(A, b)), out = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const b = base(x, y); for (let c = 0; c < 3; c++) out[(y * w + x) * 3 + c] = b.reduce((s, v, r) => s + v * k[c][r], 0); }
    return out;
  }
  const med = a => { a.sort((x, y) => x - y); return a[a.length >> 1]; };

  // 글자 줄의 기울기(라디안): 줄 방향으로 눌러 봤을 때 가장 또렷하게 뭉치는 각도
  function tiltOf(pts, hint, span = 25) {
    if (pts.length > 12000) { const k = Math.ceil(pts.length / 12000); pts = pts.filter((_, i) => i % k === 0); }
    const score = d => { const c = Math.cos(d), s = Math.sin(d), m = new Map(); for (const [x, y] of pts) { const k = Math.round(y * c - x * s); m.set(k, (m.get(k) || 0) + 1); } let q = 0; for (const v of m.values()) q += v * v; return q; };
    const D = Math.PI / 180, mid = Math.round((hint || 0) / D); let best = 0, top = score(0) * 1.06;
    for (let d = mid - span; d <= mid + span; d += .5) { const q = score(d * D); if (q > top) { top = q; best = d * D; } }
    if (best) { const c0 = best; for (let k = -4; k <= 4; k++) { const q = score(c0 + k * .1 * D); if (q > top) { top = q; best = c0 + k * .1 * D; } } }
    return Math.abs(best) < .6 * D ? 0 : best;
  }
  // 화면이 멈추지 않게 중간중간 숨을 돌린다
  const ch = new MessageChannel(), waits = []; ch.port1.onmessage = () => waits.shift()(); let last = 0;
  const tick = async () => { if (performance.now() - last > 24) { await new Promise(r => { waits.push(r); ch.port2.postMessage(0); }); last = performance.now(); } };
  // 줄무늬 · 격자 · 물방울 · 곧은 경계선처럼 되풀이되는 디자인 배경이면, 옆의 같은 무늬를 가져와 글자 밑을 채운다. 되풀이되지 않으면 null
  async function repeat(ctx, box, x0, y0, w, h, W, H, g = 14) {
    const bx0 = Math.floor(box.x) - 2, by0 = Math.floor(box.y) - 2, bx1 = Math.ceil(box.x + box.w) + 2, by1 = Math.ceil(box.y + box.h) + 2, bw = bx1 - bx0, bh = by1 - by0, R = 64;
    const X0 = Math.max(0, x0 - Math.min(bw, 900) - R - 30), Y0 = Math.max(0, y0 - bh - R - 30), X1 = Math.min(W, x0 + w + Math.min(bw, 900) + R + 30), Y1 = Math.min(H, y0 + h + bh + R + 30), sw = X1 - X0, sh = Y1 - Y0, d = ctx.getImageData(X0, Y0, sw, sh).data;
    const inBox = (x, y) => x >= bx0 && x < bx1 && y >= by0 && y < by1, at = (x, y) => ((y - Y0) * sw + x - X0) * 4, pts = [];
    for (let k = 0; k < 6000 && pts.length < 420; k++) { const x = bx0 - g + (k * 7919 % (bw + 2 * g)), y = by0 - g + (k * 104729 % (bh + 2 * g)); if (x >= X0 && y >= Y0 && x < X1 && y < Y1 && !inBox(x, y)) pts.push([x, y]); }
    if (pts.length < 80) return null;
    const far = (a, b) => Math.abs(d[a] - d[b]) + Math.abs(d[a + 1] - d[b + 1]) + Math.abs(d[a + 2] - d[b + 2]) > 36;
    // 부드럽게 변하는 색은 무늬가 아니다: 매끈한 면을 맞춰 보고 거기서 벗어난 점만 무늬로 센다
    const base = (x, y) => { const u = (x - x0) / w - .5, v = (y - y0) / h - .5; return [1, u, v, u * v, u * u, v * v]; }; let co;
    for (const lim of [1e9, 120, 60]) { const A = Array.from({ length: 6 }, (_, r) => Array.from({ length: 6 }, (_, c) => r === c ? 1e-6 : 0)), B = [0, 1, 2].map(() => new Array(6).fill(0)), keep = lim > 1e8 ? pts : pts.filter(([x, y]) => off(x, y, d, at(x, y)) < lim); if (keep.length < pts.length * .5) break; for (const [x, y] of keep) { const q = base(x, y), i = at(x, y); for (let r = 0; r < 6; r++) { for (let c = 0; c < 6; c++) A[r][c] += q[r] * q[c]; for (let c = 0; c < 3; c++) B[c][r] += q[r] * d[i + c]; } } co = B.map(t => solve(A, t)); }
    function off(x, y, D, i) { const q = base(x, y); let s = 0; for (let c = 0; c < 3; c++) s += Math.abs(D[i + c] - q.reduce((t, v, r) => t + v * co[c][r], 0)); return s; }
    const odd = pts.filter(([x, y]) => off(x, y, d, at(x, y)) > 36);
    if (odd.length < pts.length * .03 || odd.length < 8) return null;
    // 무늬가 있는 점을 먼저 견주어 아닌 자리는 빨리 버린다
    const set = [...odd.slice(0, 90), ...pts.filter(p => !odd.includes(p)).slice(0, 180)], m0 = Math.min(90, odd.length), got = [], test = (dx, dy) => {
      let s = 0, c = 0; for (let i = 0; i < set.length; i++) { const x = set[i][0] + dx, y = set[i][1] + dy; if (x < X0 || y < Y0 || x >= X1 || y >= Y1 || inBox(x, y)) continue; c++; if (far(at(set[i][0], set[i][1]), at(x, y)) && ++s > m0 * .18) return; }
      if (c > set.length * .5) got.push([s / c, dx, dy]);
    };
    for (const s of [1, -1]) { for (let v = bh; v < bh + R; v++) { for (let u = -R; u <= R; u++) test(u, s * v); await tick(); } if (bw < 900) for (let u = bw; u < bw + R; u++) { for (let v = -R; v <= R; v++) test(s * u, v); await tick(); } }
    if (!got.length) return null; got.sort((a, b) => a[0] - b[0]); const use = got.filter(q => q[0] < got[0][0] + .015).slice(0, 7), out = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
      const i = (y * w + x) * 3 + c, gx = x + x0, gy = y + y0; if (!inBox(gx, gy)) { out[i] = d[at(gx, gy) + c]; continue; }
      const v = []; for (const [, dx, dy] of use) { const X = gx + dx, Y = gy + dy; if (X >= X0 && Y >= Y0 && X < X1 && Y < Y1 && !inBox(X, Y)) v.push(d[at(X, Y) + c]); } if (!v.length) return null; out[i] = med(v);
    }
    let bad = 0, all = 0; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (inBox(x + x0, y + y0)) { all++; if (off(x + x0, y + y0, out, (y * w + x) * 3) > 36) bad++; }
    return bad / all > odd.length / pts.length * 1.6 + .04 ? null : out;
  }
  // 잘못 읽기 쉬운 글자: 하나 빼 보기 · 비슷한 모양으로 바꿔 보기
  const TWIN = { l: 'I1i', I: 'l1', 1: 'lI', i: 'lj', j: 'i', O: '0Q', 0: 'O', S: '5', 5: 'S', 8: 'B', B: '8', f: 'Tt', T: 'fF', t: 'fl', c: 'e', e: 'c', Y: 'V', V: 'Y', Z: '2', 2: 'Z', G: '6', 6: 'G', u: 'n', n: 'u', ',': '.', '.': ',' };
  function variants(t) {
    const o = new Set(); for (let i = 0; i < t.length; i++) { if (i > 1 && i < t.length - 1 && t[i] !== ' ' && t[i - 1] !== ' ') o.add(t.slice(0, i) + ' ' + t.slice(i)); if (t.length > 2) o.add((t.slice(0, i) + t.slice(i + 1)).replace(/\s+/g, ' ').trim()); for (const k of TWIN[t[i]] || '') o.add(t.slice(0, i) + k + t.slice(i + 1)); }
    for (const [a, b] of [['rn', 'm'], ['m', 'rn'], ['vv', 'w'], ['cl', 'd']]) if (t.includes(a)) o.add(t.replace(a, b)); o.delete(t); return [...o];
  }
  // src = 원본 ImageData 전체, box = 글자 상자, 결과 = 지운 배경 + 글꼴 후보
  async function analyze(ctx, box, text, W, H, more) { // more: 글자를 잘못 읽은 것 같을 때 다른 판독을 주는 함수
    const pad = Math.max(3, Math.round(box.h * .22));
    const x0 = Math.max(0, Math.floor(box.x - pad)), y0 = Math.max(0, Math.floor(box.y - pad));
    const w = Math.min(W, Math.ceil(box.x + box.w + pad)) - x0, h = Math.min(H, Math.ceil(box.y + box.h + pad)) - y0;
    const img = ctx.getImageData(x0, y0, w, h), px = img.data, n = w * h;
    // 1. 배경: 가장 흔한 색에서 시작해 글자 · 다른 물체를 빼며 다시 맞춘다
    const hist = new Map();
    for (let i = 0; i < n; i++) { const k = (px[i * 4] >> 5) << 10 | (px[i * 4 + 1] >> 5) << 5 | (px[i * 4 + 2] >> 5); hist.set(k, (hist.get(k) || 0) + 1); }
    const edge = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (y < 2 || y >= h - 2 || x < 2 || x >= w - 2) edge[y * w + x] = 1;
    let ok = edge, bg = fitBg(px, w, h, ok);
    const dev = (i) => Math.hypot(px[i * 4] - bg[i * 3], px[i * 4 + 1] - bg[i * 3 + 1], px[i * 4 + 2] - bg[i * 3 + 2]);
    for (let it = 0; it < 6; it++) {
      const d = Array.from({ length: n }, (_, i) => dev(i)); const lim = [90, 60, 40, 25, 16, 12][it];
      const next = new Uint8Array(n); let c = 0; for (let i = 0; i < n; i++) if (d[i] < lim) { next[i] = 1; c++; }
      if (c < n * .15) break; ok = next; bg = fitBg(px, w, h, ok);
    }
    const ix0 = box.x - x0 - 2, ix1 = box.x + box.w - x0 + 2, iy0 = box.y - y0 - 2, iy1 = box.y + box.h - y0 + 2;
    const tc = Math.cos(box.ang || 0), ts = Math.sin(box.ang || 0), cx = box.x + box.w / 2 - x0, cy = box.y + box.h / 2 - y0, mg = 2 + (box.up || 0) * .12;
    const inside = i => { const x = i % w, y = i / w | 0; if (box.up && (Math.abs((x + .5 - cx) * tc + (y + .5 - cy) * ts) > box.long / 2 + mg || Math.abs((y + .5 - cy) * tc - (x + .5 - cx) * ts) > box.up / 2 + mg)) return false; return x >= ix0 && x < ix1 && y >= iy0 && y < iy1; };
    const pat = await repeat(ctx, box, x0, y0, w, h, W, H) || await repeat(ctx, box, x0, y0, w, h, W, H, 40); if (pat) bg = pat; await tick();
    // 2. 글자색
    const devs = []; for (let i = 0; i < n; i++) if (inside(i)) devs.push([dev(i), i]);
    devs.sort((a, b) => b[0] - a[0]); if (!devs.length || devs[0][0] < 25) throw new Error('이 자리에서 글자를 찾지 못했습니다.');
    const strong = devs.filter(d => d[0] > devs[0][0] * .3), top = strong.slice(0, Math.max(6, strong.length * .4 | 0)).map(d => d[1]);
    const col = [0, 1, 2].map(c => med(top.map(i => px[i * 4 + c])));
    // 3. 글자 모양
    const al = new Float32Array(n), mask = new Uint8Array(n);
    const pts = [];
    for (let i = 0; i < n; i++) {
      if (!inside(i)) continue; let u = 0, v = 0;
      for (let c = 0; c < 3; c++) { const q = col[c] - bg[i * 3 + c]; u += q * (px[i * 4 + c] - bg[i * 3 + c]); v += q * q; }
      const a = Math.max(0, Math.min(1, u / (v || 1))); al[i] = a < .06 ? 0 : a;
      if (a > .5) pts.push([i % w + .5, (i / w | 0) + .5]);
      if (dev(i) > 8) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) { const X = i % w + k, Y = (i / w | 0) + j; if (X >= 0 && Y >= 0 && X < w && Y < h && inside(Y * w + X)) mask[Y * w + X] = 1; }
    }
    // 4. 글자를 지우고 둘레 색으로 메운다
    const fill = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) fill[i * 3 + c] = mask[i] ? bg[i * 3 + c] : px[i * 4 + c];
    if (!pat) for (let it = 0; it < 80; it++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x; if (!mask[i]) continue;
      for (let c = 0; c < 3; c++) fill[i * 3 + c] = (fill[(i - 1) * 3 + c] + fill[(i + 1) * 3 + c] + fill[(i - w) * 3 + c] + fill[(i + w) * 3 + c]) / 4;
    }
    // 5. 글꼴 찾기
    let tot = 0; for (const a of al) tot += a * a;
    const err = (p, ss) => { if (p.size < 4) return 9; const q = alphaOf(p, text, w, h, ss || 2); let s = 0; for (let i = 0; i < n; i++) { const d = q[i] - al[i]; s += d * d; } return s / tot; };
    // 큰 글자는 줄인 그림에서 먼저 고르고, 마지막만 원래 크기로 맞춘다
    const z = Math.max(1, Math.floor(Math.sqrt(n / 14000))), lw = Math.floor(w / z), lh = Math.floor(h / z), low = z > 1 ? new Float32Array(lw * lh) : al; let lt = tot;
    if (z > 1) { for (let y = 0; y < lh * z; y++) for (let x = 0; x < lw * z; x++) low[(y / z | 0) * lw + (x / z | 0)] += al[y * w + x] / (z * z); lt = 0; for (const a of low) lt += a * a; }
    const quick = (p, ss, t = text) => { if (p.size < 4) return 9; const q = alphaOf({ ...p, size: p.size / z, track: p.track / z, x: p.x / z, y: p.y / z }, t, lw, lh, ss || 2); let s = 0; for (let i = 0; i < lw * lh; i++) { const d = q[i] - low[i]; s += d * d; } return s / lt; };
    if (!pts.length) throw new Error('이 자리에서 글자를 찾지 못했습니다.');
    const ang = text.length > 2 ? tiltOf(pts, box.ang) : (box.ang || 0), ca = Math.cos(ang), sa = Math.sin(ang);
    let l = 1e9, r = -1e9, tp = 1e9, b = -1e9;
    for (const [x, y] of pts) { const u = x * ca + y * sa, v = y * ca - x * sa; l = Math.min(l, u - .5); r = Math.max(r, u + .5); tp = Math.min(tp, v - .5); b = Math.max(b, v + .5); }
    const guess = (f, t) => {
      const m = measure(f.fam, t), size = (b - tp) / (m.t + m.b); if (!isFinite(size)) return null;
      const track = t.length > 1 ? ((r - l) - (m.r - m.l) * size) / (t.length - 1) : 0; if (Math.abs(track) > size * .2) return null;
      const p = { fam: f.fam, label: f.label, size, track, ang, x: (l - m.l * size) * ca - (b - m.b * size) * sa, y: (l - m.l * size) * sa + (b - m.b * size) * ca }; p.err = quick(p, 1, t); return p;
    };
    const refine = async (p, rounds, E = err, k0 = 1) => {
      const st = { size: p.size * .02 * k0, track: .25 * k0, x: .5 * k0, y: .5 * k0, ang: .004 * k0 };
      for (let k = 0; k < rounds; k++) {
        let moved = false;
        for (const key of p.ang ? ['size', 'track', 'x', 'y', 'ang'] : ['size', 'track', 'x', 'y']) for (const s of [1, -1]) {
          const q = { ...p, [key]: p[key] + s * st[key] };
          if (key === 'size') q.track -= s * st.size * (width({ ...p, size: 1, track: 0 }, text)) / Math.max(1, text.length - 1);
          q.err = E(q); if (q.err < p.err) { p = q; moved = true; } await tick();
        }
        if (!moved) { for (const key in st) st[key] /= 2; if (st.x < .04) break; }
      }
      return p;
    };
    const search = async () => {
      const cand = []; for (const f of FONTS) { const p = guess(f, text); if (p) cand.push(p); await tick(); }
      cand.sort((a, b) => a.err - b.err); const best = [];
      for (const p of cand.slice(0, 10)) { p.err = quick(p); best.push(await refine(p, 3, quick, Math.min(z, 3))); } best.sort((a, b) => a.err - b.err);
      for (let i = 0; i < Math.min(4, best.length); i++) best[i] = await refine(best[i], 9, quick, Math.min(z, 2)); best.sort((a, b) => a.err - b.err);
      return { cand, best };
    };
    let { cand, best } = await search();
    if (more && (!best.length || best[0].err > .15)) { // 글꼴이 안 맞으면 글자를 잘못 읽었는지 의심해 본다
      const base = ['Arimo', 'Arimo Bold', 'Roboto', 'Open Sans', 'Poppins', 'Tinos'], fs = [...new Set([...best.slice(0, 5).map(q => q.label), ...base])].map(n => FONTS.find(f => f.label === n)).filter(Boolean);
      const rate = async t => { let v = null; for (const f of fs) { const p = guess(f, t); if (p && (!v || p.err < v.err)) v = p; await tick(); } return v; };
      const polish = async (p, t) => { const keep = text; text = t; p = await refine({ ...p, err: quick(p) }, 4, quick, Math.min(z, 3)); text = keep; return p.err; };
      let seen = (await more()).filter(Boolean);
      for (let turn = 0; turn < 2 && (!best.length || best[0].err > .15); turn++) {
        const rated = []; for (const t of new Set([...seen, ...variants(text)])) { const p = t !== text && await rate(t); if (p) rated.push([p.err, t, p]); } seen = [];
        rated.sort((a, b) => a[0] - b[0]); for (const q of rated.splice(6)) q[2] = null; for (const q of rated) q[0] = await polish(q[2], q[1]); rated.sort((a, b) => a[0] - b[0]);
        const before = best.length ? best[0].err : 9; if (!rated.length || rated[0][0] > before * .8) break;
        const was = text; text = rated[0][1]; const s2 = await search(); if (s2.best.length && s2.best[0].err < before * .7) ({ cand, best } = s2); else { text = was; break; }
      }
    }
    if (!best.length) throw new Error('맞는 글꼴을 찾지 못했습니다. 글자 내용이 이미지와 같은지 확인해 주세요.');
    // 크기와 간격은 서로를 가려 주므로 크기를 달리해 몇 번 더 맞춰 본다
    for (let j = 0; j < Math.min(2, best.length) && best[j].err > .02; j++) for (const k of [.96, 1.04, 1.09]) {
      const b0 = best[j], q = { ...b0, size: b0.size * k }; q.track -= (k - 1) * b0.size * width({ ...b0, size: 1, track: 0 }, text) / Math.max(1, text.length - 1);
      q.err = quick(q); const y = await refine(q, 10, quick, Math.min(z, 3)); if (y.err < best[j].err) best[j] = y;
    }
    best.sort((a, b) => a.err - b.err); best[0].err = err(best[0]); best[0] = await refine(best[0], 14, err, z > 1 ? 1 : .5); if (best[0].err > .02) for (const k of [.985, 1.015]) { const b0 = best[0], q = { ...b0, size: b0.size * k }; q.track -= (k - 1) * b0.size * width({ ...b0, size: 1, track: 0 }, text) / Math.max(1, text.length - 1); q.err = err(q); const y = await refine(q, 8, err, .6); if (y.err < best[0].err) best[0] = y; }
    best[0].err = err(best[0], 3);
    // 6. 글자색을 겹친 모양 기준으로 다시 맞춘다
    const a0 = alphaOf(best[0], text, w, h), num = [0, 0, 0]; let den = 0;
    for (let i = 0; i < n; i++) if (a0[i] > .85) { den += a0[i]; for (let c = 0; c < 3; c++) num[c] += px[i * 4 + c] * 1; }
    let cnt = 0; for (let i = 0; i < n; i++) if (a0[i] > .85) cnt++;
    const color = cnt > 12 && best[0].err < .12 ? num.map(v => v / cnt) : col;
    const all = [...best, ...cand.filter(c => !best.some(q => q.fam === c.fam))];
    return { x0, y0, w, h, fill, mask, al, px: Uint8ClampedArray.from(px), fits: all, old: text, color: color.map(Math.round), refine, pat: !!pat };
  }

  function place(an, e, W, H, ds = 0, dg = 0) { // 새 글자가 놓일 자리와 모양
    const f = an.fits.find(q => q.fam === e.fam), p = { ...f, size: f.size * e.scale, track: f.track + e.track };
    const d = width(f, an.old) - width(p, e.text);
    const sh = e.align === 'right' ? d : e.align === 'center' ? d / 2 : 0, ca = Math.cos(p.ang), sa = Math.sin(p.ang);
    const X = an.x0 + f.x + sh * ca, Y = an.y0 + f.y + sh * sa + e.dy, m = p.size, L = width(p, e.text) + m;
    const cs = [[-m, -m * 1.3], [L, -m * 1.3], [-m, m * .6], [L, m * .6]].map(([u, v]) => [X + u * ca - v * sa, Y + u * sa + v * ca]), xs = cs.map(q => q[0]), ys = cs.map(q => q[1]);
    const rx = Math.max(0, Math.floor(Math.min(...xs))), ry = Math.max(0, Math.floor(Math.min(...ys))), rw = Math.min(W, Math.ceil(Math.max(...xs))) - rx, rh = Math.min(H, Math.ceil(Math.max(...ys))) - ry;
    if (rw <= 0 || rh <= 0 || !e.text) return null;
    const cal = calibrate(an, e.fam), col = e.color.every((v, c) => v === an.color[c]) ? cal.color : e.color;
    return { rx, ry, rw, rh, col, a: shape(alphaOf({ ...p, x: X - rx, y: Y - ry }, e.text, rw, rh), rw, rh, Math.max(0, cal.s - ds), cal.g * Math.pow(2, -dg)) };
  }
  // 글자 모양을 s 만큼 흐리게, g 만큼 굵기를 바꾼다
  function shape(a, w, h, s, g) {
    let b = a;
    if (s) {
      const R = Math.ceil(s * 3), k = []; let t = 0; for (let i = -R; i <= R; i++) { const v = Math.exp(-i * i / (2 * s * s)); k.push(v); t += v; }
      const m = new Float32Array(w * h); b = new Float32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let i = -R; i <= R; i++) if (x + i >= 0 && x + i < w) v += a[y * w + x + i] * k[i + R]; m[y * w + x] = v / t; }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let i = -R; i <= R; i++) if (y + i >= 0 && y + i < h) v += m[(y + i) * w + x] * k[i + R]; b[y * w + x] = v / t; }
    }
    return g === 1 ? b : b.map(v => v > 0 ? Math.pow(v, g) : 0);
  }
  // 원본 글자와 겹쳐 보며 선명도 · 굵기 · 색을 잰다
  function calibrate(an, fam) {
    an.cal = an.cal || {}; if (an.cal[fam]) return an.cal[fam];
    const a0 = alphaOf(an.fits.find(q => q.fam === fam), an.old, an.w, an.h), n = an.w * an.h, hop = Math.max(1, Math.floor(n / 40000)) | 1; let best = { err: 1e9 }, before = 0, tot = 0;
    for (let i = 0; i < n; i++) { before += (a0[i] - an.al[i]) ** 2; tot += an.al[i] ** 2; }
    for (const s of [0, .3, .4, .5, .6, .75, .9, 1.1]) { const b = shape(a0, an.w, an.h, s, 1); for (const g of [.55, .65, .75, .85, 1, 1.15, 1.3, 1.5]) { let r = 0; for (let i = 0; i < n; i += hop) if (b[i] > 0 || an.al[i] > 0) { const d = (b[i] > 0 ? Math.pow(b[i], g) : 0) - an.al[i]; r += d * d; } if (r * hop < best.err) best = { err: r * hop, s, g }; } }
    const a = shape(a0, an.w, an.h, best.s, best.g), u = [0, 0, 0]; let q = 0;
    for (let i = 0; i < n; i++) if (a[i] > .5) { q += a[i] * a[i]; for (let c = 0; c < 3; c++) u[c] += a[i] * (an.px[i * 4 + c] - an.fill[i * 3 + c] * (1 - a[i])); }
    return an.cal[fam] = { s: best.s, g: best.g, color: q > 5 && best.err / tot < .25 ? u.map(v => Math.max(0, Math.min(255, Math.round(v / q)))) : an.color, before: before / tot, after: best.err / tot };
  }
  // 칠한 곳: 바꾼 글자는 그대로 두고 원본 글자 · 배경과 같아 보이게 다시 그린다
  function match(ctx, op, an, e, W, H) {
    const { x0, y0, w, h } = op, n = w * h, g = place(an, e, W, H, op.ds, op.dg), zone = new Uint8Array(n), hit = new Uint8Array(n);
    for (let y = 0; y < an.h; y++) for (let x = 0; x < an.w; x++) if (an.mask[y * an.w + x]) { const X = x + an.x0 - x0, Y = y + an.y0 - y0; if (X >= 0 && Y >= 0 && X < w && Y < h) hit[Y * w + X] = 1; }
    const a = g && g.a, at = new Float32Array(n);
    if (g) for (let y = 0; y < g.rh; y++) for (let x = 0; x < g.rw; x++) { const v = a[y * g.rw + x]; if (v < .004) continue; const X = x + g.rx - x0, Y = y + g.ry - y0; if (X >= 0 && Y >= 0 && X < w && Y < h) { at[Y * w + X] = v; hit[Y * w + X] = 1; } }
    for (let i = 0; i < n; i++) if (hit[i]) { const X = i % w, Y = i / w | 0; for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) { const u = X + k, v = Y + j; if (u >= 0 && v >= 0 && u < w && v < h && op.mask[v * w + u]) zone[v * w + u] = 1; } }
    if (an.pat) { // 무늬 배경은 이어 그려 둔 무늬를 그대로 쓴다
      const im = ctx.getImageData(x0, y0, w, h);
      for (let i = 0; i < n; i++) if (zone[i]) { const X = i % w + x0 - an.x0, Y = (i / w | 0) + y0 - an.y0; if (X < 0 || Y < 0 || X >= an.w || Y >= an.h) { zone[i] = 0; continue; } for (let c = 0; c < 3; c++) im.data[i * 4 + c] = Math.round(an.fill[(Y * an.w + X) * 3 + c]); }
      ctx.putImageData(im, x0, y0);
    } else heal(ctx, null, { x0, y0, w, h, mask: zone, mode: 'fill', skip: hit });
    if (!g) return; const im = ctx.getImageData(x0, y0, w, h), col = g.col;
    for (let i = 0; i < n; i++) if (zone[i] && at[i]) for (let c = 0; c < 3; c++) im.data[i * 4 + c] = Math.round(im.data[i * 4 + c] * (1 - at[i]) + col[c] * at[i]);
    ctx.putImageData(im, x0, y0);
  }
  // 배경을 지운 자리에 새 글자를 그린다
  function apply(ctx, an, e, W, H) {
    const im = ctx.getImageData(an.x0, an.y0, an.w, an.h);
    for (let i = 0; i < an.w * an.h; i++) if (an.mask[i]) for (let c = 0; c < 3; c++) im.data[i * 4 + c] = Math.round(an.fill[i * 3 + c]);
    ctx.putImageData(im, an.x0, an.y0);
    const g = place(an, e, W, H); if (!g) return; const { rx, ry, rw, rh, a, col } = g, o = ctx.getImageData(rx, ry, rw, rh);
    for (let i = 0; i < rw * rh; i++) if (a[i]) for (let c = 0; c < 3; c++) o.data[i * 4 + c] = Math.round(o.data[i * 4 + c] * (1 - a[i]) + col[c] * a[i]);
    ctx.putImageData(o, rx, ry);
  }
  // 칠한 곳(mask)을 다듬는다. fill = 주변 색으로 메우기, soft = 경계 부드럽게, orig = 원본으로
  function heal(ctx, octx, op) {
    const { x0, y0, w, h, mask, mode } = op, im = ctx.getImageData(x0, y0, w, h), px = im.data, n = w * h;
    if (mode === 'orig') { const o = octx.getImageData(x0, y0, w, h).data; for (let i = 0; i < n; i++) if (mask[i]) for (let c = 0; c < 3; c++) px[i * 4 + c] = o[i * 4 + c]; }
    else if (mode === 'soft') {
      let a = Float32Array.from(px); 
      for (let it = 0; it < 2; it++) { const b = a.slice(); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (mask[i]) for (let c = 0; c < 3; c++) { let s = 0; for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) s += a[(i + j * w + k) * 4 + c] * (2 - Math.abs(j)) * (2 - Math.abs(k)); b[i * 4 + c] = s / 16; } } a = b; }
      for (let i = 0; i < n; i++) if (mask[i]) for (let c = 0; c < 3; c++) px[i * 4 + c] = Math.round(a[i * 4 + c]);
    } else {
      // 둘레의 배경색만 골라(옆 글자는 빼고) 안쪽으로 이어 붙인다
      let ok = new Uint8Array(n), cnt = 0; for (let i = 0; i < n; i++) if (!mask[i] && !(op.skip && op.skip[i])) { ok[i] = 1; cnt++; }
      if (!cnt) return; const free = ok;
      for (const lim of [70, 40, 25, 18]) { const bg = fitBg(px, w, h, ok), nx = new Uint8Array(n); let k = 0; for (let i = 0; i < n; i++) if (free[i] && Math.hypot(px[i * 4] - bg[i * 3], px[i * 4 + 1] - bg[i * 3 + 1], px[i * 4 + 2] - bg[i * 3 + 2]) < lim) { nx[i] = 1; k++; } if (k < cnt * .2) break; ok = nx; }
      const lv = [{ w, h, v: new Float32Array(n * 3), a: Float32Array.from(ok) }];
      for (let i = 0; i < n; i++) if (ok[i]) for (let c = 0; c < 3; c++) lv[0].v[i * 3 + c] = px[i * 4 + c];
      while (lv.at(-1).w > 1 || lv.at(-1).h > 1) {
        const p = lv.at(-1), W = Math.ceil(p.w / 2), H = Math.ceil(p.h / 2), q = { w: W, h: H, v: new Float32Array(W * H * 3), a: new Float32Array(W * H) };
        for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const i = y * p.w + x, j = (y >> 1) * W + (x >> 1); if (p.a[i]) { q.a[j] += p.a[i]; for (let c = 0; c < 3; c++) q.v[j * 3 + c] += p.v[i * 3 + c] * p.a[i]; } }
        for (let j = 0; j < W * H; j++) if (q.a[j]) { for (let c = 0; c < 3; c++) q.v[j * 3 + c] /= q.a[j]; q.a[j] = 1; } lv.push(q);
      }
      for (let l = lv.length - 2; l >= 0; l--) {
        const p = lv[l], q = lv[l + 1], hole = []; for (let i = 0; i < p.w * p.h; i++) if (!p.a[i]) { hole.push(i); const j = ((i / p.w | 0) >> 1) * q.w + (i % p.w >> 1); for (let c = 0; c < 3; c++) p.v[i * 3 + c] = q.v[j * 3 + c]; }
        for (let it = 0; it < 24; it++) for (const i of hole) { const x = i % p.w, y = i / p.w | 0, L = x ? i - 1 : i, R = x < p.w - 1 ? i + 1 : i, U = y ? i - p.w : i, D = y < p.h - 1 ? i + p.w : i; for (let c = 0; c < 3; c++) p.v[i * 3 + c] = (p.v[L * 3 + c] + p.v[R * 3 + c] + p.v[U * 3 + c] + p.v[D * 3 + c]) / 4; }
      }
      for (let i = 0; i < n; i++) if (mask[i]) for (let c = 0; c < 3; c++) px[i * 4 + c] = Math.round(lv[0].v[i * 3 + c]);
    }
    ctx.putImageData(im, x0, y0);
  }
  window.Engine = { FONTS, loadFonts, analyze, apply, heal, match, calibrate, tiltOf };
})();
