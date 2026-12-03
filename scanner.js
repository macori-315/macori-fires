/* scanner.js – live business-card scanner, like the document scanner of the iPhone Notes app.
   The camera preview is analysed several times a second: the card is found (4 corners drawn on screen), and when the
   outline has been steady for about a second the frame is captured automatically and the card is "flattened"
   (perspective correction) into a clean rectangle. The shutter button captures at any time.
   Pure helpers (detectQuad, warp) are exposed too so they can be tested without a camera. */
(function (root) {
  'use strict';
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

  function boxMean(src, w, h, r) {
    const W1 = w + 1, I = new Float64Array(W1 * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += src[y * w + x]; I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + row; } }
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r); for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r); out[y * w + x] = (I[(y1 + 1) * W1 + x1 + 1] - I[y0 * W1 + x1 + 1] - I[(y1 + 1) * W1 + x0] + I[y0 * W1 + x0]) / ((x1 - x0 + 1) * (y1 - y0 + 1)); } }
    return out;
  }

  /* ---- find the card in one (small) RGBA frame ----
     1) model the table colour (a plane fitted to the frame border, so lighting gradients do not matter)
     2) "how different is every pixel from the table" map
     3) try several thresholds, from strict to very soft (dark cards on dark tables need the soft ones); each result
        is cleaned (gaps closed, holes filled), reduced to 4 corners and scored by how well it is a rectangle
     4) the best-scoring candidate wins */
  function fitPlane(p, w, h, bw) {                       // least-squares plane per channel over the border pixels
    const out = [];
    for (let c = 0; c < 3; c++) {
      let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sv = 0, sxv = 0, syv = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!(y < bw || y >= h - bw || x < bw || x >= w - bw)) continue;
        const v = p[(y * w + x) * 4 + c]; n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sv += v; sxv += x * v; syv += y * v;
      }
      // solve [sxx sxy sx; sxy syy sy; sx sy n] * [a b c] = [sxv syv sv]
      const M = [[sxx, sxy, sx, sxv], [sxy, syy, sy, syv], [sx, sy, n, sv]];
      for (let i = 0; i < 3; i++) { let piv = i; for (let r = i + 1; r < 3; r++) if (Math.abs(M[r][i]) > Math.abs(M[piv][i])) piv = r; [M[i], M[piv]] = [M[piv], M[i]]; const dv = M[i][i] || 1e-9; for (let k = i; k < 4; k++) M[i][k] /= dv; for (let r = 0; r < 3; r++) if (r !== i) { const f = M[r][i]; for (let k = i; k < 4; k++) M[r][k] -= f * M[i][k]; } }
      out.push([M[0][3], M[1][3], M[2][3]]);
    }
    return out;
  }
  function otsuOf(d, mx) {
    const hist = new Float64Array(256); for (let i = 0; i < d.length; i++) hist[Math.min(255, Math.floor(d[i] / (mx + 1e-6) * 256))]++;
    const tot = d.length; let sumAll = 0; for (let i = 0; i < 256; i++) sumAll += i * hist[i];
    let wB = 0, sumB = 0, bestV = -1, bestT = 0;
    for (let i = 0; i < 256; i++) { wB += hist[i]; if (!wB) continue; const wF = tot - wB; if (!wF) break; sumB += i * hist[i]; const mB = sumB / wB, mF = (sumAll - sumB) / wF, v = wB * wF * (mB - mF) * (mB - mF); if (v > bestV) { bestV = v; bestT = i; } }
    return (bestT + 1) * (mx + 1e-6) / 256;
  }
  function cleanMask(mask, w, h) {                       // close small gaps (3x3 dilate then erode) and fill holes
    const dil = new Uint8Array(w * h), ero = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let dy = -1; dy <= 1 && !v; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx >= 0 && xx < w && mask[yy * w + xx]) { v = 1; break; } } } dil[y * w + x] = v; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 1; for (let dy = -1; dy <= 1 && v; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) { v = 0; break; } for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= w || !dil[yy * w + xx]) { v = 0; break; } } } ero[y * w + x] = v; }
    // holes: everything not reachable from the border through background is part of the object
    const bgReach = new Uint8Array(w * h), q = new Int32Array(w * h); let qs = 0, qe = 0;
    const push = i => { if (!ero[i] && !bgReach[i]) { bgReach[i] = 1; q[qe++] = i; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); } for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (qs < qe) { const j = q[qs++], jy = (j / w) | 0, jx = j - jy * w; if (jx > 0) push(j - 1); if (jx < w - 1) push(j + 1); if (jy > 0) push(j - w); if (jy < h - 1) push(j + w); }
    for (let i = 0; i < w * h; i++) ero[i] = bgReach[i] ? 0 : 1;
    return ero;
  }
  function hullQuad(pts) {                               // convex hull -> 4 corners (drop the vertex that costs the least area until 4 remain)
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = []; for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    const up = []; for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    let H = lo.slice(0, -1).concat(up.slice(0, -1));
    const triArea = (a, b, c) => Math.abs(cross(a, b, c)) / 2;
    while (H.length > 4) {
      let bi = 0, bv = Infinity;
      for (let i = 0; i < H.length; i++) { const v = triArea(H[(i + H.length - 1) % H.length], H[i], H[(i + 1) % H.length]); if (v < bv) { bv = v; bi = i; } }
      // removing a vertex pushes the two neighbouring edges out to meet; keep it simple and exact enough: just drop it
      H.splice(bi, 1);
    }
    if (H.length < 4) return null;
    const cx = H.reduce((s, p) => s + p[0], 0) / 4, cy = H.reduce((s, p) => s + p[1], 0) / 4;
    H.sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));      // clockwise on screen
    let k = 0, best = 1e9; H.forEach((p, i) => { if (p[0] + p[1] < best) { best = p[0] + p[1]; k = i; } });
    return [0, 1, 2, 3].map(i => H[(k + i) % 4]);        // TL, TR, BR, BL
  }
  const OUT_PX = 2.0;                                    // the hull of boundary pixel centres sits about one pixel inside the real edge
  function offsetQuad(Q, dlt) {                          // move every edge outward by dlt pixels and re-intersect them
    const cx = Q.reduce((s, p) => s + p[0], 0) / 4, cy = Q.reduce((s, p) => s + p[1], 0) / 4, L = [];
    for (let i = 0; i < 4; i++) {
      const a = Q[i], b = Q[(i + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1; let nx = dy / len, ny = -dx / len;
      if (nx * (a[0] - cx) + ny * (a[1] - cy) < 0) { nx = -nx; ny = -ny; }
      L.push({ p: [a[0] + nx * dlt, a[1] + ny * dlt], d: [dx, dy] });
    }
    const inter = (l1, l2) => { const den = l1.d[0] * l2.d[1] - l1.d[1] * l2.d[0]; if (Math.abs(den) < 1e-9) return l1.p; const t = ((l2.p[0] - l1.p[0]) * l2.d[1] - (l2.p[1] - l1.p[1]) * l2.d[0]) / den; return [l1.p[0] + l1.d[0] * t, l1.p[1] + l1.d[1] * t]; };
    return [inter(L[3], L[0]), inter(L[0], L[1]), inter(L[1], L[2]), inter(L[2], L[3])];
  }
  function candidate(mask, w, h) {
    const seen = new Uint8Array(w * h), q = new Int32Array(w * h); let bestN = 0, bestStart = -1;
    for (let i = 0; i < w * h; i++) {                    // largest connected component
      if (!mask[i] || seen[i]) continue; let qs = 0, qe = 0; q[qe++] = i; seen[i] = 1;
      while (qs < qe) { const j = q[qs++], jy = (j / w) | 0, jx = j - jy * w; if (jx > 0 && mask[j - 1] && !seen[j - 1]) { seen[j - 1] = 1; q[qe++] = j - 1; } if (jx < w - 1 && mask[j + 1] && !seen[j + 1]) { seen[j + 1] = 1; q[qe++] = j + 1; } if (jy > 0 && mask[j - w] && !seen[j - w]) { seen[j - w] = 1; q[qe++] = j - w; } if (jy < h - 1 && mask[j + w] && !seen[j + w]) { seen[j + w] = 1; q[qe++] = j + w; } }
      if (qe > bestN) { bestN = qe; bestStart = i; }
    }
    if (bestStart < 0 || bestN < 0.05 * w * h) return null;
    // boundary points of that component
    const comp = new Uint8Array(w * h), qq = new Int32Array(w * h); let qs = 0, qe = 0; qq[qe++] = bestStart; comp[bestStart] = 1;
    const pts = [];
    while (qs < qe) { const j = qq[qs++], jy = (j / w) | 0, jx = j - jy * w; let edge = false;
      const nb = [[jx - 1, jy], [jx + 1, jy], [jx, jy - 1], [jx, jy + 1]];
      for (const [nx, ny] of nb) { if (nx < 0 || ny < 0 || nx >= w || ny >= h || !mask[ny * w + nx]) { edge = true; continue; } const nj = ny * w + nx; if (!comp[nj]) { comp[nj] = 1; qq[qe++] = nj; } }
      if (edge) pts.push([jx, jy]); }
    const Q = hullQuad(pts); if (!Q) return null;
    return { n: bestN, quad: offsetQuad(Q.map(([x, y]) => [x + 0.5, y + 0.5]), OUT_PX) };
  }
  function evaluate(c, w, h) {
    const Q = c.quad, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const area = Math.abs(Q.reduce((s, [x, y], i) => { const [x2, y2] = Q[(i + 1) % 4]; return s + (x * y2 - x2 * y); }, 0)) / 2;
    const frac = area / (w * h), fill = c.n / Math.max(1, area);
    const Wd = (dist(Q[0], Q[1]) + dist(Q[3], Q[2])) / 2, Ht = (dist(Q[0], Q[3]) + dist(Q[1], Q[2])) / 2, ar = Wd / Math.max(1, Ht);
    const m = Math.max(2, 0.012 * Math.min(w, h)), inside = Q.every(([x, y]) => x > m && y > m && x < w - m && y < h - m);
    let angOk = true;                                    // corners near 90 degrees (perspective allows some slack)
    for (let i = 0; i < 4; i++) { const a = Q[(i + 3) % 4], b = Q[i], c2 = Q[(i + 1) % 4], v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c2[0] - b[0], c2[1] - b[1]], cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) + 1e-9); if (Math.abs(cos) > 0.55) angOk = false; }
    let why = '';
    if (frac < 0.1 || frac > 0.9) why = 'size'; else if (fill < 0.84 || fill > 1.12) why = 'shape'; else if (!((ar >= 1.2 && ar <= 2.4) || (ar >= 0.42 && ar <= 0.83))) why = 'ratio'; else if (!inside) why = 'edge'; else if (!angOk) why = 'angles';
    return { quad: Q.map(([x, y]) => [x / w, y / h]), frac, fill, ar, inside, ok: !why, why: why || undefined, score: fill - Math.abs(1 - fill) * 2 + Math.min(frac, 0.4) };
  }
  function detectQuad(p, w, h, opt) {
    const bw = Math.max(3, Math.round(Math.min(w, h) * 0.05)), plane = fitPlane(p, w, h, bw);
    let d = new Float32Array(w * h), mx = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let s = 0; for (let c = 0; c < 3; c++) { const e = p[i * 4 + c] - (plane[c][0] * x + plane[c][1] * y + plane[c][2]); s += e * e; } d[i] = Math.sqrt(s); }
    d = boxMean(d, w, h, 1);
    for (let i = 0; i < d.length; i++) if (d[i] > mx) mx = d[i];
    if (mx < 14) return { ok: false, why: 'flat' };
    const T0 = Math.max(otsuOf(d, mx), 24), list = [T0, T0 * 0.72, T0 * 0.5, 36, 28, 22, 17, 13, 10].filter((t, i, a) => t >= 9 && a.indexOf(t) === i).sort((a, b) => b - a);
    let best = null, bestAny = null; const dbg = [];
    let tried = 0;
    for (const T of list) {
      tried++;
      const mask = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) mask[i] = d[i] > T ? 1 : 0;
      const c = candidate(cleanMask(mask, w, h), w, h); if (!c) continue;
      const r = evaluate(c, w, h); r.threshold = T; if (opt && opt.prevT && Math.abs(T - opt.prevT) / opt.prevT < 0.1) r.score += 0.25; if (opt && opt.debug) dbg.push({ T, frac: r.frac, fill: r.fill, ar: r.ar, ok: r.ok, why: r.why, score: r.score });
      if (!bestAny || r.score > bestAny.score) bestAny = r;
      if (r.ok && (!best || r.score > best.score)) best = r;
      if (best && tried >= 3) break;                              // compare at least three thresholds (a glare can make the strict one find only part of the card)
    }
    const out = best || bestAny || { ok: false, why: 'none' }; if (opt && opt.debug) out.dbg = dbg; return out;
  }

  /* ---- perspective correction: quad (4 corners TL,TR,BR,BL in source pixels) -> straight rectangle ---- */
  function solve8(A, b) {
    const n = 8; for (let i = 0; i < n; i++) A[i].push(b[i]);
    for (let c = 0; c < n; c++) {
      let piv = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      [A[c], A[piv]] = [A[piv], A[c]]; const dv = A[c][c] || 1e-12;
      for (let k = c; k <= n; k++) A[c][k] /= dv;
      for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
    }
    return A.map(r => r[n]);
  }
  function homography(dst, src) {                      // maps dst points to src points
    const A = [], b = [];
    for (let i = 0; i < 4; i++) { const [x, y] = dst[i], [u, v] = src[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u); A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v); }
    return solve8(A, b);
  }
  function shrink(Q, f) { const cx = Q.reduce((s, p) => s + p[0], 0) / 4, cy = Q.reduce((s, p) => s + p[1], 0) / 4; return Q.map(([x, y]) => [cx + (x - cx) * (1 - f), cy + (y - cy) * (1 - f)]); }
  function warp(srcCanvas, quadPx, maxSide) {
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), Q = quadPx;
    let W = (dist(Q[0], Q[1]) + dist(Q[3], Q[2])) / 2, H = (dist(Q[0], Q[3]) + dist(Q[1], Q[2])) / 2;
    const k = Math.min(1, (maxSide || 2400) / Math.max(W, H)); W = Math.max(8, Math.round(W * k)); H = Math.max(8, Math.round(H * k));
    const hh = homography([[0, 0], [W, 0], [W, H], [0, H]], Q);
    const sw = srcCanvas.width, sh = srcCanvas.height, sd = srcCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh).data;
    const out = mk(W, H), ox = out.getContext('2d'), od = ox.createImageData(W, H), o = od.data;
    for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
      const dn = hh[6] * u + hh[7] * v + 1, x = (hh[0] * u + hh[1] * v + hh[2]) / dn - 0.5, y = (hh[3] * u + hh[4] * v + hh[5]) / dn - 0.5;
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, oi = (v * W + u) * 4;
      if (x0 < 0 || y0 < 0 || x0 >= sw - 1 || y0 >= sh - 1) { o[oi] = o[oi + 1] = o[oi + 2] = 255; o[oi + 3] = 255; continue; }
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
      for (let c = 0; c < 3; c++) o[oi + c] = (sd[i00 + c] * (1 - fx) + sd[i10 + c] * fx) * (1 - fy) + (sd[i01 + c] * (1 - fx) + sd[i11 + c] * fx) * fy;
      o[oi + 3] = 255;
    }
    ox.putImageData(od, 0, 0); return out;
  }

  /* ---- the camera screen ---- */
  let active = false;
  const supported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && (root.isSecureContext !== false);
  const STEADY = 7;                                    // consecutive steady detections (~1 s) before the automatic capture

  async function open(opts) {
    opts = opts || {};
    if (active) return; active = true;
    const el = document.createElement('div'); el.className = 'scanner';
    el.innerHTML = `<video playsinline muted autoplay></video><canvas class="sc-overlay"></canvas>
      <div class="sc-top"><button type="button" class="sc-btn" data-a="cancel">Cancel</button><span class="sc-hint" id="scHint">Looking for the card…</span><button type="button" class="sc-btn" data-a="photo">Use a photo</button></div>
      <div class="sc-bottom"><button type="button" class="sc-shutter" data-a="shutter" aria-label="Capture"></button></div>`;
    document.body.appendChild(el); document.body.classList.add('scanning');
    const video = el.querySelector('video'), ov = el.querySelector('canvas'), hint = el.querySelector('#scHint');
    let adjustDone = null, adjustPaint = null; let stream = null, timer = 0, steady = 0, last = null, lastT = 0, sm = null, lastOkAt = 0, busy = false, started = Date.now(), closed = false;
    const close = () => { if (closed) return; closed = true; active = false; clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop()); el.remove(); document.body.classList.remove('scanning'); document.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); if (adjustPaint) window.removeEventListener('resize', adjustPaint); };
    const onKey = e => { if (e.key === 'Escape') close(); }, onVis = () => { if (document.hidden) close(); };
    document.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', onVis);
    el.addEventListener('click', e => {
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'cancel') close();
      else if (a.dataset.a === 'photo') { close(); opts.onPhoto && opts.onPhoto(); }
      else if (a.dataset.a === 'use') adjustDone && adjustDone();
      else if (a.dataset.a === 'retake') { close(); open(opts); }
      else if (a.dataset.a === 'shutter') capture(Date.now() - lastOkAt < 700 ? last : null);
    });
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false });
    } catch (e) {
      close(); opts.toast && opts.toast(e && e.name === 'NotAllowedError' ? 'Camera access was denied – allow it in Settings, or use a photo' : 'Camera not available – use a photo instead');
      opts.onPhoto && opts.onPhoto(); return;
    }
    if (closed) { stream.getTracks().forEach(t => t.stop()); return; }
    video.srcObject = stream; try { await video.play(); } catch (e) { /* autoplay is allowed for muted inline video */ }

    const small = mk(320, 240), sx = small.getContext('2d', { willReadFrequently: true });
    function geom() {                                  // where the video picture sits inside the screen (object-fit: contain)
      const r = el.getBoundingClientRect(), vw = video.videoWidth || 16, vh = video.videoHeight || 9, s = Math.min(r.width / vw, r.height / vh);
      return { r, s, ox: (r.width - vw * s) / 2, oy: (r.height - vh * s) / 2, vw, vh };
    }
    function draw(res, progress) {
      const g = geom(), dpr = window.devicePixelRatio || 1;
      if (ov.width !== Math.round(g.r.width * dpr)) { ov.width = Math.round(g.r.width * dpr); ov.height = Math.round(g.r.height * dpr); }
      const c = ov.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, g.r.width, g.r.height);
      if (!res || !res.quad) return;
      const P = res.quad.map(([x, y]) => [g.ox + x * g.vw * g.s, g.oy + y * g.vh * g.s]);
      c.beginPath(); P.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
      c.fillStyle = res.ok ? `rgba(52,199,89,${0.12 + 0.28 * progress})` : 'rgba(255,255,255,.08)'; c.fill();
      c.lineWidth = 3; c.lineJoin = 'round'; c.strokeStyle = res.ok ? 'rgb(52,199,89)' : 'rgba(255,255,255,.55)'; c.stroke();
      if (res.ok) { c.fillStyle = '#fff'; P.forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill(); }); }
    }
    function tick() {
      if (closed) return;
      if (!busy && video.readyState >= 2 && video.videoWidth) {
        const sw = 320, sh = Math.max(8, Math.round(320 * video.videoHeight / video.videoWidth));
        if (small.width !== sw || small.height !== sh) { small.width = sw; small.height = sh; }
        sx.drawImage(video, 0, 0, sw, sh);
        const res = detectQuad(sx.getImageData(0, 0, sw, sh).data, sw, sh, { prevT: lastT });
        if (res.ok) {
          lastOkAt = Date.now(); lastT = res.threshold || lastT;
          // the outline is the running average of the last detections: it hardly flickers, and it is what gets captured
          const prevSm = sm, jump = prevSm ? res.quad.reduce((s, [x, y], i) => s + Math.hypot(x - prevSm[i][0], y - prevSm[i][1]), 0) / 4 : 1;
          sm = prevSm && jump < 0.06 ? res.quad.map(([x, y], i) => [(prevSm[i][0] + x) / 2, (prevSm[i][1] + y) / 2]) : res.quad.map(p => p.slice());
          const disp = prevSm && jump < 0.06 ? sm.reduce((s, [x, y], i) => s + Math.hypot(x - prevSm[i][0], y - prevSm[i][1]), 0) / 4 : 1;
          steady = disp < 0.01 ? steady + 1 : (disp < 0.02 ? steady : 1); res.quad = sm; last = res;
          if (root.__scanDebug) (root.__scanLog = root.__scanLog || []).push({ ok: true, disp: +disp.toFixed(4), steady, thr: res.threshold && Math.round(res.threshold) });
          hint.textContent = steady >= STEADY ? 'Captured' : 'Hold steady…';
          draw(res, Math.min(1, steady / STEADY));
          if (steady >= STEADY) { capture(res); return; }
        } else {
          steady = Math.max(0, steady - 2); if (steady === 0) { last = null; sm = null; }
          if (root.__scanDebug) (root.__scanLog = root.__scanLog || []).push({ ok: false, why: res.why, steady });
          hint.textContent = Date.now() - started > 7000 ? 'Can’t find it? Tap the shutter' : 'Looking for the card…';
          draw(res.quad ? res : null, 0);
        }
      }
      timer = setTimeout(tick, 110);
    }
    /* after the capture the frame is frozen and the 4 corners can be dragged: whatever the detector got wrong takes a second to fix */
    function capture(res) {
      if (busy || closed) return; busy = true; hint.textContent = 'Captured'; el.classList.add('flash');
      const full = mk(video.videoWidth, video.videoHeight); full.getContext('2d').drawImage(video, 0, 0);
      clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop());
      const Q = res && res.quad ? res.quad.map(p => p.slice()) : [[.12, .12], [.88, .12], [.88, .88], [.12, .88]];
      setTimeout(() => el.classList.remove('flash'), 300);
      adjust(full, Q, !!(res && res.quad));
    }
    function adjust(full, Q, found) {
      const fr = document.createElement('canvas'); fr.width = full.width; fr.height = full.height; fr.getContext('2d').drawImage(full, 0, 0); fr.className = 'sc-frame';
      video.style.display = 'none'; el.insertBefore(fr, ov); el.classList.add('adjusting');
      hint.textContent = found ? 'Drag the corners if needed' : 'Drag the corners onto the card';
      el.querySelector('.sc-bottom').innerHTML = '<button type="button" class="sc-btn" data-a="retake">Retake</button><button type="button" class="sc-btn sc-use" data-a="use">Use card</button>';
      const g = () => { const r = el.getBoundingClientRect(), s = Math.min(r.width / full.width, r.height / full.height); return { r, s, ox: (r.width - full.width * s) / 2, oy: (r.height - full.height * s) / 2 }; };
      const px = () => { const k = g(); return Q.map(([x, y]) => [k.ox + x * full.width * k.s, k.oy + y * full.height * k.s]); };
      const paint = () => {
        const k = g(), dpr = window.devicePixelRatio || 1;
        if (ov.width !== Math.round(k.r.width * dpr) || ov.height !== Math.round(k.r.height * dpr)) { ov.width = Math.round(k.r.width * dpr); ov.height = Math.round(k.r.height * dpr); }
        const c = ov.getContext('2d'), P = px(); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, k.r.width, k.r.height);
        c.beginPath(); P.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
        c.fillStyle = 'rgba(52,199,89,.14)'; c.fill(); c.lineWidth = 3; c.lineJoin = 'round'; c.strokeStyle = 'rgb(52,199,89)'; c.stroke();
        P.forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 13, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 3; c.strokeStyle = 'rgb(52,199,89)'; c.stroke(); });
      };
      let drag = -1;
      const at = e => { const k = g(); return [(e.clientX - k.r.left - k.ox) / (full.width * k.s), (e.clientY - k.r.top - k.oy) / (full.height * k.s)]; };
      ov.onpointerdown = e => {
        const P = px(), k = g(); let best = -1, bd = 50;
        P.forEach(([x, y], i) => { const d = Math.hypot(x - (e.clientX - k.r.left), y - (e.clientY - k.r.top)); if (d < bd) { bd = d; best = i; } });
        if (best >= 0) { drag = best; try { ov.setPointerCapture(e.pointerId); } catch (_) { } e.preventDefault(); }
      };
      ov.onpointermove = e => { if (drag < 0) return; const [x, y] = at(e); Q[drag] = [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))]; paint(); };
      ov.onpointerup = ov.onpointercancel = () => { drag = -1; };
      adjustDone = () => {
        let out = full;
        try { out = warp(full, shrink(Q.map(([x, y]) => [x * full.width, y * full.height]), 0.004), 2400); } catch (e) { out = full; }
        close(); opts.onCapture && opts.onCapture(out);
      };
      window.addEventListener('resize', paint); paint(); adjustPaint = paint;
    }
    tick();
  }
  root.CardScanner = { open, supported, detectQuad, warp };
})(typeof window !== 'undefined' ? window : globalThis);
