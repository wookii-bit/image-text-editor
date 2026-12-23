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

  const SS = 3;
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
  function alphaOf(p, text, w, h) {
    big.width = w * SS; big.height = h * SS;
    bx.textRendering = 'geometricPrecision'; bx.fillStyle = '#fff'; bx.textBaseline = 'alphabetic';
    bx.font = `${p.size * SS}px ${p.fam}`;
    mx.font = `200px ${p.fam}`; mx.textRendering = 'geometricPrecision';
    for (let i = 0; i < text.length; i++) {
      const adv = (mx.measureText(text.slice(0, i + 1)).width - mx.measureText(text[i]).width) / 200;
      bx.fillText(text[i], (p.x + adv * p.size + p.track * i) * SS, p.y * SS);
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

  // src = 원본 ImageData 전체, box = 글자 상자, 결과 = 지운 배경 + 글꼴 후보
  function analyze(ctx, box, text, W, H) {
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
    const inside = i => { const x = i % w, y = i / w | 0; return x >= ix0 && x < ix1 && y >= iy0 && y < iy1; };
    // 2. 글자색
    const devs = []; for (let i = 0; i < n; i++) if (inside(i)) devs.push([dev(i), i]);
    devs.sort((a, b) => b[0] - a[0]); if (!devs.length || devs[0][0] < 25) throw new Error('이 자리에서 글자를 찾지 못했습니다.');
    const strong = devs.filter(d => d[0] > devs[0][0] * .3), top = strong.slice(0, Math.max(6, strong.length * .4 | 0)).map(d => d[1]);
    const col = [0, 1, 2].map(c => med(top.map(i => px[i * 4 + c])));
    // 3. 글자 모양
    const al = new Float32Array(n), mask = new Uint8Array(n);
    let l = 1e9, r = -1, t = 1e9, b = -1;
    for (let i = 0; i < n; i++) {
      if (!inside(i)) continue; let u = 0, v = 0;
      for (let c = 0; c < 3; c++) { const q = col[c] - bg[i * 3 + c]; u += q * (px[i * 4 + c] - bg[i * 3 + c]); v += q * q; }
      const a = Math.max(0, Math.min(1, u / (v || 1))); al[i] = a < .06 ? 0 : a;
      if (a > .5) { const x = i % w, y = i / w | 0; l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = Math.max(b, y + 1); }
      if (dev(i) > 8) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) { const X = i % w + k, Y = (i / w | 0) + j; if (X >= 0 && Y >= 0 && X < w && Y < h && inside(Y * w + X)) mask[Y * w + X] = 1; }
    }
    // 4. 글자를 지우고 둘레 색으로 메운다
    const fill = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) fill[i * 3 + c] = mask[i] ? bg[i * 3 + c] : px[i * 4 + c];
    for (let it = 0; it < 80; it++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x; if (!mask[i]) continue;
      for (let c = 0; c < 3; c++) fill[i * 3 + c] = (fill[(i - 1) * 3 + c] + fill[(i + 1) * 3 + c] + fill[(i - w) * 3 + c] + fill[(i + w) * 3 + c]) / 4;
    }
    // 5. 글꼴 찾기
    let tot = 0; for (const a of al) tot += a * a;
    const err = p => { if (p.size < 4) return 9; const q = alphaOf(p, text, w, h); let s = 0; for (let i = 0; i < n; i++) { const d = q[i] - al[i]; s += d * d; } return s / tot; };
    const cand = [];
    for (const f of FONTS) {
      const m = measure(f.fam, text), size = (b - t) / (m.t + m.b); if (!isFinite(size)) continue;
      const track = text.length > 1 ? ((r - l) - (m.r - m.l) * size) / (text.length - 1) : 0;
      if (Math.abs(track) > size * .2) continue;
      const p = { fam: f.fam, label: f.label, size, track, x: l - m.l * size, y: b - m.b * size }; p.err = err(p); cand.push(p);
    }
    if (!cand.length) throw new Error('맞는 글꼴을 찾지 못했습니다. 글자 내용이 이미지와 같은지 확인해 주세요.');
    cand.sort((a, b) => a.err - b.err);
    const refine = (p, rounds) => {
      let st = { size: p.size * .02, track: .25, x: .5, y: .5 };
      for (let k = 0; k < rounds; k++) {
        let moved = false;
        for (const key of ['size', 'track', 'x', 'y']) for (const s of [1, -1]) {
          const q = { ...p, [key]: p[key] + s * st[key] };
          if (key === 'size') q.track -= s * st.size * (width({ ...p, size: 1, track: 0 }, text)) / Math.max(1, text.length - 1);
          q.err = err(q); if (q.err < p.err) { p = q; moved = true; }
        }
        if (!moved) { for (const key in st) st[key] /= 2; if (st.x < .04) break; }
      }
      return p;
    };
    const best = cand.slice(0, 8).map(p => refine(p, 9)).sort((a, b) => a.err - b.err);
    // 크기와 간격은 서로를 가려 주므로 크기를 달리해 몇 번 더 맞춰 본다
    for (let j = 0; j < Math.min(3, best.length); j++) for (const k of [.96, 1.03, 1.06, 1.1]) {
      const b0 = best[j], q = { ...b0, size: b0.size * k }; q.track -= (k - 1) * b0.size * width({ ...b0, size: 1, track: 0 }, text) / Math.max(1, text.length - 1);
      q.err = err(q); const z = refine(q, 9); if (z.err < best[j].err) best[j] = z;
    }
    best.sort((a, b) => a.err - b.err); best[0] = refine(best[0], 14);
    // 6. 글자색을 겹친 모양 기준으로 다시 맞춘다
    const a0 = alphaOf(best[0], text, w, h), num = [0, 0, 0]; let den = 0;
    for (let i = 0; i < n; i++) if (a0[i] > .85) { den += a0[i]; for (let c = 0; c < 3; c++) num[c] += px[i * 4 + c] * 1; }
    let cnt = 0; for (let i = 0; i < n; i++) if (a0[i] > .85) cnt++;
    const color = cnt > 12 && best[0].err < .12 ? num.map(v => v / cnt) : col;
    const all = [...best, ...cand.filter(c => !best.some(q => q.fam === c.fam))];
    return { x0, y0, w, h, fill, mask, fits: all, old: text, color: color.map(Math.round), refine };
  }

  // 배경을 지운 자리에 새 글자를 그린다
  function apply(ctx, an, e, W, H) {
    const im = ctx.getImageData(an.x0, an.y0, an.w, an.h);
    for (let i = 0; i < an.w * an.h; i++) if (an.mask[i]) for (let c = 0; c < 3; c++) im.data[i * 4 + c] = Math.round(an.fill[i * 3 + c]);
    ctx.putImageData(im, an.x0, an.y0);
    const f = an.fits.find(q => q.fam === e.fam), p = { ...f, size: f.size * e.scale, track: f.track + e.track };
    const d = width(f, an.old) - width(p, e.text);
    const X = an.x0 + f.x + (e.align === 'right' ? d : e.align === 'center' ? d / 2 : 0), Y = an.y0 + f.y + e.dy;
    const m = Math.ceil(p.size), rx = Math.max(0, Math.floor(X - m)), ry = Math.max(0, Math.floor(Y - p.size * 1.3));
    const rw = Math.min(W, Math.ceil(X + width(p, e.text) + m)) - rx, rh = Math.min(H, Math.ceil(Y + p.size * .6)) - ry;
    if (rw <= 0 || rh <= 0 || !e.text) return;
    const a = alphaOf({ ...p, x: X - rx, y: Y - ry }, e.text, rw, rh), o = ctx.getImageData(rx, ry, rw, rh);
    for (let i = 0; i < rw * rh; i++) if (a[i]) for (let c = 0; c < 3; c++) o.data[i * 4 + c] = Math.round(o.data[i * 4 + c] * (1 - a[i]) + e.color[c] * a[i]);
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
      let ok = new Uint8Array(n), cnt = 0; for (let i = 0; i < n; i++) if (!mask[i]) { ok[i] = 1; cnt++; }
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
  window.Engine = { FONTS, loadFonts, analyze, apply, heal };
})();
