const $ = id => document.getElementById(id);
const c = $('c'), ctx = c.getContext('2d', { willReadFrequently: true }), org = document.createElement('canvas'), octx = org.getContext('2d', { willReadFrequently: true });
let segs = [], cur = null, order = [], drawing = false, name = 'image', worker = null, ticket = 0, copyNo = 0, z = 1, trash = null;
const say = t => { $('msg').textContent = t || ''; };
const ready = Engine.loadFonts();
const hex = a => '#' + a.map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');

function render() {
  ctx.drawImage(org, 0, 0);
  for (const s of order) s.heal ? s.heal.segs.forEach(q => q.edit && Engine.match(ctx, s.heal, q.an, q.edit, c.width, c.height)) : Engine.apply(ctx, s.an, s.edit, c.width, c.height);
  $('reset').disabled = $('save').disabled = $('copy').disabled = $('cmp').disabled = !order.length; $('undo').disabled = !order.length && !trash;
}
async function getWorker() {
  if (!worker) worker = Tesseract.createWorker('eng', 1, { workerPath: 'vendor/worker.min.js', corePath: 'vendor', langPath: 'vendor' }).catch(e => { worker = null; throw e; });
  return worker;
}
// 기운 이미지를 똑바로 세운다. 잘리는 곳 없이 넓혀 돌리고, 늘어난 가장자리는 바탕색으로 채운 뒤 빈 만큼 다시 줄인다
function level(src, W, H, deg) {
  const e = octx.getImageData(0, 0, W, H).data, ch = [[], [], []]; for (let i = 0; i < 400; i++) { const f = i / 400, P = [[f * W, 0], [f * W, H - 1], [0, f * H], [W - 1, f * H]][i % 4], j = ((P[1] | 0) * W + (P[0] | 0)) * 4; for (let q = 0; q < 3; q++) ch[q].push(e[j + q]); }
  const bg = ch.map(v => v.sort((a, b) => a - b)[200]), a = -deg * Math.PI / 180, C = Math.abs(Math.cos(a)), S = Math.abs(Math.sin(a)), w = Math.ceil(W * C + H * S), h = Math.ceil(H * C + W * S), t = document.createElement('canvas'), x = t.getContext('2d', { willReadFrequently: true });
  t.width = w; t.height = h; x.fillStyle = `rgb(${bg})`; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high'; x.translate(w / 2, h / 2); x.rotate(a); x.drawImage(src, -W / 2, -H / 2, W, H);
  const d = x.getImageData(0, 0, w, h).data, plain = (x0, y0, dx, dy, n) => { let odd = 0; for (let i = 0; i < n; i++) { const j = ((y0 + dy * i) * w + x0 + dx * i) * 4; if (Math.abs(d[j] - bg[0]) + Math.abs(d[j + 1] - bg[1]) + Math.abs(d[j + 2] - bg[2]) > 24) odd++; } return odd === 0; };
  const mx = Math.max(0, (w - W) >> 1), my = Math.max(0, (h - H) >> 1); let l = 0, r = 0, u = 0, b = 0;
  while (l < mx && plain(l, 0, 0, 1, h)) l++; while (r < mx && plain(w - 1 - r, 0, 0, 1, h)) r++; while (u < my && plain(0, u, 1, 0, w)) u++; while (b < my && plain(0, h - 1 - b, 1, 0, w)) b++;
  c.width = org.width = w - l - r; c.height = org.height = h - u - b; octx.drawImage(t, -l, -u);
  return { a, W, H, x: w / 2 - l, y: h / 2 - u };
}
let shot = null; // 기울기 되돌리기에 쓸 처음 그림
async function open(src, label, deg = 0) { // deg: 직접 맞춘 기울기. 자동으로는 돌리지 않는다 (배경이 있는 사진에서 크게 틀린다)
  const my = ++ticket; name = label.replace(/\.[^.]+$/, '');
  const k = Math.min(1, (matchMedia('(pointer:coarse)').matches ? 2400 : 4000) / Math.max(src.width, src.height));
  c.width = org.width = Math.round(src.width * k); c.height = org.height = Math.round(src.height * k);
  octx.fillStyle = '#fff'; octx.fillRect(0, 0, org.width, org.height); octx.imageSmoothingQuality = 'high'; octx.drawImage(src, 0, 0, org.width, org.height);
  const W = org.width, H = org.height, up = !!deg, tilt = up ? deg : pageTilt(); shot = { src, label, up, W, H, deg }; if (up) shot.turn = level(src, W, H, tilt);
  $('turn').hidden = $('tc').hidden = true;
  segs = []; order = []; copyNo = 0; $('copies').replaceChildren(); $('copies').hidden = true; fixing(false); pick(null); $('drop').hidden = true; $('view').hidden = $('bar').hidden = $('tools').hidden = false; trash = null; zoom(1); render(); hits();
  say(worker ? '글자를 찾는 중입니다…' : '글자 찾는 도구를 준비하는 중입니다… (처음 한 번만)');
  busy = true;
  try {
    const w = await getWorker(); await w.setParameters({ tessedit_pageseg_mode: '11' }); if (my !== ticket) return; say('글자를 찾는 중입니다…');
    // 기울기를 먼저 재서 수평으로 맞춘 그림을 읽는다 (이미 똑바로 세웠으면 그대로 읽는다)
    const d = up ? 0 : tilt, lean = Math.abs(d) >= .8; if (lean) say('기울기를 맞춰 글자를 찾는 중입니다…');
    let got = await read(w, lean ? d : 0, my); if (my !== ticket) return;
    const show = () => { const own = segs.filter(s => s.own || s.edit); segs = [...got.filter(g => !own.some(o => over(o.box, g.box))), ...own]; hits(); };
    if (lean && sum(got) < 600) { const g = await read(w, 0, my); if (my !== ticket) return; if (sum(g) > sum(got)) got = g; } // 기울기를 잘못 쟀을 때
    if (up && sum(got) < 600) { const g = await read(w, pageTilt(), my); if (my !== ticket) return; if (sum(g) > sum(got) * 1.3) got = g; }
    show();
    // 낱말이 빠졌거나 확신이 낮은 줄만 수평으로 세워 한 번 더 읽는다
    const len = v => v.replace(/[^A-Za-z0-9]/g, '').length, tall = g => g.box.up || g.box.h, wide = g => g.box.long || g.box.w;
    const weak = got.filter(g => wide(g) > tall(g) * 1.5 && (g.pt < 80 * len(g.text) || (g.hole || 0) > tall(g) * .45 || g.text.length * tall(g) * .42 < wide(g))).slice(0, 14);
    if (weak.length) { await w.setParameters({ tessedit_pageseg_mode: '7' }); for (const g of weak) { const r = await oneLine(w, g, 48); if (my !== ticket) return; const a = len(r.text), b = len(g.text); if (!g.edit && !g.job && a && ((a > b && r.c > 60) || (a >= b * .9 && r.c > 80 && r.c * b > g.pt))) g.text = r.text; } hits(); }
    say(segs.length ? (!up && Math.abs(tilt) >= .8 && $('turn').hidden ? '글자가 기울어 있으면 먼저 「기울기 조절」로 맞추세요. 그래야 글자를 제대로 찾습니다.' : '') : '글자를 찾지 못했습니다. 「글자 직접 지정」을 누르고 글자 둘레를 끌어 주세요.');
    setTimeout(() => { if (my === ticket && $('msg').textContent.startsWith('글자가 기울어')) say(''); }, 7000);
  } catch (e) { console.error(e); say('글자를 자동으로 찾지 못했습니다. 「글자 직접 지정」으로 글자 둘레를 끌어 주세요.'); } finally { if (my === ticket) busy = false; }
}
const over = (a, b) => Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) + 2 && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y) + Math.min(a.h, b.h) * .4;
const sum = g => g.reduce((v, s) => v + s.pt, 0);
function pageTilt() {
  const k = Math.min(1, 700 / Math.max(org.width, org.height)), t = document.createElement('canvas'); t.width = Math.round(org.width * k); t.height = Math.round(org.height * k);
  const x = t.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(org, 0, 0, t.width, t.height); const raw = x.getImageData(0, 0, t.width, t.height); let best = 0, top = 0;
  for (const m of [1, -1]) {
    const d = isolate(raw, m, 16).data, pts = []; for (let i = 0; i < t.width * t.height; i++) if (d[i * 4] < 100) pts.push([i % t.width, i / t.width | 0]);
    if (pts.length < 150) continue; const step = Math.ceil(pts.length / 15000), q = pts.filter((_, i) => i % step === 0), a = Engine.tiltOf(q, 0, 45);
    const h = new Map(); for (const [u, v] of q) { const r = Math.round(v * Math.cos(a) - u * Math.sin(a)); h.set(r, (h.get(r) || 0) + 1); } let e = 0; for (const v of h.values()) e += v * v; e /= q.length ** 2;
    if (e > top) { top = e; best = a; }
  }
  return best * 180 / Math.PI;
}
async function read(w, deg, my) {
  const zz = Math.min(3, Math.max(1, 1800 / org.width), 2800 / Math.max(org.width, org.height)), a = deg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), t = document.createElement('canvas');
  t.width = Math.ceil((org.width * Math.abs(ca) + org.height * Math.abs(sa)) * zz); t.height = Math.ceil((org.height * Math.abs(ca) + org.width * Math.abs(sa)) * zz);
  const x = t.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high';
  if (deg) { const p = octx.getImageData(0, 0, 1, 1).data; x.fillStyle = `rgb(${p[0]},${p[1]},${p[2]})`; x.fillRect(0, 0, t.width, t.height); }
  x.setTransform(ca * zz, -sa * zz, sa * zz, ca * zz, t.width / 2 - (ca * org.width / 2 + sa * org.height / 2) * zz, t.height / 2 - (ca * org.height / 2 - sa * org.width / 2) * zz);
  x.drawImage(org, 0, 0); x.setTransform(1, 0, 0, 1, 0, 0);
  const words = [], raw = x.getImageData(0, 0, t.width, t.height);
  for (const mode of [0, 1, -1]) { // 그대로 한 번, 주변보다 밝은 글자 · 어두운 글자로 한 번씩 더 찾는다
    if (mode) x.putImageData(isolate(raw, mode, Math.round(22 * zz)), 0, 0);
    const { data } = await w.recognize(t, {}, { blocks: true }); if (my !== ticket) return [];
    for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) for (const q of l.words) {
      if (q.confidence <= 35 || !/[A-Za-z0-9]/.test(q.text)) continue;
      const n = { text: q.text, c: q.confidence, x: q.bbox.x0 / zz, y: q.bbox.y0 / zz, r: q.bbox.x1 / zz, b: q.bbox.y1 / zz };
      const dup = words.filter(o => Math.min(o.r, n.r) > Math.max(o.x, n.x) && Math.min(o.b, n.b) > Math.max(o.y, n.y));
      const dw = dup.reduce((v, o) => v + o.r - o.x, 0), nw = n.r - n.x; // 첫 글자를 빠뜨린 짧은 판독이 온전한 판독을 밀어내지 않게
      if (dup.length && (nw < dw * .97 || (nw < dw * 1.05 && dup.some(o => o.c >= n.c)))) continue;
      for (const o of dup) words.splice(words.indexOf(o), 1); words.push(n);
    }
  }
  const out = join(words); if (!deg) return out;
  const cx = t.width / zz / 2, cy = t.height / zz / 2; // 돌린 자리를 원래 이미지 자리로
  for (const s of out) {
    const q = s.box, long = q.w, up = q.h, P = [[q.x, q.y], [q.x + q.w, q.y], [q.x, q.y + q.h], [q.x + q.w, q.y + q.h]].map(([u, v]) => [(u - cx) * ca - (v - cy) * sa + org.width / 2, (u - cx) * sa + (v - cy) * ca + org.height / 2]);
    const X = P.map(p => p[0]), Y = P.map(p => p[1]); s.box = { x: Math.min(...X), y: Math.min(...Y), w: Math.max(...X) - Math.min(...X), h: Math.max(...Y) - Math.min(...Y), ang: a, long, up };
  }
  return out;
}
// 주변 평균보다 뚜렷하게 밝거나(1) 어두운(-1) 점만 검게 남긴다
function isolate(img, mode, R) {
  const { width: w, height: h, data: d } = img, W = w + 1, S = new Float64Array(W * (h + 1)), g = i => d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11, out = new ImageData(w, h);
  for (let y = 0; y < h; y++) { let r = 0; for (let q = 0; q < w; q++) { r += g(y * w + q); S[(y + 1) * W + q + 1] = S[y * W + q + 1] + r; } }
  for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) {
    const l = Math.max(0, q - R), r = Math.min(w, q + R), t = Math.max(0, y - R), b = Math.min(h, y + R), i = y * w + q;
    const v = (g(i) - (S[b * W + r] - S[t * W + r] - S[b * W + l] + S[t * W + l]) / ((r - l) * (b - t))) * mode;
    const p = 255 - Math.max(0, Math.min(255, (v - 12) * 7)); out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = p; out.data[i * 4 + 3] = 255;
  }
  // 글자를 둘러싼 테두리(버튼 · 액자)를 지운다. 남아 있으면 인식기가 통째로 그림으로 본다
  const id = new Int32Array(w * h), comps = [], stack = [];
  for (let k = 0; k < w * h; k++) {
    if (id[k] || out.data[k * 4] > 127) continue;
    const m = { n: comps.length + 1, l: w, r: 0, t: h, b: 0 }; comps.push(m); id[k] = m.n; stack.push(k);
    while (stack.length) {
      const j = stack.pop(), X = j % w, Y = j / w | 0; m.l = Math.min(m.l, X); m.r = Math.max(m.r, X); m.t = Math.min(m.t, Y); m.b = Math.max(m.b, Y);
      for (const [q, ok] of [[j - 1, X > 0], [j + 1, X < w - 1], [j - w, Y > 0], [j + w, Y < h - 1]]) if (ok && !id[q] && out.data[q * 4] <= 127) { id[q] = m.n; stack.push(q); }
    }
  }
  const drop = new Set(comps.filter(m => m.r - m.l > w * .5 || (m.b - m.t > R * .8 && comps.filter(o => o !== m && o.b - o.t > 5 && o.l > m.l && o.r < m.r && o.t > m.t && o.b < m.b).length >= 3)).map(m => m.n));
  if (drop.size) for (let k = 0; k < w * h; k++) {
    if (!drop.has(id[k])) continue; const X = k % w, Y = k / w | 0; // 흐린 가장자리까지 같이
    for (let j = -2; j <= 2; j++) for (let q = -2; q <= 2; q++) { const u = X + q, v = Y + j, z = v * w + u; if (u >= 0 && v >= 0 && u < w && v < h && (!id[z] || drop.has(id[z]))) out.data[z * 4] = out.data[z * 4 + 1] = out.data[z * 4 + 2] = 255; }
  }
  return out;
}
// 같은 줄에서 가까운 낱말만 하나로 묶는다 (메뉴 이름과 가격은 따로)
function join(ws) {
  ws.sort((a, b) => a.x - b.x); const out = [];
  for (const w of ws) {
    const h = w.b - w.y, pt = w.c > 60 ? w.c * w.text.replace(/[^A-Za-z0-9]/g, '').length : 0;
    const s = out.find(({ last: o }) => { const H = Math.max(h, o.b - o.y), ov = Math.min(o.b, w.b) - Math.max(o.y, w.y); return ov > .5 * Math.min(h, o.b - o.y) && w.x - o.r < H * .9 && w.x - o.r > -H * .3; });
    if (s) { s.hole = Math.max(s.hole || 0, w.x - s.last.r); s.text += ' ' + w.text; s.pt += pt; s.r = Math.max(s.r, w.r); s.y = Math.min(s.y, w.y); s.b = Math.max(s.b, w.b); s.last = w; } else out.push({ ...w, pt, last: w });
  }
  return out.map(s => ({ text: s.text.replace(/\bAl\b/g, 'AI'), pt: s.pt, hole: s.hole, box: { x: s.x, y: s.y, w: s.r - s.x, h: s.b - s.y } })).sort((a, b) => a.box.y - b.box.y);
}
function hits() {
  $('hits').replaceChildren(...segs.map(s => {
    const b = document.createElement('button'), q = s.box; b.className = 'hit' + (s === cur ? ' on' : ''); b.title = s.edit ? s.edit.text : s.text; b.setAttribute('aria-label', '글자 바꾸기: ' + b.title);
    Object.assign(b.style, { left: (q.x - 3) / c.width * 100 + '%', top: (q.y - 3) / c.height * 100 + '%', width: (q.w + 6) / c.width * 100 + '%', height: (q.h + 6) / c.height * 100 + '%' });
    b.onclick = () => pick(s === cur ? null : s); return b;
  }));
}
// 글자를 누르는 순간부터 글꼴을 미리 맞춰 둔다. 잘못 읽은 글자는 다시 읽어 바로잡는다
let busy = false;
function prep(s, old, auto) {
  if (s.job && s.job.old === old) return s.job.p;
  const job = s.job = { old }, my = ticket;
  job.p = (async () => {
    await ready; await new Promise(r => setTimeout(r, 30));
    const an = await Engine.analyze(octx, s.box, old, org.width, org.height, auto ? () => reread(s.box, my) : null);
    if (my !== ticket || s.job !== job) return an; job.old = an.old;
    if (an.old !== old) { s.fix = [old, an.old]; if (!s.edit) s.text = an.old; if (cur === s && !s.edit) { if ($('old').value === old) $('old').value = an.old; if ($('neu').value === old) { $('neu').value = an.old; if (document.activeElement === $('neu')) $('neu').select(); } } hits(); }
    return an;
  })();
  job.p.catch(() => { if (s.job === job) s.job = null; }); return job.p;
}
async function oneLine(w, g, px) {
  const q = g.box, W = q.long || q.w, H = q.up || q.h, m = H * .25, k = Math.min(px / H, 5000 / (W + 2 * m)), t = document.createElement('canvas'), x = t.getContext('2d'); t.width = Math.ceil((W + 2 * m) * k); t.height = Math.ceil((H + 2 * m) * k);
  x.imageSmoothingQuality = 'high'; x.translate(t.width / 2, t.height / 2); x.rotate(-(q.ang || 0)); x.scale(k, k); x.drawImage(org, -(q.x + q.w / 2), -(q.y + q.h / 2));
  const { data } = await w.recognize(t); return { c: data.confidence, text: data.text.replace(/\s+/g, ' ').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[^\x20-\x7e]/g, '').replace(/\bAl\b/g, 'AI').trim() };
}
async function reread(q, my) { // 그 줄만 크게 다시 읽는다
  if (busy || !worker || my !== ticket) return []; busy = true; const out = [];
  try {
    const w = await worker, g = segs.find(s => s.box === q) || { box: q }; await w.setParameters({ tessedit_pageseg_mode: '7' });
    for (const px of [48, 80]) out.push((await oneLine(w, g, px)).text);
  } catch (e) { console.error(e); } finally { busy = false; }
  return out;
}
function pick(s) {
  cur = s; $('none').hidden = !!s; $('ed').hidden = !s; hits(); if (!s) return;
  $('old').value = s.text; $('neu').value = s.edit ? s.edit.text : s.text; fine(); if (!s.an && s.text) prep(s, s.text, true).catch(() => {}); if (matchMedia('(pointer:fine)').matches) { $('neu').focus(); $('neu').select(); }
}
function fine() {
  const s = cur; $('match').textContent = ''; $('fine').hidden = !s.edit; if (!s.edit) return;
  $('font').replaceChildren(...s.an.fits.map(f => new Option(f.label, f.fam))); $('font').value = s.edit.fam;
  $('scale').value = s.edit.scale; $('track').value = s.edit.track; $('color').value = hex(s.edit.color);
  for (const b of $('align').children) b.classList.toggle('on', b.dataset.v === s.edit.align);
  $('match').style.color = s.an.fits[0].err > .22 ? '#b42318' : ''; $('match').textContent = s.an.fits[0].err > .22 ? '글꼴이 잘 맞지 않습니다. 위의 「지금 글자」가 이미지와 똑같은지 보고, 다르면 고친 뒤 다시 「바꾸기」를 누르세요.' : s.an.fits[0].err < .13 ? '원본과 거의 같은 글꼴을 찾았습니다.' : '똑같은 글꼴이 없어 가장 닮은 것으로 바꿨습니다. 글꼴을 바꿔 가며 맞춰 보세요.';
}
$('ed').onsubmit = async ev => {
  ev.preventDefault(); const flat = v => v.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').trim(); const s = cur, my = ticket, old = flat($('old').value); let neu = flat($('neu').value);
  if (!old) return say('지금 글자를 적어 주세요.');
  if (/[^\x20-\x7e]/.test(neu + old)) return say('영어와 숫자만 바꿀 수 있습니다. 한글은 아직 안 됩니다.');
  say('글꼴을 맞추는 중입니다…');
  try {
    if (!s.an || s.an.old !== old) { const an = await prep(s, old, old === s.text); if (s !== cur || my !== ticket) return say(''); s.an = an; s.edit = null; }
    if (s.fix && s.an.old === s.fix[1] && old === s.fix[0]) { // 바로잡힌 낱말은 새 글자에도 반영
      const A = s.fix[0].split(' '), B = s.fix[1].split(' '), N = neu.split(' '); if (A.length === B.length) neu = N.map(v => { const i = A.indexOf(v); return i < 0 ? v : B[i]; }).join(' ');
      $('neu').value = neu; $('old').value = s.an.old;
    }
    s.text = s.an.old;
    if (!s.edit) {
      const mid = (s.box.x + s.box.w / 2) / c.width;
      s.edit = { fam: s.an.fits[0].fam, scale: 1, track: 0, dy: 0, color: s.an.color, align: Math.abs(mid - .5) < .03 ? 'center' : mid > .6 && /^[\d.,$€£\s%-]+$/.test(old) ? 'right' : 'left' };
      if (!order.includes(s)) order.push(s);
    }
    trash = null; s.edit.text = neu; render(); hits(); fine(); say('');
  } catch (e) { console.error(e); say(e.message); }
};
const tweak = f => { if (cur && cur.edit) { f(cur.edit); render(); fine(); } };
$('font').onchange = async e => { const s = cur, v = e.target.value, f = s.an.fits.find(x => x.fam === v); if (!f.done) Object.assign(f, await s.an.refine(f, 6), { done: 1 }); if (cur === s) tweak(q => { q.fam = v; }); };
$('scale').oninput = e => tweak(q => { q.scale = +e.target.value; });
$('track').oninput = e => tweak(q => { q.track = +e.target.value; });
$('color').oninput = e => tweak(q => { q.color = [1, 3, 5].map(i => parseInt(e.target.value.substr(i, 2), 16)); });
$('align').onclick = e => { if (e.target.dataset.v) tweak(q => { q.align = e.target.dataset.v; }); };
$('undo').onclick = () => { if (!order.length && trash) { const t = trash; trash = null; return restore(t); } const s = order.pop(); if (!s) return; if (s.heal) return render(); s.edit = null; render(); if (!fix) pick(s); };
const snap = () => order.map(s => s.heal ? s : { s, an: s.an, text: s.text, edit: { ...s.edit } });
function restore(state) { for (const s of segs) s.edit = null; order = state.map(o => { if (o.heal) return o; Object.assign(o.s, { an: o.an, text: o.text, edit: { ...o.edit } }); return o.s; }); render(); fixing(false); pick(null); }
$('reset').onclick = () => { trash = snap(); restore([]); say('처음 이미지로 돌아왔습니다. 「되돌리기」를 누르면 취소됩니다.'); setTimeout(() => say(''), 3000); };
$('off').onclick = () => pick(null);
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('compare').open) { if (!$('turn').hidden) turning(false); else if (fix) fixing(false); else if (drawing) $('add').click(); else pick(null); } });
$('stage').addEventListener('click', e => {
  if (e.target === c && !drawing && !fix && matchMedia('(pointer:coarse)').matches) {
    const p = at(e), k = c.width / c.getBoundingClientRect().width, near = segs.map(s => [Math.hypot(Math.max(s.box.x - p.x, 0, p.x - s.box.x - s.box.w), Math.max(s.box.y - p.y, 0, p.y - s.box.y - s.box.h)) / k, s]).sort((a, b) => a[0] - b[0])[0];
    if (near && near[0] < 18 && near[1] !== cur) return pick(near[1]);
  }
  if (cur && !drawing && (e.target === c || e.target === $('stage') || e.target === $('view'))) pick(null); });
// 기울기 직접 조절: 막대로 돌리거나, 글줄을 따라 선을 그으면 그 선이 수평이 된다
let td = 0, tline = null, tsmall = null;
const tc = $('tc'), tx = tc.getContext('2d');
function turnDraw() {
  const w = tc.width, h = tc.height, a = -td * Math.PI / 180, C = Math.abs(Math.cos(a)), S = Math.abs(Math.sin(a)), k = Math.min(w / (w * C + h * S), h / (h * C + w * S));
  tx.setTransform(1, 0, 0, 1, 0, 0); tx.fillStyle = '#eceef1'; tx.fillRect(0, 0, w, h); tx.imageSmoothingQuality = 'high'; tx.translate(w / 2, h / 2); tx.rotate(a); tx.scale(k, k); tx.drawImage(tsmall, -w / 2, -h / 2); tx.setTransform(1, 0, 0, 1, 0, 0);
  const u = w / (tc.getBoundingClientRect().width || w); tx.lineWidth = u; tx.strokeStyle = '#1463d866'; tx.beginPath(); for (let y = h / 14; y < h; y += h / 14) { tx.moveTo(0, y); tx.lineTo(w, y); } tx.stroke();
  if (tline) { tx.lineWidth = 3 * u; tx.strokeStyle = '#e0571b'; tx.beginPath(); tx.moveTo(tline[0].x, tline[0].y); tx.lineTo(tline[1].x, tline[1].y); tx.stroke(); }
  $('ta').value = -td; $('tv').textContent = (-td).toFixed(1) + '도';
}
const turnTo = v => { td = Math.max(-45, Math.min(45, Math.round(v * 10) / 10)) || 0; turnDraw(); };
function turning(on) {
  $('turn').hidden = tc.hidden = !on; $('view').hidden = $('bar').hidden = $('tools').hidden = on; $('copies').hidden = on || !$('copies').children.length; tline = null; if (!on) { zoom(z); return pick(null); }
  fixing(false); if (drawing) $('add').click(); pick(null); $('none').hidden = true; say('');
  const k = Math.min(1, 1600 / Math.max(shot.W, shot.H)); tsmall = document.createElement('canvas'); tsmall.width = tc.width = Math.round(shot.W * k); tsmall.height = tc.height = Math.round(shot.H * k);
  const x = tsmall.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, tc.width, tc.height); x.imageSmoothingQuality = 'high'; x.drawImage(shot.src, 0, 0, tc.width, tc.height); turnTo(shot.deg);
}
$('level').onclick = () => { if (order.length) { say('기울기는 글자를 바꾸기 전에 맞춥니다. 「처음으로」를 누른 뒤 다시 눌러 주세요.'); return setTimeout(() => say(''), 4000); } turning(true); };
$('ta').oninput = e => turnTo(-e.target.value); $('tl').onclick = () => turnTo(td + .1); $('tr').onclick = () => turnTo(td - .1); $('t0').onclick = () => turnTo(0); $('tx').onclick = () => turning(false);
$('tok').onclick = () => { if (Math.abs(td - shot.deg) < .05) return turning(false); open(shot.src, shot.label, td); };
const tat = e => { const r = tc.getBoundingClientRect(); return { x: (e.clientX - r.left) * tc.width / r.width, y: (e.clientY - r.top) * tc.height / r.height }; };
tc.onpointerdown = e => { e.preventDefault(); tc.setPointerCapture(e.pointerId); tline = [tat(e), tat(e)]; };
tc.onpointermove = e => { if (tline) { tline[1] = tat(e); turnDraw(); } };
tc.onpointercancel = () => { tline = null; turnDraw(); };
tc.onpointerup = () => { if (!tline) return; let [p, q] = tline; tline = null; if (p.x > q.x) [p, q] = [q, p]; const a = Math.atan2(q.y - p.y, q.x - p.x) * 180 / Math.PI; if (Math.hypot(q.x - p.x, q.y - p.y) > tc.width * .06 && Math.abs(a) < 60) turnTo(td + a); else turnDraw(); };
$('home').onclick = () => { ticket++; $('turn').hidden = tc.hidden = true; say(''); fixing(false); pick(null); $('view').hidden = $('bar').hidden = $('tools').hidden = $('copies').hidden = true; $('drop').hidden = false; };
// 확대 · 축소 (100% = 화면에 맞춘 크기)
function zoom(k, ex, ey) {
  const v = $('view'), r = v.getBoundingClientRect(), ax = ex === undefined ? r.width / 2 : ex - r.left, ay = ey === undefined ? r.height / 2 : ey - r.top, old = z;
  z = Math.max(1, Math.min(8, k)); const base = Math.min(c.width, $('stage').clientWidth);
  const px = (v.scrollLeft + ax) / old, py = (v.scrollTop + ay) / old; $('wrap').style.width = base * z + 'px'; v.scrollLeft = px * z - ax; v.scrollTop = py * z - ay;
  $('zv').textContent = Math.round(z * 100) + '%'; $('zo').disabled = z <= 1; $('zi').disabled = z >= 8;
}
$('zi').onclick = () => zoom(z * 1.5); $('zo').onclick = () => zoom(z / 1.5); $('zv').onclick = () => zoom(1);
$('view').addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); zoom(z * Math.exp(-e.deltaY / 300), e.clientX, e.clientY); } }, { passive: false });
addEventListener('resize', () => { if (!$('view').hidden) zoom(z); });
$('peek').onpointerdown = () => { ctx.drawImage(org, 0, 0); $('wrap').classList.add('clean'); };
$('peek').onpointerup = $('peek').onpointerleave = () => { if ($('wrap').classList.contains('clean')) { $('wrap').classList.remove('clean'); render(); } };
const down = async (b, file) => {
  const f = new File([b], file, { type: 'image/png' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) { try { return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
// 원래 기울기로 저장: 처음 그림 위에 바뀐 곳만 다시 기울여 얹는다 (안 바꾼 곳은 처음 그림 그대로)
function tilted() {
  const { a, W, H, x: ox, y: oy } = shot.turn, make = (w, h) => { const t = document.createElement('canvas'); t.width = w; t.height = h; return t; }, w = c.width, h = c.height, m = make(w, h), mx = m.getContext('2d'), n = octx.getImageData(0, 0, w, h), o = n.data, e = ctx.getImageData(0, 0, w, h).data;
  for (let i = 0; i < o.length; i += 4) { const on = Math.abs(o[i] - e[i]) + Math.abs(o[i + 1] - e[i + 1]) + Math.abs(o[i + 2] - e[i + 2]) > 3; o[i] = o[i + 1] = o[i + 2] = 0; o[i + 3] = on ? 255 : 0; } mx.putImageData(n, 0, 0);
  const p = make(w, h), px = p.getContext('2d'); for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) px.drawImage(m, x, y); px.globalCompositeOperation = 'source-in'; px.drawImage(c, 0, 0);
  const t = make(W, H), x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(shot.src, 0, 0, W, H); x.translate(W / 2, H / 2); x.rotate(-a); x.drawImage(p, -ox, -oy); return t;
}
const save = t => t.toBlob(b => down(b, name + '_바꿈.png'));
$('save').onclick = () => shot && shot.up ? $('how').showModal() : save(c);
$('how1').onclick = () => { $('how').close(); save(c); }; $('how2').onclick = () => { $('how').close(); save(tilted()); }; $('how3').onclick = () => $('how').close();
// 사본: 지금 상태를 번호 붙인 파일로 내려받고, 아래에 남겨 언제든 그 상태로 돌아간다
$('copy').onclick = () => {
  const no = ++copyNo, my = ticket, state = snap();
  c.toBlob(b => {
    down(b, `${name}_사본${no}.png`); if (my !== ticket) return;
    const f = document.createElement('figure'), im = new Image(), t = document.createElement('figcaption'), go = document.createElement('button');
    im.src = URL.createObjectURL(b); im.alt = t.textContent = '사본 ' + no; go.textContent = '이 상태로 돌아가기';
    go.onclick = () => { restore(state); say(`사본 ${no} 상태로 돌아왔습니다.`); setTimeout(() => say(''), 2000); };
    f.append(im, t, go); $('copies').append(f); $('copies').hidden = false;
  });
};
// 원본과 나란히 (두 칸이 같이 확대되고 같이 움직인다)
const panes = [...document.querySelectorAll('.pane')];
function cz() { const p = panes[0], k = Math.min(p.clientWidth / c.width, p.clientHeight / c.height, 1) * +$('cz').value, o = panes[0], fx = (o.scrollLeft + o.clientWidth / 2) / (o.scrollWidth || 1), fy = (o.scrollTop + o.clientHeight / 2) / (o.scrollHeight || 1); for (const id of ['ca', 'cb']) $(id).style.width = c.width * k + 'px'; o.scrollLeft = fx * o.scrollWidth - o.clientWidth / 2; o.scrollTop = fy * o.scrollHeight - o.clientHeight / 2; }
$('cz').oninput = cz;
panes.forEach((p, i) => p.addEventListener('scroll', () => { const q = panes[1 - i]; if (Math.abs(q.scrollLeft - p.scrollLeft) > 1 || Math.abs(q.scrollTop - p.scrollTop) > 1) { q.scrollLeft = p.scrollLeft; q.scrollTop = p.scrollTop; } }));
$('cmp').onclick = () => { for (const [id, src] of [['ca', org], ['cb', c]]) { const t = $(id); t.width = c.width; t.height = c.height; t.getContext('2d').drawImage(src, 0, 0); } $('compare').classList.toggle('wide', c.width > c.height * 2); $('cz').value = 1; $('compare').showModal(); cz(); };
$('cmps').onclick = () => {
  const wide = c.width > c.height * 2, g = Math.round(Math.max(c.width, c.height) * .02) + 8, H = Math.round(Math.max(c.width, c.height) * .035) + 14, t = document.createElement('canvas'), x = t.getContext('2d');
  t.width = wide ? c.width + g * 2 : c.width * 2 + g * 3; t.height = wide ? (c.height + H) * 2 + g * 2 : c.height + H + g * 2; x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height);
  x.font = `bold ${H * .6}px "Malgun Gothic","Apple SD Gothic Neo",sans-serif`; x.fillStyle = '#1c1f24';
  [['원본', org], ['바꾼 이미지', c]].forEach(([n, i], k) => { const X = wide ? g : g + k * (c.width + g), Y = wide ? g + k * (c.height + H) : g; x.fillText(n, X, Y + H * .65); x.drawImage(i, X, Y + H * .9); });
  t.toBlob(b => down(b, name + '_비교.png'));
};
$('cmpx').onclick = () => $('compare').close();
// 어색한 곳 다듬기
let fix = false, tool = 'brush', pts = null;
const pc = $('paint'), pctx = pc.getContext('2d', { willReadFrequently: true });
const HINT = '바꾼 글자에서 어색한 곳을 칠하세요. 글자는 그대로 두고 색 · 굵기 · 선명도를 원본 글자에 맞추고, 남은 자국은 배경에 맞춰 정리합니다. 그래도 다르면 아래 막대로 맞추세요.';
function fixing(on) {
  fix = on; drawing = false; $('wrap').classList.remove('draw'); $('wrap').classList.toggle('fixing', on); $('heal').hidden = !on; $('fix').classList.toggle('go', on); $('wrap').style.touchAction = on ? 'none' : 'manipulation';
  if (on) { $('ds').value = $('dg').value = 0; pick(null); $('none').hidden = true; pc.width = c.width; pc.height = c.height; seg(); }
  else $('none').hidden = !!cur;
}
function seg() { for (const b of $('tool').children) b.classList.toggle('on', b.dataset.v === tool); $('hint').textContent = HINT; $('sizeBox').hidden = tool !== 'brush'; }
$('fix').onclick = () => { say(''); fixing(!fix); }; $('done').onclick = () => fixing(false);
$('tool').onclick = e => { if (e.target.dataset.v) { tool = e.target.dataset.v; seg(); } };
for (const k of ['ds', 'dg']) $(k).oninput = e => { const o = order.at(-1); if (o && o.heal) { o.heal[k] = +e.target.value; render(); } };
function stroke() {
  pctx.clearRect(0, 0, pc.width, pc.height); pctx.fillStyle = pctx.strokeStyle = '#ff6a1a'; const a = pts[0], z = pts.at(-1);
  if (tool === 'rect') return pctx.fillRect(Math.min(a.x, z.x), Math.min(a.y, z.y), Math.abs(a.x - z.x), Math.abs(a.y - z.y));
  pctx.lineWidth = +$('size').value * c.width / c.getBoundingClientRect().width; pctx.lineCap = pctx.lineJoin = 'round'; pctx.beginPath(); pctx.moveTo(a.x, a.y); for (const p of pts) pctx.lineTo(p.x, p.y); pctx.lineTo(z.x + .01, z.y); pctx.stroke();
}
function commit() {
  const d = pctx.getImageData(0, 0, pc.width, pc.height).data, W = pc.width, H = pc.height; let l = W, r = -1, t = H, b = -1;
  for (let i = 0; i < W * H; i++) if (d[i * 4 + 3] > 100) { const x = i % W, y = i / W | 0; if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; b = y; }
  pctx.clearRect(0, 0, W, H); if (r < 0) return;
  const m = Math.max(12, Math.round(Math.min(r - l, b - t) * .5)), x0 = Math.max(0, l - m), y0 = Math.max(0, t - m), w = Math.min(W, r + m + 1) - x0, h = Math.min(H, b + m + 1) - y0, mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mask[y * w + x] = d[((y + y0) * W + x + x0) * 4 + 3] > 100 ? 1 : 0;
  const near = order.filter(s => s.edit && s.an.x0 < r + 40 && s.an.y0 <= b && s.an.x0 + s.an.w + c.width * .3 > l && s.an.y0 + s.an.h >= t);
  if (!near.length) { say('바꾼 글자가 있는 곳을 칠해 주세요.'); return setTimeout(() => say(''), 2500); }
  trash = null; order.push({ heal: { x0, y0, w, h, mask, segs: near, ds: +$('ds').value, dg: +$('dg').value } }); render(); say('원본에 맞췄습니다.'); setTimeout(() => say(''), 1500);
}
// 직접 지정
$('add').onclick = () => { if (fix) fixing(false); drawing = !drawing; $('wrap').classList.toggle('draw', drawing); $('wrap').style.touchAction = drawing ? 'none' : 'manipulation'; say(drawing ? '바꿀 글자 둘레를 끌어서 네모를 그리세요.' : ''); };
let st = null, rub = null;
const at = e => { const r = c.getBoundingClientRect(); return { x: Math.max(0, Math.min(c.width, (e.clientX - r.left) * c.width / r.width)), y: Math.max(0, Math.min(c.height, (e.clientY - r.top) * c.height / r.height)) }; };
$('wrap').style.touchAction = 'manipulation';
$('wrap').onpointerdown = e => { if (fix) { e.preventDefault(); $('wrap').setPointerCapture(e.pointerId); pts = [at(e)]; return stroke(); } if (!drawing) return; e.preventDefault(); $('wrap').setPointerCapture(e.pointerId); st = at(e); rub = document.createElement('div'); rub.id = 'rub'; $('wrap').append(rub); };
$('wrap').onpointermove = e => { if (pts) { pts.push(at(e)); return stroke(); } if (!st) return; const p = at(e); Object.assign(rub.style, { left: Math.min(p.x, st.x) / c.width * 100 + '%', top: Math.min(p.y, st.y) / c.height * 100 + '%', width: Math.abs(p.x - st.x) / c.width * 100 + '%', height: Math.abs(p.y - st.y) / c.height * 100 + '%' }); };
$('wrap').onpointercancel = () => { pts = null; if (st) { st = null; rub.remove(); } pctx.clearRect(0, 0, pc.width, pc.height); };
$('wrap').onpointerup = e => {
  if (pts) { pts = null; return commit(); }
  if (!st) return; const p = at(e), b = { x: Math.min(p.x, st.x), y: Math.min(p.y, st.y), w: Math.abs(p.x - st.x), h: Math.abs(p.y - st.y) }; st = null; rub.remove(); drawing = false; $('wrap').classList.remove('draw'); $('wrap').style.touchAction = 'manipulation'; say('');
  if (b.w < 6 || b.h < 6) return; const s = { text: '', box: b, own: true }; segs.push(s); pick(s); say('「지금 글자」에 이미지에 적힌 글자를 그대로 적어 주세요.'); $('old').focus();
};
// 열기
const load = async f => { if (!f) return; try { await open(await createImageBitmap(f), f.name || 'image'); } catch (e) { console.error(e); say('이 파일은 이미지로 열 수 없습니다.'); } };
$('file').onchange = e => { load(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); $('drop').classList.add('over'); }); addEventListener('dragleave', () => $('drop').classList.remove('over'));
addEventListener('drop', e => { e.preventDefault(); $('drop').classList.remove('over'); load(e.dataTransfer.files[0]); });
addEventListener('paste', e => { const f = [...e.clipboardData.files][0]; if (f) load(f); });
for (const [f, label] of [['menu', '메뉴판'], ['poster', '포스터'], ['button', '앱 화면'], ['handout', '강의 핸드아웃']]) {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.style.margin = '4px';
  b.onclick = async () => load(new File([await (await fetch(`samples/${f}.png`)).blob()], f + '.png')); $('samples').append(b);
}
if (/KAKAOTALK|Instagram|FBAN|FBAV|NAVER\(inapp|Line\//i.test(navigator.userAgent)) $('inapp').hidden = false;
