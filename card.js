/* card.js – business-card OCR lines -> form fields (name, company, title, email, phone).
   Works in the browser (window.CardParser) and in Node (module.exports) so it can be tested offline.
   Input: array of OCR passes, each an array of lines { t, x0, y0, x1, y1, c } in the SAME image coordinates.
   The parser merges the passes, classifies every line (email / phone / web / address / name / title / company)
   using text patterns in several languages plus layout (size, position, alignment), and votes between passes. */
(function (root) {
  'use strict';

  /* ---------- small helpers ---------- */
  const strip = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const low = s => strip(s).toLowerCase();
  const sq = s => low(s).replace(/[^a-z0-9]/g, '');
  function lev(a, b) {
    if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
    return p[b.length];
  }
  function lcs(a, b) { let best = 0, prev = new Array(b.length + 1).fill(0); for (let i = 1; i <= a.length; i++) { const cur = new Array(b.length + 1).fill(0); for (let j = 1; j <= b.length; j++) if (a[i - 1] === b[j - 1]) { cur[j] = prev[j - 1] + 1; if (cur[j] > best) best = cur[j]; } prev = cur; } return best; }
  const alnum = s => (s.match(/[\p{L}\p{N}]/gu) || []).length;
  const digitsOf = s => (s || '').replace(/\D/g, '');

  /* ---------- vocabulary (several languages; matched on lower-case, accent-free text) ---------- */
  const TITLE_STRONG = ['manager', 'director', 'directeur', 'directrice', 'direktor', 'direttore', 'direttrice', 'directora', 'dyrektor', 'directeur', 'engineer', 'ingeniero', 'ingeniera', 'ingenieur', 'ingegnere', 'inzenir', 'inzenjer', 'inzynier', 'ingenjor', 'insinoori',
    'pilot', 'piloto', 'pilote', 'pilota', 'piloot', 'lentaja', 'leiter', 'leiterin', 'responsable', 'responsabile', 'responsible', 'accountable', 'gerente', 'gerent', 'gerant', 'geschaftsfuhrer', 'geschaftsleit', 'prokurist', 'inhaber', 'titolare', 'propietari', 'propietario', 'owner', 'founder', 'fundador', 'fondatore', 'partner', 'socio',
    'president', 'presidente', 'prezes', 'chairman', 'officer', 'supervisor', 'supervisore', 'coordinator', 'coordinador', 'coordinatore', 'coordinateur', 'koordynator', 'specialist', 'especialista', 'specialiste', 'spezialist', 'specjalista', 'consultant', 'consultor', 'consulente', 'berater',
    'technician', 'tecnico', 'tecnic', 'techniker', 'technicien', 'executive', 'administrador', 'administrator', 'administrateur', 'amministratore', 'verwalter', 'secretary', 'secretario', 'assistant', 'asistente', 'assistente', 'assistant', 'representative', 'representante', 'rappresentante', 'vertreter',
    'commander', 'comandante', 'commandant', 'kommandant', 'captain', 'capitan', 'capitaine', 'kapitan', 'hauptmann', 'lieutenant', 'teniente', 'colonel', 'coronel', 'coronnello', 'inspector', 'ispettore', 'inspecteur', 'instructor', 'instructeur', 'istruttore', 'fluglehrer',
    'analyst', 'analista', 'controller', 'buyer', 'comprador', 'compras', 'einkauf', 'einkaufer', 'achats', 'acquisti', 'zakup', 'nabava', 'inkop', 'inkoop', 'indkob', 'ostopaall', 'ventas', 'vendas', 'vendes', 'vertrieb', 'verkauf', 'vendite', 'ventes', 'sprzedaz', 'prodaja', 'forsaljning', 'verkoop', 'myynti', 'salg',
    'sales', 'purchasing', 'procurement', 'operations', 'operaciones', 'operacoes', 'operacions', 'operazioni', 'exploitation', 'betrieb', 'wartung', 'mantenimiento', 'manutencao', 'manutenzione', 'manteniment', 'maintenance', 'seguridad', 'seguretat', 'sicherheit', 'sicurezza', 'securite', 'safety',
    'adjoint', 'adjunto', 'deputy', 'vice', 'vise', 'superintendent', 'battalion', 'dispatcher', 'mechanic', 'mecanico', 'meccanico', 'mechaniker', 'firefighter', 'bombero', 'pompier', 'sapeur', 'kierownik', 'vodja', 'voditelj', 'voditeljica', 'johtaja', 'paallikko', 'hoofd', 'bestuurder', 'leder', 'forvalter',
    'abteilungsleiter', 'projektleiter', 'bereichsleiter', 'betriebsleiter', 'referent', 'beauftragt', 'sachbearbeiter', 'mitarbeiter', 'encargad', 'dirigente', 'funzionario', 'addett', 'commercial', 'comercial', 'commerciale', 'kommerziell', 'senior', 'junior', 'principal', 'general', 'managing', 'regional', 'area manager', 'technical', 'tecnica', 'technique', 'technisch', 'tehnicki', 'logistic', 'logistik', 'logistica', 'logistique', 'training', 'formacion', 'formation', 'schulung', 'quality', 'calidad', 'qualite', 'qualitat', 'qualita', 'qualidade', 'marketing', 'business', 'development', 'fleet', 'flota', 'flotte', 'flotta', 'account'];
  const TITLE_WHOLE = ['ceo', 'cto', 'coo', 'cfo', 'cmo', 'cio', 'vp', 'vd', 'md', 'gm', 'cap', 'head', 'lead', 'chef', 'chefe', 'chief', 'jefe', 'jefa', 'sef', 'sjef', 'capo', 'hr', 'dg', 'pdg'];
  const TITLE_WEAK = ['service', 'support', 'product', 'project', 'program', 'export', 'area', 'crew'];
  const wordsRe = (list, whole) => new RegExp('(?:^|[^a-z])(?:' + list.join('|') + ')' + (whole ? '(?![a-z])' : ''), 'i');
  const TITLE_RE = new RegExp(wordsRe(TITLE_STRONG, false).source + '|' + wordsRe(TITLE_WHOLE, true).source, 'i');
  const TITLE_WEAK_RE = wordsRe(TITLE_WEAK, false);

  const LEGAL_RE = /(?:^|[^a-z])(?:ltd|limited|llc|inc|corp|corporation|gmbh|ag|kg|ug|ohg|slu?|sau?|srl|spa|sas|sarl|eurl|bv|nv|oy|oyj|ab|aps|asa|kft|zrt|doo|lda|ltda|plc|pty|sro|ou|sia|uab|co|company|group|holding|cia|cie|sp z oo|sp zoo|s a|s l|s r l|e\.?k)(?![a-z])/i;
  const INDUSTRY_RE = /(?:^|[^a-z])(?:aviation|aviacion|aviazione|aero\w*|air|aerial|aerea|aereo|helicopter\w*|helicopt\w*|heli\w*|elicotter\w*|hubschrauber|rescue|fire|firefighting|forestal|forest\w*|service\w*|servicio\w*|servei\w*|servizi\w*|system\w*|industr\w*|airline\w*|airways|police|policia|polizei|national|nacional|ministry|ministerio|ministere|department|brigade|brigada|emergenc\w*|urgenc\w*|protection|protecci\w*|protezione|civil\w*|securit\w*|sicurezza|sicherheit|secours|rescat\w*|rettung\w*|luftrettung|zachran\w*|sluzba|palokunta|raddning\w*|equipment|technolog\w*|tecnolog\w*|solution\w*|international|internacional|bomber\w*|pompier\w*|vigili|feuerwehr|brandweer|brandkar\w*|transport\w*|flug\w*|luft\w*|wings|sky|avia\w*|handling|engineering|ingenieria|logistics|rotor\w*|helice|flight|fly|jet|copter\w*)(?![a-z])/i;
  const INDUSTRY_G = new RegExp(INDUSTRY_RE.source, 'gi');
  const SLOGAN_RE = /(?:^|[^a-z])(?:since|desde|depuis|seit|dal|built for|your partner|passion|excellence|quality first|innovation|solutions for|made in|est\.)(?![a-z])|[·•|]/i;
  const ADDR_RE = /(?:^|[^a-z])(?:street|st|road|rd|avenue|ave|av|avda|avenida|avinguda|calle|carrer|c\/|carretera|ctra|camino|cami|paseo|passeig|plaza|placa|poligono|poligon|pol|ind|nave|parque|edificio|edif|planta|piso|oficina|rue|boulevard|bd|chemin|impasse|place|bp|cedex|aeroport|aeroporto|aeropuerto|aerodrom\w*|aeropuerto|flughafen|flugplatz|flugfeld|flugh|strasse|str|weg|platz|allee|gasse|via|viale|piazza|corso|localita|ulica|ul|plac|straat|laan|gatan|vagen|gade|vej|katu|cesta|letali\w*|zracna luka|airport|airfield|aerodrome|hangar|unit|floor|suite|po box|zip|km|plot|building|bldg|campus|park|industrial|estate|zone|zi|za|lufthavn|lotnisko|letiste|repulo|lennujaam|lidosta|oro uostas)(?![a-z])/i;
  const BASE_LOC_RE = /(?:^|[^a-z])(?:base|basis|baza|stazione|estacion|station|estaci[oó]n) (?:de |d'|du |della |dell'|des |of |am |auf )/i;
  const POSTAL_RE = /(?:\b\d{4,5}(?:-\d{3,4})?\b|\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b|\b[A-Z]{2}\s\d{5}\b)/;
  const HONOR_RE = /^(?:dr|prof|ing|dipl|mr|mrs|ms|miss|sr|sra|srta|don|dna|herr|frau|mme|mlle|m|dott|dott\.ssa|eng|arq|lic|mag|mgr|inz|ir|drs)(?:\.|(?=\s|-))[\s-]*(?:ing\.?\s*)?/i;
  const NAME_SUFFIX_RE = /\s+(?:jr|sr|ii|iii|phd|md|msc|mba)\.?$/i;
  const PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'van', 'von', 'der', 'den', 'ten', 'ter', 'di', 'da', 'das', 'dos', 'do', 'du', 'le', 'al', 'bin', 'ibn', 'y', 'i', 'e', 'af', 'av', 'mac', 'mc', 'st', 'zu', 'zur', 'of']);
  const LABELS_MOBILE = /\b(?:m|mob|mobil|mobile|mobiel|movil|cell|cel|cell\.|handy|gsm|tlm|tlf\.?m|port|portable|kom|komorka|matkapuhelin|hp|natel)\b\.?/i;
  const LABELS_FAX = /\b(?:f|fax|telefax)\b\.?\s*[:.]?/i;

  /* ---------- merge the passes into one list of lines ---------- */
  function joinFragments(ls) {
    const L = (ls || []).filter(l => l && l.t && (l.y1 - l.y0) >= 6 && (l.x1 - l.x0) >= 4).map(l => ({ ...l, t: l.t.replace(/\s+/g, ' ').trim() })).filter(l => l.t);
    L.sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1));
    const rows = [];
    for (const l of L) {
      const cy = (l.y0 + l.y1) / 2, h = l.y1 - l.y0;
      const row = rows.find(r => Math.abs(cy - r.cy) < 0.45 * Math.min(h, r.h));
      if (row) { row.items.push(l); row.cy = (row.cy * (row.items.length - 1) + cy) / row.items.length; row.h = Math.max(row.h, h) * 0.5 + row.h * 0.5; } else rows.push({ cy, h, items: [l] });
    }
    const out = [];
    for (const r of rows) {
      r.items.sort((a, b) => a.x0 - b.x0);
      let cur = null;
      for (const l of r.items) {
        const h = l.y1 - l.y0;
        if (cur) {
          const gap = l.x0 - cur.x1, ch = cur.y1 - cur.y0, ratio = h / ch;
          if (gap < 1.0 * Math.max(h, ch) && ratio > 0.5 && ratio < 2 && gap > -0.5 * ch) {
            cur = { t: cur.t + (gap > 0.32 * Math.max(h, ch) ? ' ' : '') + l.t, x0: cur.x0, x1: Math.max(cur.x1, l.x1), y0: Math.min(cur.y0, l.y0), y1: Math.max(cur.y1, l.y1), c: (cur.c + l.c) / 2 };
            continue;
          }
          out.push(cur);
        }
        cur = { ...l };
      }
      if (cur) out.push(cur);
    }
    return out;
  }
  function mergeLines(passes0, primaryN) {
    const all = [];
    const passes = passes0.map(joinFragments);
    passes.forEach((ls, pi) => (ls || []).forEach(l => {
      const t = (l.t || '').replace(/\s+/g, ' ').trim();
      if (alnum(t) < 1) return;
      const h = l.y1 - l.y0, w = l.x1 - l.x0; if (h < 6 || w < 6) return;
      all.push({ t, x0: l.x0, y0: l.y0, x1: l.x1, y1: l.y1, c: l.c == null ? 60 : l.c, pi, h, w });
    }));
    const overlap = (a, b) => {
      const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (ox <= 0 || oy <= 0) return false;
      return oy / Math.min(a.h, b.h) > 0.55 && ox / Math.min(a.w, b.w) > 0.5 && Math.max(a.h, b.h) / Math.min(a.h, b.h) < 2.2;
    };
    const clusterOf = list => {
      const parent = list.map((_, i) => i); const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (overlap(list[i], list[j])) parent[find(i)] = find(j);
      const groups = {}; list.forEach((l, i) => (groups[find(i)] = groups[find(i)] || []).push(l)); return Object.values(groups);
    };
    const primary = all.filter(l => l.pi < primaryN), secondary = all.filter(l => l.pi >= primaryN);
    const score = l => alnum(l.t) * (0.35 + Math.max(0, l.c) / 150) + (l.pi === 0 ? 0.5 : 0);
    const out = [];
    const emit = (g, sec) => {
      g.sort((a, b) => score(b) - score(a));
      const rep = { ...g[0], sec: !!sec }; rep.alts = g.map(x => x.t); out.push(rep);
    };
    clusterOf(primary).forEach(g => emit(g, false));
    // secondary (contrast-boosted) lines: only those that match nothing read before, and look like real text lines
    const hs = primary.map(l => l.h).sort((a, b) => a - b), hm = hs.length ? hs[hs.length >> 1] : 30;
    const fresh = secondary.filter(l => !primary.some(p => overlap(l, p)) && l.c >= 62 && alnum(l.t) >= 4 && alnum(l.t) / l.t.length >= 0.6 && l.h > hm * 0.45 && l.h < hm * 2.6);
    clusterOf(fresh).forEach(g => emit(g, true));
    return out;
  }

  /* ---------- contact data ---------- */
  const EMAIL_RE = /[A-Za-z0-9][A-Za-z0-9._%+\-]*\s?@\s?[A-Za-z0-9][A-Za-z0-9.\-]*\.[A-Za-z]{2,}/g;
  function emailCandidates(text) {
    const c = [], spaced = new Set();
    for (const m of text.matchAll(EMAIL_RE)) c.push(m[0].replace(/\s/g, '').toLowerCase());
    // OCR often reads "." as a space: "anna kowalski@nordicfire se"
    const tight = text.replace(/([._\-])\s+(?=[A-Za-z0-9])/g, '$1').replace(/(?<=[A-Za-z0-9])\s+(?=[._\-][A-Za-z0-9])/g, '');
    for (const m2 of tight.matchAll(EMAIL_RE)) c.push(m2[0].replace(/\s/g, '').toLowerCase());
    const m = tight.match(/([A-Za-z0-9._%+\-]+(?: [A-Za-z0-9._%+\-]+){0,2})\s?@\s?([A-Za-z0-9.\-]+(?: [A-Za-z0-9.\-]+){0,3})/);
    if (m) { const loc = m[1].trim().replace(/ /g, '.').toLowerCase(), dom = m[2].trim().replace(/ /g, '.').replace(/^\.+|\.+$/g, '').toLowerCase(); if (/\.[a-z]{2,}$/.test(dom)) { c.push(`${loc}@${dom}`); if (/ /.test(m[1].trim())) spaced.add(`${loc}@${dom}`.replace(/,/g, '.').replace(/\.{2,}/g, '.').replace(/^[._\-]+|[._\-]+$/g, '')); } }
    const res = [...new Set(c.map(e => e.replace(/,/g, '.').replace(/\.{2,}/g, '.').replace(/^[._\-]+|[._\-]+$/g, '')))];
    res.spaced = spaced; return res;
  }
  const WEB_RE = /(?:https?:\/\/|www\.?\s?)\s?([A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,})|^([A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)+\.[A-Za-z]{2,})$/i;
  function webOf(t0) {
    const t = t0.replace(/[A-Za-z0-9._%+\-]*\s?@\s?[A-Za-z0-9.\-]*/g, ' ');       // an e-mail address is not a website
    const s = t.replace(/\s*\.\s*/g, '.').replace(/,/g, '.').replace(/^www\s/i, 'www.').trim();
    let m = s.match(/(?:https?:\/\/)?(?:www\.)?([A-Za-z0-9\-]{2,}(?:\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,6})\b/i);
    if (m && /(?:www|https?|\.(?:com|net|org|eu|es|de|fr|it|se|no|fi|dk|pt|ie|uk|ch|at|nl|be|pl|cz|sk|si|hr|hu|ro|bg|gr|cy|tr|us|ca|cat|tech|info|biz|aero|gov|eus|gal|co|io|ru|ua)\b)/i.test(s)) return m[1].toLowerCase();
    return '';
  }
  const PHONE_RE = /(?:\+|00)?\s*\(?\d[\d\s().\-\/]{6,}\d/g;
  function fixDigits(tok) { // OCR slips inside mostly-numeric tokens
    const d = (tok.match(/\d/g) || []).length; if (d < 6) return tok;
    return tok.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2');
  }
  function phonesIn(text0) {
    const segs = text0.split(/\s{3,}/);
    if (segs.length > 1) return segs.flatMap(x => phonesIn(x));
    const out = [];
    const text = text0;
    const t = text.replace(/(?<=\d)[Oo](?=[\d\s])|(?<=[\s+(])[Oo](?=\d)/g, '0');
    for (const m of t.matchAll(PHONE_RE)) {
      let raw = m[0].trim(); const dg = digitsOf(raw);
      if (dg.length < 8 || dg.length > 15) continue;
      if (/^\d{4}[-.\/]\d{2}[-.\/]\d{2}$/.test(raw)) continue;      // dates
      const before = t.slice(Math.max(0, m.index - 14), m.index);
      const lab = before.replace(/[^A-Za-zÀ-ÿ.\s]/g, ' ').trim().split(/\s+/).slice(-2).join(' ');
      let kind = 'o';
      if (LABELS_FAX.test(lab.slice(-6)) && /(?:^|\s)(?:f|fax|telefax)\.?$/i.test(lab)) kind = 'f';
      else if (LABELS_MOBILE.test(lab) && /(?:^|\s)(?:m|mob|mobil|mobile|mobiel|movil|cell|cel|handy|gsm|tlm|port|portable|kom|natel|hp)\.?$/i.test(lab)) kind = 'm';
      raw = raw.replace(/\s{2,}/g, ' ').replace(/[\s\-.]+$/, '');
      out.push({ raw, dg, kind, idx: m.index });
    }
    return out;
  }

  /* ---------- line features ---------- */
  function cleanText(t) { return t.replace(/[|_~•·¦]/g, ' ').replace(/(\p{L})[\]\[!](?=\s|$)/gu, '$1I').replace(/\s+/g, ' ').trim(); }
  function stripName(t) {
    let s = cleanText(t).replace(/^[^\p{L}]+|[^\p{L}.'’]+$/gu, '');
    s = s.replace(HONOR_RE, '').replace(NAME_SUFFIX_RE, m => m); // keep Jr. (part of the printed name)
    return s.trim();
  }
  function titleCase(s) { return s.toLowerCase().replace(/(^|[\s'’\-.])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()); }
  function nameShape(t) {
    let s = stripName(t); if (!s) return null;
    let w = s.split(/\s+/);
    // OCR garbage in front of the name ("pr. Thomas Weber", "Or. Anna Kowalski")
    if (w.length >= 3 && ((w[0].length <= 4 && /\.$/.test(w[0])) || (w[0].length <= 2 && !/^\p{Lu}/u.test(w[0])))) w = w.slice(1);
    if (w.length < 2 || w.length > 6) return null;
    let caps = 0, soft = 0;
    for (const x of w) {
      const core = x.replace(/[.,]$/, '');
      if (!/^[\p{L}][\p{L}'’.\-]*$/u.test(core)) return null;
      if (PARTICLES.has(low(core))) continue;
      if (/^\p{Lu}/u.test(core) || /^\p{Lu}\.?$/u.test(core)) { caps++; continue; }
      if (core.length >= 4) { soft++; continue; }      // first letter misread as lower case
      return null;
    }
    if (caps + soft * 0.5 < 1.5 || caps < 1) return null;
    return { text: w.join(' '), words: w };
  }
  function isUpper(s) { const L = (s.match(/\p{L}/gu) || []); return L.length > 2 && L.filter(x => /\p{Lu}/u.test(x)).length / L.length > 0.8; }

  /* ---------- main entry ---------- */
  function parse(passes, opt) {
    opt = opt || {};
    const out = { name: '', company: '', title: '', email: '', phone: '', _debug: {} };
    const lines = mergeLines(passes, opt.primary || passes.length);
    if (!lines.length) return out;
    const allTexts = []; passes.forEach(ls => (ls || []).forEach(l => allTexts.push({ t: l.t || '', c: l.c == null ? 60 : l.c })));
    const bx0 = Math.min(...lines.map(l => l.x0)), bx1 = Math.max(...lines.map(l => l.x1));
    const by0 = Math.min(...lines.map(l => l.y0)), by1 = Math.max(...lines.map(l => l.y1));
    const W = Math.max(1, opt.width || (bx1 - bx0)), H = Math.max(1, opt.height || (by1 - by0));
    const good = lines.filter(l => !l.sec && l.c > 55 && alnum(l.t) >= 3).map(l => l.h).sort((a, b) => a - b);
    const hMed = good.length ? good[Math.floor(good.length / 2)] : 30;

    /* 1) websites + e-mails + phones harvested from every reading of every pass */
    const webs = {};
    allTexts.forEach(x => { const w = webOf(cleanText(x.t)); if (w) webs[w] = (webs[w] || 0) + 1 + (x.c > 70 ? 1 : 0); });
    const webList = Object.entries(webs).sort((a, b) => b[1] - a[1]).map(e => e[0]);
    const domainLabel = d => (d || '').split('.').filter(p => !['www', 'com', 'co', 'org', 'net', 'es', 'de', 'fr', 'it', 'uk', 'se', 'pt', 'cat', 'eu'].includes(p))[0] || (d || '').split('.')[0] || '';

    const emails = {}, joined = {};
    allTexts.forEach(x => { const cs = emailCandidates(x.t); cs.forEach(e => { if (!/^[a-z0-9._%+\-]{2,}@[a-z0-9\-]+(\.[a-z0-9\-]+)*\.[a-z]{2,}$/.test(e)) return; emails[e] = (emails[e] || 0) + 1 + (x.c > 70 ? 1 : 0); if (cs.spaced.has(e)) joined[e] = 1; }); });
    const LABEL_WORDS = /^(?:e|em|mail|email|e-mail|emails|tel|tfno|tlf|mob|mobil|movil|fax|web|www|phone|direct|dir|t|m|f|w|p|c|cell|mobile)$/;
    for (const j of Object.keys(joined)) {   // "anders lindqvist@x.se" read with a gap: keep the longer reading when the extra part is a real word
      const [jl, jd] = j.split('@'), k = jl.indexOf('.'); if (k < 0) continue;
      const pre = jl.slice(0, k), tail = jl.slice(k + 1), plain = `${tail}@${jd}`;
      if (pre.length >= 3 && /^[a-z]+$/.test(pre) && !LABEL_WORDS.test(pre) && emails[plain]) { emails[j] = (emails[j] || 0) + emails[plain] + 1; delete emails[plain]; }
      else if (LABEL_WORDS.test(pre) && emails[plain]) { emails[plain] += emails[j] || 0; delete emails[j]; }
    }

    const partials = [];
    allTexts.forEach(x => { for (const m of x.t.matchAll(/([A-Za-z0-9][A-Za-z0-9._%+\-]{1,})\s?@\s?([A-Za-z0-9][A-Za-z0-9\-]{2,}(?:\.[A-Za-z0-9\-]+)*)/g)) partials.push({ loc: m[1].toLowerCase().replace(/^[._\-]+/, ''), frag: m[2].toLowerCase().replace(/[.\-]+$/, ''), c: x.c }); });
    const phoneMap = {};
    allTexts.forEach(x => phonesIn(x.t).forEach(p => {
      const e = phoneMap[p.dg] || (phoneMap[p.dg] = { dg: p.dg, variants: {}, kinds: {}, n: 0 });
      e.variants[p.raw] = (e.variants[p.raw] || 0) + 1; e.kinds[p.kind] = (e.kinds[p.kind] || 0) + 1; e.n++;
    }));
    { // "+49 172 9988" is a cut-off reading of "+49 172 9988776": merge into the longer number
      const ks = Object.keys(phoneMap).sort((a, b) => b.length - a.length);
      for (const short of ks) { const S = phoneMap[short]; if (!S) continue;
        for (const long of ks) { const Lg = phoneMap[long]; if (!Lg || long === short || long.length <= short.length) continue;
          if (long.startsWith(short) || (short.length >= 8 && long.endsWith(short.slice(-8)))) {
            Lg.n += S.n; for (const [k, v] of Object.entries(S.kinds)) Lg.kinds[k] = (Lg.kinds[k] || 0) + v; delete phoneMap[short]; break; } } }
    }

    /* 2) classify every merged line */
    lines.forEach(l => {
      const t = cleanText(l.t); l.ct = t; l.lt = low(t);
      l.isEmail = emailCandidates(t).length > 0 || /@/.test(t);
      l.web = webOf(t); l.isWeb = !l.isEmail && ((!!l.web && (/(?:www|https?)/i.test(t) || /^[\w\-]+(?:\.[\w\-]+)+$/.test(t.replace(/\s/g, '')))) || /^\W*(?:w{2,4}|https?:?\/*)[\s.]+[\w\-]{3,}(?:[.\s,][\w\-]+){0,3}$/i.test(t));
      l.phones = phonesIn(t); l.isPhone = l.phones.length > 0;
      const dg = digitsOf(t).length, al = alnum(t);
      l.isLabel = al <= 2;                                        // single "T", "M", "E", "W" labels
      l.digitHeavy = dg >= 4 && dg / Math.max(1, al) > 0.35;
      l.isAddr = !l.isEmail && !l.isWeb && !l.isPhone && (BASE_LOC_RE.test(l.lt) || ADDR_RE.test(l.lt.replace(/\./g, ' ')) && (dg > 0 || /(?:airport|aeroport|aerodrom|flugplatz|flughafen|lufthavn|hangar)/.test(l.lt)) || (POSTAL_RE.test(t) && /\p{L}{3,}/u.test(t)) || /(?:airport|aeroport\w*|aeropuerto|aerodrom\w*|flughafen|flugplatz|lufthavn|aeroporto|hangar)/.test(l.lt));
      l.contact = l.isEmail || l.isWeb || l.isPhone || l.isAddr || l.digitHeavy || l.isLabel;
      l.titleKw = TITLE_RE.test(l.lt.replace(/[.,&]/g, ' ')) ? 1 : (TITLE_WEAK_RE.test(l.lt) ? 0.3 : 0);
      l.legal = LEGAL_RE.test(l.lt.replace(/\./g, ' ').replace(/&/g, ' ')) ? 1 : 0;
      l.industry = INDUSTRY_RE.test(l.lt) ? 1 : 0;
      l.slogan = SLOGAN_RE.test(l.lt) || t.split(' ').length > 7;
      l.up = isUpper(t);
      l.hn = l.h / hMed; l.ny = ((l.y0 + l.y1) / 2 - by0) / Math.max(1, by1 - by0);
      l.cx = (l.x0 + l.x1) / 2;
    });
    const textLines = lines.filter(l => !l.contact && alnum(l.ct) >= 3 && l.c > 30 && l.h > hMed * 0.45);

    /* 3) e-mail: vote, then repair with website domain and the name */
    const domainLabels = webList.map(domainLabel);
    const emailList = Object.entries(emails).map(([e, n]) => {
      const [loc, dom] = e.split('@'); let s = n;
      if (webList.some(w => w === dom || w.endsWith('.' + dom) || dom.endsWith('.' + w))) s += 4;
      else if (webList.some(w => lev(w, dom) <= 2)) s += 1.5;
      if (/\d{4,}/.test(loc)) s -= 1;
      s += Math.min(2, loc.length / 12);
      return { e, s, loc, dom };
    }).sort((a, b) => b.s - a.s);
    const webFor = dom => {                                    // the printed website is usually the e-mail domain
      const d = sq(dom); if (d.length < 3) return '';
      let best = '', bs = 0;
      for (const w of webList) {
        const wl = sq(domainLabel(w)), dl = sq(domainLabel(dom) || dom); if (!wl) continue;
        let sc = 0;
        if (w === dom) sc = 10; else if (wl === dl) sc = 6; else if (dl.length >= 4 && wl.startsWith(dl)) sc = 5; else if (lev(wl, dl) <= Math.max(2, Math.round(wl.length * 0.18))) sc = 4; else if (d.length >= 3 && wl.startsWith(d)) sc = 3;
        if (sc > bs) { bs = sc; best = w; }
      }
      return best;
    };
    let email = emailList.length ? emailList[0] : null;
    if (!email || !webList.some(w => w === email.dom || email.dom.endsWith('.' + w) || w.endsWith(email.dom))) {
      // no clean address, or its domain disagrees with the website: try the partial readings
      const cand = partials.map(p => ({ p, w: webFor(p.frag) })).filter(x => x.w).sort((a, b) => b.p.c - a.p.c)[0];
      if (cand && (!email || webFor(email.dom) !== email.dom)) { const e = `${cand.p.loc}@${cand.w}`; email = { e, s: 2, loc: cand.p.loc, dom: cand.w }; }
    }

    /* 4) name */
    const emailLocTokens = (email ? [email.loc] : emailList.slice(0, 3).map(x => x.loc)).join('.').split(/[._\-+0-9]+/).filter(x => x.length >= 2);
    const simToEmail = txt => {
      const s = sq(txt); if (!s || !emailLocTokens.length) return 0; let best = 0;
      for (const tk of emailLocTokens) { const L = lcs(s, tk); if (L >= Math.min(tk.length, 3) && tk.length >= 3) best = Math.max(best, L / Math.min(tk.length, 8)); }
      return best;
    };
    const nameCands = [];
    textLines.forEach(l => {
      const shape = nameShape(l.ct); if (!shape) return;
      let s = 0; const reasons = [];
      if (l.hn >= 1.25) { s += 1.2; reasons.push('big'); }
      const emailSim = simToEmail(shape.text); if (emailSim > 0.55) { s += 2.6 * Math.min(1, emailSim); reasons.push('email'); }
      if (l.titleKw >= 1) { s -= 3.2; reasons.push('-title'); } else if (l.titleKw > 0) s -= 0.6;
      if (l.legal) { s -= 3; reasons.push('-legal'); }
      if (l.industry) { const nInd = (l.lt.match(INDUSTRY_G) || []).length; s -= Math.min(4.5, 1.6 * nInd); reasons.push('-ind'); }
      if (l.slogan) s -= 2;
      if (shape.words.length >= 2 && shape.words.length <= 4) s += 0.5;
      s += (l.c - 60) / 80;
      const dl = domainLabels.length ? sq(shape.text).length >= 5 && domainLabels.some(d => d.length >= 5 && lcs(sq(shape.text), d) >= Math.min(sq(shape.text).length, d.length) * 0.85) : false;
      if (dl) { s -= 2; reasons.push('-domain'); }
      nameCands.push({ l, shape, s, reasons });
    });
    // the biggest text line wins ties
    const maxH = Math.max(1, ...nameCands.map(c => c.l.h)); nameCands.forEach(c => { c.s += 0.8 * (c.l.h / maxH); });
    nameCands.sort((a, b) => b.s - a.s);
    const nameC = nameCands.length && nameCands[0].s > 1.4 ? nameCands[0] : null;
    if (nameC) { nameC.l.role = 'name'; out.name = /^[\p{Lu}\s'’.\-]+$/u.test(nameC.shape.text) && nameC.shape.text.length > 3 ? titleCase(nameC.shape.text).replace(/\b(De|Del|La|Las|Los|Van|Von|Der|Den|Di|Da|Dos|Do|Du|Le|Y|I|E)\b/g, m => m.toLowerCase()) : nameC.shape.text; out.name = out.name.replace(/\s+/g, ' ').trim(); }

    if (!out.name && emailList.length) {   // no readable name: propose one from "first.last@" (only when it clearly has that shape)
      const GENERIC = /^(?:info|sales|contact|contacto|contacte|admin|office|oficina|support|soporte|hello|hola|mail|ventas|comercial|direccion|direccio|compras|compres|rrhh|hr|marketing|service|servicio|booking|reservas|accounts|billing|invoice|factura|jobs|careers|press|prensa|webmaster|noreply|operations|operaciones|ops|logistica|logistics|purchasing|procurement|tender|licitaciones|ventes|achats|vertrieb|einkauf|buero|kontakt|post|segreteria|ufficio|biuro|sekretariat)$/;
      const loc = emailList[0].loc.replace(/\d+/g, ''), parts = loc.split(/[._\-]+/).filter(Boolean);
      if (parts.length === 2 && parts.every(p => /^[a-z]+$/.test(p)) && parts[1].length >= 3 && !parts.some(p => GENERIC.test(p))) {
        out.name = parts.map(p => p.length === 1 ? p.toUpperCase() + '.' : p.charAt(0).toUpperCase() + p.slice(1)).join(' '); out._debug.nameFromEmail = true;
      }
    }

    /* 5) title: keyword + adjacency to the name (two-line titles are joined) */
    const near = (a, b) => { // b directly below (or above) a, aligned left or centred
      const gap = b.y0 - a.y1, gapUp = a.y0 - b.y1; const lh = Math.max(a.h, b.h);
      const aligned = Math.abs(a.x0 - b.x0) < 0.12 * W || Math.abs(a.cx - b.cx) < 0.10 * W || Math.abs(a.x1 - b.x1) < 0.08 * W;
      return aligned && ((gap > -lh * 0.3 && gap < lh * 1.7) ? 'below' : (gapUp > -lh * 0.3 && gapUp < lh * 1.1) ? 'above' : '');
    };
    const titleCands = [];
    textLines.forEach(l => {
      if (l.role) return; const t = l.ct; if (/\d{3,}/.test(t) || alnum(t) < 3) return;
      const words = t.split(' ').length; if (words > 9) return;
      let s = 0;
      if (l.titleKw >= 1) s += 3; else if (l.titleKw > 0) s += 0.8;
      if (nameC) { const pos = near(nameC.l, l); if (pos === 'below') s += 2.2; else if (pos === 'above') s += 1.2; if (l.h <= nameC.l.h * 1.08) s += 0.5; else s -= 1.5; }
      if (l.legal) s -= 2.5; if (l.industry && !l.titleKw) s -= 0.8; if (l.slogan) s -= 1.5;
      if (simToEmail(t) > 0.7 && nameShape(t)) s -= 1.5;
      if (domainLabels.some(d => d.length >= 5 && lcs(sq(t), d) >= d.length * 0.8)) s -= 2;
      titleCands.push({ l, s });
    });
    titleCands.sort((a, b) => b.s - a.s);
    const titleC = titleCands.length && titleCands[0].s >= 2.2 ? titleCands[0] : null;
    if (titleC) {
      titleC.l.role = 'title'; let t = titleC.l.ct;
      // continuation line (e.g. "Head of Maintenance &" / "Continuing Airworthiness")
      const next = textLines.filter(l => !l.role && l !== titleC.l && l.y0 >= titleC.l.y1 - titleC.l.h * 0.3 && l.y0 - titleC.l.y1 < titleC.l.h * 1.1 && (Math.abs(l.x0 - titleC.l.x0) < 0.08 * W || Math.abs(l.cx - titleC.l.cx) < 0.06 * W) && Math.abs(l.h - titleC.l.h) < titleC.l.h * 0.3)
        .sort((a, b) => a.y0 - b.y0)[0];
      if (next && !/\d/.test(next.ct) && !next.legal && !(nameShape(next.ct) && simToEmail(next.ct) > 0.6) && (/[&,\-–]$|\b(?:of|and|de|del|for|y|et|und|di|per)$/i.test(t) || /^[a-z]/.test(next.ct) || next.titleKw >= 1)) { t += ' ' + next.ct; next.role = 'title'; }
      out.title = t.replace(/^[^\p{L}]+|[^\p{L})]+$/gu, '').replace(/\s+/g, ' ');
    }

    /* 6) company */
    const compCands = [];
    textLines.forEach(l => {
      if (l.role) return; const t = l.ct; if (alnum(t) < 3) return;
      let s = 0;
      if (l.legal) s += 3; if (l.industry) s += 1.4;
      const sqt = sq(t);
      let dom = 0;
      for (const d of domainLabels) { if (d.length < 3) continue; const L = lcs(sqt, d); const r = L / Math.min(d.length, Math.max(sqt.length, 1)); if (L >= 3 && r > dom) dom = r; }
      // acronym of the words ("Servicio Aéreo Forestal" -> saf)
      const ini = t.split(/\s+/).filter(w => /^\p{L}{2,}/u.test(w) && !PARTICLES.has(low(w))).map(w => low(w)[0]).join('');
      for (const d of domainLabels) if (ini.length >= 3 && (d === ini || d.startsWith(ini))) dom = Math.max(dom, 0.9);
      if (dom >= 0.6) s += 2.4 * dom;
      if (l.hn >= 1.1) s += 0.8; if (l.hn >= 1.5) s += 0.4;
      if (l.ny < 0.28 || l.ny > 0.82) s += 0.7;
      if (l.slogan) s -= 2.5;
      if (l.titleKw >= 1) s -= 2.2; else if (l.titleKw > 0) s -= 0.3;
      if (nameShape(t) && simToEmail(t) > 0.6) s -= 3;
      if (t.split(' ').length > 6) s -= 1.2;
      if (/^[a-z]/.test(t) && t.split(' ').length > 3) s -= 1;
      s += (l.c - 60) / 100;
      compCands.push({ l, s });
    });
    compCands.sort((a, b) => b.s - a.s);
    const compC = compCands.length && compCands[0].s > 0.9 ? compCands[0] : null;
    if (compC) {
      compC.l.role = 'company'; out.company = compC.l.ct.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.)]+$/gu, '');
      // legal suffix on the next/previous line, e.g. "GmbH & Co. KG"
    } else {
      // last resort: the company name hidden in the website / e-mail domain (not a webmail provider)
      const WEBMAIL = /^(?:gmail|hotmail|outlook|yahoo|icloud|live|gmx|web|protonmail|msn|aol|telefonica|movistar|orange|libero|wanadoo|free|t-online|mail|yandex|me|googlemail)$/;
      const cand = (webList[0] ? domainLabel(webList[0]) : '') || (email && !WEBMAIL.test(domainLabel(email.dom)) ? domainLabel(email.dom) : '');
      if (cand && cand.length > 2) { out.company = cand.charAt(0).toUpperCase() + cand.slice(1); out._debug.companyFallback = true; }
    }
    if (out.company && out.company === out.company.toUpperCase() && out.company.length > 4 && !/\b[A-Z]{2,4}\b.*\b[A-Z]{2,4}\b/.test(out.company.replace(/\b(?:LTD|LLC|GMBH|KG|SAS|SRL|SPA|AB|AG|BV|NV|OY|SL|SA)\b/g, ''))) out.company = titleCase(out.company).replace(/\b(Ltd|Llc|Gmbh|Kg|Sas|Srl|Spa|Ab|Ag|Bv|Nv|Oy|Sl|Sa)\b/g, m => m.toUpperCase().replace('GMBH', 'GmbH'));

    /* 7) e-mail repair using the printed name (first.last, f.last, last, …) */
    if (email) {
      let [loc, dom] = [email.loc, email.dom];
      const w = webFor(dom);
      if (w && !webList.some(x => x === dom)) dom = w;
      if (out.name) {
        const parts = low(out.name.replace(/\b(?:jr|sr)\.?$/i, '')).replace(/[^a-z\s\-]/g, '').split(/[\s\-]+/).filter(p => p && !PARTICLES.has(p));
        const f = parts[0] || '', l = parts[parts.length - 1] || '', f2 = parts[1] || '';
        const pats = new Set([f + '.' + l, f[0] + '.' + l, f[0] + l, f + l, l + '.' + f, l + f[0], f, l, f + '_' + l, f + '-' + l, f[0] + '_' + l, f + '.' + f2 + '.' + l, f[0] + (f2 ? f2[0] : '') + '.' + l, f + '.' + l[0], l + '.' + f[0]]);
        const cur = loc.replace(/[^a-z0-9._\-]/g, '');
        if (!pats.has(cur)) {
          let best = null, bd = 99; for (const p of pats) { if (p.length < 3) continue; const d = lev(cur, p); if (d < bd) { bd = d; best = p; } }
          if (best && bd <= Math.max(2, Math.round(best.length * 0.28)) && bd < cur.length) loc = best;
        }
      }
      out.email = `${loc}@${dom}`;
    }

    /* 8) phone: majority digits; mobile first; fax excluded */
    const ph = Object.entries(phoneMap).map(([k, v]) => {
      const kind = (v.kinds.m ? 'm' : v.kinds.f && !v.kinds.o ? 'f' : 'o');
      const variants = Object.entries(v.variants).sort((a, b) => b[1] - a[1]);
      const best = variants.map(x => x[0]).sort((a, b) => (/\s/.test(b) ? 1 : 0) - (/\s/.test(a) ? 1 : 0) || 0)[0];
      const raw = variants[0][0].length >= 9 ? variants[0][0] : best;
      return { key: k, kind, raw: raw.replace(/^00/, '+'), n: v.n };
    }).filter(p => p.kind !== 'f');
    ph.sort((a, b) => (b.kind === 'm') - (a.kind === 'm') || b.n - a.n);
    if (ph.length) out.phone = ph[0].raw;

    /* confidence: everything found, the e-mail agrees with the printed website and with the name */
    const emailDom = out.email.split('@')[1] || '';
    const verified = !!out.email && (!webList.length || webList.some(w => w === emailDom || w.endsWith('.' + emailDom) || emailDom.endsWith('.' + w)));
    const nameOk = !!out.name && (out._debug.nameFromEmail || simToEmail(out.name) > 0.5);
    out._ok = !!(out.name && out.company && out.title && out.email && out.phone) && verified && nameOk && !out._debug.companyFallback;
    out._debug = Object.assign(out._debug, { lines: lines.map(l => ({ t: l.ct, role: l.role || (l.isEmail ? 'email' : l.isPhone ? 'phone' : l.isWeb ? 'web' : l.isAddr ? 'addr' : ''), h: Math.round(l.h), c: Math.round(l.c) })), webs: webList, emails: emailList.slice(0, 4).map(x => x.e + ':' + x.s.toFixed(1)), name: nameCands.slice(0, 3).map(c => c.shape.text + ':' + c.s.toFixed(1)), title: titleCands.slice(0, 3).map(c => c.l.ct + ':' + c.s.toFixed(1)), company: compCands.slice(0, 3).map(c => c.l.ct + ':' + c.s.toFixed(1)) });
    return out;
  }

  const API = { parse, mergeLines, emailCandidates, phonesIn, webOf, lev };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.CardParser = API;
})(typeof window !== 'undefined' ? window : globalThis);
