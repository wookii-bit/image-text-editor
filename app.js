const $ = id => document.getElementById(id);
const c = $('c'), ctx = c.getContext('2d', { willReadFrequently: true }), org = document.createElement('canvas'), octx = org.getContext('2d', { willReadFrequently: true });
let segs = [], cur = null, order = [], drawing = false, name = 'image', worker = null, ticket = 0, copyNo = 0, z = 1, trash = null;
const say = t => { $('msg').textContent = t || ''; };
const ready = Engine.loadFonts();
const hex = a => '#' + a.map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');

function render() {
  ctx.drawImage(org, 0, 0);
  for (const s of order) s.heal ? Engine.heal(ctx, octx, s.heal) : Engine.apply(ctx, s.an, s.edit, c.width, c.height);
  $('reset').disabled = $('save').disabled = $('copy').disabled = $('cmp').disabled = !order.length; $('undo').disabled = !order.length && !trash;
}
async function getWorker() {
  if (!worker) worker = Tesseract.createWorker('eng', 1, { workerPath: 'vendor/worker.min.js', corePath: 'vendor', langPath: 'vendor' });
  return worker;
}
async function open(src, label) {
  const my = ++ticket; name = label.replace(/\.[^.]+$/, '');
  const k = Math.min(1, 4000 / Math.max(src.width, src.height));
  c.width = org.width = Math.round(src.width * k); c.height = org.height = Math.round(src.height * k);
  octx.fillStyle = '#fff'; octx.fillRect(0, 0, org.width, org.height); octx.drawImage(src, 0, 0, org.width, org.height);
  segs = []; order = []; copyNo = 0; $('copies').replaceChildren(); $('copies').hidden = true; fixing(false); pick(null); $('drop').hidden = true; $('view').hidden = $('bar').hidden = $('tools').hidden = false; trash = null; zoom(1); render(); hits();
  say('글자를 찾는 중입니다…');
  try {
    const w = await getWorker(), z = Math.max(1, Math.min(3, 1800 / org.width)), t = document.createElement('canvas');
    t.width = org.width * z; t.height = org.height * z; const x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(org, 0, 0, t.width, t.height);
    await w.setParameters({ tessedit_pageseg_mode: '11' });
    const words = [];
    const raw = x.getImageData(0, 0, t.width, t.height);
    for (const mode of [0, 1, -1]) { // 그대로 한 번, 주변보다 밝은 글자 · 어두운 글자로 한 번씩 더 찾는다
      if (mode) x.putImageData(isolate(raw, mode, Math.round(22 * z)), 0, 0);
      const { data } = await w.recognize(t, {}, { blocks: true }); if (my !== ticket) return;
      for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) for (const q of l.words) {
        if (q.confidence <= 35 || !/[A-Za-z0-9]/.test(q.text)) continue;
        const n = { text: q.text, c: q.confidence, x: q.bbox.x0 / z, y: q.bbox.y0 / z, r: q.bbox.x1 / z, b: q.bbox.y1 / z };
        const dup = words.filter(o => Math.min(o.r, n.r) > Math.max(o.x, n.x) && Math.min(o.b, n.b) > Math.max(o.y, n.y));
        const dw = dup.reduce((v, o) => v + o.r - o.x, 0), nw = n.r - n.x; // 첫 글자를 빠뜨린 짧은 판독이 온전한 판독을 밀어내지 않게
        if (dup.length && (nw < dw * .97 || (nw < dw * 1.05 && dup.some(o => o.c >= n.c)))) continue;
        for (const o of dup) words.splice(words.indexOf(o), 1); words.push(n);
      }
    }
    segs = join(words); hits();
    say(segs.length ? '' : '글자를 찾지 못했습니다. 「글자 직접 지정」을 누르고 글자 둘레를 끌어 주세요.');
  } catch (e) { console.error(e); say('글자를 자동으로 찾지 못했습니다. 「글자 직접 지정」으로 글자 둘레를 끌어 주세요.'); }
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
    const h = w.b - w.y, s = out.find(s => { const H = Math.max(h, s.b - s.y), ov = Math.min(s.b, w.b) - Math.max(s.y, w.y); return ov > .5 * Math.min(h, s.b - s.y) && w.x - s.r < H * .9 && w.x - s.r > -H * .3; });
    if (s) { s.text += ' ' + w.text; s.r = Math.max(s.r, w.r); s.y = Math.min(s.y, w.y); s.b = Math.max(s.b, w.b); } else out.push({ ...w });
  }
  return out.map(s => ({ text: s.text, box: { x: s.x, y: s.y, w: s.r - s.x, h: s.b - s.y } })).sort((a, b) => a.box.y - b.box.y);
}
function hits() {
  $('hits').replaceChildren(...segs.map(s => {
    const b = document.createElement('button'), q = s.box; b.className = 'hit' + (s === cur ? ' on' : ''); b.title = s.edit ? s.edit.text : s.text; b.setAttribute('aria-label', '글자 바꾸기: ' + b.title);
    Object.assign(b.style, { left: (q.x - 3) / c.width * 100 + '%', top: (q.y - 3) / c.height * 100 + '%', width: (q.w + 6) / c.width * 100 + '%', height: (q.h + 6) / c.height * 100 + '%' });
    b.onclick = () => pick(s === cur ? null : s); return b;
  }));
}
function pick(s) {
  cur = s; $('none').hidden = !!s; $('ed').hidden = !s; hits(); if (!s) return;
  $('old').value = s.text; $('neu').value = s.edit ? s.edit.text : s.text; fine(); $('neu').focus(); $('neu').select();
}
function fine() {
  const s = cur; $('fine').hidden = !s.edit; if (!s.edit) return;
  $('font').replaceChildren(...s.an.fits.map(f => new Option(f.label, f.fam))); $('font').value = s.edit.fam;
  $('scale').value = s.edit.scale; $('track').value = s.edit.track; $('color').value = hex(s.edit.color);
  for (const b of $('align').children) b.classList.toggle('on', b.dataset.v === s.edit.align);
  $('match').textContent = s.an.fits[0].err < .1 ? '원본과 거의 같은 글꼴을 찾았습니다.' : '똑같은 글꼴이 없어 가장 닮은 것으로 바꿨습니다. 글꼴을 바꿔 가며 맞춰 보세요.';
}
$('ed').onsubmit = async ev => {
  ev.preventDefault(); const s = cur, old = $('old').value.trim(), neu = $('neu').value.trim();
  if (!old) return say('지금 글자를 적어 주세요.');
  if (/[^\x20-\x7e]/.test(neu)) return say('지금은 알파벳, 숫자, 기본 기호만 바꿀 수 있습니다.');
  say('글꼴을 맞추는 중입니다…'); await ready; await new Promise(r => setTimeout(r, 30));
  try {
    if (!s.an || s.an.old !== old) { s.an = Engine.analyze(octx, s.box, old, org.width, org.height); s.edit = null; }
    s.text = old;
    if (!s.edit) {
      const mid = (s.box.x + s.box.w / 2) / c.width;
      s.edit = { fam: s.an.fits[0].fam, scale: 1, track: 0, dy: 0, color: s.an.color, align: Math.abs(mid - .5) < .03 ? 'center' : mid > .6 && /^[\d.,$€£\s%-]+$/.test(old) ? 'right' : 'left' };
      if (!order.includes(s)) order.push(s);
    }
    trash = null; s.edit.text = neu; render(); hits(); fine(); say('');
  } catch (e) { console.error(e); say(e.message); }
};
const tweak = f => { if (cur && cur.edit) { f(cur.edit); render(); fine(); } };
$('font').onchange = e => tweak(q => { q.fam = e.target.value; const f = cur.an.fits.find(x => x.fam === q.fam); if (!f.done) { Object.assign(f, cur.an.refine(f, 8), { done: 1 }); } });
$('scale').oninput = e => tweak(q => { q.scale = +e.target.value; });
$('track').oninput = e => tweak(q => { q.track = +e.target.value; });
$('color').oninput = e => tweak(q => { q.color = [1, 3, 5].map(i => parseInt(e.target.value.substr(i, 2), 16)); });
$('align').onclick = e => { if (e.target.dataset.v) tweak(q => { q.align = e.target.dataset.v; }); };
$('undo').onclick = () => { if (!order.length && trash) { const t = trash; trash = null; return restore(t); } const s = order.pop(); if (!s) return; if (s.heal) return render(); s.edit = null; render(); if (!fix) pick(s); };
const snap = () => order.map(s => s.heal ? s : { s, an: s.an, text: s.text, edit: { ...s.edit } });
function restore(state) { for (const s of segs) s.edit = null; order = state.map(o => { if (o.heal) return o; Object.assign(o.s, { an: o.an, text: o.text, edit: { ...o.edit } }); return o.s; }); render(); fixing(false); pick(null); }
$('reset').onclick = () => { trash = snap(); restore([]); say('처음 이미지로 돌아왔습니다. 「되돌리기」를 누르면 취소됩니다.'); setTimeout(() => say(''), 3000); };
$('off').onclick = () => pick(null);
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('compare').open) { if (fix) fixing(false); else if (drawing) $('add').click(); else pick(null); } });
$('stage').addEventListener('click', e => { if (cur && !drawing && (e.target === c || e.target === $('stage') || e.target === $('view'))) pick(null); });
$('home').onclick = () => { ticket++; say(''); fixing(false); pick(null); $('view').hidden = $('bar').hidden = $('tools').hidden = $('copies').hidden = true; $('drop').hidden = false; };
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
const down = (b, file) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
$('save').onclick = () => c.toBlob(b => down(b, name + '_바꿈.png'));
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
$('cmpx').onclick = () => $('compare').close();
// 어색한 곳 다듬기
let fix = false, mode = 'fill', tool = 'brush', pts = null;
const pc = $('paint'), pctx = pc.getContext('2d', { willReadFrequently: true });
const HINT = { fill: '얼룩이나 남은 자국을 칠하면 둘레 배경색으로 메웁니다. 글자를 칠하면 글자도 지워집니다.', soft: '바꾼 글자가 주변보다 또렷하거나 경계가 도드라질 때 칠하세요. 여러 번 칠하면 더 부드러워집니다.', orig: '칠한 곳만 처음 이미지로 되돌립니다.' };
function fixing(on) {
  fix = on; drawing = false; $('wrap').classList.remove('draw'); $('wrap').classList.toggle('fixing', on); $('heal').hidden = !on; $('fix').classList.toggle('go', on); $('wrap').style.touchAction = on ? 'none' : 'manipulation';
  if (on) { pick(null); $('none').hidden = true; pc.width = c.width; pc.height = c.height; seg(); }
  else $('none').hidden = !!cur;
}
function seg() { for (const b of $('mode').children) b.classList.toggle('on', b.dataset.v === mode); for (const b of $('tool').children) b.classList.toggle('on', b.dataset.v === tool); $('hint').textContent = HINT[mode]; $('sizeBox').hidden = tool !== 'brush'; }
$('fix').onclick = () => { say(''); fixing(!fix); }; $('done').onclick = () => fixing(false);
$('mode').onclick = e => { if (e.target.dataset.v) { mode = e.target.dataset.v; seg(); } }; $('tool').onclick = e => { if (e.target.dataset.v) { tool = e.target.dataset.v; seg(); } };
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
  trash = null; order.push({ heal: { x0, y0, w, h, mask, mode } }); render();
}
// 직접 지정
$('add').onclick = () => { if (fix) fixing(false); drawing = !drawing; $('wrap').classList.toggle('draw', drawing); say(drawing ? '바꿀 글자 둘레를 끌어서 네모를 그리세요.' : ''); };
let st = null, rub = null;
const at = e => { const r = c.getBoundingClientRect(); return { x: Math.max(0, Math.min(c.width, (e.clientX - r.left) * c.width / r.width)), y: Math.max(0, Math.min(c.height, (e.clientY - r.top) * c.height / r.height)) }; };
$('wrap').style.touchAction = 'manipulation';
$('wrap').onpointerdown = e => { if (fix) { e.preventDefault(); $('wrap').setPointerCapture(e.pointerId); pts = [at(e)]; return stroke(); } if (!drawing) return; e.preventDefault(); $('wrap').setPointerCapture(e.pointerId); st = at(e); rub = document.createElement('div'); rub.id = 'rub'; $('wrap').append(rub); };
$('wrap').onpointermove = e => { if (pts) { pts.push(at(e)); return stroke(); } if (!st) return; const p = at(e); Object.assign(rub.style, { left: Math.min(p.x, st.x) / c.width * 100 + '%', top: Math.min(p.y, st.y) / c.height * 100 + '%', width: Math.abs(p.x - st.x) / c.width * 100 + '%', height: Math.abs(p.y - st.y) / c.height * 100 + '%' }); };
$('wrap').onpointercancel = () => { pts = null; pctx.clearRect(0, 0, pc.width, pc.height); };
$('wrap').onpointerup = e => {
  if (pts) { pts = null; return commit(); }
  if (!st) return; const p = at(e), b = { x: Math.min(p.x, st.x), y: Math.min(p.y, st.y), w: Math.abs(p.x - st.x), h: Math.abs(p.y - st.y) }; st = null; rub.remove(); drawing = false; $('wrap').classList.remove('draw'); say('');
  if (b.w < 6 || b.h < 6) return; const s = { text: '', box: b }; segs.push(s); pick(s); say('「지금 글자」에 이미지에 적힌 글자를 그대로 적어 주세요.'); $('old').focus();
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
