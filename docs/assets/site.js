/* Chronocarp web: idioma (inglés / español) y datos de la última versión */
(function () {
  'use strict';
  var KEY = 'cc-site-lang', TKEY = 'cc-theme';
  function theme() { var t = null; try { t = localStorage.getItem(TKEY); } catch (e) { /* nada */ }
    return t === 'light' || t === 'dark' ? t : (window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'); }
  function applyTheme() { document.documentElement.classList.toggle('light', theme() === 'light'); }
  applyTheme();
  if (window.matchMedia) matchMedia('(prefers-color-scheme: light)').addEventListener('change', applyTheme);
  function pick() {
    try { var s = localStorage.getItem(KEY); if (s === 'en' || s === 'es') return s; } catch (e) { /* nada */ }
    var nl = String((navigator.languages && navigator.languages[0]) || navigator.language || '').toLowerCase();
    return nl.indexOf('es') === 0 ? 'es' : 'en';   // español si el navegador está en español; si no, inglés. El botón ES/EN guarda la elección
  }
  var lang = pick();
  function apply() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-es]').forEach(function (el) {
      if (el._en === undefined) el._en = el.innerHTML;
      el.innerHTML = lang === 'es' ? el.getAttribute('data-es') : el._en;
    });
    document.querySelectorAll('[data-es-title]').forEach(function (el) {
      if (el._enT === undefined) el._enT = document.title;
      document.title = lang === 'es' ? el.getAttribute('data-es-title') : el._enT;
    });
    var b = document.getElementById('langBtn');
    if (b) b.textContent = lang === 'es' ? 'EN' : 'ES';
    document.dispatchEvent(new Event('cc-lang'));
  }
  window.ccLang = function () { return lang; };
  document.addEventListener('DOMContentLoaded', function () {
    apply();
    var b = document.getElementById('langBtn');
    if (b) b.addEventListener('click', function () {
      lang = lang === 'es' ? 'en' : 'es';
      try { localStorage.setItem(KEY, lang); } catch (e) { /* nada */ }
      apply();
    });
    var tb = document.getElementById('themeBtn');
    if (tb) tb.addEventListener('click', function () {
      try { localStorage.setItem(TKEY, theme() === 'light' ? 'dark' : 'light'); } catch (e) { /* nada */ }
      applyTheme();
    });
    var y = document.getElementById('year'); if (y) y.textContent = new Date().getFullYear();
    loadRelease();
  });

  /* Última versión publicada en GitHub (incluye betas) */
  var rel = null;
  function fmtDate(iso) {
    try { return new Date(iso).toLocaleDateString(lang === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return iso.slice(0, 10); }
  }
  function paint() {
    if (!rel) return;
    var apk = (rel.assets || []).filter(function (a) { return /\.apk$/i.test(a.name); })[0];
    var v = String(rel.tag_name || '').replace(/^v/, '');
    document.querySelectorAll('[data-rel="version"]').forEach(function (el) {
      el.textContent = (lang === 'es' ? 'Versión ' : 'Version ') + v + (rel.prerelease ? ' beta' : '');
    });
    document.querySelectorAll('[data-rel="meta"]').forEach(function (el) {
      var mb = apk ? (apk.size / 1048576).toFixed(1).replace('.', lang === 'es' ? ',' : '.') + ' MB · ' : '';
      el.textContent = mb + fmtDate(rel.published_at) + ' · Android 8.0+';
    });
    if (apk) document.querySelectorAll('[data-rel="apk"]').forEach(function (a) { a.href = apk.browser_download_url; });
  }
  function loadRelease() {
    if (!document.querySelector('[data-rel]')) return;
    fetch('https://api.github.com/repos/Shazan17/chronocarp/releases?per_page=10')
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (list) { rel = (list || []).filter(function (r) { return !r.draft; })[0] || null; paint(); })
      .catch(function () { /* se queda el enlace a GitHub */ });
  }
  document.addEventListener('cc-lang', paint);
})();

/* Capturas: en móviles, levantar el móvil de delante cuando la pareja cruza el centro de la pantalla */
(function () {
  if (!('IntersectionObserver' in window) || matchMedia('(hover: hover)').matches) return;
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { e.target.classList.toggle('on', e.isIntersecting); });
  }, { rootMargin: '-35% 0px -35% 0px' });
  document.querySelectorAll('.duo').forEach(function (d) { io.observe(d); });
})();
