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
/* Multi-device sync: every lead carries `updatedAt`; deleted leads leave a tombstone. Both are maintained here, so the many places that edit leads need no changes. */
function deviceId() { let id = store.get('macori.deviceId', ''); if (!id) { id = Math.random().toString(36).slice(2, 6); store.set('macori.deviceId', id); } return id; }
function odFileName() { return OD.file || 'Macori-leads.xlsx'; }   // one shared Excel with all leads
const hashStr = s => { let h = 5381, g = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h = ((h << 5) + h + c) | 0; g = (Math.imul(g, 33) ^ c) | 0; } return (h >>> 0).toString(36) + (g >>> 0).toString(36) + '-' + s.length.toString(36); };
const cardSig = s => s ? s.length + ':' + s.slice(60, 120) + s.slice(-60) : '';
const leadHash = l => hashStr(JSON.stringify({ ...l, updatedAt: 0, card: cardSig(l.card), people: (l.people || []).map(p => ({ ...p, card: cardSig(p.card) })) }));
let stamps = store.get('macori.stamps', {}), tombs = store.get('macori.tombs', {}), localVer = 0;
function stampLeads() {
  const now = new Date().toISOString(), ids = new Set();
  leads.forEach(l => {
    ids.add(l.id); const h = leadHash(l);
    if (stamps[l.id] === undefined && !l.updatedAt) l.updatedAt = l.createdAt || now;
    else if (stamps[l.id] !== h) { l.updatedAt = now; delete tombs[l.id]; }
    stamps[l.id] = h;
  });
  Object.keys(stamps).forEach(id => { if (!ids.has(id)) { tombs[id] = now; delete stamps[id]; } });
  const cut = new Date(Date.now() - 45 * 864e5).toISOString(); Object.keys(tombs).forEach(id => { if (tombs[id] < cut) delete tombs[id]; });
  store.set('macori.stamps', stamps); store.set('macori.tombs', tombs);
}
const saveLeads = () => { localVer++; stampLeads(); store.set('macori.leads', leads); updateCount(); odQueue(); };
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
  const fit = () => {                    // a spread must fit the screen whatever its orientation (portrait iPad / iPhone: fit the width)
    const w = sc.clientWidth - 12, h = sc.clientHeight - 20; if (w <= 0 || h <= 0) return;
    sc.style.setProperty('--ph', Math.floor(Math.min(h, w / (2481 / 1754))) + 'px');       // height of a double page
    sc.style.setProperty('--ps', Math.floor(Math.min(h, w / (1241 / 1754))) + 'px');       // height of the single cover / back pages
  };
  fit(); const onResize = () => { fit(); go(cur + 1); }; window.addEventListener('resize', onResize); window.addEventListener('orientationchange', onResize);
  d.addEventListener('close', () => { window.removeEventListener('resize', onResize); window.removeEventListener('orientationchange', onResize); }, { once: true });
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
  d.showModal(); fit(); requestAnimationFrame(() => { fit(); go(start); upd(); });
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
function blankLead() { return { id: uid(), createdAt: new Date().toISOString(), name: '', company: '', title: '', email: '', phone: '', notes: '', products: [], level: 'interested', emailed: false, card: null, people: [] }; }
const blankPerson = () => ({ id: 'p' + uid(), name: '', title: '', email: '', phone: '', card: null });
const peopleOf = l => (l.people || []).filter(Boolean);
const allEmails = l => [...new Map([l.email, ...peopleOf(l).map(p => p.email)].map(e => (e || '').trim()).filter(Boolean).map(e => [e.toLowerCase(), e])).values()];
const PFIELDS = ['name', 'title', 'email', 'phone'];

/* ---------- company logo, from the e-mail domain ---------- */
const WEBMAIL = new Set('gmail googlemail hotmail outlook live msn yahoo ymail icloud me mac aol gmx web protonmail proton pm mail libero virgilio orange wanadoo free laposte sfr t-online yandex qq 163 126 telefonica movistar terra bol uol zoho fastmail tutanota hey seznam wp o2 interia onet bluewin sapo netcabo vodafone tiscali skynet telenet ziggo kpnmail planet btinternet sky talktalk ntlworld'.split(' '));
const TWO_LEVEL = new Set('co.uk org.uk gov.uk ac.uk com.au co.nz com.br com.mx com.tr com.cy co.za co.jp com.ar com.cn com.pl com.es com.pt co.il com.sg com.hk com.my com.ua com.gr'.split(' '));
function regDomain(d) { const p = d.split('.'); if (p.length <= 2) return d; return TWO_LEVEL.has(p.slice(-2).join('.')) ? p.slice(-3).join('.') : p.slice(-2).join('.'); }
function companyDomain(l) {            // first e-mail of the lead (or of its people) that is not a webmail address
  for (const e of allEmails(l)) { const d = ((e.split('@')[1]) || '').toLowerCase().trim(); if (!d || !d.includes('.') || WEBMAIL.has(d.split('.')[0])) continue; return regDomain(d); }
  return '';
}
const logoSrc = d => `https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent('https://' + d)}&size=128`;
const LEGAL_WORDS = /^(?:s\.?l\.?u?\.?|s\.?a\.?|ltd\.?|llc|inc\.?|gmbh|ag|kg|bv|nv|ab|oy|as|sas|srl|spa|lda|plc|co\.?|the|de|del|la|el|los|las|of|and|&)$/i;
function initials(t) {
  const w = (t || '').replace(/[^\p{L}\p{N}\s&'.-]/gu, ' ').split(/\s+/).filter(x => x && !LEGAL_WORDS.test(x));
  if (!w.length) return '?'; const f = x => (x.match(/\p{L}|\p{N}/u) || ['?'])[0].toUpperCase();
  return w.length === 1 ? f(w[0]) : f(w[0]) + f(w[1]);
}
let logoState = store.get('macori.logos', {});            // domain -> { none: timestamp } when the lookup only gave a tiny / default icon
function logoHtml(l, cls) {
  const d = settings.logos === false ? '' : companyDomain(l), st = logoState[d], skip = !d || (st && Date.now() - st.none < 14 * 864e5);
  return `<span class="clogo ${cls || ''}" ${skip ? '' : `data-dom="${esc(d)}"`}><b>${esc(initials(l.company || l.name))}</b>${skip ? '' : `<img src="${esc(logoSrc(d))}" alt="" referrerpolicy="no-referrer">`}</span>`;
}
function wireLogos(root) {
  (root || document).querySelectorAll('.clogo[data-dom] img').forEach(img => {
    const box = img.parentElement, d = box.dataset.dom;
    const ok = () => { if (img.naturalWidth < 48) { logoState[d] = { none: Date.now() }; store.set('macori.logos', logoState); img.remove(); } else box.classList.add('has'); };
    if (img.complete && img.naturalWidth) ok(); else if (!img.complete) img.addEventListener('load', ok, { once: true });
    img.addEventListener('error', () => img.remove(), { once: true });             // offline / blocked: keep the initials (and try again next time)
  });
}
const fid = (scope, f) => scope === 'main' ? f : `${scope}_${f}`;

function leadForm(editId) {
  const editing = editId ? leads.find(l => l.id === editId) : null;
  if (editing) draft = { ...editing, products: [...editing.products], people: peopleOf(editing).map(p => ({ ...p })) };
  else if (!draft || leads.some(l => l.id === draft.id)) draft = blankLead();
  if (!draft.people) draft.people = [];
  const pre = sessionStorage.getItem('macori.preselect');
  if (pre && !editing) { if (!draft.products.includes(pre)) draft.products.push(pre); sessionStorage.removeItem('macori.preselect'); }
  renderLeadForm(editing);
}
function personBlock(p, i) {
  return `<div class="person" data-pid="${p.id}">
    <div class="phead"><strong>Person ${i + 2}</strong><span class="spacer"></span>
      <button type="button" class="btn small dark" data-pscan="${p.id}">Scan card</button>
      <button type="button" class="btn small danger" data-pdel="${p.id}">Remove</button></div>
    <div class="scan small">
      ${p.card ? `<img class="card-img" id="${p.id}_img" src="${p.card}" alt="Business card">` : ''}
      <div class="msg"><div class="muted" id="${p.id}_msg">Scan their card, or type the details.</div><div class="bar" id="${p.id}_bar" hidden><i></i></div></div>
      <input id="${p.id}_file" type="file" accept="image/*" capture="environment" hidden>
    </div>
    <div class="form pform">
      <div class="field"><label class="lbl" for="${p.id}_name">Name</label><input id="${p.id}_name" type="text" value="${esc(p.name)}" autocapitalize="words"></div>
      <div class="field"><label class="lbl" for="${p.id}_title">Job title</label><input id="${p.id}_title" type="text" value="${esc(p.title)}" autocapitalize="words"></div>
      <div class="field"><label class="lbl" for="${p.id}_email">Email</label><input id="${p.id}_email" type="email" value="${esc(p.email)}" autocapitalize="none" inputmode="email"></div>
      <div class="field"><label class="lbl" for="${p.id}_phone">Phone (optional)</label><input id="${p.id}_phone" type="tel" value="${esc(p.phone)}"></div>
    </div></div>`;
}
function renderLeadForm(editing, focusPid) {
  const d = draft;
  view.innerHTML = `
    <h1>${editing ? 'Edit lead' : 'New lead'}</h1>
    <div class="scan">
      ${d.card ? `<img class="card-img" id="main_img" src="${d.card}" alt="Business card">` : ''}
      <div class="msg"><strong>Scan business card</strong><div class="muted" id="scanMsg">Point the camera at the card: it is detected and captured automatically – or tap the shutter. Then check the fields.</div>
        <div class="bar" id="scanBar" hidden><i></i></div></div>
      <button type="button" class="btn dark" id="scanBtn">Scan card</button>
      <label class="btn" for="cardFile">Use a photo</label>
      <input id="cardFile" type="file" accept="image/*" capture="environment" hidden>
    </div>
    <form id="f" class="form" autocomplete="off">
      <div class="field"><label class="lbl" for="name">Name</label><input id="name" type="text" value="${esc(d.name)}" autocapitalize="words"></div>
      <div class="field"><label class="lbl" for="company" style="display:flex;align-items:center;gap:8px">Company <span id="formLogo"></span></label><input id="company" type="text" value="${esc(d.company)}" autocapitalize="words"></div>
      <div class="field"><label class="lbl" for="title">Job title</label><input id="title" type="text" value="${esc(d.title)}" autocapitalize="words"></div>
      <div class="field"><label class="lbl" for="email">Email</label><input id="email" type="email" value="${esc(d.email)}" autocapitalize="none" inputmode="email"></div>
      <div class="field"><label class="lbl" for="phone">Phone (optional)</label><input id="phone" type="tel" value="${esc(d.phone)}"></div>
      <div class="field full" id="peopleWrap">
        ${d.people.length ? `<label class="lbl">Other people from the same company (same lead)</label><div id="people">${d.people.map(personBlock).join('')}</div>` : ''}
        <div><button type="button" class="btn small" id="addPerson">+ Add another person</button></div>
      </div>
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
    d.people.forEach(p => PFIELDS.forEach(f => { const el = $('#' + fid(p.id, f)); if (el) p[f] = el.value.trim(); }));
  };
  let shownDom = null; const showLogo = () => { const d = settings.logos === false ? '' : companyDomain(d0()); if (d === shownDom) return; shownDom = d; const el = $('#formLogo'); if (!el) return; el.innerHTML = d ? logoHtml(d0(), 'xs') : ''; wireLogos(el); };
  const d0 = () => ({ company: d.company, name: d.name, email: d.email, people: d.people });
  $('#f').addEventListener('input', () => { sync(); clearTimeout(showLogo.t); showLogo.t = setTimeout(showLogo, 500); });
  $('#f').addEventListener('change', () => { sync(); showLogo(); }); showLogo();
  $('#cancel').addEventListener('click', () => { draft = null; location.hash = editing ? '#leads' : '#lead'; if (!editing) route(); });
  $('#f').addEventListener('submit', e => {
    e.preventDefault(); sync();
    d.people = d.people.filter(p => p.name || p.email || p.phone || p.title || p.card);
    if (!d.name && !d.email && !d.company && !d.people.length) return toast('Add at least a name, company or email');
    const bad = [d.email, ...d.people.map(p => p.email)].find(x => x && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
    if (bad) return toast(`The email address “${bad}” does not look valid`);
    const i = leads.findIndex(l => l.id === d.id);
    if (i >= 0) leads[i] = d; else leads.unshift(d);
    saveLeads(); draft = null;
    toast(editing ? 'Lead updated' : 'Lead saved'); location.hash = '#leads';
  });
  // card scanning: live camera (auto-capture) or a photo, for the main contact and for every extra person
  $('#scanBtn').addEventListener('click', () => startScan('main', sync));
  $('#cardFile').addEventListener('change', e => e.target.files[0] && scanCard(e.target.files[0], sync, 'main'));
  $('#addPerson').addEventListener('click', () => { sync(); const p = blankPerson(); d.people.push(p); renderLeadForm(editing, p.id); });
  view.querySelectorAll('[data-pdel]').forEach(b => b.addEventListener('click', () => { sync(); d.people = d.people.filter(p => p.id !== b.dataset.pdel); renderLeadForm(editing); }));
  view.querySelectorAll('[data-pscan]').forEach(b => b.addEventListener('click', () => startScan(b.dataset.pscan, sync)));
  d.people.forEach(p => { const fi = $('#' + p.id + '_file'); if (fi) fi.addEventListener('change', e => e.target.files[0] && scanCard(e.target.files[0], sync, p.id)); });
  if (focusPid) { const el = $('#' + focusPid + '_name'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); } }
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

/* ---- image side: find the card, straighten it, enlarge it ---- */
const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
function boxMean(src, w, h, r) { // mean filter with an integral image (Float32Array in, Float32Array out)
  const W1 = w + 1, I = new Float64Array(W1 * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += src[y * w + x]; I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + row; } }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r); for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r); out[y * w + x] = (I[(y1 + 1) * W1 + x1 + 1] - I[y0 * W1 + x1 + 1] - I[(y1 + 1) * W1 + x0] + I[y0 * W1 + x0]) / ((x1 - x0 + 1) * (y1 - y0 + 1)); } }
  return out;
}
function findCardBox(im) {            // card = the biggest region that differs from the colour of the photo's border
  const W = im.width, H = im.height, k = 480 / Math.max(W, H), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k));
  const c = mkCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, w, h);
  const p = x.getImageData(0, 0, w, h).data, bw = Math.max(3, Math.round(Math.min(w, h) * 0.05)), S = [[], [], []];
  const take = (xx, yy) => { const i = (yy * w + xx) * 4; S[0].push(p[i]); S[1].push(p[i + 1]); S[2].push(p[i + 2]); };
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) if (yy < bw || yy >= h - bw || xx < bw || xx >= w - bw) take(xx, yy);
  const med = a => { a.sort((u, v) => u - v); return a[a.length >> 1]; }, bg = S.map(med);
  let d = new Float32Array(w * h); for (let i = 0; i < w * h; i++) { const dr = p[i * 4] - bg[0], dg = p[i * 4 + 1] - bg[1], db = p[i * 4 + 2] - bg[2]; d[i] = Math.sqrt(dr * dr + dg * dg + db * db); }
  d = boxMean(d, w, h, 2);
  let mx = 0; for (let i = 0; i < d.length; i++) if (d[i] > mx) mx = d[i];
  const hist = new Float64Array(256); for (let i = 0; i < d.length; i++) hist[Math.min(255, Math.floor(d[i] / (mx + 1e-6) * 256))]++;
  let tot = d.length, sumAll = 0; for (let i = 0; i < 256; i++) sumAll += i * hist[i];
  let wB = 0, sumB = 0, bestV = -1, bestT = 0; for (let i = 0; i < 256; i++) { wB += hist[i]; if (!wB) continue; const wF = tot - wB; if (!wF) break; sumB += i * hist[i]; const mB = sumB / wB, mF = (sumAll - sumB) / wF, v = wB * wF * (mB - mF) * (mB - mF); if (v > bestV) { bestV = v; bestT = i; } }
  const thr = Math.max((bestT + 1) * (mx + 1e-6) / 256, 22);
  const mask = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) mask[i] = d[i] > thr ? 1 : 0;
  const seen = new Uint8Array(w * h), q = new Int32Array(w * h); let best = null, bs = 0;
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || seen[i]) continue;
    let qs = 0, qe = 0; q[qe++] = i; seen[i] = 1; let n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    while (qs < qe) { const j = q[qs++], jy = (j / w) | 0, jx = j - jy * w; n++; if (jx < x0) x0 = jx; if (jx > x1) x1 = jx; if (jy < y0) y0 = jy; if (jy > y1) y1 = jy;
      if (jx > 0 && mask[j - 1] && !seen[j - 1]) { seen[j - 1] = 1; q[qe++] = j - 1; } if (jx < w - 1 && mask[j + 1] && !seen[j + 1]) { seen[j + 1] = 1; q[qe++] = j + 1; }
      if (jy > 0 && mask[j - w] && !seen[j - w]) { seen[j - w] = 1; q[qe++] = j - w; } if (jy < h - 1 && mask[j + w] && !seen[j + w]) { seen[j + w] = 1; q[qe++] = j + w; } }
    if (n > bs) { bs = n; best = [x0, y0, x1 + 1, y1 + 1]; }
  }
  if (!best) return null;
  let [x0, y0, x1, y1] = best; const bw2 = x1 - x0, bh2 = y1 - y0, frac = (bw2 * bh2) / (w * h);
  if (frac < 0.12 || frac > 0.93) return null;
  // only trust it when it really looks like a card lying on a surface: a solid region, card proportions, not glued to the photo edges
  const fill = bs / (bw2 * bh2), ar = Math.max(bw2, bh2) / Math.min(bw2, bh2), touching = (x0 <= 2) + (y0 <= 2) + (x1 >= w - 2) + (y1 >= h - 2);
  if (fill < 0.55 || ar < 1.15 || ar > 2.6 || touching >= 3) return null;
  const pad = Math.round(0.05 * Math.max(x1 - x0, y1 - y0)) + 3;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w, x1 + pad); y1 = Math.min(h, y1 + pad);
  return { x: x0 / k, y: y0 / k, w: (x1 - x0) / k, h: (y1 - y0) / k, bg };
}
function skewAngle(cv) {              // text lines are straight when the row profile of "ink" is the sharpest
  const k = 640 / Math.max(cv.width, cv.height), w = Math.max(16, Math.round(cv.width * k)), h = Math.max(16, Math.round(cv.height * k));
  const c = mkCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(cv, 0, 0, w, h);
  const p = x.getImageData(0, 0, w, h).data, L = new Float32Array(w * h); for (let i = 0; i < w * h; i++) L[i] = .299 * p[i * 4] + .587 * p[i * 4 + 1] + .114 * p[i * 4 + 2];
  const mu = boxMean(L, w, h, 8), pts = [];
  for (let yy = 2; yy < h - 2; yy++) for (let xx = 2; xx < w - 2; xx++) if (Math.abs(L[yy * w + xx] - mu[yy * w + xx]) > 22) pts.push(xx - w / 2, yy - h / 2);
  if (pts.length < 200) return 0;
  const score = a => { const t = a * Math.PI / 180, cs = Math.cos(t), sn = Math.sin(t), bins = new Float64Array(h * 2 + 4); for (let i = 0; i < pts.length; i += 2) bins[Math.round(pts[i + 1] * cs - pts[i] * sn + h + 1)]++; let s = 0; for (let i = 0; i < bins.length; i++) s += bins[i] * bins[i]; return s; };
  let bestA = 0, bestS = -1; for (let a = -12; a <= 12; a += 0.5) { const s = score(a); if (s > bestS) { bestS = s; bestA = a; } }
  for (let a = bestA - 0.5; a <= bestA + 0.5; a += 0.1) { const s = score(a); if (s > bestS) { bestS = s; bestA = a; } }
  return Math.abs(bestA) < 0.6 ? 0 : bestA;
}
function straighten(cv, deg, bg) {
  if (!deg) return cv; const t = deg * Math.PI / 180, cs = Math.abs(Math.cos(t)), sn = Math.abs(Math.sin(t));
  const out = mkCanvas(cv.width * cs + cv.height * sn, cv.width * sn + cv.height * cs), x = out.getContext('2d');
  x.fillStyle = `rgb(${bg[0] | 0},${bg[1] | 0},${bg[2] | 0})`; x.fillRect(0, 0, out.width, out.height);
  x.imageSmoothingQuality = 'high'; x.translate(out.width / 2, out.height / 2); x.rotate(-t); x.drawImage(cv, -cv.width / 2, -cv.height / 2);
  return out;
}
function scaleTo(cv, maxSide) { const k = Math.min(2.2, maxSide / Math.max(cv.width, cv.height)), c = mkCanvas(cv.width * k, cv.height * k), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(cv, 0, 0, c.width, c.height); return c; }
function grayStretch(cv, maxSide) {
  const k = Math.min(2.2, maxSide / Math.max(cv.width, cv.height)), c = mkCanvas(cv.width * k, cv.height * k), x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high'; x.drawImage(cv, 0, 0, c.width, c.height);
  const id = x.getImageData(0, 0, c.width, c.height), p = id.data, hist = new Uint32Array(256);
  for (let i = 0; i < p.length; i += 4) { const g = Math.round(.299 * p[i] + .587 * p[i + 1] + .114 * p[i + 2]); p[i] = g; hist[g]++; }
  const n = p.length / 4; let lo = 0, hi = 255, acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * .01) { lo = v; break; } }
  acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * .01) { hi = v; break; } }
  const s = 255 / Math.max(1, hi - lo);
  for (let i = 0; i < p.length; i += 4) { const g = Math.max(0, Math.min(255, (p[i] - lo) * s)); p[i] = p[i + 1] = p[i + 2] = g; }
  x.putImageData(id, 0, 0); return c;
}
function localContrast(cv, opt) {      // "ink map": how far each pixel's COLOUR is from the local background colour, drawn as dark ink on white.
  const P = Object.assign({ T: 25, G: 2.2, erase: true, win: 42 }, window.__inkParams || {}, opt || {});
  const w = cv.width, h = cv.height, x = cv.getContext('2d', { willReadFrequently: true }), id = x.getImageData(0, 0, w, h), p = id.data;
  const ch = [0, 1, 2].map(k => { const a = new Float32Array(w * h); for (let i = 0; i < w * h; i++) a[i] = p[i * 4 + k]; return a; });
  const r = Math.max(14, Math.round(Math.min(w, h) / P.win)), mu = ch.map(a => boxMean(a, w, h, r)), g = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { const dr = ch[0][i] - mu[0][i], dg = ch[1][i] - mu[1][i], db = ch[2][i] - mu[2][i], d = Math.sqrt(dr * dr + dg * dg + db * db); g[i] = 255 - Math.max(0, Math.min(255, (d - P.T) * P.G)); }
  if (P.erase) {                                   // erase long thin lines (card edges, band borders) that would glue to the text
    const maxT = Math.max(6, Math.round(h / 90)), minL = Math.round(w * 0.2);
    const ink = (i) => g[i] < 128;
    for (let yy = 0; yy < h; yy++) { let run = 0; for (let xx = 0; xx <= w; xx++) { const on = xx < w && ink(yy * w + xx); if (on) run++; else { if (run >= minL) { let thick = 1, y2 = yy - 1, mid = xx - (run >> 1); while (y2 >= 0 && thick < maxT + 2 && ink(y2 * w + mid)) { thick++; y2--; } y2 = yy + 1; while (y2 < h && thick < maxT * 2 && ink(y2 * w + mid)) { thick++; y2++; } if (thick <= maxT) for (let k = xx - run; k < xx; k++) { g[yy * w + k] = 255; } } run = 0; } } }
    const minV = Math.round(h * 0.25);
    for (let xx = 0; xx < w; xx++) { let run = 0; for (let yy = 0; yy <= h; yy++) { const on = yy < h && ink(yy * w + xx); if (on) run++; else { if (run >= minV) { let thick = 1, x2 = xx - 1, mid = yy - (run >> 1); while (x2 >= 0 && thick < maxT + 2 && ink(mid * w + x2)) { thick++; x2--; } x2 = xx + 1; while (x2 < w && thick < maxT * 2 && ink(mid * w + x2)) { thick++; x2++; } if (thick <= maxT) for (let k = yy - run; k < yy; k++) { g[k * w + xx] = 255; } } run = 0; } } }
  }
  const o = mkCanvas(w, h), ox = o.getContext('2d'), od = ox.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { od.data[i * 4] = od.data[i * 4 + 1] = od.data[i * 4 + 2] = g[i]; od.data[i * 4 + 3] = 255; }
  ox.putImageData(od, 0, 0); return o;
}
function prepareCard(im) {
  const k0 = Math.min(1, 4032 / Math.max(im.width, im.height));        // keep canvases inside Safari's size limits
  const src = mkCanvas(im.width * k0, im.height * k0), sx = src.getContext('2d'); sx.imageSmoothingQuality = 'high'; sx.drawImage(im, 0, 0, src.width, src.height);
  const box = findCardBox(im); let cv = src, bg = [255, 255, 255];
  if (box) { const bx = box.x * k0, by = box.y * k0, bw = box.w * k0, bh = box.h * k0, c = mkCanvas(bw, bh); c.getContext('2d').drawImage(src, bx, by, bw, bh, 0, 0, c.width, c.height); cv = c; bg = box.bg; }
  const ang = skewAngle(cv), crop = cv; cv = straighten(cv, ang, bg);
  return { canvas: cv, angle: ang, box, crop, bg };
}

if (window.__cardDev) window.__cardFns = { prepareCard, grayStretch, scaleTo, localContrast };
/* ---- text side: several reading passes, then CardParser decides which line is which field ---- */
async function recognizeLines(w, cv, psm, opts) {
  await w.setParameters({ tessedit_pageseg_mode: String(psm), preserve_interword_spaces: '1', user_defined_dpi: '300', tessedit_char_whitelist: (opts && opts.whitelist) || '' });
  const { data } = await w.recognize(cv, {}, { blocks: true, text: true });
  return (data.lines || []).map(l => ({ t: (l.text || '').replace(/\n/g, ' ').trim(), x0: l.bbox.x0, y0: l.bbox.y0, x1: l.bbox.x1, y1: l.bbox.y1, c: l.confidence }));
}
function rotateCanvas(cv, quarterTurns) {
  const q = ((quarterTurns % 4) + 4) % 4; if (!q) return cv;
  const o = mkCanvas(q % 2 ? cv.height : cv.width, q % 2 ? cv.width : cv.height), x = o.getContext('2d');
  x.translate(o.width / 2, o.height / 2); x.rotate(q * Math.PI / 2); x.drawImage(cv, -cv.width / 2, -cv.height / 2); return o;
}
let ocrDeadline = 0;
async function timedLines(w, cv, psm) {      // one pass, never longer than the time that is left (a textured photo can make the engine crawl)
  const left = ocrDeadline - Date.now(); if (left < 2500) return null;
  let timer; const guard = new Promise(res => { timer = setTimeout(() => res('timeout'), Math.min(left, 40000)); });
  const r = await Promise.race([recognizeLines(w, cv, psm), guard]); clearTimeout(timer);
  if (r === 'timeout') { try { await worker.terminate(); } catch (e) {} worker = null; ocrAborted = true; return null; }
  return r;
}
let ocrAborted = false;
const nAlnum = t => (t.match(/[\p{L}\p{N}]/gu) || []).length;
const goodLines = ls => ls.filter(l => l.c > 60 && nAlnum(l.t) >= 4).length;
// amount of text sitting in properly horizontal lines: sideways / upside-down cards come back as tall, merged boxes
const horizText = ls => ls.filter(l => l.c > 55 && (l.x1 - l.x0) > 1.3 * (l.y1 - l.y0)).reduce((s, l) => s + nAlnum(l.t), 0);
async function readCard(im, onProgress) {
  ocrDeadline = Date.now() + (window.__cardDev ? 600000 : 50000); ocrAborted = false;
  const prep = prepareCard(im), w = await getWorker(), dev = !!window.__cardDev;
  let base = prep.canvas, A = grayStretch(base, 2600), big = scaleTo(base, 2600), ink = null;
  const inkMap = () => ink || (ink = localContrast(big));
  // order matters: the first two passes (normal text + colour ink map) already settle most cards; the rest only run when the result is not convincing
  const plan = [['A', 3], ['I', 3], ['A', 11], ['I', 11], ['A', 6]];
  const passes = []; let f = {};
  ocrProgress = p => onProgress(p / plan.length);
  let first = await timedLines(w, A, 3); if (!first) { ocrProgress = null; return { name: '', company: '', title: '', email: '', phone: '' }; }
  const total = ls => ls.reduce((s, l) => s + nAlnum(l.t), 0);
  if (goodLines(first) < 4 || horizText(first) < 0.6 * total(first)) {      // the card may be sideways or upside down: keep the orientation with the most horizontal text
    let bestScore = horizText(first), bestBase = base;
    for (const q of [1, 3, 2]) {
      const rc = rotateCanvas(prep.crop, q), cand = straighten(rc, skewAngle(rc), prep.bg);      // straighten again for this orientation
      const r = await timedLines(w, grayStretch(cand, 2600), 3); if (!r) break; const sc = horizText(r);
      if (sc > bestScore * 1.25 + 8) { bestScore = sc; bestBase = cand; first = r; }
      if (bestScore >= 60 && horizText(first) >= 0.75 * total(first)) break;
    }
    if (bestBase !== base) { base = bestBase; A = grayStretch(base, 2600); big = scaleTo(base, 2600); ink = null; }
  }
  passes.push(first);
  for (let i = 1; i < plan.length; i++) {
    ocrProgress = p => onProgress((i + p) / plan.length);
    const lines = await timedLines(w, plan[i][0] === 'A' ? A : inkMap(), plan[i][1]); if (!lines) break;
    passes.push(lines);
    if (i >= 1) { f = CardParser.parse(passes, { width: A.width, height: A.height }); if (f._ok && !dev) break; }
  }
  ocrProgress = null;
  if (passes.length < 2) f = CardParser.parse(passes, { width: A.width, height: A.height });
  if (dev) window.__cardPasses = { passes, w: A.width, h: A.height, angle: prep.angle, box: prep.box };
  return f;
}
function startScan(scope, sync) {
  const photo = () => { const fi = $(scope === 'main' ? '#cardFile' : '#' + scope + '_file'); if (fi) fi.click(); };
  if (!window.CardScanner || !CardScanner.supported()) return photo();
  CardScanner.open({ onCapture: cv => scanImage(cv, sync, scope), onPhoto: photo, toast });
}
async function scanCard(file, sync, scope) {
  let im; try { im = await loadImage(file); } catch { const m = $(scope === 'main' || !scope ? '#scanMsg' : '#' + scope + '_msg'); if (m) m.textContent = 'Could not open the photo. Please type the details.'; return; }
  return scanImage(im, sync, scope || 'main');
}
/* After a scan: the lines read from the card as chips. Tap one or more (e.g. first and last name on separate lines), then pick the field they belong in. */
function lineTray(msg, f, scope, sync) {
  const holder = msg.parentElement; holder.querySelector('.rtray')?.remove();
  const seen = new Set(), lines = ((f._debug && f._debug.lines) || []).filter(l => l.t && l.t.length >= 2 && l.t.length <= 60 && !['email', 'phone', 'web'].includes(l.role) && !seen.has(l.t) && seen.add(l.t)).slice(0, 14);
  if (!lines.length) return;
  const t = document.createElement('div'); t.className = 'rtray';
  t.innerHTML = `<div class="muted rt-h">Something in the wrong field? Tap the lines of the card, then choose where they go.</div><div class="rt-chips">${lines.map(l => `<button type="button" class="rt-chip" data-t="${esc(l.t)}">${esc(l.t)}</button>`).join('')}</div>
    <div class="rt-go" hidden><button type="button" data-to="name">Name</button><button type="button" data-to="title">Job title</button>${scope === 'main' ? '<button type="button" data-to="company">Company</button>' : ''}</div>`;
  holder.appendChild(t);
  const go = t.querySelector('.rt-go'), picked = () => [...t.querySelectorAll('.rt-chip.on')];
  t.onclick = e => {
    const c = e.target.closest('.rt-chip'), b = e.target.closest('[data-to]');
    if (c) { c.classList.toggle('on'); go.hidden = !picked().length; }
    if (b) {
      const txt = picked().map(x => x.dataset.t).join(' '), el = $('#' + fid(scope, b.dataset.to));
      if (el && txt) { el.value = txt; el.dispatchEvent(new Event('input', { bubbles: true })); sync(); toast(b.textContent + ' updated'); }
      picked().forEach(x => x.classList.remove('on')); go.hidden = true;
    }
  };
}
async function scanImage(im, sync, scope) {
  scope = scope || 'main';
  const person = scope === 'main' ? null : draft.people.find(p => p.id === scope);
  const msg = $(scope === 'main' ? '#scanMsg' : '#' + scope + '_msg'), bar = $(scope === 'main' ? '#scanBar' : '#' + scope + '_bar');
  if (!msg || !bar || (scope !== 'main' && !person)) return;
  const fill = bar.firstElementChild;
  const setCard = url => {
    if (person) person.card = url; else draft.card = url;
    const holder = scope === 'main' ? $('.scan') : msg.closest('.scan'), imgEl = $('#' + (scope === 'main' ? 'main' : scope) + '_img');
    if (imgEl) imgEl.src = url; else holder.insertAdjacentHTML('afterbegin', `<img class="card-img" id="${scope === 'main' ? 'main' : scope}_img" src="${url}" alt="Business card">`);
  };
  if (window.MACORI_CONFIG && window.MACORI_CONFIG.ocr === false) {
    try { setCard(render(im, 640, false).toDataURL('image/jpeg', .72)); msg.textContent = 'Photo saved with the lead. Automatic reading of the card text is not available in this preview – type the details below.'; }
    catch { msg.textContent = 'Could not open the photo. Please type the details.'; }
    return;
  }
  bar.hidden = false; fill.style.width = '3%'; msg.textContent = 'Reading card… (first scan takes a few seconds)';
  try {
    setCard(render(im, 640, false).toDataURL('image/jpeg', .72));
    const f = await readCard(im, p => fill.style.width = Math.round(5 + p * 95) + '%');
    const set = (field, v) => { const el = $('#' + fid(scope, field)); if (v && el && !el.value) el.value = v; };
    CARD_FIELDS.forEach(k => { if (scope === 'main' || k !== 'company') set(k, f[k]); });
    if (scope !== 'main' && f.company && !$('#company').value) $('#company').value = f.company;   // company is shared by the whole lead
    sync();
    const n = CARD_FIELDS.filter(k => f[k]).length;
    msg.textContent = n ? `Done – ${n} of 5 fields detected. Please check them.` : 'Could not read the card clearly. Try again with better light, or type the details.';
    lineTray(msg, f, scope, sync);
  } catch (err) {
    console.error(err); msg.textContent = 'Card reading failed – please type the details manually.';
  }
  fill.style.width = '100%'; setTimeout(() => bar.hidden = true, 600);
}

/* ---------- leads list ---------- */
let leadFilter = { status: 'all', product: 'all', level: 'all' };
/* ---- grouping leads that were created separately (same company, two people) ---- */
let mergeMode = false, mergeUndo = null; const mergeSel = new Set();
const RANK = { curious: 0, interested: 1, hot: 2 };
const coKey = c => (c || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\b(?:s\.?l\.?u?|s\.?a\.?|ltd|llc|inc|gmbh|ag|kg|bv|nv|ab|oy|as|sas|srl|spa|lda|plc|co|company|group|the)\b/g, '').replace(/[^a-z0-9]/g, '');
function mergeSuggestions() {
  const by = {}; leads.forEach(l => { const k = coKey(l.company); if (k.length >= 3) (by[k] = by[k] || []).push(l); });
  return Object.values(by).filter(g => g.length >= 2).slice(0, 3);
}
function mergeLeads(ids, mainId) {
  const sel = ids.map(id => leads.find(l => l.id === id)).filter(Boolean); if (sel.length < 2) return;
  const main = sel.find(l => l.id === mainId) || sel[0], others = sel.filter(l => l !== main);
  mergeUndo = JSON.parse(JSON.stringify(leads));
  const person = l => ({ id: 'p' + uid(), name: l.name || '', title: l.title || '', email: l.email || '', phone: l.phone || '', card: l.card || null });
  const people = [...peopleOf(main)], seenE = new Set([main.email, ...people.map(p => p.email)].filter(Boolean).map(e => e.toLowerCase())), seenN = new Set([main.name, ...people.map(p => p.name)].filter(Boolean).map(n => n.toLowerCase()));
  others.forEach(o => [person(o), ...peopleOf(o)].forEach(p => {
    const dupe = (p.email && seenE.has(p.email.toLowerCase())) || (!p.email && p.name && seenN.has(p.name.toLowerCase()));
    if (dupe) { const ex = people.find(q => q.email && p.email && q.email.toLowerCase() === p.email.toLowerCase()); if (ex && !ex.card && p.card) ex.card = p.card; return; }
    if (p.email) seenE.add(p.email.toLowerCase()); if (p.name) seenN.add(p.name.toLowerCase());
    if (p.name || p.email || p.phone || p.card) people.push({ ...p, id: p.id && p.id.startsWith('p') ? p.id : 'p' + uid() });
  }));
  main.people = people;
  if (!main.company) main.company = (others.find(o => o.company) || {}).company || '';
  main.products = [...new Set(sel.flatMap(l => l.products))];
  const notes = []; sel.forEach(l => (l.notes || '').split('\n').map(x => x.trim()).filter(Boolean).forEach(x => { if (!notes.includes(x)) notes.push(x); })); main.notes = notes.join('\n');
  main.level = sel.reduce((b, l) => RANK[l.level] > RANK[b] ? l.level : b, main.level);
  main.emailed = sel.every(l => l.emailed);
  main.createdAt = sel.map(l => l.createdAt).sort()[0] || main.createdAt;
  leads = leads.filter(l => !others.includes(l)); saveLeads();
  mergeMode = false; mergeSel.clear(); toast(`${sel.length} leads grouped into one`); leadsView();
}
function mergeDialog(ids) {
  const sel = ids.map(id => leads.find(l => l.id === id)).filter(Boolean); if (sel.length < 2) return toast('Select at least two leads');
  const d = $('#dlg');
  d.innerHTML = `<h2>Group ${sel.length} leads into one</h2>
    <p class="muted">They become one lead with several people. Choose who is the main contact – the others are kept as extra people, with their cards. Products and notes are combined.</p>
    <div class="mpick">${sel.map((l, i) => `<label class="mrow"><input type="radio" name="mmain" value="${l.id}" ${i === 0 ? 'checked' : ''}><span><strong>${esc(l.name || '(no name)')}</strong><small>${esc([l.title, l.company, l.email].filter(Boolean).join(' · '))}</small></span></label>`).join('')}</div>
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn" value="no">Cancel</button><button class="btn primary" value="yes">Group</button></div>`;
  d.onclick = e => { const v = e.target.tagName === 'BUTTON' ? e.target.value : ''; if (!v) return; const main = (d.querySelector('input[name=mmain]:checked') || {}).value; d.close(); if (v === 'yes') mergeLeads(ids, main); };
  d.showModal();
}
function leadsView() {
  const f = leadFilter;
  const base = leads.filter(l => (f.status === 'all' || (f.status === 'sent') === !!l.emailed) && (f.product === 'all' || l.products.includes(f.product)));
  const filtered = base.filter(l => f.level === 'all' || l.level === f.level);
  const by = k => filtered.filter(l => l.level === k), cnt = k => base.filter(l => l.level === k).length;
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
      ${odEnabled() && odAccount ? `<button class="btn dark" id="odNow">Sync with OneDrive now</button>` : ''}
      <button class="btn ${odEnabled() && odAccount ? '' : 'dark'}" id="xl" ${leads.length ? '' : 'disabled'}>Excel – share / save</button>
      <button class="btn" id="xlDl" ${leads.length ? '' : 'disabled'}>Download .xlsx</button>
      ${leads.length >= 2 ? `<button class="btn ${mergeMode ? 'dark' : ''}" id="mergeBtn">${mergeMode ? 'Done' : 'Group leads'}</button>` : ''}
      <a class="btn primary" href="#lead">+ New lead</a></div>
    ${mergeUndo ? `<div class="banner ok"><span>Leads grouped.</span><button type="button" class="btn small" id="mergeUndoBtn">Undo</button></div>` : ''}
    ${mergeMode ? `<div class="banner"><span>Tick the leads that belong together, then tap <b>Group</b>.</span></div>` : mergeSuggestions().map((g, i) => `<div class="banner"><span><b>${g.length} leads from ${esc(g[0].company)}</b> – ${esc(g.map(l => l.name || '(no name)').join(', '))}</span><button type="button" class="btn small primary" data-suggest="${i}">Group them</button></div>`).join('')}
    <div class="stats">
      <button type="button" class="stat ${f.level === 'all' ? 'on' : ''}" data-flevel="all"><b>${base.length}</b>Total</button>
      <button type="button" class="stat hot ${f.level === 'hot' ? 'on' : ''}" data-flevel="hot"><b>${cnt('hot')}</b>Hot</button>
      <button type="button" class="stat ${f.level === 'interested' ? 'on' : ''}" data-flevel="interested"><b>${cnt('interested')}</b>Interested</button>
      <button type="button" class="stat ${f.level === 'curious' ? 'on' : ''}" data-flevel="curious"><b>${cnt('curious')}</b>Curious</button>
    </div>
    ${filters}
    ${leads.length && !filtered.length ? `<div class="empty">No leads match this filter.</div>` : ''}
    ${leads.length ? Object.keys(LEVELS).map(k => by(k).length ? `
      <section class="group"><h2><span class="lvl ${k}">${LEVELS[k].short}</span> ${LEVELS[k].label} <span class="muted">(${by(k).length})</span></h2>
      ${by(k).map(leadRow).join('')}</section>` : '').join('')
      : `<div class="empty">No leads yet. Tap <strong>+ New lead</strong> to register the first contact.</div>`}
    ${mergeMode ? `<div class="mbar" id="mbar"><span><b id="mcount">0</b> selected</span><span class="spacer"></span><button type="button" class="btn" id="mcancel">Cancel</button><button type="button" class="btn primary" id="mgo" disabled>Group</button></div>` : ''}
    ${leads.length ? `<p class="muted" style="margin-top:30px">Data is stored on this iPad. Export the Excel regularly as a backup.
      <a href="#" id="bk">Save backup (JSON)</a> · <a href="#" id="rs">Restore backup</a></p><input id="rsFile" type="file" accept=".json,application/json" hidden>` : `<p class="muted"><a href="#" id="rs">Restore backup</a></p><input id="rsFile" type="file" accept=".json,application/json" hidden>`}`;
  view.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => leadAction(b.dataset.act, b.dataset.id)));
  wireLogos(view);
  const mb = $('#mergeBtn'); if (mb) mb.onclick = () => { mergeMode = !mergeMode; mergeSel.clear(); leadsView(); };
  const mu = $('#mergeUndoBtn'); if (mu) mu.onclick = () => { leads = mergeUndo; mergeUndo = null; saveLeads(); toast('Grouping undone'); leadsView(); };
  const sug = mergeSuggestions(); view.querySelectorAll('[data-suggest]').forEach(b => b.onclick = () => mergeDialog(sug[+b.dataset.suggest].map(l => l.id)));
  const mbar = $('#mbar'); if (mbar) {
    const upd = () => { $('#mcount').textContent = mergeSel.size; $('#mgo').disabled = mergeSel.size < 2; };
    view.querySelectorAll('[data-msel]').forEach(cb => cb.addEventListener('change', () => { cb.checked ? mergeSel.add(cb.dataset.msel) : mergeSel.delete(cb.dataset.msel); upd(); }));
    $('#mgo').onclick = () => mergeDialog([...mergeSel]); $('#mcancel').onclick = () => { mergeMode = false; mergeSel.clear(); leadsView(); }; upd();
  }
  view.querySelectorAll('[data-flevel]').forEach(b => b.addEventListener('click', () => { leadFilter.level = (leadFilter.level === b.dataset.flevel ? 'all' : b.dataset.flevel); leadsView(); }));
  view.querySelectorAll('[data-fstatus]').forEach(b => b.addEventListener('click', () => { leadFilter.status = b.dataset.fstatus; leadsView(); }));
  view.querySelectorAll('[data-fprod]').forEach(b => b.addEventListener('click', () => { leadFilter.product = b.dataset.fprod; leadsView(); }));
  if ($('#odNow')) $('#odNow').onclick = () => { odDirty = true; odSync(); toast('Syncing…'); };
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
  const ppl = peopleOf(l), cards = [l.card, ...ppl.map(p => p.card)].filter(Boolean);
  return `<div class="lead ${l.emailed ? 'is-sent' : ''} ${mergeMode ? 'selectable' : ''}">${mergeMode ? `<label class="msel"><input type="checkbox" data-msel="${l.id}" ${mergeSel.has(l.id) ? 'checked' : ''}><span></span></label>` : ''}<div class="who">
      <a href="#contact-${l.id}" class="llogo" tabindex="-1" aria-hidden="true">${logoHtml(l)}</a>
      ${cards.length ? `<a href="#contact-${l.id}" class="lthumbs" aria-label="Open ${esc(l.name || 'contact')}">${cards.slice(0, 3).map(c => `<span class="lthumb"><img src="${c}" alt="Business card"></span>`).join('')}</a>` : ''}
      <div class="winfo">
      <a class="lname" href="#contact-${l.id}"><strong>${esc(l.name || '(no name)')}</strong></a> <span class="muted">· ${esc([l.title, l.company].filter(Boolean).join(', '))}</span>
      <div class="meta">${esc(l.email)}${l.phone ? ' · ' + esc(l.phone) : ''} · ${time} ${l.emailed ? '· <span class="sent">✓ follow-up sent</span>' : ''}</div>
      ${ppl.map(p => `<div class="meta also"><a class="lname" href="#contact-${l.id}"><strong>${esc(p.name || '(no name)')}</strong></a>${p.title ? ' · ' + esc(p.title) : ''}${p.email ? ' · ' + esc(p.email) : ''}${p.phone ? ' · ' + esc(p.phone) : ''}</div>`).join('')}
      ${l.notes ? `<div class="meta" style="color:var(--text)">${esc(l.notes)}</div>` : ''}
      <div class="tags">${l.products.map(id => `<span class="tag">${esc(prod(id)?.name || id)}</span>`).join('')}</div>
      </div>
    </div>
    <div class="row">
      <button class="btn primary small" data-act="mail" data-id="${l.id}" ${allEmails(l).length ? '' : 'disabled'}>Prepare email${ppl.length ? ' (all)' : ''}</button>
      <button class="btn small" data-act="togglesent" data-id="${l.id}">${l.emailed ? 'Mark as not sent' : 'Mark as sent'}</button>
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
      <button class="btn primary" data-act="mail" data-id="${l.id}" ${allEmails(l).length ? '' : 'disabled'}>Prepare email${peopleOf(l).length ? ' (all)' : ''}</button>
      <button class="btn" data-act="edit" data-id="${l.id}">Edit</button>
      <button class="btn danger" data-act="del" data-id="${l.id}">Delete</button></div>
    <div class="contact">
      ${l.card ? `<img class="ccard" src="${l.card}" alt="Business card" data-zoom>` : ''}
      <div class="cinfo">
        <span class="lvl ${l.level}">${esc(LEVELS[l.level]?.label || l.level)}</span>
        <div class="chead">${logoHtml(l, 'lg')}<div><h1 style="margin:0 0 2px">${esc(l.name || '(no name)')}</h1>${l.company ? `<div class="muted">${esc(l.company)}</div>` : ''}</div></div>
        ${row('Job title', esc(l.title))}
        ${row('Company', esc(l.company))}
        ${row('Email', l.email ? `<a href="mailto:${esc(l.email)}">${esc(l.email)}</a>` : '')}
        ${row('Phone', l.phone ? `<a href="tel:${esc(l.phone.replace(/[^\d+]/g, ''))}">${esc(l.phone)}</a>` : '')}
        ${peopleOf(l).map(p => `<div class="cperson">${p.card ? `<img class="ccard" src="${p.card}" alt="Business card" data-zoom>` : ''}<div class="cpinfo"><h3>${esc(p.name || '(no name)')}</h3>
          ${row('Job title', esc(p.title))}${row('Email', p.email ? `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>` : '')}${row('Phone', p.phone ? `<a href="tel:${esc(p.phone.replace(/[^\d+]/g, ''))}">${esc(p.phone)}</a>` : '')}</div></div>`).join('')}
        ${row('Interested in', l.products.length ? `<div class="tags" style="margin:0">${l.products.map(pid => `<span class="tag">${esc(prod(pid)?.name || pid)}</span>`).join('')}</div>` : '')}
        ${row('Notes', l.notes ? `<span style="white-space:pre-wrap">${esc(l.notes)}</span>` : '')}
        ${row('Registered', esc(when))}
        ${row('Follow-up email', `${l.emailed ? '<span class="sent">✓ sent</span>' : 'Not sent yet'} <button type="button" class="btn small" data-act="togglesent" data-id="${l.id}" style="margin-left:10px">${l.emailed ? 'Mark as not sent' : 'Mark as sent'}</button>`)}
      </div>
    </div>`;
  wireLogos(view);
  view.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.act === 'del') confirmDlg(`Delete ${l.name || 'this lead'}?`, 'This cannot be undone.', () => { leads = leads.filter(x => x.id !== id); saveLeads(); toast('Lead deleted'); location.hash = '#leads'; });
    else leadAction(b.dataset.act, b.dataset.id);
  }));
}
function leadAction(act, id) {
  const l = leads.find(x => x.id === id); if (!l) return;
  if (act === 'edit') { location.hash = '#lead-' + id; }
  if (act === 'togglesent') setSent(id, !l.emailed);
  if (act === 'del') confirmDlg(`Delete ${l.name || 'this lead'}?`, 'This cannot be undone.', () => { leads = leads.filter(x => x.id !== id); saveLeads(); leadsView(); toast('Lead deleted'); });
  if (act === 'mail') {
    emailDialog(l);
  }
}

/* ---------- follow-up email ---------- */
function joinNames(a) { return a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || ''; }
/* ---- "sent" status: never automatic; the user confirms it, and can always change it ---- */
let pendingSent = null;
function setSent(id, val) {
  const l = leads.find(x => x.id === id); if (!l) return;
  l.emailed = !!val; saveLeads();
  if (location.hash === '#leads') leadsView(); else if (location.hash.startsWith('#contact-')) contactView(location.hash.slice(9));   // re-draw in place (no jump to the top)
  toast(val ? 'Marked as sent' : 'Marked as not sent');
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !pendingSent) return;
  const p = pendingSent; pendingSent = null;
  const l = leads.find(x => x.id === p.id); if (!l || l.emailed || Date.now() - p.at > 90 * 60 * 1000) return;
  setTimeout(() => {
    const d = $('#dlg'); if (d.open) return;
    d.className = ''; d.innerHTML = `<h2>Did you send the email?</h2><p class="muted">To ${esc(l.name || 'this lead')}${peopleOf(l).length ? ' and the others' : ''}. It is only marked as sent if you say so.</p>
      <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn" value="no">Not yet</button><button class="btn primary" value="yes">Yes, mark as sent</button></div>`;
    d.onclick = e => { const v = e.target.tagName === 'BUTTON' ? e.target.value : ''; if (!v) return; d.close(); if (v === 'yes') setSent(l.id, true); };
    d.showModal();
  }, 350);
});
function buildEmail(l) {
  const ppl = [{ name: l.name }, ...peopleOf(l)], firsts = ppl.map(p => (p.name || '').trim().split(/\s+/)[0]).filter(Boolean);
  const first = joinNames(firsts) || 'there', both = ppl.length > 1 ? (ppl.length === 2 ? 'both ' : 'all ') : '';
  const names = l.products.map(id => prod(id)?.name).filter(Boolean);
  const plist = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.slice(-1) : names[0] || 'our products';
  const sheets = l.products.map(id => prod(id)).filter(p => p && p.url).map(p => `• ${p.name}: ${p.url}`);
  const ev = D.event;
  const sign = ['Best regards,', settings.name || '[Your name]', settings.role, 'Macori', settings.phone || D.phone, D.email, D.website].filter(Boolean).join('\n');
  const topic = l.notes ? `\nYou mentioned: "${l.notes}"\n` : '';
  let subject, body;
  if (l.level === 'hot') {
    subject = `Macori – next steps on ${plist}`;
    body = `Dear ${first},\n\nThank you ${both}for visiting us at ${ev}. It was great to talk about ${plist}.\n${topic}\nAs discussed, I would like to move forward and prepare a proposal for you. Could you confirm the quantities, aircraft type and timeline you have in mind? I can also arrange a call this week to finalise the details.\n\nI'll follow up with the documentation and a quotation as soon as I have your confirmation.\n\n${sign}`;
  } else if (l.level === 'interested') {
    subject = `Macori – information on ${plist}`;
    body = `Dear ${first},\n\nThank you ${both}for visiting us at ${ev}. It was a pleasure to present ${plist}.\n${topic}\n${sheets.length ? 'You can find the technical information, photos and videos here:\n' + sheets.join('\n') + '\n\n' : ''}If you have any questions, or would like to go through the details together, I'm happy to set up a short call or a demonstration at a time that suits you.\n\n${sign}`;
  } else {
    subject = `Thank you for visiting Macori at ${ev}`;
    body = `Dear ${first},\n\nThank you ${both}for stopping by our stand at ${ev}. We enjoyed meeting you${ppl.length > 1 ? ' ' + both.trim() : ''}.\n${topic}\nYou can find more information about ${plist} on our website: ${D.website}\n\nIf you ever need anything, just reply to this email.\n\n${sign}`;
  }
  return { to: allEmails(l).join(', '), subject, body, bcc: settings.bcc };
}
function mailtoUrl(m) {
  const q = [`subject=${encodeURIComponent(m.subject)}`, `body=${encodeURIComponent(m.body)}`];
  if (m.bcc) q.push(`bcc=${encodeURIComponent(m.bcc)}`);
  return `mailto:${m.to.split(/[,;]\s*/).filter(Boolean).map(encodeURIComponent).join(',')}?${q.join('&')}`;
}
function emailDialog(l) {
  const m = buildEmail(l), d = $('#dlg');
  d.innerHTML = `<h2>Follow-up email</h2>
    <div class="field"><label class="lbl">To${peopleOf(l).length ? ' (everyone on this lead)' : ''}</label><input id="mTo" type="text" inputmode="email" autocapitalize="none" value="${esc(m.to)}"></div>
    <div class="field" style="margin-top:10px"><label class="lbl">Subject</label><input id="mSub" type="text" value="${esc(m.subject)}"></div>
    <div class="field" style="margin-top:10px"><label class="lbl">Message (edit if you like)</label><textarea id="mBody" style="min-height:260px">${esc(m.body)}</textarea></div>
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn" value="close">Close</button><button class="btn" value="copy">Copy text</button><button class="btn primary" value="open">Open in Mail</button></div>`;
  const cur = () => ({ to: $('#mTo').value.trim(), subject: $('#mSub').value, body: $('#mBody').value, bcc: m.bcc });
  const sent = () => { pendingSent = { id: l.id, at: Date.now() }; };   // not marked yet: we ask when the user is back in the app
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
/* Layout: one tidy row per lead (header in row 1 so tools/merge_leads.py keeps working), Macori grey header, level colours,
   fixed column widths with wrapped text, frozen header + name, filters. Extra sheet with the full follow-up e-mail texts. */
function workbook() {
  const wb = XLSX.utils.book_new();
  const maxExtra = Math.max(0, ...leads.map(l => peopleOf(l).length));
  const GREY = '323E46', RED = 'EA0029', LINE = 'D5DADD', ZEBRA = 'F5F6F7';
  const LV = { hot: ['FDE3E8', 'B80020'], interested: ['FFF1CC', '7A5800'], curious: ['E6EAED', '3E4A52'] };
  const border = { top: { style: 'thin', color: { rgb: LINE } }, bottom: { style: 'thin', color: { rgb: LINE } }, left: { style: 'thin', color: { rgb: LINE } }, right: { style: 'thin', color: { rgb: LINE } } };
  const font = (o = {}) => Object.assign({ name: 'Arial', sz: 10, color: { rgb: '1F262B' } }, o);
  const base = (i, o = {}) => Object.assign({ font: font(o.font), alignment: Object.assign({ vertical: 'center', wrapText: true }, o.align), border, fill: { fgColor: { rgb: o.fill || (i % 2 ? ZEBRA : 'FFFFFF') } } });
  // columns: [header, width, value(l), kind]
  const cols = [
    ['Date', 17, l => new Date(l.createdAt).toLocaleString('en-GB')],
    ['Lead level', 21, l => LEVELS[l.level]?.label || l.level, 'level'],
    ['Name', 24, l => l.name], ['Company', 28, l => l.company], ['Job title', 24, l => l.title],
    ['Email', 32, l => l.email], ['Phone', 18, l => l.phone]];
  for (let k = 0; k < maxExtra; k++) {
    const n = k + 2, g = p => peopleOf(p)[k] || {};
    cols.push([`Contact ${n} – Name`, 24, l => g(l).name || ''], [`Contact ${n} – Job title`, 22, l => g(l).title || ''], [`Contact ${n} – Email`, 32, l => g(l).email || ''], [`Contact ${n} – Phone`, 18, l => g(l).phone || '']);
  }
  cols.push(['Interest / notes', 40, l => l.notes], ['Products', 30, l => l.products.map(id => prod(id)?.name || id).join(', ')]);
  D.products.forEach(p => cols.push([p.name, 12, l => l.products.includes(p.id) ? '✓' : '', 'tick']));
  cols.push(['Follow-up sent', 14, l => l.emailed ? 'Yes' : 'No', 'sent'],
    ['Send follow-up to', 36, l => buildEmail(l).to],
    ['Follow-up subject', 44, l => buildEmail(l).subject]);
  const lines = (txt, w) => String(txt == null ? '' : txt).split('\n').reduce((n, t) => n + Math.max(1, Math.ceil(t.length * 1.05 / w)), 0);
  const sheet = (name, list, extra) => {
    const hdr = cols.map(c => ({ v: c[0], t: 's', s: { font: font({ bold: true, color: { rgb: 'FFFFFF' }, sz: 10 }), fill: { fgColor: { rgb: GREY } }, alignment: { vertical: 'center', horizontal: c[3] === 'tick' ? 'center' : 'left', wrapText: true }, border: { bottom: { style: 'medium', color: { rgb: RED } }, left: { style: 'thin', color: { rgb: '4A5860' } }, right: { style: 'thin', color: { rgb: '4A5860' } } } } }));
    const data = list.map((l, i) => cols.map(c => {
      const v = c[2](l) ?? '', kind = c[3];
      let o = {};
      if (kind === 'level') { const [bg, fg] = LV[l.level] || LV.curious; o = { fill: bg, font: { bold: true, color: { rgb: fg } }, align: { horizontal: 'center' } }; }
      else if (kind === 'tick') o = { font: { bold: true, color: { rgb: RED }, sz: 12 }, align: { horizontal: 'center' } };
      else if (kind === 'sent') o = l.emailed ? { fill: 'DDF3E4', font: { bold: true, color: { rgb: '1E7A3C' } }, align: { horizontal: 'center' } } : { font: { color: { rgb: '7A858C' } }, align: { horizontal: 'center' } };
      else if (c[0] === 'Name') o = { font: { bold: true } };
      return { v: String(v), t: 's', s: base(i, o) };
    }));
    const ws = XLSX.utils.aoa_to_sheet([hdr, ...data]);
    ws['!cols'] = cols.map(c => ({ wch: c[1] }));
    ws['!rows'] = [{ hpt: 34 }, ...list.map(l => { const n = Math.max(1, ...cols.map(c => lines(c[2](l), c[1] - 1))); return { hpt: Math.min(110, Math.max(24, n * 13 + 8)) }; })];
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, list.length), c: cols.length - 1 } }) };
    ws['!pane'] = { x: 3, y: 1 }; ws['!grid'] = false;   // frozen header + name columns, no grid lines (needs the patched vendor/xlsx.full.min.js)
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  sheet('All leads', leads);
  ['hot', 'interested', 'curious'].forEach(k => sheet(LEVELS[k].short, leads.filter(l => l.level === k)));
  // full follow-up e-mail texts, ready to copy
  const em = [['Lead', 26], ['Company', 26], ['Lead level', 21], ['Send to', 36], ['Subject', 44], ['Message', 90], ['Sent', 10]];
  const ehdr = em.map(c => ({ v: c[0], t: 's', s: { font: font({ bold: true, color: { rgb: 'FFFFFF' } }), fill: { fgColor: { rgb: GREY } }, alignment: { vertical: 'center', wrapText: true }, border: { bottom: { style: 'medium', color: { rgb: RED } } } } }));
  const eRows = leads.map((l, i) => { const m = buildEmail(l); return [l.name, l.company, LEVELS[l.level]?.label || l.level, m.to, m.subject, m.body, l.emailed ? 'Yes' : 'No'].map((v, j) => ({ v: String(v || ''), t: 's', s: base(i, { align: { vertical: 'top' }, font: j === 0 ? { bold: true } : {} }) })); });
  const ews = XLSX.utils.aoa_to_sheet([ehdr, ...eRows]);
  ews['!cols'] = em.map(c => ({ wch: c[1] }));
  ews['!rows'] = [{ hpt: 30 }, ...leads.map(l => ({ hpt: Math.min(400, lines(buildEmail(l).body, 95) * 12 + 8) }))];
  ews['!pane'] = { x: 0, y: 1 }; ews['!grid'] = false;
  ews['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, leads.length), c: em.length - 1 } }) };
  XLSX.utils.book_append_sheet(wb, ews, 'Follow-up emails');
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
const SCOPES = ['Files.ReadWrite.All', 'User.Read'];   // .All: the shared folder lives in another person's OneDrive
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
      auth: { clientId: OD.clientId, authority: OD.authority || 'https://login.microsoftonline.com/common', redirectUri: location.origin + location.pathname.replace(/index\.html$/, ''), navigateToLoginRequestUrl: false },
      cache: { cacheLocation: 'localStorage' } });
    await msalApp.initialize();
    const r = await msalApp.handleRedirectPromise();
    if (r && r.account) msalApp.setActiveAccount(r.account);
    odAccount = msalApp.getActiveAccount() || msalApp.getAllAccounts()[0] || (window.__odTest ? { homeAccountId: 'test' } : null);
    if (odAccount) { if (msalApp.getAllAccounts().length) msalApp.setActiveAccount(odAccount); odSet('ok', 'OneDrive connected'); odDirty = true; odSync(); }
    else odSet('off', 'Sign in to OneDrive');
  } catch (e) { console.warn(e); odSet('err', 'OneDrive sign-in failed'); }
}
function odSignIn() {
  if (!msalApp) return toast('OneDrive is not ready yet – wait a moment and try again');
  toast('Opening Microsoft sign-in…');
  msalApp.loginRedirect({ scopes: SCOPES, prompt: 'select_account' }).catch(e => { console.warn(e); toast('Could not open the Microsoft sign-in: ' + (e.errorMessage || e.message || 'unknown error').slice(0, 120)); });
}
/* the OneDrive chip (top bar / home) is a button: sign in, retry, or open the settings */
document.addEventListener('click', e => {
  if (!e.target.closest('.odStatus') || !odEnabled()) return;
  if (!odAccount || odState === 'auth') return odSignIn();
  if (odState === 'err' || odState === 'wait') { odDirty = true; odSync(); return toast('Syncing…'); }
  $('#btnSettings').click();
});
function odSignOut() { if (msalApp && odAccount) { const a = odAccount; odAccount = null; msalApp.logoutRedirect({ account: a, postLogoutRedirectUri: location.origin + location.pathname.replace(/index\.html$/, '') }); } }
async function odToken() {
  if (window.__odTest) return 'test-token';
  try { return (await msalApp.acquireTokenSilent({ scopes: SCOPES, account: odAccount })).accessToken; }
  catch (e) { odSet('auth', 'Sign in again to OneDrive'); throw e; }
}
function odQueue() { if (!odEnabled() || !odAccount) return; odDirty = true; clearTimeout(odTimer); odTimer = setTimeout(odSync, 1500); }
/* ---- sync of the leads between devices: one JSON file (leads without photos) + one small file per card photo ---- */
const GV = 'https://graph.microsoft.com/v1.0/';
const odUrl = (base, ...p) => GV + base + ':/' + p.join('/').split('/').map(encodeURIComponent).join('/');
/* Everybody signs in with their OWN account. The folder "European Rotors 2026" is shared with them, so it is found
   (a) in their OneDrive (own folder, or the shared folder added as a shortcut) or (b) in "Shared with me" / search,
   and then addressed by drive id + item id, which works the same for the owner and for the people it is shared with. */
const baseKey = () => 'macori.odBase.' + ((odAccount && (odAccount.username || odAccount.homeAccountId)) || '');
async function odBase(token, fresh) {
  if (!fresh) { const c = store.get(baseKey(), null); if (c) return c; }
  const name = OD.folder || 'European Rotors 2026', ref = it => { const r = it.remoteItem || it; return r.id && r.parentReference && r.parentReference.driveId ? `drives/${r.parentReference.driveId}/items/${r.id}` : null; };
  let base = null;
  const own = await gfetch(GV + 'me/drive/root:/' + encodeURIComponent(name), token);
  if (own.ok) base = ref(await own.json());
  if (!base) {
    const sh = await gfetch(GV + 'me/drive/sharedWithMe?allowexternal=true', token).catch(() => null);
    if (sh && sh.ok) { const it = ((await sh.json()).value || []).find(x => x.name === name && (x.folder || (x.remoteItem && x.remoteItem.folder))); if (it) base = ref(it); }
  }
  if (!base) {
    const se = await gfetch(GV + `me/drive/search(q='${encodeURIComponent(name)}')`, token).catch(() => null);
    if (se && se.ok) { const it = ((await se.json()).value || []).find(x => x.name === name && (x.folder || (x.remoteItem && x.remoteItem.folder))); if (it) base = ref(it); }
  }
  if (!base) throw new Error('folder-missing');
  store.set(baseKey(), base); return base;
}
const SYNC_FILE = 'leads-sync.json';
async function gfetch(url, token, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + token, ...(opt.headers || {}) } });
  return r;
}
const dataUrlToBlob = u => { const [h, b] = u.split(','), mime = (h.match(/:(.*?);/) || [])[1] || 'image/jpeg', bin = atob(b), arr = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i); return new Blob([arr], { type: mime }); };
const blobToDataUrl = b => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(b); });
const cardKeys = new Map();   // dataURL -> file key (memo)
const cardKey = u => { let k = cardKeys.get(u); if (!k) { k = hashStr(u); cardKeys.set(u, k); } return k; };
const cardsUp = new Set(store.get('macori.cardsUp', []));
/* merge two lead sets: per lead the newest `updatedAt` wins; a delete wins over an older edit */
function mergeSets(L, R, tl, tr) {
  const tomb = { ...tr }; Object.keys(tl).forEach(id => { if (!tomb[id] || tl[id] > tomb[id]) tomb[id] = tl[id]; });
  const by = new Map(); [...R, ...L].forEach(l => { const o = by.get(l.id); if (!o || (l.updatedAt || '') > (o.updatedAt || '')) by.set(l.id, l); });
  const out = [];
  by.forEach((l, id) => { if (tomb[id] && tomb[id] >= (l.updatedAt || '')) return; delete tomb[id]; out.push(l); });
  out.sort((x, y) => (y.createdAt || '').localeCompare(x.createdAt || ''));
  return { leads: out, tombs: tomb };
}
const forRemote = l => ({ ...l, card: l.card ? '@' + cardKey(l.card) : null, people: (l.people || []).map(p => ({ ...p, card: p.card ? '@' + cardKey(p.card) : null })) });
const serializeSet = (ls, tb) => JSON.stringify({ v: 1, leads: ls.map(forRemote).sort((x, y) => x.id < y.id ? -1 : 1), tombs: Object.fromEntries(Object.entries(tb).sort()) });
async function odSyncLeads(token, base) {
  let tries = 0;
  for (;;) {
    stampLeads(); store.set('macori.leads', leads);
    const ver = localVer;
    // 1) what is in OneDrive now (and its version tag)
    let etag = null, remote = { leads: [], tombs: {} };
    const meta = await gfetch(odUrl(base, SYNC_FILE), token);
    if (meta.status === 200) {
      const mj = await meta.json(); etag = mj.eTag || null;
      let c = await gfetch(odUrl(base, SYNC_FILE) + ':/content', token).catch(() => null);
      if ((!c || !c.ok) && mj['@microsoft.graph.downloadUrl']) c = await fetch(mj['@microsoft.graph.downloadUrl']);
      if (!c || !c.ok) throw new Error('read ' + (c && c.status));
      remote = JSON.parse(await c.text());
    } else if (meta.status !== 404) throw new Error('Graph ' + meta.status);
    // 2) photos we do not have yet
    const have = new Map(); const addHave = u => { if (u) have.set(cardKey(u), u); };
    leads.forEach(l => { addHave(l.card); (l.people || []).forEach(p => addHave(p.card)); });
    const need = new Set(); (remote.leads || []).forEach(l => { [l.card, ...(l.people || []).map(p => p.card)].forEach(c => { if (c && c[0] === '@' && !have.has(c.slice(1))) need.add(c.slice(1)); }); });
    for (const k of need) {
      const r = await gfetch(odUrl(base, 'cards', k + '.jpg') + ':/content', token); if (!r.ok) throw new Error('card ' + r.status);
      have.set(k, await blobToDataUrl(await r.blob()));
    }
    const res = x => x && x[0] === '@' ? have.get(x.slice(1)) || null : x;
    const rl = (remote.leads || []).map(l => ({ ...l, card: res(l.card), people: (l.people || []).map(p => ({ ...p, card: res(p.card) })) }));
    // 3) merge
    const m = mergeSets(leads, rl, tombs, remote.tombs || {});
    // 4) upload new photos, then the lead file (only if something changed), refusing to overwrite a newer version
    for (const l of m.leads) for (const u of [l.card, ...(l.people || []).map(p => p.card)]) {
      if (!u) continue; const k = cardKey(u); if (cardsUp.has(k) || need.has(k)) continue;
      const r = await gfetch(odUrl(base, 'cards', k + '.jpg') + ':/content?@microsoft.graph.conflictBehavior=replace', token, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: dataUrlToBlob(u) });
      if (!r.ok) throw new Error('card upload ' + r.status); cardsUp.add(k); store.set('macori.cardsUp', [...cardsUp]);
    }
    const mine = serializeSet(m.leads, m.tombs);
    let pushed = false;
    if (mine !== serializeSet(rl, remote.tombs || {})) {
      const put = h => gfetch(odUrl(base, SYNC_FILE) + ':/content?@microsoft.graph.conflictBehavior=replace', token, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...h }, body: mine });
      let r = await put(etag ? { 'If-Match': etag } : {}).catch(() => put({}));
      if (r.status === 412 || r.status === 409) { if (++tries < 4) continue; throw new Error('sync conflict'); }
      if (!r.ok) throw new Error('write ' + r.status); pushed = true;
    }
    // 5) take over the merged result locally (unless the user changed something meanwhile: then run again)
    const changedLocal = serializeSet(m.leads, m.tombs) !== serializeSet(leads, tombs);
    if (ver !== localVer) { odDirty = true; return { pushed, applied: false }; }
    if (changedLocal) {
      leads = m.leads; tombs = m.tombs; stamps = {}; leads.forEach(l => { stamps[l.id] = leadHash(l); });
      store.set('macori.leads', leads); store.set('macori.stamps', stamps); store.set('macori.tombs', tombs); updateCount(); refreshAfterSync();
    }
    return { pushed, applied: changedLocal };
  }
}
function refreshAfterSync() {
  if ($('#dlg').open || mergeMode) return;
  const h = location.hash;
  if (h === '#leads') leadsView();
  else if (h.startsWith('#contact-')) { const id = h.slice(9); if (leads.some(l => l.id === id)) contactView(id); }
}
async function odSync(pullOnly) {
  if (!odEnabled() || !odAccount) return;
  if (odBusy) { if (!pullOnly) odDirty = true; return; }
  if (!navigator.onLine) { if (!pullOnly) { odDirty = true; odSet('wait', 'Waiting for connection – will sync later'); } return; }
  odBusy = true; if (!pullOnly) odDirty = false; if (!pullOnly || odState !== 'ok') odSet('sync', 'Syncing with OneDrive…');
  try {
    const token = await odToken();
    let base = await odBase(token), r;
    try { r = await odSyncLeads(token, base); }
    catch (e) { if (!/read 404|card 404|Graph 40[34]|write 40[34]/.test(e.message)) throw e; base = await odBase(token, true); r = await odSyncLeads(token, base); }   // the folder moved or the cached id is stale
    if (!pullOnly || r.pushed || r.applied) {
      const x = await gfetch(odUrl(base, odFileName()) + ':/content?@microsoft.graph.conflictBehavior=replace', token,
        { method: 'PUT', headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, body: xlsxBlob() });
      if (!x.ok) throw new Error('Excel ' + x.status);
    }
    odSet('ok', 'Synced ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' · ' + leads.length + ' leads');
  } catch (e) { console.warn(e); if (!pullOnly) odDirty = true; if (odState !== 'auth') odSet('err', e.message === 'folder-missing' ? 'Shared folder not found in your OneDrive' : 'Not synced – will retry'); }
  odBusy = false;
}
const odPull = () => { if (odState !== 'auth' && !document.hidden) odSync(true); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) odPull(); });
setInterval(odPull, 40000);
window.addEventListener('online', () => { if (odDirty) odSync(); });
setInterval(() => { if (odDirty && odState !== 'auth' && !odBusy) odSync(); }, 20000);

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
      <div class="field"><label class="lbl">Device name (optional, e.g. iPad stand, iPhone Marta)</label><input id="sDevice" type="text" value="${esc(settings.device || '')}" placeholder="device-${deviceId()}"></div>
      <div class="field"><label class="lbl">Your name</label><input id="sName" type="text" value="${esc(settings.name)}"></div>
      <div class="field"><label class="lbl">Your role</label><input id="sRole" type="text" value="${esc(settings.role)}"></div>
      <div class="field"><label class="lbl">Your phone</label><input id="sPhone" type="tel" value="${esc(settings.phone)}"></div>
      <div class="field"><label class="lbl">BCC address (copy every follow-up to…)</label><input id="sBcc" type="email" value="${esc(settings.bcc)}" autocapitalize="none"></div>
      <label class="chip" style="display:block"><input type="checkbox" id="sLogos" ${settings.logos === false ? '' : 'checked'}><span>Show company logos <small class="muted" style="font-weight:400">(looks up the icon of the e-mail domain online)</small></span></label>
    </div>
    <h3 style="margin-top:18px">OneDrive</h3>
    <p class="muted small" id="odInfo">${odEnabled() ? esc(odText || 'Not signed in') + `. Leads are synced between all devices signed in to this OneDrive (folder “${esc(OD.folder || 'European Rotors 2026')}”); the Excel ${esc(odFileName())} always holds all leads.` : 'Automatic OneDrive saving is not configured in this version.'}</p>
    ${odEnabled() ? `<div class="row">${odAccount ? `<button class="btn small" value="odnow">Sync now</button><button class="btn small" value="odout">Sign out</button>` : `<button class="btn small dark" value="odin">Sign in to OneDrive</button>`}</div>` : ''}
    <div class="row" style="justify-content:flex-end;margin-top:18px"><button class="btn" value="no">Close</button><button class="btn primary" value="yes">Save</button></div>`;
  d.onclick = e => {
    const v = e.target.tagName === 'BUTTON' ? e.target.value : ''; if (!v) return;
    if (v === 'odin') return odSignIn();
    if (v === 'odout') return odSignOut();
    if (v === 'odnow') { odDirty = true; odSync(); toast('Syncing…'); return; }
    if (v === 'yes') { settings = { device: $('#sDevice').value.trim(), name: $('#sName').value.trim(), role: $('#sRole').value.trim(), phone: $('#sPhone').value.trim(), bcc: $('#sBcc').value.trim(), logos: $('#sLogos').checked }; store.set('macori.settings', settings); toast('Settings saved'); odQueue(); }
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
    if (!reg) return;
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    window.addEventListener('online', () => reg.update().catch(() => {}));
  }).catch(() => {});
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
