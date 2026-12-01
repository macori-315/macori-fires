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
const updateCount = () => document.querySelectorAll('.leadCountN').forEach(e => { e.textContent = leads.length; });

let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800);
}

/* ---------- router ---------- */
const routes = { '': home, products: products, product: productDetail, lead: leadForm, leads: leadsView, contact: contactView };
function route() {
  const h = location.hash.replace(/^#\/?/, '');
  let name = h, arg;
  if (h.startsWith('product-')) { name = 'product'; arg = h.slice(8); }
  else if (h.startsWith('lead-')) { name = 'lead'; arg = h.slice(5); }
  else if (h.startsWith('contact-')) { name = 'contact'; arg = h.slice(8); }
  else if (h === 'home') name = '';
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('active', a.dataset.route === (name === 'product' ? 'products' : name === 'contact' ? 'leads' : name)));
  const fn = routes[name] || home;
  document.body.classList.toggle('is-home', fn === home);
  fn(arg);
  if (odEnabled()) odSet(odState, odText);
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

/* ---------- home ---------- */
function home() {
  view.innerHTML = `
    <section class="home">
      <button class="home-gear" id="homeGear" aria-label="Settings">⚙</button>
      <button type="button" class="od odStatus home-od" hidden></button>
      <div class="home-top">
        <img class="logo" src="img/logo-white.png" alt="Macori">
        <p class="home-tag">Built for the field</p>
        <p class="home-sub">Professional aerial and frontline firefighting equipment</p>
        <p class="home-ev">${esc(D.event)} · 1–3 December</p>
      </div>
      <div class="home-tiles">
        <a class="tile red" href="#products"><b>Products</b></a>
        <a class="tile light" href="#lead"><b>New lead</b></a>
        <a class="tile outline" href="#leads"><b>Leads <span class="count leadCountN">${leads.length}</span></b></a>
      </div>
    </section>`;
  $('#homeGear').onclick = () => $('#btnSettings').click();
}

/* ---------- products ---------- */
const placeholder = (text, big) => `<div class="ph ${big ? 'big' : ''}"><img src="img/logo-gray-flame.png" alt=""><span>${esc(text)}</span></div>`;

function products() {
  view.innerHTML = `<h1>Products</h1><div class="plist">
    ${D.products.map(p => `<a class="pbar ${p.images[0] ? '' : 'no-img'}" href="#product-${p.id}">
      <div class="pbar-text">
        <h2>${esc(p.name)}</h2>
        <p class="pbar-tag">${esc(p.tagline || 'Information coming soon')}</p>
        ${p.highlight ? `<p class="pbar-hl">${esc(p.highlight)}</p>` : ''}
      </div>
      ${p.images[0] ? `<div class="pbar-img"><img src="${esc(p.images[0])}" alt="${esc(p.name)}"></div>` : ''}
      <span class="pbar-go" aria-hidden="true">›</span></a>`).join('')}
    ${D.catalogue ? `<button type="button" class="pbar cat" data-catalogue="1">
      <div class="pbar-text"><h2>${esc(D.catalogue.title)}</h2><p class="pbar-tag">The complete MACORI product range</p><p class="pbar-hl">${D.catalogue.pages} pages · view here or send by AirDrop</p></div>
      <div class="pbar-img"><img src="${esc(D.catalogue.cover)}" alt="${esc(D.catalogue.title)}"></div>
      <span class="pbar-go" aria-hidden="true">›</span></button>` : ''}
  </div>`;
}

/* ---------- product page: big visuals, short tiles that open on tap ---------- */
const sec = (title, inner, cls = '') => `<section class="sec ${cls}"><h2>${esc(title)}</h2>${inner}</section>`;
const tiles = (items, numbered) => `<div class="tiles">${items.map((f, i) => `<details class="tile-d ${f.image ? 'has-img' : ''}">
  <summary>${f.image ? `<img src="${esc(f.image)}" alt="" loading="lazy">` : ''}<span class="tl">${numbered ? `<span class="num">${i + 1}</span>` : ''}<span><strong>${esc(f.title)}</strong>${f.subtitle ? `<em>${esc(f.subtitle)}</em>` : ''}</span></span></summary>
  ${f.text || f.bullets ? `<div class="tile-body">${f.text ? `<p>${esc(f.text)}</p>` : ''}${f.bullets ? `<ul class="feat">${f.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}</div>` : ''}</details>`).join('')}</div>`;
const modelCards = items => `<div class="tiles">${items.map(v => `<details class="tile-d">
  <summary><span class="tl"><span><strong>${esc(v.title)}</strong></span></span></summary>
  <div class="tile-body">${v.images?.length ? `<div class="vimgs">${v.images.slice(0, 2).map(src => `<img src="${esc(src)}" alt="${esc(v.title)}" loading="lazy" data-zoom>`).join('')}</div>` : ''}${v.text ? `<p>${esc(v.text)}</p>` : ''}</div></details>`).join('')}</div>`;

function productDetail(id) {
  const p = prod(id); if (!p) return products();
  const media = [...(p.videos || []).filter(v => v.type === 'youtube').map(v => ({ video: v })), ...p.images.map(src => ({ src }))];
  const tabs = [];
  if (p.features?.length) tabs.push({ k: 'features', label: 'Highlights', html: tiles(p.features) });
  const opts = [
    p.variants?.length ? `<div class="subsec">${modelCards(p.variants)}</div>` : '',
    p.configs?.length ? `<div class="subsec"><h3>${esc((p.sectionsTitle || {}).configs || 'Configurations')}</h3>${tiles(p.configs)}</div>` : '',
    p.accessories?.length ? `<div class="subsec"><h3>Accessories</h3>${tiles(p.accessories)}</div>` : ''].join('');
  if (opts.trim()) tabs.push({ k: 'options', label: p.variants?.length ? 'Models' : 'Models & options', html: opts });
  if (p.applications?.length) tabs.push({ k: 'apps', label: 'Applications', html: tiles(p.applications) });
  if (p.datasheets?.length) tabs.push({ k: 'docs', label: 'Datasheets', html: `<div class="docs">${p.datasheets.map(d => `<button type="button" class="dscard" data-doc="${esc(d.image)}" data-title="${esc(d.title)}" data-pdf="${esc(d.pdf || '')}"><img src="${esc(d.image)}" alt="" loading="lazy"><span>${esc(d.title)}</span></button>`).join('')}</div>` });
  const empty = !media.length && !tabs.length;
  view.innerHTML = `
    <div class="pager">${D.products.map(x => `<a class="pill ${x.id === id ? 'on' : ''}" href="#product-${x.id}">${esc(x.name)}</a>`).join('')}</div>
    <div class="detail ${media.length ? '' : 'nomedia'}">
      ${media.length ? `<div class="gallery">
        <div class="main" id="gMain">${mediaHtml(media[0], p.name)}</div>
        ${media.length > 1 ? `<div class="thumbs">${media.map((m, i) => m.video
          ? `<button type="button" data-i="${i}" class="vthumb ${i ? '' : 'on'}" aria-label="Video: ${esc(m.video.title || '')}" style="background-image:url(https://i.ytimg.com/vi/${esc(m.video.id)}/mqdefault.jpg)"><span>▶</span></button>`
          : `<img src="${esc(m.src)}" data-i="${i}" class="${i ? '' : 'on'}" alt="" loading="lazy">`).join('')}</div>` : ''}
      </div>` : ''}
      <div class="pside">
        <h1>${esc(p.name)}</h1>
        ${p.tagline ? `<p class="tagline">${esc(p.tagline)}</p>` : ''}
        ${p.highlight ? `<div class="hl">${esc(p.highlight)}</div>` : ''}
        ${empty ? `<p class="muted">Product information coming soon.</p>` : ''}
        ${tabs.length ? `<div class="tabs" role="tablist">${tabs.map((t, i) => `<button type="button" role="tab" class="tab ${i ? '' : 'on'}" data-tab="${t.k}">${esc(t.label)}</button>`).join('')}</div>
        ${tabs.map((t, i) => `<div class="tabpanel" data-panel="${t.k}" ${i ? 'hidden' : ''}>${t.html}</div>`).join('')}` : ''}
      </div>
    </div>
    <div class="endcta"><button class="btn primary big" id="goLead2">Register interest in ${esc(p.name)}</button></div>`;
  const thumbs = view.querySelector('.thumbs');
  const showMedia = i => {
    $('#gMain').innerHTML = mediaHtml(media[i], p.name);
    if (thumbs) thumbs.querySelectorAll('[data-i]').forEach(im => im.classList.toggle('on', im.dataset.i === String(i)));
  };
  if (thumbs) thumbs.addEventListener('click', e => {
    const t = e.target.closest('[data-i]'); if (!t) return;
    showMedia(+t.dataset.i);
  });
  if ($('#gMain')) $('#gMain').addEventListener('click', e => {   // poster -> play the video inside the app
    const b = e.target.closest('[data-play]'); if (!b) return;
    b.parentElement.innerHTML = videoFrame(b.dataset.play, b.dataset.title, true);
  });
  view.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    view.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x === t));
    view.querySelectorAll('.tabpanel').forEach(x => x.hidden = x.dataset.panel !== t.dataset.tab);
  }));
  $('#goLead2').addEventListener('click', e => { e.preventDefault(); sessionStorage.setItem('macori.preselect', p.id); location.hash = '#lead'; });
}
const videoFrame = (id, title, auto) => `<iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}?rel=0&playsinline=1${auto ? '&autoplay=1' : ''}" title="${esc(title || '')}"
  referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen></iframe>`;
function videoHtml(v) { return `<div class="vid">${videoFrame(v.id, v.title)}</div>`; }
function mediaHtml(m, name) {
  if (!m.video) return `<img src="${esc(m.src)}" alt="${esc(name)}">`;
  const v = m.video;
  return `<div class="vposter" style="background-image:url(https://i.ytimg.com/vi/${esc(v.id)}/hqdefault.jpg)">
    <button type="button" class="vplay" data-play="${esc(v.id)}" data-title="${esc(v.title || '')}" aria-label="Play video"><span>▶</span></button>
    <div class="vcap">${esc(v.title || 'Video')} · needs internet</div></div>`;
}
/* ---------- send files (AirDrop / share sheet) ---------- */
const fileReady = {}, filePromise = {};
function prepFile(url, name) {
  if (!url) return null;
  if (!filePromise[url]) {
    filePromise[url] = fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); })
      .then(b => (fileReady[url] = new File([b], name, { type: 'application/pdf' })))
      .catch(e => { delete filePromise[url]; throw e; });
  }
  return filePromise[url];
}
const pdfName = (url, title) => (url || '').split('/').pop() || ((title || 'MACORI').replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-') + '.pdf');
async function sendFile(url, title) {
  if (!url) return toast('No PDF available for this document');
  const name = pdfName(url, title);
  const go = async file => {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: title || name }); }
      catch (e) { if (e.name === 'AbortError') return; if (e.name === 'NotAllowedError') return toast('File is ready – tap again to send'); throw e; }
    } else { download(file, name); toast('Sharing is not available here – PDF downloaded'); }
  };
  try {
    if (fileReady[url]) return go(fileReady[url]);   // already fetched: share inside the tap, as iOS requires
    toast('Preparing file…'); go(await prepFile(url, name));
  } catch (e) { console.warn(e); toast('Could not prepare the file – check the connection'); }
}
function openDoc(src, title, pdf) {
  const d = $('#dlg'); d.className = 'docviewer'; let z = 1;
  if (pdf) prepFile(pdf, pdfName(pdf, title)).catch(() => {});
  d.innerHTML = `<div class="dvbar"><strong>${esc(title)}</strong><span class="spacer"></span>
    <button class="btn small" value="out" aria-label="Zoom out">−</button><button class="btn small" value="in" aria-label="Zoom in">+</button>${pdf ? `<button class="btn small" value="send">Send / AirDrop</button>` : ''}<button class="btn small primary" value="close">Close</button></div>
    <div class="dvscroll"><img src="${esc(src)}" alt="${esc(title)}"></div>`;
  const img = d.querySelector('img');
  d.onclick = e => {
    const v = e.target.value;
    if (e.target === d || v === 'close') return d.close();
    if (v === 'send') return sendFile(pdf, title);
    if (v === 'in') z = Math.min(3, z + .5); else if (v === 'out') z = Math.max(1, z - .5); else return;
    const sc = d.querySelector('.dvscroll'), cx = (sc.scrollLeft + sc.clientWidth / 2) / sc.scrollWidth, cy = (sc.scrollTop + sc.clientHeight / 2) / sc.scrollHeight;
    img.style.width = (z * 100) + '%';
    sc.scrollLeft = cx * sc.scrollWidth - sc.clientWidth / 2; sc.scrollTop = cy * sc.scrollHeight - sc.clientHeight / 2;
  };
  d.showModal();
}
function openCatalogue(start) {
  const C = D.catalogue; if (!C) return;
  const d = $('#dlg'); d.className = 'catviewer'; let z = 1, cur = 0;
  const pages = Array.from({ length: C.pages }, (_, i) => `${C.imgDir}${String(i + 1).padStart(2, '0')}.jpg`);
  prepFile(C.pdf, pdfName(C.pdf, C.title)).catch(() => {});
  d.innerHTML = `<div class="dvbar"><strong>${esc(C.title)}</strong><span class="cnt" id="catCnt">1 / ${C.pages}</span><span class="spacer"></span>
      <button class="btn small" value="out" aria-label="Zoom out">−</button><button class="btn small" value="in" aria-label="Zoom in">+</button><button class="btn small" value="send">Send / AirDrop</button><button class="btn small primary" value="close">Close</button></div>
    <div class="catjump">${C.sections.map(x => `<button type="button" data-page="${x.page}">${esc(x.label)}</button>`).join('')}</div>
    <div class="catpages" id="catPages">${pages.map((src, i) => `<div class="catpage ${i === 0 || i === C.pages - 1 ? 'single' : ''}"><img src="${esc(src)}" alt="Page ${i + 1}" ${i < 3 ? '' : 'loading="lazy"'} decoding="async"></div>`).join('')}</div>`;
  const sc = d.querySelector('#catPages'), cnt = d.querySelector('#catCnt');
  const go = n => { const el = sc.children[Math.max(0, Math.min(C.pages - 1, n - 1))]; sc.scrollTo({ left: el.offsetLeft - sc.offsetLeft, behavior: 'auto' }); };
  const upd = () => { const mid = sc.scrollLeft + sc.clientWidth / 2; let i = 0; for (const el of sc.children) { if (el.offsetLeft - sc.offsetLeft + el.offsetWidth > mid) break; i++; } cur = Math.min(i, C.pages - 1); cnt.textContent = `${cur + 1} / ${C.pages}`;
    d.querySelectorAll('.catjump button').forEach((b, k) => { const nx = C.sections[k + 1]; b.classList.toggle('on', cur + 1 >= C.sections[k].page && (!nx || cur + 1 < nx.page)); }); };
  sc.addEventListener('scroll', () => requestAnimationFrame(upd), { passive: true });
  d.onclick = e => {
    const v = e.target.value, pg = e.target.dataset.page;
    if (e.target === d || v === 'close') { d.close(); d.innerHTML = ''; return; }
    if (v === 'send') return sendFile(C.pdf, C.title);
    if (pg) return go(+pg);
    if (v === 'in') z = Math.min(2.5, z + .5); else if (v === 'out') z = Math.max(1, z - .5); else return;
    d.style.setProperty('--catz', z); sc.classList.toggle('zoomed', z > 1); requestAnimationFrame(() => go(cur + 1));
  };
  d.style.setProperty('--catz', 1);
  d.showModal(); requestAnimationFrame(() => { go(start); upd(); });
}
function zoomHandler(e) {
  const cat = e.target.closest('[data-catalogue]'); if (cat) return openCatalogue(+cat.dataset.catalogue || 1);
  const b = e.target.closest('[data-doc]'); if (b) return openDoc(b.dataset.doc, b.dataset.title, b.dataset.pdf);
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
      <div class="msg"><strong>Scan business card</strong><div class="muted" id="scanMsg">Take a photo of the card – flat, in good light, with the card filling the frame – and the fields fill in automatically. Please check them.</div>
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
let worker = null, ocrProgress = null;
async function getWorker() {
  if (!worker) {
    worker = await Tesseract.createWorker('eng', 1, {
      workerPath: 'vendor/worker.min.js', corePath: 'vendor/core/', langPath: 'vendor/lang/', workerBlobURL: false,
      logger: m => ocrProgress && m.status === 'recognizing text' && ocrProgress(m.progress)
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
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
  if (gray) { // grayscale + contrast stretch (1st-99th percentile) helps OCR on glossy / low-contrast cards
    const id = x.getImageData(0, 0, c.width, c.height), p = id.data, hist = new Uint32Array(256);
    for (let i = 0; i < p.length; i += 4) { const g = Math.round(.299 * p[i] + .587 * p[i + 1] + .114 * p[i + 2]); p[i] = g; hist[g]++; }
    const n = p.length / 4; let lo = 0, hi = 255, acc = 0;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * .01) { lo = v; break; } }
    acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * .01) { hi = v; break; } }
    const s = 255 / Math.max(1, hi - lo);
    for (let i = 0; i < p.length; i += 4) { const g = Math.max(0, Math.min(255, (p[i] - lo) * s)); p[i] = p[i + 1] = p[i + 2] = g; }
    x.putImageData(id, 0, 0);
  }
  return c;
}
const CARD_FIELDS = ['name', 'company', 'title', 'email', 'phone'];
async function readCard(im, onProgress) {
  const img = render(im, 2400, true), w = await getWorker();
  const texts = [], passes = [3, 11, 6]; let f = {};
  for (let i = 0; i < passes.length; i++) {
    // 3 = automatic layout (clean lines), 11 = sparse text (finds scattered / light-on-dark text), 6 = single block (only if still incomplete)
    if (i === 2 && CARD_FIELDS.filter(k => f[k]).length >= 5) break;
    ocrProgress = p => onProgress((i + p) / passes.length);
    await w.setParameters({ tessedit_pageseg_mode: String(passes[i]), preserve_interword_spaces: '1', user_defined_dpi: '300' });
    texts.push((await w.recognize(img)).data.text);
    f = parseCard(texts);
  }
  ocrProgress = null;
  return f;
}
async function scanCard(file, sync) {
  const msg = $('#scanMsg'), bar = $('#scanBar'), fill = bar.firstElementChild;
  if (window.MACORI_CONFIG && window.MACORI_CONFIG.ocr === false) {
    try {
      draft.card = render(await loadImage(file), 640, false).toDataURL('image/jpeg', .72);
      const img = view.querySelector('.card-img');
      if (img) img.src = draft.card; else $('.scan').insertAdjacentHTML('afterbegin', `<img class="card-img" src="${draft.card}" alt="Business card">`);
      msg.textContent = 'Photo saved with the lead. Automatic reading of the card text is not available in this preview – type the details below.';
    } catch { msg.textContent = 'Could not open the photo. Please type the details.'; }
    return;
  }
  bar.hidden = false; fill.style.width = '3%'; msg.textContent = 'Reading card… (first scan takes a few seconds)';
  try {
    const im = await loadImage(file);
    draft.card = render(im, 640, false).toDataURL('image/jpeg', .72);
    const f = await readCard(im, p => fill.style.width = Math.round(5 + p * 95) + '%');
    const set = (id, v) => { if (v && !$('#' + id).value) $('#' + id).value = v; };
    CARD_FIELDS.forEach(k => set(k, f[k]));
    sync();
    const n = CARD_FIELDS.filter(k => f[k]).length;
    msg.textContent = n ? `Done – ${n} of 5 fields detected. Please check them.` : 'Could not read the card clearly. Try again with better light, or type the details.';
    const img = view.querySelector('.card-img');
    if (img) img.src = draft.card; else $('.scan').insertAdjacentHTML('afterbegin', `<img class="card-img" src="${draft.card}" alt="Business card">`);
  } catch (err) {
    console.error(err); msg.textContent = 'Card reading failed – please type the details manually.';
  }
  fill.style.width = '100%'; setTimeout(() => bar.hidden = true, 600);
}

/* --- card text parsing (tolerant of typical OCR slips) --- */
const squash = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
function lcs(a, b) { // longest common substring length
  let best = 0, prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) { const cur = new Array(b.length + 1).fill(0); for (let j = 1; j <= b.length; j++) if (a[i - 1] === b[j - 1]) { cur[j] = prev[j - 1] + 1; if (cur[j] > best) best = cur[j]; } prev = cur; }
  return best;
}
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const ADDR_RE = /\b(street|st\.|road|rd\.?|avenue|av\.?|avda|calle|c\/|strasse|straße|str\.|rue|via|plaza|platz|carrer|paseo|boulevard|blvd|po box|zip|floor|suite)\b/i;
const TITLE_RE = /\b(manager|director|engineer|ceo|cto|coo|cfo|pilot|head|chief|sales|operations|officer|president|owner|founder|partner|responsible|commander|captain|supervisor|coordinator|specialist|consultant|executive|procurement|purchas|technician|chef|leiter|directeur|gerente|jefe|vp|vice|lead|advisor|adviser|inspector|instructor|analyst|assistant|representative|account|business|development|marketing|general|managing|logistics|fleet|training)\b/i;
const COMP_RE = /\b(ltd|llc|gmbh|inc|s\.?l\.?u?|s\.?a\.?|s\.?r\.?l\.?|ag|bv|oy|ab|as|aps|kft|spa|sas|corp|co\.|company|group|aviation|aero|air|helicopters?|heli|helis|rescue|fire|firefighting|services|systems|industries|airlines|police|forest|forestry|national|ministry|department|brigade|emergency|protection|civil|equipment|technologies|solutions)\b/i;
function parseCard(input) {
  const texts = Array.isArray(input) ? input : [input];
  const parsed = texts.map(parseCardText);
  const all = texts.join('\n');
  const out = { name: '', company: '', title: '', email: '', phone: '' };
  // cleaner layout passes (first) win for name / company / title; later passes only fill gaps
  const LEGAL = /\b(AB|AG|GmbH|Ltd\.?|LLC|S\.?L\.?U?|S\.?A\.?|SRL|BV|OY|Inc\.?|SAS|SpA|ApS|Oy)$/;
  for (const k of ['name', 'company', 'title']) {
    let c = parsed.map(p => p[k]).filter(Boolean);
    c = c.filter(v => !c.some(o => o !== v && squash(o).length > squash(v).length && squash(o).includes(squash(v))));   // keep the most complete version
    out[k] = (k === 'company' && c.find(v => LEGAL.test(v))) || c[0] || '';
  }
  out.email = pickEmail(all, parsed);
  out.phone = pickPhone(all);
  // company fallback from the e-mail domain
  if (!out.company) {
    const dom = (out.email.split('@')[1] || '').split('.')[0];
    if (dom && !/^(gmail|hotmail|outlook|yahoo|icloud|live|gmx|web|protonmail|msn|aol|telefonica|movistar|orange)$/.test(dom)) out.company = dom.charAt(0).toUpperCase() + dom.slice(1);
  }
  return out;
}
function cleanLines(text) {
  return text.split(/\r?\n/).map(l => l
    .replace(/(\p{L})[|\]\[!](?=\s|$)/gu, '$1I')      // "KOWALSK]" -> "KOWALSKI"
    .replace(/[|_~•·¦]/g, ' ').replace(/\s+/g, ' ').trim()).filter(l => l.length > 1);
}
function emailCandidates(text) {
  const c = [];
  // direct matches (also with stray spaces around @ or dots)
  for (const m of text.matchAll(/[A-Za-z0-9][A-Za-z0-9._%+\-]*\s?@\s?[A-Za-z0-9][A-Za-z0-9.\-]*\.[A-Za-z]{2,}/g)) c.push(m[0].replace(/\s/g, '').toLowerCase());
  // OCR often reads "." as a space: "anna kowalski@nordicfire se"
  for (const l of text.split(/\r?\n/)) {
    const m = l.match(/([A-Za-z0-9._%+\-]+(?: [A-Za-z0-9._%+\-]+){0,2})\s?@\s?([A-Za-z0-9.\-]+(?: [A-Za-z0-9.\-]+){0,3})/);
    if (!m) continue;
    const local = m[1].trim().replace(/ /g, '.').toLowerCase(), dom = m[2].trim().replace(/ /g, '.').replace(/^\.+|\.+$/g, '').toLowerCase();
    if (/\.[a-z]{2,}$/.test(dom)) c.push(`${local}@${dom}`);
  }
  return c;
}
function pickEmail(all, parsed) {
  const cands = emailCandidates(all);
  // websites printed on the card give the reliable spelling of the domain
  const webs = [...all.matchAll(/(?:www\.|https?:\/\/)\s?([A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,})/gi)].map(m => m[1].toLowerCase());
  const score = e => { const d = e.split('@')[1]; let s = /^[a-z0-9._%+\-]+@[a-z0-9\-]+(\.[a-z0-9\-]+)*\.[a-z]{2,}$/.test(e) ? 10 : 0; if (webs.some(w => w === d || w.endsWith('.' + d))) s += 5; s += cands.filter(x => x === e).length; return s; };
  let best = cands.sort((a, b) => score(b) - score(a))[0] || '';
  if (best) { const [loc, dom] = best.split('@'), w = webs.find(x => lev(x, dom) <= 2 && x !== dom); if (w) best = loc + '@' + w; }
  // domain damaged by OCR (e.g. "alpenheli-de", "alpenhe") but printed correctly as a website: rebuild the address
  const okDom = best && webs.some(w => w === best.split('@')[1] || w.endsWith('.' + best.split('@')[1]));
  if (webs.length && !okDom) for (const l of all.split(/\r?\n/)) {
    const m = l.match(/([A-Za-z0-9][A-Za-z0-9._%+\-]*)\s?@\s?([A-Za-z0-9][A-Za-z0-9.\- ]*)/); if (!m) continue;
    const rd = squash(m[2]), w = webs.find(x => { const sx = squash(x); return rd.length >= 5 && (lev(rd, sx) <= 3 || sx.startsWith(rd)); });
    if (w) { best = m[1].toLowerCase() + '@' + w; break; }
  }
  return best;
}
function pickPhone(all) {
  const found = [];
  all.split(/\r?\n/).forEach(l => {
    if (/@/.test(l) || /^\s*(www\.|https?:)/i.test(l)) return;
    const m = l.match(/((?:\b(?:t|tel|telf?|mob|mobile|mobil|movil|móvil|phone|m|cell|handy|gsm|p|d)\b)?\.?:?\s*)(\+?\(?\d[\d\s().\-\/]{7,}\d)/i);
    if (!m) return;
    const digits = m[2].replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) return;
    if (/\b(fax|f)\b[.:\s]*$/i.test(m[1]) || /\bfax\b/i.test(l.slice(0, m.index + m[1].length))) return;
    found.push({ v: m[2].replace(/\s+/g, ' ').replace(/[\s\-.]+$/, '').trim(), mobile: /\b(m|mob|mobile|mobil|movil|móvil|cell|handy|gsm)\b/i.test(m[1]) || /\b(mob|mobile|mobil|móvil|movil|cell|handy)\b/i.test(l) });
  });
  const pref = found.find(x => x.mobile) || found[0];
  return pref ? pref.v : '';
}
function titleCase(s) { return s.toLowerCase().replace(/(^|[\s'’\-.])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()); }
function parseCardText(text) {
  const lines = cleanLines(text);
  const out = { name: '', company: '', title: '' };
  const used = new Set();
  const emails = emailCandidates(text);
  const webs = [...text.matchAll(/(?:www\.|https?:\/\/)\s?([A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)*)/gi)].map(m => m[1].toLowerCase());
  const domains = [...emails.map(e => e.split('@')[1]), ...webs].map(d => squash(d.split('.')[0])).filter(d => d.length > 2);
  lines.forEach((l, i) => { if (/@|\bwww\b|https?:|\.(com|net|org|es|de|fr|it|se|no|fi|pt|ie|uk|eu|tech)\b/i.test(l) && !/\s{2,}/.test(l)) used.add(i); });
  lines.forEach((l, i) => { const d = l.replace(/\D/g, '').length; if (d >= 7 || /^(t|tel|mob|mobile|fax|f|m|phone)\b[.:\s]*\+?\d/i.test(l)) used.add(i); });
  lines.forEach((l, i) => { if (ADDR_RE.test(l) || /\d{4,}/.test(l)) used.add(i); });

  // company: line most similar to the e-mail / web domain, else keyword match
  let bestC = -1, bestS = 0;
  lines.forEach((l, i) => {
    if (/@/.test(l) || (used.has(i) && !COMP_RE.test(l))) return;
    const sq = squash(l); if (sq.length < 3) return;
    for (const d of domains) { const sc = lcs(sq, d) / Math.min(d.length, Math.max(sq.length, 1)); const bonus = lev(sq.replace(/(ltd|llc|gmbh|inc|sl|sa|srl|ag|bv|oy|ab|as)$/, ''), d) <= 2 ? .3 : 0; if (sc + bonus > bestS && lcs(sq, d) >= 4) { bestS = sc + bonus; bestC = i; } }
  });
  if (bestC >= 0 && bestS >= .6) { out.company = lines[bestC]; used.add(bestC); }
  lines.forEach((l, i) => { if (!out.title && !used.has(i) && TITLE_RE.test(l) && !COMP_RE.test(l.replace(TITLE_RE, ''))) { out.title = l.replace(/^[^\p{L}]+|[^\p{L})]+$/gu, ''); used.add(i); } });
  if (!out.company) lines.forEach((l, i) => { if (!out.company && !used.has(i) && COMP_RE.test(l)) { out.company = l; used.add(i); } });
  if (!out.title) lines.forEach((l, i) => { if (!out.title && !used.has(i) && TITLE_RE.test(l)) { out.title = l.replace(/^[^\p{L}]+|[^\p{L})]+$/gu, ''); used.add(i); } });

  // name: letters-only line of 2-4 words; strongly prefer one that matches the e-mail user part
  const locals = emails.map(e => e.split('@')[0].split(/[._\-]/).filter(x => x.length > 2));
  const cand = [];
  lines.forEach((l, i) => {
    if (used.has(i)) return;
    let t = l.replace(/^[^\p{L}]+|[^\p{L}.]+$/gu, '').replace(/^(?:mr|mrs|ms|miss|dr|pr|dt|ing|dipl\.?-?ing|prof|sr|sra)\.?\s+/i, '');
    const w = t.split(' ').filter(Boolean);
    if (w.length < 2 || w.length > 4 || !w.every(x => /^[\p{L}][\p{L}'’.\-]*$/u.test(x)) || w.some(x => x.replace(/\W/g, '').length < 2 && !/^[\p{Lu}]\.?$/u.test(x))) return;
    if (COMP_RE.test(t) || TITLE_RE.test(t)) return;
    const letters = t.replace(/[^\p{L}]/gu, ''), upp = t.replace(/[^\p{Lu}]/gu, '').length;
    if (upp / letters.length > .6) t = titleCase(t);                                  // "ANNA KOWALSKI" / OCR-garbled caps -> "Anna Kowalski"
    else if (!/^[\p{Lu}]/u.test(w[0].replace(/^[^\p{L}]+/u, ''))) t = t.charAt(0).toUpperCase() + t.slice(1);
    const sq = squash(t); let sc = 0;
    for (const loc of locals) for (const p of loc) if (p.length > 2 && (sq.includes(squash(p)) || lcs(sq, squash(p)) >= Math.min(squash(p).length, 5))) sc += 3;
    sc += Math.max(0, 2 - i * .25);                                                     // names usually sit near the top
    cand.push({ i, t, sc });
  });
  cand.sort((a, b) => b.sc - a.sc);
  if (cand.length) { out.name = cand[0].t; used.add(cand[0].i); }
  return out;
}

/* ---------- leads list ---------- */
let leadFilter = { status: 'all', product: 'all' };
function leadsView() {
  const f = leadFilter;
  const filtered = leads.filter(l => (f.status === 'all' || (f.status === 'sent') === !!l.emailed) && (f.product === 'all' || l.products.includes(f.product)));
  const by = k => filtered.filter(l => l.level === k);
  const nSent = leads.filter(l => l.emailed).length;
  const chip = (attr, val, label, on) => `<button type="button" class="fpill ${on ? 'on' : ''}" data-${attr}="${val}">${label}</button>`;
  const filters = leads.length ? `<div class="filters">
      <div class="frow"><span class="flabel">Follow-up</span>
        ${chip('fstatus', 'all', `All <i>${leads.length}</i>`, f.status === 'all')}${chip('fstatus', 'sent', `Sent <i>${nSent}</i>`, f.status === 'sent')}${chip('fstatus', 'unsent', `Not sent <i>${leads.length - nSent}</i>`, f.status === 'unsent')}</div>
      <div class="frow"><span class="flabel">Product</span>
        ${chip('fprod', 'all', 'All products', f.product === 'all')}${D.products.map(p => chip('fprod', p.id, esc(p.name) + ` <i>${leads.filter(l => l.products.includes(p.id)).length}</i>`, f.product === p.id)).join('')}</div>
    </div>` : '';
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
    ${filters}
    ${leads.length && !filtered.length ? `<div class="empty">No leads match this filter.</div>` : ''}
    ${leads.length ? Object.keys(LEVELS).map(k => by(k).length ? `
      <section class="group"><h2><span class="lvl ${k}">${LEVELS[k].short}</span> ${LEVELS[k].label} <span class="muted">(${by(k).length})</span></h2>
      ${by(k).map(leadRow).join('')}</section>` : '').join('')
      : `<div class="empty">No leads yet. Tap <strong>+ New lead</strong> to register the first contact.</div>`}
    ${leads.length ? `<p class="muted" style="margin-top:30px">Data is stored on this iPad. Export the Excel regularly as a backup.
      <a href="#" id="bk">Save backup (JSON)</a> · <a href="#" id="rs">Restore backup</a></p><input id="rsFile" type="file" accept=".json,application/json" hidden>` : `<p class="muted"><a href="#" id="rs">Restore backup</a></p><input id="rsFile" type="file" accept=".json,application/json" hidden>`}`;
  view.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => leadAction(b.dataset.act, b.dataset.id)));
  view.querySelectorAll('[data-fstatus]').forEach(b => b.addEventListener('click', () => { leadFilter.status = b.dataset.fstatus; leadsView(); }));
  view.querySelectorAll('[data-fprod]').forEach(b => b.addEventListener('click', () => { leadFilter.product = b.dataset.fprod; leadsView(); }));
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
  return `<div class="lead ${l.emailed ? 'is-sent' : ''}"><div class="who">
      ${l.card ? `<a href="#contact-${l.id}" class="lthumb" aria-label="Open ${esc(l.name || 'contact')}"><img src="${l.card}" alt="Business card"></a>` : ''}
      <div class="winfo">
      <a class="lname" href="#contact-${l.id}"><strong>${esc(l.name || '(no name)')}</strong></a> <span class="muted">· ${esc([l.title, l.company].filter(Boolean).join(', '))}</span>
      <div class="meta">${esc(l.email)}${l.phone ? ' · ' + esc(l.phone) : ''} · ${time} ${l.emailed ? '· <span class="sent">✓ follow-up sent</span>' : ''}</div>
      ${l.notes ? `<div class="meta" style="color:var(--text)">${esc(l.notes)}</div>` : ''}
      <div class="tags">${l.products.map(id => `<span class="tag">${esc(prod(id)?.name || id)}</span>`).join('')}</div>
      </div>
    </div>
    <div class="row">
      <button class="btn primary small" data-act="mail" data-id="${l.id}" ${l.email ? '' : 'disabled'}>Prepare email</button>
      <button class="btn small" data-act="edit" data-id="${l.id}">Edit</button>
      <button class="btn small danger" data-act="del" data-id="${l.id}">Delete</button>
    </div></div>`;
}
function contactView(id) {
  const l = leads.find(x => x.id === id);
  if (!l) { location.hash = '#leads'; return; }
  const when = new Date(l.createdAt).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const row = (label, html) => html ? `<div class="crow"><div class="lbl">${label}</div><div>${html}</div></div>` : '';
  view.innerHTML = `
    <div class="row"><a class="btn" href="#leads">← Leads</a><span class="spacer"></span>
      <button class="btn primary" data-act="mail" data-id="${l.id}" ${l.email ? '' : 'disabled'}>Prepare email</button>
      <button class="btn" data-act="edit" data-id="${l.id}">Edit</button>
      <button class="btn danger" data-act="del" data-id="${l.id}">Delete</button></div>
    <div class="contact">
      ${l.card ? `<img class="ccard" src="${l.card}" alt="Business card" data-zoom>` : ''}
      <div class="cinfo">
        <span class="lvl ${l.level}">${esc(LEVELS[l.level]?.label || l.level)}</span>
        <h1 style="margin:8px 0 2px">${esc(l.name || '(no name)')}</h1>
        ${row('Job title', esc(l.title))}
        ${row('Company', esc(l.company))}
        ${row('Email', l.email ? `<a href="mailto:${esc(l.email)}">${esc(l.email)}</a>` : '')}
        ${row('Phone', l.phone ? `<a href="tel:${esc(l.phone.replace(/[^\d+]/g, ''))}">${esc(l.phone)}</a>` : '')}
        ${row('Interested in', l.products.length ? `<div class="tags" style="margin:0">${l.products.map(pid => `<span class="tag">${esc(prod(pid)?.name || pid)}</span>`).join('')}</div>` : '')}
        ${row('Notes', l.notes ? `<span style="white-space:pre-wrap">${esc(l.notes)}</span>` : '')}
        ${row('Registered', esc(when))}
        ${row('Follow-up email', l.emailed ? '<span class="sent">✓ sent</span>' : 'Not sent yet')}
      </div>
    </div>`;
  view.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.act === 'del') confirmDlg(`Delete ${l.name || 'this lead'}?`, 'This cannot be undone.', () => { leads = leads.filter(x => x.id !== id); saveLeads(); toast('Lead deleted'); location.hash = '#leads'; });
    else leadAction(b.dataset.act, b.dataset.id);
  }));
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
  document.querySelectorAll('.odStatus').forEach(el => { el.hidden = !odEnabled(); el.dataset.s = state; el.textContent = '☁ ' + text; el.title = text; });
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
function odSignIn() {
  if (!msalApp) return toast('OneDrive is not ready yet – wait a moment and try again');
  toast('Opening Microsoft sign-in…');
  msalApp.loginRedirect({ scopes: SCOPES }).catch(e => { console.warn(e); toast('Could not open the Microsoft sign-in: ' + (e.errorMessage || e.message || 'unknown error').slice(0, 120)); });
}
/* the OneDrive chip (top bar / home) is a button: sign in, retry, or open the settings */
document.addEventListener('click', e => {
  if (!e.target.closest('.odStatus') || !odEnabled()) return;
  if (!odAccount || odState === 'auth') return odSignIn();
  if (odState === 'err' || odState === 'wait') { odDirty = true; odSync(); return toast('Saving to OneDrive…'); }
  $('#btnSettings').click();
});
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
window.addEventListener('load', () => setTimeout(async () => {   // keep the PDFs for sending available offline (cached by the service worker)
  if (!navigator.onLine) return;
  const urls = [...D.products.flatMap(p => (p.datasheets || []).map(x => x.pdf)), D.catalogue && D.catalogue.pdf].filter(Boolean);
  for (const u of urls) { try { await (await fetch(u)).blob(); } catch { return; } }
}, 6000));
if ('serviceWorker' in navigator) {
  // updates: check whenever the app is opened / brought back, and reload once when a new version takes over
  // (never in the middle of filling a lead – then a toast asks to reopen the app)
  const hadController = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    if (/^#lead/.test(location.hash)) { toast('New version installed – close and reopen the app'); return; }
    reloaded = true; location.reload();
  });
  navigator.serviceWorker.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    window.addEventListener('online', () => reg.update().catch(() => {}));
  }).catch(() => {});
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
