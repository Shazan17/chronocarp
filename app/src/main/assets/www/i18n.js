/* =========================================================
   Chronocarp — idiomas
   ---------------------------------------------------------
   La app está escrita en español. Esta capa traduce al idioma del
   dispositivo todo lo que aparece en pantalla:
     · textos exactos            "Sesión en curso"
     · patrones con valores      "¡Picada en {0}!"  ({0} se traduce a su vez)
     · frases con negritas       "Añade tus cañas en la pestaña <b>Cañas</b>…"
     · plurales de varias formas {0|one:…|few:…|many:…|other:…}
   Los textos que no pasan por la pantalla (imagen para compartir,
   notificaciones) usan I18N.t() directamente.
   Los diccionarios están en i18n-<idioma>.js (window.I18N_DICT[lang]).
   ========================================================= */
(function () {
  'use strict';

  const SUPPORTED = ['es', 'en', 'fr', 'de', 'it', 'pt', 'nl', 'pl', 'cs', 'hu', 'ro'];
  const LOCALES = { es: 'es-ES', en: 'en-GB', fr: 'fr-FR', de: 'de-DE', it: 'it-IT', pt: 'pt-PT', nl: 'nl-NL', pl: 'pl-PL', cs: 'cs-CZ', hu: 'hu-HU', ro: 'ro-RO' };

  function detect() {
    if (window.CC_LANG_FORCE && SUPPORTED.includes(window.CC_LANG_FORCE)) return window.CC_LANG_FORCE;  // web: mismo idioma que chronocarp.app
    try {
      const forced = localStorage.getItem('chronocarp.lang');          // solo para pruebas
      if (forced && SUPPORTED.includes(forced)) return forced;
    } catch (e) { /* nada */ }
    const list = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'es']);
    for (const l of list) {
      const base = String(l || '').toLowerCase().split(/[-_]/)[0];
      if (SUPPORTED.includes(base)) return base;
    }
    return window.CC_LANG_FALLBACK || 'es';         // la web del simulador usa inglés si el idioma no está
  }

  const lang = detect();
  const locale = LOCALES[lang];
  document.documentElement.lang = lang;
  const dict = (window.I18N_DICT && window.I18N_DICT[lang]) || {};
  const active = lang !== 'es' && Object.keys(dict).length > 0;

  const norm = s => s.replace(/\s+/g, ' ').trim();

  // Diccionario normalizado y patrones compilados
  const exact = new Map();
  const allKeys = new Map();
  const patterns = [];
  const richExact = new Map();
  const richPatterns = [];
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const [k, v] of Object.entries(dict)) {
    const key = norm(k);
    allKeys.set(key, v);
    const rich = /<[a-z]/i.test(key);
    if (/\{\d\}/.test(key)) {
      const order = [];
      const src = key.split(/(\{\d\})/).map(p => {
        const m = p.match(/^\{(\d)\}$/);
        if (m) { order.push(+m[1]); return '(.+?)'; }
        return esc(p);
      }).join('');
      const lit = key.replace(/\{\d\}/g, '').replace(/[^A-Za-zÀ-ÿ]/g, '');
      // Patrones casi sin texto fijo ("{0} y {1}") solo se usan desde el código, nunca sobre la pantalla
      (rich ? richPatterns : patterns).push({ re: new RegExp('^' + src + '$'), order, out: v, len: key.length, weak: lit.length < 3, sep: / · /.test(key) });
    } else {
      (rich ? richExact : exact).set(key, v);
    }
  }
  // Primero los patrones más largos (más específicos)
  patterns.sort((a, b) => b.len - a.len);
  richPatterns.sort((a, b) => b.len - a.len);

  let plural = null;
  try { plural = new Intl.PluralRules(locale); } catch (e) { /* nada */ }
  const toNumber = s => { const m = String(s).replace(/\s/g, '').match(/-?\d+(?:[.,]\d+)?/); return m ? parseFloat(m[0].replace(',', '.')) : NaN; };

  /** Sustituye {0}, {1}… y las formas de plural {0|one:…|other:…}. */
  function fill(out, args) {
    return out.replace(/\{(\d)(\|[^}]*)?\}/g, (_, i, forms) => {
      const v = args[+i];
      if (!forms) return v === undefined ? '' : v;
      const map = {};
      forms.slice(1).split('|').forEach(f => { const j = f.indexOf(':'); if (j > 0) map[f.slice(0, j)] = f.slice(j + 1); });
      const n = toNumber(v);
      const cat = plural && !isNaN(n) ? plural.select(n) : 'other';
      return map[cat] !== undefined ? map[cat] : (map.other !== undefined ? map.other : '');
    });
  }

  const hasLetters = s => /[A-Za-zÀ-ÿ¡¿]/.test(s);

  /** Traduce un texto (sin etiquetas). Devuelve el mismo texto si no lo conoce. */
  function tr(text, depth = 0) {
    if (!active || !text || depth > 4) return text;
    const lead = text.match(/^\s*/)[0], trail = text.match(/\s*$/)[0];
    const core = norm(text);
    if (!core || !hasLetters(core)) return text;
    const done = trCore(core, depth);
    return done === null ? text : lead + done + trail;
  }

  function trCore(core, depth) {
    if (exact.has(core)) return exact.get(core);
    const tryPatterns = (cond) => {
      for (const p of patterns) {
        if (p.weak || !cond(p)) continue;
        const m = core.match(p.re);
        if (m) {
          const args = [];
          p.order.forEach((idx, j) => { args[idx] = tr(m[j + 1], depth + 1); });
          return fill(p.out, args);
        }
      }
      return null;
    };
    const hasSep = core.includes(' · ');
    // Si el texto tiene " · ", primero los patrones que también lo llevan; después se trocea
    let r = tryPatterns(p => !hasSep || p.sep);
    if (r !== null) return r;
    // Textos compuestos: "A · B · C", combinaciones "A + B"
    let partial = null;
    for (const sep of [' · ', ' + ', ' / ']) {
      if (core.includes(sep)) {
        const parts = core.split(sep);
        let changed = false, all = true;
        const outParts = parts.map(p => {
          const t = p ? trCore(p, depth + 1) : null;
          if (t !== null) changed = true; else if (hasLetters(p)) all = false;
          return t === null ? p : t;
        });
        if (changed && all) return outParts.join(sep);
        if (changed && partial === null) partial = outParts.join(sep);
      }
    }
    if (hasSep) { r = tryPatterns(p => !p.sep); if (r !== null) return r; }
    // Varias frases seguidas en un mismo texto, o listas separadas por comas
    for (const re of [/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿¡])/, /,\s+/]) {
      const parts = core.split(re);
      if (parts.length < 2) continue;
      const out = parts.map(p => trCore(p, depth + 1));
      if (out.every((t, i) => t !== null || !hasLetters(parts[i]))) {
        const seps = core.match(new RegExp(re.source, 'g'));
        return out.map((t, i) => (t === null ? parts[i] : t) + (i < seps.length ? seps[i] : '')).join('');
      }
    }
    if (partial !== null) return partial;
    // Separador suelto al principio o al final ("· Boilie", "En curso ·")
    const edge = core.match(/^([·＋+]\s+)(.+)$/) || core.match(/^(.+?)(\s+·)$/);
    if (edge) {
      const lead = /^[·＋+]/.test(edge[1]);
      const inner = lead ? edge[2] : edge[1];
      const ti = trCore(inner, depth + 1);
      if (ti !== null) return lead ? edge[1] + ti : ti + edge[2];
    }
    // Texto que termina en ":" o "…" ("En el agua:")
    const tail = core.match(/^(.*?)([:….]|\.\.\.)$/);
    if (tail && tail[1]) { const ti = exact.has(tail[1]) ? exact.get(tail[1]) : (depth < 3 ? trCore(tail[1], depth + 1) : null); if (ti !== null) return ti + tail[2]; }
    return null;
  }

  /** Traducción desde el código: t('Texto {0}', valor). */
  function t(key, ...args) {
    if (!active) return args.length ? fill(key, args) : key;
    const k = norm(key);
    if (allKeys.has(k)) return fill(allKeys.get(k), args);
    if (args.length) return fill(tr(key) === key ? key : tr(key), args);
    return tr(key);
  }

  /** Plantilla traducida sin rellenar (para Android, que rellena y elige el plural). */
  function raw(key) {
    if (!active) return key;
    const k = norm(key);
    return dict[k] !== undefined ? dict[k] : (dict[key] !== undefined ? dict[key] : key);
  }

  /* ---------- Traducción del DOM ---------- */
  const lastOut = new WeakMap();          // nodo/elemento -> último texto que pusimos
  const RICH_TAGS = /^(B|STRONG|EM|I|BR|SMALL)$/;
  const SKIP = 'script,style,svg,input,textarea,[data-no-i18n]';
  const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];

  function translateNode(node) {
    if (lastOut.get(node) === node.data) return;
    const out = tr(node.data);
    if (out !== node.data) { node.data = out; }
    lastOut.set(node, node.data);
  }

  function translateAttrs(el) {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v && hasLetters(v)) {
        const key = 'i18n-' + a;
        if (el.dataset && el.dataset[key.replace(/-(\w)/g, (_, c) => c.toUpperCase())] === v) continue;
        const out = tr(v);
        if (out !== v) { el.setAttribute(a, out); }
      }
    }
  }

  /** Frases con negritas/saltos: se traducen enteras para respetar el orden de cada idioma. */
  function translateRich(el) {
    if (!el.firstChild || lastOut.get(el) === el.innerHTML) return false;
    let hasInline = false;
    for (const c of el.childNodes) {
      if (c.nodeType === 1) { if (!RICH_TAGS.test(c.tagName) || c.children.length) return false; hasInline = true; }
    }
    if (!hasInline) return false;
    const html = norm(el.innerHTML.replace(/<br\s*\/?>/gi, '<br>'));
    let out = null;
    if (richExact.has(html)) out = richExact.get(html);
    else for (const p of richPatterns) {
      const m = html.match(p.re);
      if (m) { const args = []; p.order.forEach((idx, j) => { args[idx] = tr(m[j + 1], 1); }); out = fill(p.out, args); break; }
    }
    if (out === null) return false;
    el.innerHTML = out;
    lastOut.set(el, el.innerHTML);
    return true;
  }

  function translateTree(root) {
    if (!active || !root) return;
    if (root.nodeType === 3) { if (!root.parentElement || !root.parentElement.closest(SKIP)) translateNode(root); return; }
    if (root.nodeType === 1 && root.matches('input,textarea')) { translateAttrs(root); return; }
    if (root.nodeType !== 1 || root.closest && root.closest(SKIP)) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: n => { if (n.nodeType === 1 && n.matches(SKIP)) { if (n.matches('input,textarea')) translateAttrs(n); return NodeFilter.FILTER_REJECT; } return NodeFilter.FILTER_ACCEPT; }
    });
    const skipUnder = new Set();
    let n = root;
    do {
      if (n.nodeType === 1) {
        translateAttrs(n);
        if (translateRich(n)) skipUnder.add(n);
      } else if (n.nodeType === 3 && hasLetters(n.data)) {
        let p = n.parentElement, skip = false;
        while (p && p !== root.parentElement) { if (skipUnder.has(p)) { skip = true; break; } p = p.parentElement; }
        if (!skip) translateNode(n);
      }
    } while ((n = walker.nextNode()));
  }


  /* ---------- Ajuste de textos largos ----------
     Algunos idiomas son bastante más largos que el español. En los
     controles de una sola línea (botones, etiquetas de estado, chips)
     se reduce la letra lo justo para que el texto quepa entero; si ni
     así cabe, el botón pasa a dos líneas en vez de cortarse. */
  const FIT_SEL = '.btn, .badge, #sessionState, .chip, .seg-btn, .brand-tab, .tab, .stat-kpis b, .cond-src, .cond-label, .tile-label';
  const fitCache = new WeakMap();
  function fitOne(el) {
    const w = el.clientWidth;
    if (!w) return;
    const sig = el.textContent + '|' + w;
    if (fitCache.get(el) === sig) return;
    el.style.fontSize = ''; el.style.whiteSpace = ''; el.style.lineHeight = ''; el.style.letterSpacing = '';
    const cs = getComputedStyle(el);
    const isBtn = el.classList.contains('btn') || el.classList.contains('seg-btn');
    if (isBtn) el.style.whiteSpace = 'nowrap';
    // Ancho real del contenido (scrollWidth no sirve en botones flex centrados)
    const over = () => {
      const st = getComputedStyle(el);
      const avail = el.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
      const rg = document.createRange(); rg.selectNodeContents(el);
      const rects = [...rg.getClientRects()];
      if (!rects.length) return false;
      const left = Math.min(...rects.map(r => r.left)), right = Math.max(...rects.map(r => r.right));
      return el.scrollWidth > el.clientWidth + 1 || right - left > avail + 1;
    };
    if (over() && (cs.whiteSpace === 'nowrap' || isBtn)) {
      const base = parseFloat(cs.fontSize);
      const ls = parseFloat(cs.letterSpacing);
      if (ls > 0) el.style.letterSpacing = (ls / 2) + 'px';
      let f = base;
      while (over() && f > base * 0.74) { f -= 0.5; el.style.fontSize = f + 'px'; }
      if (over() && isBtn) { el.style.whiteSpace = 'normal'; el.style.lineHeight = '1.1'; }
    } else if (isBtn) el.style.whiteSpace = '';
    fitCache.set(el, el.textContent + '|' + el.clientWidth);
  }
  let fitQueued = false;
  function fitAll() {
    fitQueued = false;
    document.querySelectorAll(FIT_SEL).forEach(el => { if (el.offsetParent !== null) fitOne(el); });
  }
  function queueFit() { if (!fitQueued) { fitQueued = true; requestAnimationFrame(fitAll); } }

  let observer = null;
  function start() {
    window.addEventListener('resize', queueFit);
    new MutationObserver(queueFit).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class', 'open'] });
    queueFit();
    if (!active) return;
    translateTree(document.body);
    observer = new MutationObserver(muts => {
      for (const m of muts) {
        if (m.type === 'characterData') { if (hasLetters(m.target.data) && !(m.target.parentElement && m.target.parentElement.closest(SKIP))) translateNode(m.target); }
        else if (m.type === 'attributes') { if (m.target.nodeType === 1) translateAttrs(m.target); }
        else {
          m.addedNodes.forEach(nd => translateTree(nd));
          if (m.target.nodeType === 1 && !m.target.closest(SKIP)) translateRich(m.target);
        }
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  window.I18N = { lang, locale, active, t, tr, raw, start, translateTree, SUPPORTED };
  window.t = t;
})();
