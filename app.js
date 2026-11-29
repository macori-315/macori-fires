(() => {
'use strict';

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const view = $('#view');
const D = window.MACORI;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const LEVELS = {
  hot:        { label: 'Hot – ready to close',      short: 'Hot',        desc: 'Sure purchase, needs follow-up to close' },
  interested: { label: 'Interested – has doubts',   short: 'Interested', desc: 'Purchase prospect, still has questions' },
  curious:    { label: 'Just curious',              short: 'Curious',    desc: 'Browsing, unlikely to buy' }
};
const prod = id => D.products.find(p => p.id === id);

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast('Storage is full – export the Excel now!'); return false; } }
};
let leads = store.get('macori.leads', []);
let settings = store.get('macori.settings', { name: '', role: '', bcc: '', phone: '', device: '' });
/* One Excel per device: the file name carries a device label so devices never overwrite each other. */
function deviceId() { let id = store.get('macori.deviceId', ''); if (!id) { id = Math.random().toString(36).slice(2, 6); store.set('macori.deviceId', id); } return id; }
function deviceLabel() { const t = (settings.device || '').trim().replace(/[\\/:*?"<>|#%~]+/g, ' ').replace(/\s+/g, '-').replace(/^-+|-+$/g, ''); return t || ('device-' + deviceId()); }
function odFileName() { const base = (OD.file || 'Macori-leads.xlsx').replace(/\.xlsx$/i, ''); return base + '-' + deviceLabel() + '.xlsx'; }
const saveLeads = () => { store.set('macori.leads', leads); updateCount(); odQueue(); };
const updateCount = () => { $('#leadCount').textContent = leads.length; };

let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800);
}

/* ---------- router ---------- */
const routes = { '': home, products: products, product: productDetail, lead: leadForm, leads: leadsView };
function route() {
  const h = location.hash.replace(/^#\/?/, '');
  let name = h, arg;
  if (h.startsWith('product-')) { name = 'product'; arg = h.slice(8); }
  else if (h.startsWith('lead-')) { name = 'lead'; arg = h.slice(5); }
  else if (h === 'home') name = '';
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('active', a.dataset.route === (name === 'product' ? 'products' : name)));
  (routes[name] || home)(arg);
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

/* ---------- home ---------- */
function home() {
  view.innerHTML = `
    <section class="hero">
      <img class="logo" src="img/logo-white.png" alt="Macori">
      <p>${esc(D.event)} – aerial firefighting equipment. Tap a product to see the technical data, or register a new contact.</p>
      <div class="row" style="position:relative;z-index:1">
        <a class="btn primary" href="#products">Browse products</a>
        <a class="btn" style="background:#fff" href="#lead">+ New lead</a>
      </div>
    </section>
    <h2 style="margin-top:28px">Products</h2>
    <div class="grid">
      ${D.products.map(p => `<a class="card" href="#product-${p.id}">
        <div class="thumb">${p.images[0] ? `<img src="${esc(p.images[0])}" alt="${esc(p.name)}">` : placeholder('Image coming soon')}</div>
        <div class="body"><h3>${esc(p.name)}</h3><div class="muted">${esc(p.tagline || 'Information coming soon')}</div></div></a>`).join('')}
      <a class="card newlead" href="#lead"><div class="body"><h3>New lead</h3><div>Scan a business card or type the details</div></div></a>
    </div>
    ${D.corporateVideo ? sec('Company video', `<div class="videos">${videoHtml(D.corporateVideo)}</div>`) : ''}`;
}

/* ---------- products ---------- */
const placeholder = (text, big) => `<div class="ph ${big ? 'big' : ''}"><img src="img/logo-gray-flame.png" alt=""><span>${esc(text)}</span></div>`;

function products() {
  view.innerHTML = `<h1>Products</h1><div class="grid">
    ${D.products.map(p => `<a class="card" href="#product-${p.id}">
      <div class="thumb">${p.images[0] ? `<img src="${esc(p.images[0])}" alt="${esc(p.name)}">` : placeholder('Image coming soon')}</div>
      <div class="body"><h3>${esc(p.name)}</h3><div class="muted">${esc(p.tagline || 'Information coming soon')}</div></div></a>`).join('')}
  </div>`;
}

const tableHtml = t => `<div class="tscroll"><table class="specs"><thead><tr>${t.cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
  <tbody>${t.rows.map(r => `<tr>${r.map((c, i) => i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`).join('')}</tr>`).join('')}</tbody></table></div>${t.note ? `<p class="muted small">${esc(t.note)}</p>` : ''}`;
const sec = (title, inner, cls = '') => `<section class="sec ${cls}"><h2>${esc(title)}</h2>${inner}</section>`;
const cardsGrid = (items, withNum) => `<div class="cards">${items.map((f, i) => `<div class="pcard">
  ${f.image ? `<img src="${esc(f.image)}" alt="" loading="lazy">` : ''}
  ${withNum ? `<span class="num">${i + 1}</span>` : ''}<h3>${esc(f.title)}</h3>${f.subtitle ? `<div class="sub">${esc(f.subtitle)}</div>` : ''}<p>${esc(f.text)}</p>${f.bullets ? `<ul class="feat">${f.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}</div>`).join('')}</div>`;

function productDetail(id) {
  const p = prod(id); if (!p) return products();
  const idx = D.products.findIndex(x => x.id === id);
  const empty = !p.images.length && !p.lead && !p.features?.length;
  const T = p.sectionsTitle || {};
  view.innerHTML = `
    <div class="pager">${D.products.map(x => `<a class="pill ${x.id === id ? 'on' : ''}" href="#product-${x.id}">${esc(x.name)}</a>`).join('')}</div>
    <div class="detail">
      <div class="gallery">
        <div class="main" id="gMain">${p.images[0] ? `<img src="${esc(p.images[0])}" alt="${esc(p.name)}">` : placeholder('Images coming soon', true)}</div>
        ${p.images.length > 1 ? `<div class="thumbs">${p.images.map((s, i) => `<img src="${esc(s)}" data-i="${i}" class="${i ? '' : 'on'}" alt="" loading="lazy">`).join('')}</div>` : ''}
      </div>
      <div>
        <h1>${esc(p.name)}</h1>
        ${p.tagline ? `<p class="tagline">${esc(p.tagline)}</p>` : ''}
        ${p.lead ? `<p class="lead-p">${esc(p.lead)}</p>` : ''}
        ${(p.description || []).map(t => `<p>${esc(t)}</p>`).join('')}
        ${p.highlight ? `<div class="hl">${esc(p.highlight)}</div>` : ''}
        ${empty ? `<p class="muted">Product information coming soon.</p>` : ''}
        <div class="row" style="margin-top:14px">
          <a class="btn primary" href="#lead" id="goLead">Register interest</a>
          ${p.url ? `<a class="btn" href="${esc(p.url)}" target="_blank" rel="noopener">View on macori.tech</a>` : ''}
        </div>
        ${(p.datasheets?.length || p.flyerPdf) ? `<h3 style="margin-top:18px">Documents (PDF)</h3><div class="row">${(p.datasheets || []).map(d => `<button class="btn dark small" data-doc="${esc(d.image)}" data-title="${esc(d.title)}">${esc(d.title)}</button>`).join('')}${p.flyerPdf ? `<a class="btn small" href="${esc(p.flyerPdf)}" target="_blank" rel="noopener">Flyer</a>` : ''}</div>` : ''}
      </div>
    </div>
    ${p.features?.length ? sec('Key features', cardsGrid(p.features, true)) : ''}
    ${p.variants?.length ? sec('Models', `<div class="variants">${p.variants.map(v => `<div class="variant">
        <div class="vimgs">${v.images.map(s => `<img src="${esc(s)}" alt="${esc(v.title)}" loading="lazy" data-zoom>`).join('')}</div>
        <div><h3>${esc(v.title)}</h3><p>${esc(v.text)}</p></div></div>`).join('')}</div>`) : ''}
    ${p.configs?.length ? sec(T.configs || 'Configurations', (p.configsIntro ? `<p>${esc(p.configsIntro)}</p>` : '') + cardsGrid(p.configs)) : ''}
    ${p.applications?.length ? sec('Applications', cardsGrid(p.applications)) : ''}
    ${p.table ? sec(p.table.title || 'Technical data', tableHtml(p.table)) : ''}
    ${(p.tables || []).map(t => sec(t.title, tableHtml(t))).join('')}
    ${p.benefits?.length ? sec('Benefits', `<ul class="feat big">${p.benefits.map(b => `<li>${esc(b)}</li>`).join('')}</ul>`) : ''}
    ${p.accessories?.length ? sec('Accessories', (p.accessoriesIntro ? `<p>${esc(p.accessoriesIntro)}</p>` : '') + cardsGrid(p.accessories)) : ''}
    ${p.flyerImages?.length ? sec('Flyer', `<div class="flyer">${p.flyerImages.map(f => `<img src="${esc(f)}" alt="${esc(p.name)} flyer" loading="lazy" data-zoom>`).join('')}</div>`) : ''}
    ${p.videos?.length ? sec('Videos', `<div class="videos">${p.videos.map(videoHtml).join('')}</div>`) : ''}
    <div class="endcta"><button class="btn primary big" id="goLead2">Register interest in ${esc(p.name)}</button></div>
    <div class="row" style="margin-top:22px">
      ${idx > 0 ? `<a class="btn" href="#product-${D.products[idx - 1].id}">← ${esc(D.products[idx - 1].name)}</a>` : ''}
      <span class="spacer"></span>
      ${idx < D.products.length - 1 ? `<a class="btn" href="#product-${D.products[idx + 1].id}">${esc(D.products[idx + 1].name)} →</a>` : ''}
    </div>`;
  const thumbs = view.querySelector('.thumbs');
  if (thumbs) thumbs.addEventListener('click', e => {
    const i = e.target.dataset.i; if (i == null) return;
    $('#gMain').innerHTML = `<img src="${esc(p.images[i])}" alt="">`;
    thumbs.querySelectorAll('img').forEach(im => im.classList.toggle('on', im.dataset.i === i));
  });
  const goLead = e => { e.preventDefault(); sessionStorage.setItem('macori.preselect', p.id); location.hash = '#lead'; };
  $('#goLead').addEventListener('click', goLead); $('#goLead2').addEventListener('click', goLead);
}
const EMBED = !(window.MACORI_CONFIG && window.MACORI_CONFIG.embedVideos === false);
function videoHtml(v) {
  if (v.type === 'youtube' && !EMBED) return `<a class="vlink" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener"><span class="play">▶</span><span><strong>${esc(v.title || 'Watch video')}</strong><br><small>Opens on YouTube</small></span></a>`;
  return v.type === 'youtube'
    ? `<div class="vid"><iframe src="https://www.youtube-nocookie.com/embed/${esc(v.id)}" title="${esc(v.title || '')}" allow="fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>
       <a class="small" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener">${esc(v.title || 'Open on YouTube')} ↗ (needs internet)</a></div>`
    : `<video src="${esc(v.src)}" controls playsinline preload="metadata"></video>`;
}
function openDoc(src, title) {
  const d = $('#dlg'); d.className = 'docviewer'; let z = 1;
  d.innerHTML = `<div class="dvbar"><strong>${esc(title)}</strong><span class="spacer"></span>
    <button class="btn small" value="out" aria-label="Zoom out">−</button><button class="btn small" value="in" aria-label="Zoom in">+</button><button class="btn small primary" value="close">Close</button></div>
    <div class="dvscroll"><img src="${esc(src)}" alt="${esc(title)}"></div>`;
  const img = d.querySelector('img');
  d.onclick = e => {
    const v = e.target.value;
    if (e.target === d || v === 'close') return d.close();
    if (v === 'in') z = Math.min(3, z + .5); else if (v === 'out') z = Math.max(1, z - .5); else return;
    const sc = d.querySelector('.dvscroll'), cx = (sc.scrollLeft + sc.clientWidth / 2) / sc.scrollWidth, cy = (sc.scrollTop + sc.clientHeight / 2) / sc.scrollHeight;
    img.style.width = (z * 100) + '%';
    sc.scrollLeft = cx * sc.scrollWidth - sc.clientWidth / 2; sc.scrollTop = cy * sc.scrollHeight - sc.clientHeight / 2;
  };
  d.showModal();
}
function zoomHandler(e) {
  const b = e.target.closest('[data-doc]'); if (b) return openDoc(b.dataset.doc, b.dataset.title);
  const img = e.target.closest('#gMain img, img[data-zoom]'); if (!img) return;
  const d = $('#dlg'); d.className = 'lightbox'; d.innerHTML = `<img src="${esc(img.src)}" alt="">`;
  d.onclick = () => { d.close(); d.className = ''; };
  d.showModal();
}

/* ---------- lead form ---------- */
let draft = null;
function blankLead() { return { id: uid(), createdAt: new Date().toISOString(), name: '', company: '', title: '', email: '', phone: '', notes: '', products: [], level: 'interested', emailed: false, card: null }; }

function leadForm(editId) {
  const editing = editId ? leads.find(l => l.id === editId) : null;
  if (editing) draft = { ...editing, products: [...editing.products] };
  else if (!draft || leads.some(l => l.id === draft.id)) draft = blankLead();
  const pre = sessionStorage.getItem('macori.preselect');
  if (pre && !editing) { if (!draft.products.includes(pre)) draft.products.push(pre); sessionStorage.removeItem('macori.preselect'); }
  const d = draft;
  view.innerHTML = `
    <h1>${editing ? 'Edit lead' : 'New lead'}</h1>
    <div class="scan">
      ${d.card ? `<img class="card-img" src="${d.card}" alt="Business card">` : ''}
      <div class="msg"><strong>Scan business card</strong><div class="muted" id="scanMsg">Take a photo of the card and the fields fill in automatically. You can correct anything below.</div>
        <div class="bar" id="scanBar" hidden><i></i></div></div>
      <label class="btn dark" for="cardFile">Take photo</label>
      <input id="cardFile" type="file" accept="image/*" capture="environment" hidden>
    </div>
    <form id="f" class="form" autocomplete="off">
      <div class="field"><label class="lbl" for="name">Name</label><input id="name" type="text" value="${esc(d.name)}" autocapitalize="words"></div>
      <div class="field"><label class="lbl" for="company">Company</label><input id="company" type="text" value="${esc(d.company)}" autocapitalize="words"></div>
      <div class="field"><label class="lbl" for="title">Job title</label><input id="title" type="text" value="${esc(d.title)}" autocapitalize="words"></div>
      <div class="field"><label class="lbl" for="email">Email</label><input id="email" type="email" value="${esc(d.email)}" autocapitalize="none" inputmode="email"></div>
      <div class="field"><label class="lbl" for="phone">Phone (optional)</label><input id="phone" type="tel" value="${esc(d.phone)}"></div>
      <div class="field full"><label class="lbl">Products of interest</label>
        <div class="chips">${D.products.map(p => `<label class="chip"><input type="checkbox" name="prod" value="${p.id}" ${d.products.includes(p.id) ? 'checked' : ''}><span>${esc(p.name)}</span></label>`).join('')}</div></div>
      <div class="field full"><label class="lbl" for="notes">What are they interested in?</label><textarea id="notes" placeholder="Short description of their need, aircraft type, timeline…">${esc(d.notes)}</textarea></div>
      <div class="field full"><label class="lbl">Lead level</label>
        <div class="levels">${Object.entries(LEVELS).map(([k, v]) => `<label class="chip radio ${k}"><input type="radio" name="level" value="${k}" ${d.level === k ? 'checked' : ''}><span>${esc(v.label)}<small>${esc(v.desc)}</small></span></label>`).join('')}</div></div>
      <div class="field full row" style="flex-direction:row;margin-top:6px">
        <button class="btn primary" type="submit">${editing ? 'Save changes' : 'Save lead'}</button>
        <button class="btn" type="button" id="cancel">${editing ? 'Cancel' : 'Clear'}</button>
      </div>
    </form>`;

  const sync = () => {
    d.name = $('#name').value.trim(); d.company = $('#company').value.trim(); d.title = $('#title').value.trim();
    d.email = $('#email').value.trim(); d.phone = $('#phone').value.trim(); d.notes = $('#notes').value.trim();
    d.products = [...view.querySelectorAll('input[name=prod]:checked')].map(i => i.value);
    d.level = (view.querySelector('input[name=level]:checked') || {}).value || 'interested';
  };
  $('#f').addEventListener('input', sync);
  $('#f').addEventListener('change', sync);
  $('#cancel').addEventListener('click', () => { draft = null; location.hash = editing ? '#leads' : '#lead'; if (!editing) route(); });
  $('#f').addEventListener('submit', e => {
    e.preventDefault(); sync();
    if (!d.name && !d.email && !d.company) return toast('Add at least a name, company or email');
    if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return toast('The email address does not look valid');
    const i = leads.findIndex(l => l.id === d.id);
    if (i >= 0) leads[i] = d; else leads.unshift(d);
    saveLeads(); draft = null;
    toast(editing ? 'Lead updated' : 'Lead saved'); location.hash = '#leads';
  });
  $('#cardFile').addEventListener('change', e => e.target.files[0] && scanCard(e.target.files[0], sync));
}

/* ---------- business-card OCR ---------- */
let worker = null;
async function getWorker(onProgress) {
  if (!worker) {
    worker = await Tesseract.createWorker('eng', 1, {
      workerPath: 'vendor/worker.min.js', corePath: 'vendor/core/', langPath: 'vendor/lang/', workerBlobURL: false,
      logger: m => onProgress && m.status === 'recognizing text' && onProgress(m.progress)
    });
  }
  return worker;
}
function loadImage(file) {
  return new Promise((res, rej) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = rej; im.src = u; });
}
function render(im, maxSide, gray) {
  const k = Math.min(1, maxSide / Math.max(im.width, im.height));
  const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
  const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height);
  if (gray) { // grayscale + contrast stretch helps OCR on glossy cards
    const id = x.getImageData(0, 0, c.width, c.height), p = id.data; let lo = 255, hi = 0;
    for (let i = 0; i < p.length; i += 4) { const g = .299 * p[i] + .587 * p[i + 1] + .114 * p[i + 2]; p[i] = g; if (g < lo) lo = g; if (g > hi) hi = g; }
    const s = 255 / Math.max(1, hi - lo);
    for (let i = 0; i < p.length; i += 4) { const g = Math.max(0, Math.min(255, (p[i] - lo) * s)); p[i] = p[i + 1] = p[i + 2] = g; }
    x.putImageData(id, 0, 0);
  }
  return c;
}
async function scanCard(file, sync) {
  const msg = $('#scanMsg'), bar = $('#scanBar'), fill = bar.firstElementChild;
  if (window.MACORI_CONFIG && window.MACORI_CONFIG.ocr === false) {
    try {
      draft.card = render(await loadImage(file), 420, false).toDataURL('image/jpeg', .7);
      const img = view.querySelector('.card-img');
      if (img) img.src = draft.card; else $('.scan').insertAdjacentHTML('afterbegin', `<img class="card-img" src="${draft.card}" alt="Business card">`);
      msg.textContent = 'Photo saved with the lead. Automatic reading of the card text is not available in this preview – type the details below.';
    } catch { msg.textContent = 'Could not open the photo. Please type the details.'; }
    return;
  }
  bar.hidden = false; fill.style.width = '3%'; msg.textContent = 'Reading card… (first scan takes a few seconds)';
  try {
    const im = await loadImage(file);
    draft.card = render(im, 420, false).toDataURL('image/jpeg', .7);
    const w = await getWorker(p => fill.style.width = Math.round(5 + p * 95) + '%');
    const { data } = await w.recognize(render(im, 1800, true));
    const f = parseCard(data.text);
    const set = (id, v) => { if (v && !$('#' + id).value) $('#' + id).value = v; };
    set('name', f.name); set('company', f.company); set('title', f.title); set('email', f.email); set('phone', f.phone);
    sync();
    const n = ['name', 'company', 'title', 'email', 'phone'].filter(k => f[k]).length;
    msg.textContent = n ? `Done – ${n} fields detected. Please check them.` : 'Could not read the card clearly. Try again with better light, or type the details.';
    const img = view.querySelector('.card-img');
    if (img) img.src = draft.card; else $('.scan').insertAdjacentHTML('afterbegin', `<img class="card-img" src="${draft.card}" alt="Business card">`);
  } catch (err) {
    console.error(err); msg.textContent = 'Card reading failed – please type the details manually.';
  }
  fill.style.width = '100%'; setTimeout(() => bar.hidden = true, 600);
}
function parseCard(text) {
  const lines = text.split(/\r?\n/).map(l => l.replace(/[|_]/g, ' ').replace(/\s+/g, ' ').trim()).filter(l => l.length > 1);
  const out = { name: '', company: '', title: '', email: '', phone: '' };
  const used = new Set();
  const mail = text.match(/[A-Za-z0-9._%+-]+\s?@\s?[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  if (mail) out.email = mail[0].replace(/\s/g, '').toLowerCase();
  lines.forEach((l, i) => { if (/@/.test(l) || /^(www\.|https?:)/i.test(l)) used.add(i); });
  lines.forEach((l, i) => {
    if (out.phone || /@/.test(l)) return;
    const m = l.match(/(?:^|\b)(?:t|tel|mob|mobile|phone|m|cell)?\.?:?\s*(\+?\d[\d\s().\-\/]{7,}\d)/i);
    if (m && m[1].replace(/\D/g, '').length >= 8) { out.phone = m[1].trim(); used.add(i); }
  });
  const titleRe = /\b(manager|director|engineer|ceo|cto|coo|cfo|pilot|head|chief|sales|operations|officer|president|owner|founder|partner|responsible|commander|captain|supervisor|coordinator|specialist|consultant|executive|procurement|purchas|technician|chef|leiter|directeur|gerente|jefe)\b/i;
  const compRe = /\b(ltd|llc|gmbh|inc|s\.?l\.?|s\.?a\.?|s\.?r\.?l\.?|ag|bv|oy|ab|as|corp|co\.|company|group|aviation|aero|air|helicopters?|heli|rescue|fire|services|systems|industries|airlines|police|forest|national|ministry|department)\b/i;
  lines.forEach((l, i) => { if (!out.title && !used.has(i) && titleRe.test(l) && !/\d{4,}/.test(l)) { out.title = l; used.add(i); } });
  lines.forEach((l, i) => { if (!out.company && !used.has(i) && compRe.test(l) && !/\d{4,}/.test(l)) { out.company = l; used.add(i); } });
  lines.forEach((l, i) => {
    if (out.name || used.has(i)) return;
    const w = l.replace(/^(mr|mrs|ms|dr|ing)\.?\s+/i, '').split(' ');
    if (w.length >= 2 && w.length <= 4 && /^[\p{Lu}][\p{L}'’.\-]+$/u.test(w[0]) && w.every(x => /^[\p{L}'’.\-]+$/u.test(x)) && !compRe.test(l)) { out.name = l; used.add(i); }
  });
  if (!out.company) {
    const dom = (out.email.split('@')[1] || '').split('.')[0];
    if (dom && !/^(gmail|hotmail|outlook|yahoo|icloud|live|gmx|web|protonmail)$/.test(dom)) out.company = dom.charAt(0).toUpperCase() + dom.slice(1);
  }
  return out;
}

/* ---------- leads list ---------- */
function leadsView() {
  const by = k => leads.filter(l => l.level === k);
  view.innerHTML = `
    <div class="row"><h1 style="margin:0">Leads</h1><span class="spacer"></span>
      ${odEnabled() && odAccount ? `<button class="btn dark" id="odNow">Save to OneDrive now</button>` : ''}
      <button class="btn ${odEnabled() && odAccount ? '' : 'dark'}" id="xl" ${leads.length ? '' : 'disabled'}>Excel – share / save</button>
      <button class="btn" id="xlDl" ${leads.length ? '' : 'disabled'}>Download .xlsx</button>
      <a class="btn primary" href="#lead">+ New lead</a></div>
    <div class="stats">
      <div class="stat"><b>${leads.length}</b>Total</div>
      <div class="stat hot"><b>${by('hot').length}</b>Hot</div>
      <div class="stat"><b>${by('interested').length}</b>Interested</div>
      <div class="stat"><b>${by('curious').length}</b>Curious</div>
    </div>
    ${leads.length ? Object.keys(LEVELS).map(k => by(k).length ? `
      <section class="group"><h2><span class="lvl ${k}">${LEVELS[k].short}</span> ${LEVELS[k].label} <span class="muted">(${by(k).length})</span></h2>
      ${by(k).map(leadRow).join('')}</section>` : '').join('')
      : `<div class="empty">No leads yet. Tap <strong>+ New lead</strong> to register the first contact.</div>`}
    ${leads.length ? `<p class="muted" style="margin-top:30px">Data is stored on this iPad. Export the Excel regularly as a backup.
      <a href="#" id="bk">Save backup (JSON)</a> · <a href="#" id="rs">Restore backup</a></p><input id="rsFile" type="file" accept=".json,application/json" hidden>` : `<p class="muted"><a href="#" id="rs">Restore backup</a></p><input id="rsFile" type="file" accept=".json,application/json" hidden>`}`;
  view.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => leadAction(b.dataset.act, b.dataset.id)));
  if ($('#odNow')) $('#odNow').onclick = () => { odDirty = true; odSync(); toast('Saving to OneDrive…'); };
  if ($('#xl')) { $('#xl').onclick = () => exportXlsx(true); $('#xlDl').onclick = () => exportXlsx(false); }
  const bk = $('#bk'); if (bk) bk.onclick = e => { e.preventDefault(); download(new Blob([JSON.stringify({ leads, settings }, null, 1)], { type: 'application/json' }), 'macori-leads-backup.json'); };
  $('#rs').onclick = e => { e.preventDefault(); $('#rsFile').click(); };
  $('#rsFile').onchange = async e => {
    try { const j = JSON.parse(await e.target.files[0].text()); const ids = new Set(leads.map(l => l.id)); const add = (j.leads || []).filter(l => !ids.has(l.id));
      leads = leads.concat(add); saveLeads(); toast(`${add.length} leads restored`); leadsView(); } catch { toast('Invalid backup file'); }
  };
}
function leadRow(l) {
  const time = new Date(l.createdAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  return `<div class="lead"><div class="who">
      <strong>${esc(l.name || '(no name)')}</strong> <span class="muted">· ${esc([l.title, l.company].filter(Boolean).join(', '))}</span>
      <div class="meta">${esc(l.email)}${l.phone ? ' · ' + esc(l.phone) : ''} · ${time} ${l.emailed ? '· <span class="sent">✓ follow-up sent</span>' : ''}</div>
      ${l.notes ? `<div class="meta" style="color:var(--text)">${esc(l.notes)}</div>` : ''}
      <div class="tags">${l.products.map(id => `<span class="tag">${esc(prod(id)?.name || id)}</span>`).join('')}</div>
    </div>
    <div class="row">
      <button class="btn primary small" data-act="mail" data-id="${l.id}" ${l.email ? '' : 'disabled'}>Prepare email</button>
      <button class="btn small" data-act="edit" data-id="${l.id}">Edit</button>
      <button class="btn small danger" data-act="del" data-id="${l.id}">Delete</button>
    </div></div>`;
}
function leadAction(act, id) {
  const l = leads.find(x => x.id === id); if (!l) return;
  if (act === 'edit') { location.hash = '#lead-' + id; }
  if (act === 'del') confirmDlg(`Delete ${l.name || 'this lead'}?`, 'This cannot be undone.', () => { leads = leads.filter(x => x.id !== id); saveLeads(); leadsView(); toast('Lead deleted'); });
  if (act === 'mail') {
    emailDialog(l);
  }
}

/* ---------- follow-up email ---------- */
function buildEmail(l) {
  const first = (l.name || '').split(' ')[0] || 'there';
  const names = l.products.map(id => prod(id)?.name).filter(Boolean);
  const plist = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.slice(-1) : names[0] || 'our products';
  const sheets = l.products.map(id => prod(id)).filter(p => p && p.url).map(p => `• ${p.name}: ${p.url}`);
  const ev = D.event;
  const sign = ['Best regards,', settings.name || '[Your name]', settings.role, 'Macori', settings.phone || D.phone, D.email, D.website].filter(Boolean).join('\n');
  const topic = l.notes ? `\nYou mentioned: "${l.notes}"\n` : '';
  let subject, body;
  if (l.level === 'hot') {
    subject = `Macori – next steps on ${plist}`;
    body = `Dear ${first},\n\nThank you for visiting us at ${ev}. It was great to talk about ${plist}.\n${topic}\nAs discussed, I would like to move forward and prepare a proposal for you. Could you confirm the quantities, aircraft type and timeline you have in mind? I can also arrange a call this week to finalise the details.\n\nI'll follow up with the documentation and a quotation as soon as I have your confirmation.\n\n${sign}`;
  } else if (l.level === 'interested') {
    subject = `Macori – information on ${plist}`;
    body = `Dear ${first},\n\nThank you for visiting us at ${ev}. It was a pleasure to present ${plist}.\n${topic}\n${sheets.length ? 'You can find the technical information, photos and videos here:\n' + sheets.join('\n') + '\n\n' : ''}If you have any questions, or would like to go through the details together, I'm happy to set up a short call or a demonstration at a time that suits you.\n\n${sign}`;
  } else {
    subject = `Thank you for visiting Macori at ${ev}`;
    body = `Dear ${first},\n\nThank you for stopping by our stand at ${ev}. We enjoyed meeting you.\n${topic}\nYou can find more information about ${plist} on our website: ${D.website}\n\nIf you ever need anything, just reply to this email.\n\n${sign}`;
  }
  return { to: l.email, subject, body, bcc: settings.bcc };
}
function mailtoUrl(m) {
  const q = [`subject=${encodeURIComponent(m.subject)}`, `body=${encodeURIComponent(m.body)}`];
  if (m.bcc) q.push(`bcc=${encodeURIComponent(m.bcc)}`);
  return `mailto:${encodeURIComponent(m.to)}?${q.join('&')}`;
}
function emailDialog(l) {
  const m = buildEmail(l), d = $('#dlg');
  d.innerHTML = `<h2>Follow-up email</h2>
    <div class="field"><label class="lbl">To</label><input id="mTo" type="email" value="${esc(m.to)}"></div>
    <div class="field" style="margin-top:10px"><label class="lbl">Subject</label><input id="mSub" type="text" value="${esc(m.subject)}"></div>
    <div class="field" style="margin-top:10px"><label class="lbl">Message (edit if you like)</label><textarea id="mBody" style="min-height:260px">${esc(m.body)}</textarea></div>
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn" value="close">Close</button><button class="btn" value="copy">Copy text</button><button class="btn primary" value="open">Open in Mail</button></div>`;
  const cur = () => ({ to: $('#mTo').value.trim(), subject: $('#mSub').value, body: $('#mBody').value, bcc: m.bcc });
  const sent = () => { l.emailed = true; saveLeads(); if (location.hash === '#leads') leadsView(); };
  d.onclick = async e => {
    const v = e.target.value; if (!v) return;
    if (v === 'close') return d.close();
    if (v === 'open') { sent(); window.open(mailtoUrl(cur()), '_self'); toast('Opening Mail… if nothing happens, use Copy text'); }
    if (v === 'copy') {
      const x = cur(), txt = `To: ${x.to}\nSubject: ${x.subject}\n\n${x.body}`;
      try { await navigator.clipboard.writeText(txt); toast('Email copied'); sent(); }
      catch { const t = $('#mBody'); t.focus(); t.select(); try { document.execCommand('copy'); toast('Message copied'); sent(); } catch { toast('Select the text and copy it manually'); } }
    }
  };
  d.showModal();
}



/* ---------- Excel ---------- */
function workbook() {
  const wb = XLSX.utils.book_new();
  const rows = list => list.map(l => {
    const r = {
      'Date': new Date(l.createdAt).toLocaleString('en-GB'),
      'Lead level': LEVELS[l.level]?.label || l.level,
      'Name': l.name, 'Company': l.company, 'Job title': l.title, 'Email': l.email, 'Phone': l.phone,
      'Interest / notes': l.notes,
      'Products': l.products.map(id => prod(id)?.name || id).join(', ')
    };
    D.products.forEach(p => r[p.name] = l.products.includes(p.id) ? 'X' : '');
    r['Follow-up sent'] = l.emailed ? 'Yes' : 'No';
    return r;
  });
  const add = (name, list) => {
    const ws = XLSX.utils.json_to_sheet(rows(list));
    ws['!cols'] = [18, 24, 22, 24, 22, 30, 16, 40, 30, ...D.products.map(() => 11), 14].map(w => ({ wch: w }));
    ws['!autofilter'] = { ref: ws['!ref'] };
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  add('All leads', leads);
  ['hot', 'interested', 'curious'].forEach(k => add(LEVELS[k].short, leads.filter(l => l.level === k)));
  return wb;
}
function xlsxBlob() {
  const out = XLSX.write(workbook(), { bookType: 'xlsx', type: 'array' });
  return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const fileName = () => `Macori-leads-${D.event.replace(/\s+/g, '-')}.xlsx`;
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
async function exportXlsx(share) {
  const blob = xlsxBlob(), name = fileName();
  if (share && navigator.canShare && !window.claude) {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Macori leads' }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
  }
  try {
    const dl = window.claude && await window.claude.use('downloads');
    if (dl) { await dl.save({ filename: name, data: blob }); toast('Excel saved'); return; }
  } catch (e) { if (e && e.code === 'declined') return; }
  download(blob, name); toast('Excel downloaded');
}


/* ---------- OneDrive sync (Microsoft Graph) ---------- */
const OD = D.onedrive || {};
const SCOPES = ['Files.ReadWrite', 'User.Read'];
let msalApp = null, odAccount = null, odState = 'off', odBusy = false, odDirty = false, odTimer;
const odEnabled = () => !!(OD.clientId && window.msal);
function odSet(state, text) {
  odState = state; odText = text;
  const el = $('#odStatus'); if (!el) return;
  el.hidden = !odEnabled(); el.dataset.s = state; el.textContent = '☁ ' + text; el.title = text;
}
let odText = '';
async function odInit() {
  if (!odEnabled()) return;
  try {
    msalApp = new msal.PublicClientApplication({
      auth: { clientId: OD.clientId, authority: OD.authority || 'https://login.microsoftonline.com/common', redirectUri: location.origin + location.pathname, navigateToLoginRequestUrl: false },
      cache: { cacheLocation: 'localStorage' } });
    await msalApp.initialize();
    const r = await msalApp.handleRedirectPromise();
    if (r && r.account) msalApp.setActiveAccount(r.account);
    odAccount = msalApp.getActiveAccount() || msalApp.getAllAccounts()[0] || null;
    if (odAccount) { msalApp.setActiveAccount(odAccount); odSet('ok', 'OneDrive connected'); odDirty = true; odSync(); }
    else odSet('off', 'Sign in to OneDrive');
  } catch (e) { console.warn(e); odSet('err', 'OneDrive sign-in failed'); }
}
function odSignIn() { if (msalApp) msalApp.loginRedirect({ scopes: SCOPES }); }
function odSignOut() { if (msalApp && odAccount) { const a = odAccount; odAccount = null; msalApp.logoutRedirect({ account: a, postLogoutRedirectUri: location.origin + location.pathname }); } }
async function odToken() {
  try { return (await msalApp.acquireTokenSilent({ scopes: SCOPES, account: odAccount })).accessToken; }
  catch (e) { odSet('auth', 'Sign in again to OneDrive'); throw e; }
}
function odQueue() { if (!odEnabled() || !odAccount) return; odDirty = true; clearTimeout(odTimer); odTimer = setTimeout(odSync, 1500); }
async function odSync() {
  if (!odEnabled() || !odAccount) return;
  if (odBusy) { odDirty = true; return; }
  if (!navigator.onLine) { odDirty = true; odSet('wait', 'Waiting for connection – will save later'); return; }
  odBusy = true; odDirty = false; odSet('sync', 'Saving to OneDrive…');
  try {
    const token = await odToken();
    const path = [OD.folder || 'European Rotors 2026', odFileName()].map(encodeURIComponent).join('/');
    const r = await fetch(`https://graph.microsoft.com/v1.0/me/drive/root:/${path}:/content?@microsoft.graph.conflictBehavior=replace`,
      { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, body: xlsxBlob() });
    if (!r.ok) throw new Error('Graph ' + r.status);
    odSet('ok', 'Saved to OneDrive ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
  } catch (e) { console.warn(e); odDirty = true; if (odState !== 'auth') odSet('err', 'Not saved to OneDrive – will retry'); }
  odBusy = false;
}
window.addEventListener('online', () => { if (odDirty) odSync(); });
setInterval(() => { if (odDirty && odState !== 'auth' && !odBusy) odSync(); }, 60000);

/* ---------- dialogs ---------- */
function confirmDlg(title, text, ok) {
  const d = $('#dlg');
  d.innerHTML = `<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row" style="justify-content:flex-end"><button class="btn" value="no">Cancel</button><button class="btn primary" value="yes">Delete</button></div>`;
  d.onclick = e => { const v = e.target.value; if (v) { d.close(); if (v === 'yes') ok(); } };
  d.showModal();
}
$('#btnSettings').addEventListener('click', () => {
  const d = $('#dlg');
  d.innerHTML = `<h2>Settings</h2><p class="muted">Used to sign the follow-up emails.</p>
    <div class="form" style="grid-template-columns:1fr">
      <div class="field"><label class="lbl">Device name (e.g. iPad stand, iPhone Marta) – names the Excel file</label><input id="sDevice" type="text" value="${esc(settings.device || '')}" placeholder="device-${deviceId()}"></div>
      <div class="field"><label class="lbl">Your name</label><input id="sName" type="text" value="${esc(settings.name)}"></div>
      <div class="field"><label class="lbl">Your role</label><input id="sRole" type="text" value="${esc(settings.role)}"></div>
      <div class="field"><label class="lbl">Your phone</label><input id="sPhone" type="tel" value="${esc(settings.phone)}"></div>
      <div class="field"><label class="lbl">BCC address (copy every follow-up to…)</label><input id="sBcc" type="email" value="${esc(settings.bcc)}" autocapitalize="none"></div>
    </div>
    <h3 style="margin-top:18px">OneDrive</h3>
    <p class="muted small" id="odInfo">${odEnabled() ? esc(odText || 'Not signed in') + `. Leads are saved automatically to “${esc(OD.folder || 'European Rotors 2026')}” as ${esc(odFileName())}.` : 'Automatic OneDrive saving is not configured in this version.'}</p>
    ${odEnabled() ? `<div class="row">${odAccount ? `<button class="btn small" value="odnow">Save now</button><button class="btn small" value="odout">Sign out</button>` : `<button class="btn small dark" value="odin">Sign in to OneDrive</button>`}</div>` : ''}
    <div class="row" style="justify-content:flex-end;margin-top:18px"><button class="btn" value="no">Close</button><button class="btn primary" value="yes">Save</button></div>`;
  d.onclick = e => {
    const v = e.target.value; if (!v) return;
    if (v === 'odin') return odSignIn();
    if (v === 'odout') return odSignOut();
    if (v === 'odnow') { odDirty = true; odSync(); toast('Saving to OneDrive…'); return; }
    if (v === 'yes') { settings = { device: $('#sDevice').value.trim(), name: $('#sName').value.trim(), role: $('#sRole').value.trim(), phone: $('#sPhone').value.trim(), bcc: $('#sBcc').value.trim() }; store.set('macori.settings', settings); toast('Settings saved'); odQueue(); }
    d.close();
  };
  d.showModal();
});

view.addEventListener('click', zoomHandler);
$('#dlg').addEventListener('close', () => { $('#dlg').className = ''; });

/* ---------- start ---------- */
updateCount();
route();
odInit();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
