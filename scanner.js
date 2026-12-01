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

  /* ---- find the card in one (small) RGBA frame ---- */
  function detectQuad(p, w, h) {
    const bw = Math.max(3, Math.round(Math.min(w, h) * 0.05)), S = [[], [], []];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (y < bw || y >= h - bw || x < bw || x >= w - bw) { const i = (y * w + x) * 4; S[0].push(p[i]); S[1].push(p[i + 1]); S[2].push(p[i + 2]); }
    const med = a => { a.sort((u, v) => u - v); return a[a.length >> 1]; }, bg = S.map(med);
    let d = new Float32Array(w * h), mx = 0;
    for (let i = 0; i < w * h; i++) { const dr = p[i * 4] - bg[0], dg = p[i * 4 + 1] - bg[1], db = p[i * 4 + 2] - bg[2]; d[i] = Math.sqrt(dr * dr + dg * dg + db * db); }
    d = boxMean(d, w, h, 1);
    for (let i = 0; i < d.length; i++) if (d[i] > mx) mx = d[i];
    if (mx < 30) return { ok: false, why: 'flat' };
    const hist = new Float64Array(256); for (let i = 0; i < d.length; i++) hist[Math.min(255, Math.floor(d[i] / (mx + 1e-6) * 256))]++;
    const tot = d.length; let sumAll = 0; for (let i = 0; i < 256; i++) sumAll += i * hist[i];
    let wB = 0, sumB = 0, bestV = -1, bestT = 0;
    for (let i = 0; i < 256; i++) { wB += hist[i]; if (!wB) continue; const wF = tot - wB; if (!wF) break; sumB += i * hist[i]; const mB = sumB / wB, mF = (sumAll - sumB) / wF, v = wB * wF * (mB - mF) * (mB - mF); if (v > bestV) { bestV = v; bestT = i; } }
    const thr = Math.max((bestT + 1) * (mx + 1e-6) / 256, 24);
    const mask = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) mask[i] = d[i] > thr ? 1 : 0;
    const seen = new Uint8Array(w * h), q = new Int32Array(w * h); let best = null, bs = 0;
    for (let i = 0; i < w * h; i++) {
      if (!mask[i] || seen[i]) continue;
      let qs = 0, qe = 0; q[qe++] = i; seen[i] = 1; let n = 0, minS = 1e9, maxS = -1e9, minD = 1e9, maxD = -1e9, tl, br, tr, bl;
      while (qs < qe) {
        const j = q[qs++], jy = (j / w) | 0, jx = j - jy * w; n++;
        const s = jx + jy, df = jx - jy;
        if (s < minS) { minS = s; tl = [jx, jy]; } if (s > maxS) { maxS = s; br = [jx, jy]; } if (df > maxD) { maxD = df; tr = [jx, jy]; } if (df < minD) { minD = df; bl = [jx, jy]; }
        if (jx > 0 && mask[j - 1] && !seen[j - 1]) { seen[j - 1] = 1; q[qe++] = j - 1; } if (jx < w - 1 && mask[j + 1] && !seen[j + 1]) { seen[j + 1] = 1; q[qe++] = j + 1; }
        if (jy > 0 && mask[j - w] && !seen[j - w]) { seen[j - w] = 1; q[qe++] = j - w; } if (jy < h - 1 && mask[j + w] && !seen[j + w]) { seen[j + w] = 1; q[qe++] = j + w; }
      }
      if (n > bs) { bs = n; best = { n, quad: [tl, tr, br, bl] }; }
    }
    if (!best) return { ok: false, why: 'none' };
    const Q = best.quad.map(([x, y]) => [x + 0.5, y + 0.5]);
    const area = Math.abs(Q.reduce((s, [x, y], i) => { const [x2, y2] = Q[(i + 1) % 4]; return s + (x * y2 - x2 * y); }, 0)) / 2;
    const frac = area / (w * h), fill = best.n / Math.max(1, area);
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const W = (dist(Q[0], Q[1]) + dist(Q[3], Q[2])) / 2, H = (dist(Q[0], Q[3]) + dist(Q[1], Q[2])) / 2, ar = W / Math.max(1, H);
    const m = Math.max(2, 0.012 * Math.min(w, h)), inside = Q.every(([x, y]) => x > m && y > m && x < w - m && y < h - m);
    const res = { quad: Q.map(([x, y]) => [x / w, y / h]), frac, fill, ar, inside };
    if (frac < 0.12 || frac > 0.9) return Object.assign(res, { ok: false, why: 'size' });
    if (fill < 0.72 || fill > 1.2) return Object.assign(res, { ok: false, why: 'shape' });
    if (!((ar >= 1.2 && ar <= 2.4) || (ar >= 0.42 && ar <= 0.83))) return Object.assign(res, { ok: false, why: 'ratio' });
    if (!inside) return Object.assign(res, { ok: false, why: 'edge' });
    return Object.assign(res, { ok: true });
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
    let stream = null, timer = 0, steady = 0, last = null, lastOkAt = 0, busy = false, started = Date.now(), closed = false;
    const close = () => { if (closed) return; closed = true; active = false; clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop()); el.remove(); document.body.classList.remove('scanning'); document.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); };
    const onKey = e => { if (e.key === 'Escape') close(); }, onVis = () => { if (document.hidden) close(); };
    document.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', onVis);
    el.addEventListener('click', e => {
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'cancel') close();
      else if (a.dataset.a === 'photo') { close(); opts.onPhoto && opts.onPhoto(); }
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
        const res = detectQuad(sx.getImageData(0, 0, sw, sh).data, sw, sh);
        if (res.ok) {
          lastOkAt = Date.now();
          const disp = last ? res.quad.reduce((s, [x, y], i) => s + Math.hypot(x - last.quad[i][0], y - last.quad[i][1]), 0) / 4 : 1;
          steady = disp < 0.012 ? steady + 1 : 1; last = res;
          hint.textContent = steady >= STEADY ? 'Captured' : 'Hold steady…';
          draw(res, Math.min(1, steady / STEADY));
          if (steady >= STEADY) { capture(res); return; }
        } else {
          steady = Math.max(0, steady - 2); if (steady === 0) last = null;
          hint.textContent = Date.now() - started > 7000 ? 'Can’t find it? Tap the shutter' : 'Looking for the card…';
          draw(res.quad ? res : null, 0);
        }
      }
      timer = setTimeout(tick, 110);
    }
    function capture(res) {
      if (busy || closed) return; busy = true; hint.textContent = 'Captured'; el.classList.add('flash');
      const full = mk(video.videoWidth, video.videoHeight); full.getContext('2d').drawImage(video, 0, 0);
      let out = full;
      if (res && res.quad) { try { out = warp(full, shrink(res.quad.map(([x, y]) => [x * full.width, y * full.height]), 0.012), 2400); } catch (e) { out = full; } }
      close(); opts.onCapture && opts.onCapture(out);
    }
    tick();
  }
  root.CardScanner = { open, supported, detectQuad, warp };
})(typeof window !== 'undefined' ? window : globalThis);
