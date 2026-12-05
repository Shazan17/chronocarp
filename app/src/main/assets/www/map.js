/* =========================================================
   Chronocarp — mapa de satélite para situar el cebo de una picada
   ---------------------------------------------------------
   SpotMap.open(opts) abre una pantalla con el mapa (imagen de
   satélite de Esri) y dos marcadores:
     · la CAÑA: por defecto en la posición GPS del móvil, se puede
       arrastrar o mover tocando el mapa en modo "Mover caña";
     · el CEBO: se coloca tocando el agua donde estaba el montaje.
   Devuelve una promesa con { rod, bait } (lat/lon), 'remove' si se
   quita la ubicación, o null si se cierra sin guardar.
   Leaflet se carga solo la primera vez que se abre el mapa.
   ========================================================= */
(function () {
  'use strict';

  const T = (k, ...a) => (window.I18N ? I18N.t(k, ...a) : k.replace(/\{(\d)\}/g, (_, i) => a[i]));
  const TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  const ATTRIB = 'Imagen © Esri, Maxar, Earthstar Geographics';

  let leafletReady = null;
  function loadLeaflet() {
    if (window.L) return Promise.resolve();
    if (leafletReady) return leafletReady;
    leafletReady = new Promise((resolve, reject) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = 'lib/leaflet/leaflet.css';
      document.head.appendChild(css);
      const s = document.createElement('script');
      s.src = 'lib/leaflet/leaflet.js';
      s.onload = () => resolve();
      s.onerror = () => { leafletReady = null; reject(new Error('leaflet')); };
      document.head.appendChild(s);
    });
    return leafletReady;
  }

  /* ---------- Teselas sin conexión ----------
     Cada tesela que se ve se guarda en el móvil (IndexedDB). Además se puede
     descargar de golpe la zona del pesquero para usar el mapa sin cobertura. */
  const TILE_LIMIT = 6000;          // teselas "de paso" (las de las zonas guardadas no cuentan)
  const ZONE_RADIUS = 1000;
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('chronocarp-tiles', 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('tiles')) d.createObjectStore('tiles').createIndex('ts', 'ts');
      if (!d.objectStoreNames.contains('zones')) d.createObjectStore('zones', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = (store, mode, fn) => db().then(d => new Promise((res, rej) => {
    const t = d.transaction(store, mode); const os = t.objectStore(store);
    const out = fn(os); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error);
  }));
  const TileStore = {
    rec: k => tx('tiles', 'readonly', os => os.get(k)).catch(() => null),
    get: k => TileStore.rec(k).then(v => v && v.blob),
    put: (k, blob, pinned = false) => tx('tiles', 'readwrite', os => os.put({ blob, ts: Date.now(), pinned }, k)).catch(() => null),
    del: k => tx('tiles', 'readwrite', os => os.delete(k)).catch(() => null),
    count: () => tx('tiles', 'readonly', os => os.count()).catch(() => 0),
    /** Borra las teselas "de paso" más antiguas; nunca las de las zonas guardadas. */
    async prune() {
      const n = await TileStore.count();
      if (n <= TILE_LIMIT) return;
      let extra = n - TILE_LIMIT;
      await tx('tiles', 'readwrite', os => {
        os.index('ts').openCursor().onsuccess = e => {
          const c = e.target.result;
          if (!c || extra <= 0) return;
          if (!c.value.pinned) { c.delete(); extra--; }
          c.continue();
        };
      }).catch(() => null);
    }
  };
  const ZoneStore = {
    all: () => tx('zones', 'readonly', os => os.getAll()).then(l => (l || []).sort((a, b) => b.at - a.at)).catch(() => []),
    put: z => tx('zones', 'readwrite', os => os.put(z)),
    del: id => tx('zones', 'readwrite', os => os.delete(id)).catch(() => null)
  };

  const tileUrl = (z, x, y) => TILES.replace('{z}', z).replace('{x}', x).replace('{y}', y);
  /** Tesela como Blob: del móvil si ya está; si no, de internet (y se guarda). */
  async function tileBlob(z, x, y, pinned = false) {
    const key = `${z}/${x}/${y}`;
    const rec = await TileStore.rec(key);
    if (rec && rec.blob) {
      if (pinned && !rec.pinned) TileStore.put(key, rec.blob, true);
      return rec.blob;
    }
    const r = await fetch(tileUrl(z, x, y), { mode: 'cors' });
    if (!r.ok) throw new Error('tile');
    const b = await r.blob();
    await TileStore.put(key, b, pinned);
    return b;
  }
  function cachedTileLayer() {
    const Layer = L.TileLayer.extend({
      createTile(c, done) {
        const img = document.createElement('img');
        img.alt = '';
        img.setAttribute('role', 'presentation');
        tileBlob(c.z, c.x, c.y)
          .then(b => { img.onload = () => done(null, img); img.onerror = () => done(new Error('img'), img); img._blobUrl = URL.createObjectURL(b); img.src = img._blobUrl; })
          .catch(() => { img.onload = () => done(null, img); img.onerror = () => done(new Error('tile'), img); img.src = tileUrl(c.z, c.x, c.y); });
        return img;
      }
    });
    const layer = new Layer(TILES, { maxZoom: 19, maxNativeZoom: 18, attribution: ATTRIB });
    layer.on('tileunload', e => { if (e.tile && e.tile._blobUrl) URL.revokeObjectURL(e.tile._blobUrl); });
    return layer;
  }
  /** Teselas de una zona (radio en metros) entre dos niveles de zoom. */
  function zoneTiles(center, radius, zMin = 13, zMax = 18) {
    const out = [];
    const dLat = radius / 111320, dLon = radius / (111320 * Math.cos(center.lat * Math.PI / 180));
    for (let z = zMin; z <= zMax; z++) {
      const a = L.CRS.EPSG3857.latLngToPoint(L.latLng(center.lat + dLat, center.lon - dLon), z).divideBy(256).floor();
      const b = L.CRS.EPSG3857.latLngToPoint(L.latLng(center.lat - dLat, center.lon + dLon), z).divideBy(256).floor();
      for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) out.push([z, x, y]);
    }
    return out;
  }
  /** Descarga (y protege) las teselas de una zona. onProgress(hechas, total). */
  async function downloadTiles(center, radius, onProgress, cancelled) {
    const list = zoneTiles(center, radius);
    let done = 0, failed = 0, bytes = 0, i = 0;
    const worker = async () => {
      while (i < list.length && !cancelled()) {
        const [z, x, y] = list[i++];
        try { bytes += (await tileBlob(z, x, y, true)).size; } catch (e) { failed++; }
        onProgress(++done, list.length);
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    return { ok: done - failed, failed, total: list.length, bytes, stopped: cancelled() };
  }
  /** Foto de la zona: satélite con el círculo de lo que se ha guardado. */
  async function zoneThumb(center, radius, W = 480, H = 300) {
    let z = 17;
    const mpp = zz => 156543.03 * Math.cos(center.lat * Math.PI / 180) / 2 ** zz;
    while (z > 12 && (radius * 2) / mpp(z) > H * 0.95) z--;
    const c = L.CRS.EPSG3857.latLngToPoint(L.latLng(center.lat, center.lon), z);
    const ox = c.x - W / 2, oy = c.y - H / 2;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.fillStyle = '#1b1f24'; g.fillRect(0, 0, W, H);
    const jobs = [];
    for (let tx2 = Math.floor(ox / 256); tx2 <= Math.floor((ox + W) / 256); tx2++) {
      for (let ty = Math.floor(oy / 256); ty <= Math.floor((oy + H) / 256); ty++) {
        jobs.push(tileBlob(z, tx2, ty).then(b => new Promise(res => {
          const im = new Image(); const u = URL.createObjectURL(b);
          im.onload = () => { g.drawImage(im, tx2 * 256 - ox, ty * 256 - oy); URL.revokeObjectURL(u); res(); };
          im.onerror = () => { URL.revokeObjectURL(u); res(); };
          im.src = u;
        })).catch(() => null));
      }
    }
    await Promise.all(jobs);
    const r = radius / mpp(z);
    g.setLineDash([10, 8]); g.lineWidth = 3; g.strokeStyle = '#fff';
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 4;
    g.beginPath(); g.arc(W / 2, H / 2, r, 0, 7); g.stroke();
    return new Promise(res => { try { cv.toBlob(b => res(b), 'image/jpeg', 0.82); } catch (e) { res(null); } });
  }
  /** Borra una zona y las teselas que solo eran suyas. */
  async function deleteZone(id) {
    const zones = await ZoneStore.all();
    const z = zones.find(x => x.id === id);
    if (!z) return;
    const keep = new Set();
    zones.filter(x => x.id !== id).forEach(o => zoneTiles(o, o.radius).forEach(([a, b, c]) => keep.add(`${a}/${b}/${c}`)));
    for (const [a, b, c] of zoneTiles(z, z.radius)) {
      const k = `${a}/${b}/${c}`;
      if (!keep.has(k)) await TileStore.del(k);
    }
    await ZoneStore.del(id);
  }
  const fmtMB = b => (b / 1048576).toLocaleString((window.I18N && I18N.locale) || 'es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' MB';
  const fmtDate = t => new Date(t).toLocaleDateString((window.I18N && I18N.locale) || 'es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  /** Nombre propuesto para una zona (lo da la app: el sitio de la previsión del tiempo). */
  const ctx = { placeFor: () => '' };

  /**
   * Hoja para guardar la zona que se ve en el mapa: explica qué se descarga,
   * pide un nombre, muestra el círculo de lo que se guardará y el progreso.
   * Devuelve la zona guardada o null.
   */
  function saveZoneSheet(root, map) {
    return new Promise(resolve => {
      const c = map.getCenter();
      const center = { lat: c.lat, lon: c.lng };
      const est = zoneTiles(center, ZONE_RADIUS).length;
      const circle = L.circle([center.lat, center.lon], { radius: ZONE_RADIUS, color: '#fff', weight: 2, dashArray: '8 8', fillColor: '#22c55e', fillOpacity: .12, interactive: false }).addTo(map);
      const sheet = document.createElement('div');
      sheet.className = 'mv-sheet';
      sheet.innerHTML = `
        <h3>${T('Guardar esta zona sin conexión')}</h3>
        <p>${T('Se descargará la imagen de satélite del círculo marcado (1 km alrededor del centro del mapa), con todos los niveles de zoom. Después el mapa funcionará en ese sitio aunque no haya cobertura.')}</p>
        <p class="mv-sheet-meta">${T('Unas {0} imágenes · entre {1} y {2} MB · mejor con wifi', est, Math.round(est * 0.012), Math.round(est * 0.025))}</p>
        <label class="mv-sheet-label" for="zoneName">${T('Nombre de la zona')}</label>
        <input id="zoneName" class="field" maxlength="40" value="${escapeHtml(ctx.placeFor(center.lat, center.lon) || '')}" placeholder="${T('Ej.: Alange, postura del muro')}">
        <div class="mv-sheet-progress" hidden><div class="upd-bar"><i></i></div><p></p></div>
        <div class="mv-sheet-actions">
          <button class="btn btn-ghost" data-sheet="cancel">${T('CANCELAR')}</button>
          <button class="btn btn-primary" data-sheet="go">${T('DESCARGAR')}</button>
        </div>`;
      root.appendChild(sheet);
      // que el círculo se vea entero por encima de la hoja
      requestAnimationFrame(() => map.fitBounds(circle.getBounds(), { paddingTopLeft: [24, 96], paddingBottomRight: [24, sheet.offsetHeight + 16] }));
      let running = false, stop = false;
      const close = v => { sheet.remove(); map.removeLayer(circle); resolve(v); };
      sheet.addEventListener('click', async e => {
        const b = e.target.closest('[data-sheet]');
        if (!b) return;
        if (b.dataset.sheet === 'cancel') { if (running) { stop = true; return; } close(null); return; }
        if (running) return;
        running = true;
        const name = (sheet.querySelector('#zoneName').value || '').trim() || T('Zona del {0}', fmtDate(Date.now()));
        sheet.querySelector('#zoneName').disabled = true;
        b.disabled = true;
        sheet.querySelector('[data-sheet="cancel"]').textContent = T('DETENER');
        const pr = sheet.querySelector('.mv-sheet-progress'); pr.hidden = false;
        const bar = pr.querySelector('i'), txt = pr.querySelector('p');
        const res = await downloadTiles(center, ZONE_RADIUS, (d, t) => {
          bar.style.width = Math.round(d * 100 / t) + '%';
          txt.textContent = T('Descargando… {0} de {1} imágenes', d, t);
        }, () => stop || !root.isConnected);
        if (!root.isConnected) return;
        if (res.stopped || res.ok === 0) {
          running = false;
          txt.textContent = res.ok === 0 && !res.stopped ? T('Sin conexión: no se pudo guardar la zona.') : T('Descarga detenida.');
          sheet.querySelector('[data-sheet="cancel"]').textContent = T('CERRAR');
          b.disabled = false; b.textContent = T('REINTENTAR');
          sheet.querySelector('#zoneName').disabled = false;
          stop = false;
          return;
        }
        txt.textContent = T('Preparando la foto de la zona…');
        const thumb = await zoneThumb(center, ZONE_RADIUS);
        const zone = { id: 'z' + Date.now().toString(36), name, lat: center.lat, lon: center.lon, radius: ZONE_RADIUS, at: Date.now(), tiles: res.ok, bytes: res.bytes, thumb };
        await ZoneStore.put(zone);
        TileStore.prune();
        close(zone);
      });
      setTimeout(() => { const i = sheet.querySelector('#zoneName'); if (i && !i.value) i.focus(); }, 250);
    });
  }

  /** Botón de descarga en los mapas: abre la hoja y avisa al terminar. */
  function addOfflineControl(map, statusEl) {
    const Ctl = L.Control.extend({
      options: { position: 'topright' },
      onAdd() {
        const box = L.DomUtil.create('div', 'leaflet-bar mv-locate mv-offline');
        box.innerHTML = `<a href="#" role="button" title="${T('Guardar la zona para usarla sin conexión')}" aria-label="${T('Guardar la zona para usarla sin conexión')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v10M7.5 9.5 12 14l4.5-4.5M5 19h14"/></svg></a>`;
        L.DomEvent.disableClickPropagation(box);
        L.DomEvent.on(box.firstChild, 'click', async e => {
          L.DomEvent.preventDefault(e);
          const root = map.getContainer().closest('.mapview');
          if (!root || root.querySelector('.mv-sheet')) return;
          const z = await saveZoneSheet(root, map);
          if (z && statusEl) {
            statusEl.hidden = false;
            statusEl.textContent = T('«{0}» guardada. La tienes en Historial › Mapas sin conexión.', z.name);
            setTimeout(() => { statusEl.hidden = true; }, 5000);
          }
        });
        return box;
      }
    });
    new Ctl().addTo(map);
  }

  /* ---------- Ventana "Mapas sin conexión" ---------- */
  async function openZones(opts = {}) {
    await loadLeaflet();
    let resolveClose; const closed = new Promise(r => { resolveClose = r; });
    const root = document.createElement('div');
    root.className = 'mapview zones-view';
    root.innerHTML = `
      <div class="mv-head">
        <div class="mv-title"><h2>${T('Mapas sin conexión')}</h2><small class="zones-sum"></small></div>
        <button class="modal-x" data-mv="close" aria-label="${T('Cerrar')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      </div>
      <div class="zones-body">
        <div class="zones-intro">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7l6-3 6 3 6-3v13l-6 3-6-3-6 3z"/><path d="M9 4v13M15 7v13"/></svg>
          <p>${T('En el pesquero muchas veces no hay cobertura. Guarda aquí la zona en casa, con wifi, y el mapa de satélite funcionará allí sin conexión: para marcar la posición del cebo y ver tus picadas.')}</p>
        </div>
        <div class="zones-list"></div>
      </div>
      <div class="mv-panel">
        <button class="btn btn-primary btn-block" data-zones="new"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>${T('GUARDAR UNA ZONA NUEVA')}</button>
      </div>`;
    document.body.appendChild(root);
    document.body.classList.add('mapview-open');
    const urls = [];
    let confirmDel = null;
    const render = async () => {
      urls.splice(0).forEach(u => URL.revokeObjectURL(u));
      const zones = await ZoneStore.all();
      const total = zones.reduce((a, z) => a + (z.bytes || 0), 0);
      root.querySelector('.zones-sum').textContent = zones.length
        ? `${zones.length === 1 ? T('1 zona') : T('{0} zonas', zones.length)} · ${fmtMB(total)}` : '';
      root.querySelector('.zones-list').innerHTML = zones.length ? zones.map(z => {
        const u = z.thumb ? URL.createObjectURL(z.thumb) : ''; if (u) urls.push(u);
        return `
          <div class="zone-card" data-zone="${z.id}">
            <button class="zone-photo" data-zact="open" style="${u ? `background-image:url(${u})` : ''}" aria-label="${T('Abrir el mapa')}"></button>
            <div class="zone-info">
              <b class="zone-name">${escapeHtml(z.name)}</b>
              <span>${T('1 km a la redonda')} · ${fmtMB(z.bytes || 0)}</span>
              <span>${T('Guardada el {0}', fmtDate(z.at))}</span>
            </div>
            <div class="zone-actions">
              <button class="zone-btn" data-zact="rename" aria-label="${T('Cambiar nombre')}"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/></svg></button>
              <button class="zone-btn${confirmDel === z.id ? ' danger' : ''}" data-zact="delete" aria-label="${T('Borrar')}">${confirmDel === z.id ? `<em>${T('¿BORRAR?')}</em>` : '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>'}</button>
            </div>
          </div>`;
      }).join('') : `<p class="zones-empty">${T('Aún no has guardado ninguna zona. Pulsa el botón de abajo, busca tu pesquero en el mapa y descárgalo.')}</p>`;
    };
    const finish = () => { urls.forEach(u => URL.revokeObjectURL(u)); root.remove(); if (!document.querySelector('.mapview')) document.body.classList.remove('mapview-open'); resolveClose(); };
    root.addEventListener('click', async e => {
      if (e.target.closest('[data-mv="close"]')) { finish(); return; }
      if (e.target.closest('[data-zones="new"]')) { await browseMap({ center: opts.center && opts.center(), title: T('Guardar una zona nueva') }); confirmDel = null; render(); return; }
      const card = e.target.closest('[data-zone]'); const act = e.target.closest('[data-zact]');
      if (!card || !act) return;
      const id = card.dataset.zone;
      const zones = await ZoneStore.all();
      const z = zones.find(x => x.id === id);
      if (!z) return;
      if (act.dataset.zact === 'open') { await browseMap({ zone: z, title: z.name }); render(); }
      else if (act.dataset.zact === 'rename') {
        const nameEl = card.querySelector('.zone-name');
        nameEl.outerHTML = `<input class="field zone-rename" maxlength="40" value="${escapeHtml(z.name)}">`;
        const inp = card.querySelector('.zone-rename');
        inp.focus(); inp.select();
        const done = async () => { const v = inp.value.trim(); if (v && v !== z.name) { z.name = v; await ZoneStore.put(z); } render(); };
        inp.addEventListener('blur', done, { once: true });
        inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') inp.blur(); });
      } else if (act.dataset.zact === 'delete') {
        if (confirmDel !== id) { confirmDel = id; render(); setTimeout(() => { if (confirmDel === id) { confirmDel = null; render(); } }, 4000); return; }
        confirmDel = null;
        await deleteZone(id);
        render();
      }
    });
    render();
    return closed;
  }

  /** Mapa para mirar una zona guardada o buscar una nueva y descargarla. */
  async function browseMap({ zone, center, title }) {
    await loadLeaflet();
    return new Promise(resolve => {
      const root = document.createElement('div');
      root.className = 'mapview';
      root.innerHTML = `
        <div class="mv-head">
          <div class="mv-title"><h2>${escapeHtml(title || '')}</h2><small>${zone ? `${T('1 km a la redonda')} · ${fmtMB(zone.bytes || 0)}` : ''}</small></div>
          <button class="modal-x" data-mv="close" aria-label="${T('Cerrar')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
        </div>
        <div class="mv-map"></div>
        <div class="mv-hint">${zone ? T('Esta zona se ve sin conexión dentro del círculo.') : T('Mueve el mapa hasta tu pesquero y pulsa DESCARGAR ESTA ZONA.')}</div>
        <div class="mv-status" hidden></div>
        ${zone ? '' : `<div class="mv-panel"><button class="btn btn-primary btn-block" data-mv="save"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v10M7.5 9.5 12 14l4.5-4.5M5 19h14"/></svg>${T('DESCARGAR ESTA ZONA')}</button></div>`}`;
      document.body.appendChild(root);
      document.body.classList.add('mapview-open');
      const c0 = zone || center || { lat: 40.0, lon: -3.7 };
      const map = L.map(root.querySelector('.mv-map'), { zoomControl: false, maxZoom: 19 }).setView([c0.lat, c0.lon], zone ? 15 : (center ? 15 : 6));
      cachedTileLayer().addTo(map);
      L.control.zoom({ position: 'topright' }).addTo(map);
      map.attributionControl.setPrefix(false);
      if (zone) {
        const circ = L.circle([zone.lat, zone.lon], { radius: zone.radius, color: '#fff', weight: 2, dashArray: '8 8', fill: false, interactive: false }).addTo(map);
        setTimeout(() => map.fitBounds(circ.getBounds(), { padding: [16, 16] }), 80);
      }
      const finish = v => { map.remove(); root.remove(); if (!document.querySelector('.mapview')) document.body.classList.remove('mapview-open'); resolve(v); };
      root.addEventListener('click', async e => {
        const a = e.target.closest('[data-mv]');
        if (!a) return;
        if (a.dataset.mv === 'close') finish(null);
        else if (a.dataset.mv === 'save' && !root.querySelector('.mv-sheet')) {
          const z = await saveZoneSheet(root, map);
          if (z) finish(z);
        }
      });
      setTimeout(() => map.invalidateSize(), 60);
    });
  }

  /** Distancia en metros entre dos puntos { lat, lon }. */
  function distance(a, b) {
    const R = 6371000, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  /** Rumbo en grados (0 = norte) desde a hasta b. */
  function bearing(a, b) {
    const rad = Math.PI / 180;
    const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
    const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
    return (Math.atan2(y, x) / rad + 360) % 360;
  }
  const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const dirName = deg => T('dir.' + DIRS[Math.round(deg / 45) % 8]).replace(/^dir\./, '');

  /** Texto corto: "112 m al NO". */
  function describe(spot) {
    if (!spot || !spot.rod || !spot.bait) return '';
    const d = distance(spot.rod, spot.bait);
    return T('{0} m al {1}', Math.round(d), dirName(bearing(spot.rod, spot.bait)));
  }

  const icon = (cls, color, inner = '') => L.divIcon({
    className: 'mv-marker ' + cls,
    html: `<span style="--mc:${color}">${inner}</span>`,
    iconSize: cls === 'mv-bait' ? [34, 34] : [36, 36],
    iconAnchor: cls === 'mv-bait' ? [17, 17] : [18, 18]
  });
  // Caña de pescar: blank en diagonal, carrete abajo y el hilo cayendo desde la puntera
  const ROD_PATHS = ['M4.5 20.5 19.5 3.5', 'M19.5 3.5c1.6 4 1.8 8.5.8 13', 'M7.2 14.6l2.4 2.1'];
  const ROD_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true">${ROD_PATHS.map(d => `<path d="${d}"/>`).join('')}<circle cx="9.6" cy="17.4" r="2.1"/></svg>`;

  /**
   * opts: { title, color, rod, bait, others: [{ lat, lon, color }], watchGps: cb => stop, fallbackCenter }
   */
  async function open(opts) {
    try { await loadLeaflet(); }
    catch (e) { return Promise.reject(e); }

    return new Promise(resolve => {
      const root = document.createElement('div');
      root.className = 'mapview';
      root.innerHTML = `
        <div class="mv-head">
          <div class="mv-title"><h2>${T('Posición del cebo')}</h2><small>${opts.title || ''}</small></div>
          <button class="modal-x" data-mv="close" aria-label="${T('Cerrar')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
        </div>
        <div class="mv-map"></div>
        <div class="mv-hint"></div>
        <div class="mv-status" hidden></div>
        <div class="mv-panel">
          <div class="mv-dist"></div>
          <div class="mv-mode-label">${T('Editar')}</div>
          <div class="seg mv-mode">
            <button class="seg-btn selected" data-mode="bait">${T('Cebo')}</button>
            <button class="seg-btn" data-mode="rod">${T('Caña')}</button>
          </div>
          <button class="btn btn-ghost btn-block mv-gps" data-mv="gps" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7"/></svg>${T('SITUAR LA CAÑA EN MI GPS')}</button>
          <button class="btn btn-primary btn-block" data-mv="save">${T('GUARDAR')}</button>
          ${opts.bait ? `<button class="mv-remove" data-mv="remove">${T('Quitar la ubicación de esta picada')}</button>` : ''}
        </div>`;
      document.body.appendChild(root);
      document.body.classList.add('mapview-open');

      const center = opts.bait || opts.rod || opts.fallbackCenter || { lat: 40.0, lon: -3.7 };
      const map = L.map(root.querySelector('.mv-map'), { zoomControl: false, attributionControl: true, maxZoom: 19 })
        .setView([center.lat, center.lon], opts.rod || opts.bait ? 17 : (opts.fallbackCenter ? 14 : 6));
      cachedTileLayer().addTo(map);
      L.control.zoom({ position: 'topright' }).addTo(map);
      // Botón para centrar el mapa en tu posición GPS
      const Locate = L.Control.extend({
        options: { position: 'topright' },
        onAdd() {
          const box = L.DomUtil.create('div', 'leaflet-bar mv-locate');
          box.innerHTML = `<a href="#" role="button" title="${T('Centrar en mi posición')}" aria-label="${T('Centrar en mi posición')}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="7.5"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3"/></svg></a>`;
          L.DomEvent.disableClickPropagation(box);
          L.DomEvent.on(box.firstChild, 'click', e => {
            L.DomEvent.preventDefault(e);
            if (lastFix) map.setView([lastFix.lat, lastFix.lon], Math.max(map.getZoom(), 17));
            setGps(false, !lastFix);
          });
          return box;
        }
      });
      new Locate().addTo(map);
      addOfflineControl(map, root.querySelector('.mv-status'));
      map.attributionControl.setPrefix(false);

      // Otras picadas guardadas cerca (referencia)
      (opts.others || []).forEach(o => L.circleMarker([o.lat, o.lon], {
        radius: 5, color: '#fff', weight: 1.5, fillColor: o.color || '#9ca3af', fillOpacity: .85, interactive: false
      }).addTo(map));

      let rod = opts.rod ? { ...opts.rod } : null;
      let bait = opts.bait ? { ...opts.bait } : null;
      let mode = 'bait';
      let rodTouched = !!opts.rod;
      let gpsState = rod ? 'ok' : 'loading';
      const color = opts.color || '#22c55e';

      const rodM = L.marker([0, 0], { icon: icon('mv-rod', color, ROD_SVG), draggable: true, zIndexOffset: 500 });
      const baitM = L.marker([0, 0], { icon: icon('mv-bait', color), draggable: true, zIndexOffset: 1000 });
      const line = L.polyline([], { color: '#fff', weight: 2, opacity: .9, dashArray: '6 6', interactive: false }).addTo(map);
      const distLabel = L.tooltip({ permanent: true, direction: 'center', className: 'mv-line-label', interactive: false });

      const draw = () => {
        if (rod) { rodM.setLatLng([rod.lat, rod.lon]); if (!map.hasLayer(rodM)) rodM.addTo(map); }
        if (bait) { baitM.setLatLng([bait.lat, bait.lon]); if (!map.hasLayer(baitM)) baitM.addTo(map); }
        if (rod && bait) {
          line.setLatLngs([[rod.lat, rod.lon], [bait.lat, bait.lon]]);
          const d = Math.round(distance(rod, bait));
          distLabel.setLatLng([(rod.lat + bait.lat) / 2, (rod.lon + bait.lon) / 2]).setContent(`${d} m`);
          if (!map.hasLayer(distLabel)) distLabel.addTo(map);
        } else { line.setLatLngs([]); if (map.hasLayer(distLabel)) map.removeLayer(distLabel); }
        root.querySelector('.mv-dist').innerHTML = rod && bait
          ? `<b>${Math.round(distance(rod, bait))} m</b><span>${T('al {0} de la caña', dirName(bearing(rod, bait)))}</span>`
          : `<span>${bait ? T('Falta situar la caña.') : T('Aún no has marcado el cebo.')}</span>`;
        const hint = root.querySelector('.mv-hint');
        hint.textContent = gpsState === 'loading' ? T('Buscando tu posición GPS…')
          : gpsState === 'refining' && !rodTouched ? T('Afinando el GPS · ±{0} m', Math.round(gpsAcc || 0))
          : gpsState === 'error' ? T('Sin GPS: arrastra la caña hasta tu posición.')
          : mode === 'rod' ? T('Toca el mapa o arrastra la caña para moverla.')
          : !bait ? T('Toca el agua donde estaba el cebo.') : T('Toca o arrastra para corregir el cebo.');
        root.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('selected', b.dataset.mode === mode));
        root.querySelector('[data-mv="gps"]').hidden = mode !== 'rod';
        root.querySelector('[data-mv="save"]').disabled = !(bait && rod);
      };

      let gpsAcc = null, stopGps = null, lastFix = null, centerNext = false;
      const accCircle = L.circle([0, 0], { radius: 1, color: '#60a5fa', weight: 1, fillColor: '#60a5fa', fillOpacity: .15, interactive: false });
      const setGps = (force, center = false) => {
        if (stopGps) stopGps();
        centerNext = center;
        if (!opts.watchGps) { gpsState = rod ? 'ok' : 'error'; draw(); return; }
        if (force) rodTouched = false;
        gpsState = 'loading'; gpsAcc = null; draw();
        let first = true;
        stopGps = opts.watchGps(p => {
          if (!root.isConnected) return;
          if (p.error) {
            gpsState = rod ? 'ok' : 'error';
            if (!rod) { const c = map.getCenter(); rod = { lat: c.lat, lon: c.lng }; }
          } else if (p.lat !== undefined && (lastFix = { lat: p.lat, lon: p.lon }) && centerNext) {
            centerNext = false;
            map.setView([p.lat, p.lon], Math.max(map.getZoom(), 17));
            if (!rodTouched) { rod = { lat: p.lat, lon: p.lon }; gpsAcc = p.acc; gpsState = p.final ? 'ok' : 'refining'; }
            else gpsState = 'ok';
          } else if (p.lat !== undefined && !rodTouched) {
            rod = { lat: p.lat, lon: p.lon };
            gpsAcc = p.acc;
            accCircle.setLatLng([p.lat, p.lon]).setRadius(Math.min(p.acc || 0, 200));
            if (!map.hasLayer(accCircle)) accCircle.addTo(map);
            if (first && !bait) map.setView([p.lat, p.lon], 17);
            first = false;
            gpsState = p.final ? 'ok' : 'refining';
          } else if (p.final || p.done) gpsState = 'ok';
          if (gpsState === 'ok' && map.hasLayer(accCircle)) map.removeLayer(accCircle);
          draw();
        });
      };

      const userMovedRod = () => { rodTouched = true; gpsState = 'ok'; if (stopGps) { stopGps(); stopGps = null; } if (map.hasLayer(accCircle)) map.removeLayer(accCircle); };
      rodM.on('dragend', () => { const p = rodM.getLatLng(); rod = { lat: p.lat, lon: p.lng }; userMovedRod(); draw(); });
      baitM.on('dragend', () => { const p = baitM.getLatLng(); bait = { lat: p.lat, lon: p.lng }; draw(); });
      map.on('click', e => {
        const p = { lat: e.latlng.lat, lon: e.latlng.lng };
        if (mode === 'rod') { rod = p; userMovedRod(); }
        else bait = p;
        draw();
      });

      const finish = v => {
        if (stopGps) stopGps();
        map.remove();
        root.remove();
        document.body.classList.remove('mapview-open');
        resolve(v);
      };
      root.addEventListener('click', e => {
        const m = e.target.closest('[data-mode]');
        if (m) {
          mode = m.dataset.mode;
          // Centra la vista en lo que se va a editar, aunque el mapa se haya movido
          draw();
          map.invalidateSize({ pan: false });   // el panel cambia de alto (botón de GPS)
          const target = mode === 'rod' ? rod : bait;
          if (target) map.panTo([target.lat, target.lon], { animate: true, duration: .35 });
          return;
        }
        const a = e.target.closest('[data-mv]');
        if (!a) return;
        const act = a.dataset.mv;
        if (act === 'close') finish(null);
        else if (act === 'remove') finish('remove');
        else if (act === 'gps') setGps(true);
        else if (act === 'save' && rod && bait) finish({ rod, bait });
      });

      draw();
      if (rod && bait) map.fitBounds([[rod.lat, rod.lon], [bait.lat, bait.lon]], { padding: [60, 60], maxZoom: 18 });
      if (!rod) setGps(false);
      setTimeout(() => map.invalidateSize(), 60);
    });
  }

  /**
   * Imagen fija (JPEG) de la ubicación: satélite con la caña, el cebo y la
   * línea que los une. Devuelve null si no hay conexión para las teselas.
   */
  async function snapshot(spot, color = '#22c55e', W = 720, H = 420) {
    if (!spot || !spot.rod || !spot.bait) return null;
    try { await loadLeaflet(); } catch (e) { return null; }
    const crs = L.CRS.EPSG3857;
    const pt = (p, z) => crs.latLngToPoint(L.latLng(p.lat, p.lon), z);
    let z = 18;
    for (; z > 3; z--) {
      const a = pt(spot.rod, z), b = pt(spot.bait, z);
      if (Math.abs(a.x - b.x) <= W - 170 && Math.abs(a.y - b.y) <= H - 150) break;
    }
    const a = pt(spot.rod, z), b = pt(spot.bait, z);
    const ox = (a.x + b.x) / 2 - W / 2, oy = (a.y + b.y) / 2 - H / 2;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.fillStyle = '#1b1f24'; g.fillRect(0, 0, W, H);
    const jobs = [];
    const n = 2 ** z;
    for (let tx = Math.floor(ox / 256); tx <= Math.floor((ox + W) / 256); tx++) {
      for (let ty = Math.floor(oy / 256); ty <= Math.floor((oy + H) / 256); ty++) {
        if (ty < 0 || ty >= n) continue;
        const x = ((tx % n) + n) % n;
        jobs.push(new Promise(res => {
          const im = new Image();
          im.crossOrigin = 'anonymous';
          const t = setTimeout(() => res(false), 10000);
          im.onload = () => { clearTimeout(t); g.drawImage(im, tx * 256 - ox, ty * 256 - oy); res(true); };
          im.onerror = () => { clearTimeout(t); res(false); };
          tileBlob(z, x, ty).then(bl => { im.src = URL.createObjectURL(bl); }).catch(() => { im.src = tileUrl(z, x, ty); });
        }));
      }
    }
    const loaded = (await Promise.all(jobs)).filter(Boolean).length;
    if (!loaded) return null;
    const A = { x: a.x - ox, y: a.y - oy }, B = { x: b.x - ox, y: b.y - oy };
    // línea discontinua con sombra
    g.lineCap = 'round';
    g.setLineDash([]); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke();
    g.setLineDash([12, 10]); g.strokeStyle = '#fff'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke();
    g.setLineDash([]);
    // distancia en el centro de la línea
    const label = `${Math.round(distance(spot.rod, spot.bait))} m`;
    g.font = '700 22px "Roboto Mono", ui-monospace, monospace';
    const tw = g.measureText(label).width;
    const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
    g.fillStyle = 'rgba(0,0,0,.78)';
    g.beginPath(); g.roundRect(mx - tw / 2 - 10, my - 17, tw + 20, 34, 9); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, mx, my + 1);
    // cebo: diana
    g.shadowColor = color; g.shadowBlur = 16;
    g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(B.x, B.y, 17, 0, 7); g.fill();
    g.shadowBlur = 0;
    g.fillStyle = color; g.beginPath(); g.arc(B.x, B.y, 13, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(B.x, B.y, 6, 0, 7); g.fill();
    // caña: círculo de color con el icono
    g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 8;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(A.x, A.y, 21, 0, 7); g.fill();
    g.shadowBlur = 0;
    g.fillStyle = color; g.beginPath(); g.arc(A.x, A.y, 18, 0, 7); g.fill();
    g.save(); g.translate(A.x - 13, A.y - 13); g.scale(26 / 24, 26 / 24);
    g.strokeStyle = '#111'; g.lineWidth = 2.2; g.lineJoin = 'round';
    ROD_PATHS.forEach(d => g.stroke(new Path2D(d)));
    g.beginPath(); g.arc(9.6, 17.4, 2.1, 0, 7); g.stroke();
    g.restore();
    // atribución
    g.font = '13px system-ui, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'bottom';
    g.fillStyle = 'rgba(0,0,0,.55)'; const at = '© Esri, Maxar, Earthstar Geographics'; const aw = g.measureText(at).width;
    g.fillRect(W - aw - 12, H - 20, aw + 12, 20);
    g.fillStyle = '#fff'; g.fillText(at, W - 6, H - 4);
    return new Promise(res => { try { cv.toBlob(bl => res(bl), 'image/jpeg', 0.85); } catch (e) { res(null); } });
  }


  /**
   * Mapa de picadas (solo consulta). points: [{ lat, lon, rod: {lat,lon}|null, rodName, rodColor,
   * baitName, at, when, catchText, place }]. Agrupa por pesquero (zonas a menos de 3 km)
   * y colorea por caña o por cebo.
   */
  async function openBites({ title, sub, points }) {
    await loadLeaflet();
    return new Promise(resolve => {
      // Pesqueros: grupos de puntos cercanos, el más reciente primero
      const zones = [];
      points.slice().sort((a, b) => b.at - a.at).forEach(p => {
        const z = zones.find(z => distance(z.c, p) < 3000);
        if (z) z.pts.push(p); else zones.push({ c: { lat: p.lat, lon: p.lon }, pts: [p], label: p.place || '' });
      });
      zones.forEach((z, i) => { if (!z.label) z.label = T('Zona {0}', i + 1); });
      let zone = 0, by = 'rod';
      const BAIT_COLORS = ['#22c55e', '#3b82f6', '#f97316', '#ec4899', '#facc15', '#a855f7', '#2dd4bf', '#ef4444', '#f2f2f2', '#9ca3af'];

      const root = document.createElement('div');
      root.className = 'mapview mapview-bites';
      root.innerHTML = `
        <div class="mv-head">
          <div class="mv-title"><h2>${title}</h2><small>${sub || ''}</small></div>
          <button class="modal-x" data-mv="close" aria-label="${T('Cerrar')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
        </div>
        <div class="mv-map"></div>
        <div class="mv-status" hidden></div>
        <div class="mv-panel">
          ${zones.length > 1 ? `<div class="mv-zones">${zones.map((z, i) => `<button class="chip${i === 0 ? ' selected' : ''}" data-zone="${i}">${escapeHtml(z.label)} · ${z.pts.length}</button>`).join('')}</div>` : ''}
          <div class="mv-mode-label">${T('Colorear por')}</div>
          <div class="seg mv-mode">
            <button class="seg-btn selected" data-by="rod">${T('Caña')}</button>
            <button class="seg-btn" data-by="bait">${T('Cebo')}</button>
          </div>
          <div class="mv-legend"></div>
        </div>`;
      document.body.appendChild(root);
      document.body.classList.add('mapview-open');

      const map = L.map(root.querySelector('.mv-map'), { zoomControl: false, maxZoom: 19 });
      cachedTileLayer().addTo(map);
      L.control.zoom({ position: 'topright' }).addTo(map);
      map.attributionControl.setPrefix(false);
      addOfflineControl(map, root.querySelector('.mv-status'));
      const layer = L.layerGroup().addTo(map);

      const baitKey = p => p.baitName || T('Sin cebo anotado');
      const draw = (fit) => {
        const pts = zones[zone].pts;
        const groups = new Map();
        pts.forEach(p => {
          const k = by === 'rod' ? p.rodName : baitKey(p);
          if (!groups.has(k)) groups.set(k, { n: 0, color: by === 'rod' ? p.rodColor : BAIT_COLORS[groups.size % BAIT_COLORS.length] });
          groups.get(k).n++;
        });
        layer.clearLayers();
        pts.forEach(p => {
          const g = groups.get(by === 'rod' ? p.rodName : baitKey(p));
          if (p.rod) {
            L.polyline([[p.rod.lat, p.rod.lon], [p.lat, p.lon]], { color: g.color, weight: 1.5, opacity: .5, dashArray: '4 6', interactive: false }).addTo(layer);
            L.circleMarker([p.rod.lat, p.rod.lon], { radius: 4, color: g.color, weight: 2, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(layer);
          }
          L.circleMarker([p.lat, p.lon], { radius: 9, color: '#fff', weight: 2, fillColor: g.color, fillOpacity: .95 })
            .bindPopup(`<div class="mv-pop"><b>${escapeHtml(p.rodName)}</b><span>${escapeHtml(p.when)}</span>
              ${p.baitName ? `<span>${escapeHtml(p.baitName)}</span>` : ''}
              ${p.catchText ? `<span class="mv-pop-catch">${escapeHtml(p.catchText)}</span>` : ''}
              ${p.rod ? `<span>${describe({ rod: p.rod, bait: p })} ${T('de la caña')}</span>` : ''}</div>`)
            .addTo(layer);
        });
        root.querySelector('.mv-legend').innerHTML = [...groups.entries()].sort((a, b) => b[1].n - a[1].n)
          .map(([k, g]) => `<span class="mv-leg"><i style="background:${g.color}"></i>${escapeHtml(k)}<em>${g.n}</em></span>`).join('');
        root.querySelectorAll('[data-by]').forEach(b => b.classList.toggle('selected', b.dataset.by === by));
        root.querySelectorAll('[data-zone]').forEach(b => b.classList.toggle('selected', +b.dataset.zone === zone));
        if (fit) {
          const ll = pts.map(p => [p.lat, p.lon]).concat(pts.filter(p => p.rod).map(p => [p.rod.lat, p.rod.lon]));
          if (ll.length === 1) map.setView(ll[0], 17); else map.fitBounds(ll, { padding: [40, 40], maxZoom: 18 });
        }
      };
      const finish = () => { map.remove(); root.remove(); document.body.classList.remove('mapview-open'); resolve(); };
      root.addEventListener('click', e => {
        const z = e.target.closest('[data-zone]'), b = e.target.closest('[data-by]'), a = e.target.closest('[data-mv="close"]');
        if (a) finish();
        else if (z) { zone = +z.dataset.zone; draw(true); }
        else if (b) { by = b.dataset.by; draw(false); }
      });
      setTimeout(() => { map.invalidateSize(); draw(true); }, 60);
    });
  }
  const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** Zonas para la copia de seguridad: nombre, sitio, tamaño y foto (las imágenes de satélite no, se vuelven a bajar). */
  async function exportZones() {
    const toData = b => new Promise(res => { if (!b) return res(null); const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(b); });
    const zones = await ZoneStore.all();
    const out = [];
    for (const z of zones) out.push({ id: z.id, name: z.name, lat: z.lat, lon: z.lon, radius: z.radius, at: z.at, tiles: z.tiles, bytes: z.bytes, thumb: await toData(z.thumb) });
    return out;
  }
  /** Restaura las zonas y vuelve a descargar sus imágenes en segundo plano (si hay conexión). */
  async function importZones(list) {
    await loadLeaflet();
    for (const z of list) {
      let thumb = null;
      try { if (z.thumb) thumb = await (await fetch(z.thumb)).blob(); } catch (e) { thumb = null; }
      await ZoneStore.put({ id: z.id, name: z.name, lat: z.lat, lon: z.lon, radius: z.radius || ZONE_RADIUS, at: z.at || Date.now(), tiles: z.tiles || 0, bytes: z.bytes || 0, thumb });
    }
    for (const z of list) {
      try { await downloadTiles({ lat: z.lat, lon: z.lon }, z.radius || ZONE_RADIUS, () => {}, () => false); } catch (e) { /* sin conexión: se verá al tener red */ }
    }
  }
  window.SpotMap = { open, describe, distance, bearing, snapshot, loadLeaflet, cachedTileLayer, addOfflineControl, openBites, openZones, zoneCount: () => ZoneStore.all().then(l => l.length), exportZones, importZones, setPlaceResolver: f => { ctx.placeFor = f; } };
})();
