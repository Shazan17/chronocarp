/* =========================================================
   Chronocarp — lógica de la aplicación
   ---------------------------------------------------------
   El tiempo NUNCA se cuenta con intervalos. Cada caña guarda:
     - accumulatedMs: tiempo acumulado en tramos ya cerrados
     - startedAt:     marca de tiempo (Date.now()) del tramo en curso
   Tiempo transcurrido = accumulatedMs + (Date.now() - startedAt)
   Así el cronómetro es exacto aunque el móvil se bloquee, Chrome
   pase a segundo plano o se cierre la aplicación. El intervalo de
   pantalla solo sirve para refrescar los números que se ven.
   ========================================================= */

(() => {
  'use strict';
  const SIM_ONLY = !!window.CC_SIM_ONLY;          // versión web: solo el simulador de carrera

  // Idioma del dispositivo (ver i18n.js). T() traduce los textos que no pasan por la pantalla.
  const LOC = (window.I18N && I18N.locale) || 'es-ES';
  const T = (key, ...args) => (window.I18N ? I18N.t(key, ...args) : key);
  const R = key => (window.I18N && I18N.raw ? I18N.raw(key) : key);

  const STORAGE_KEY = 'carpRodTimer.v1';
  const MIN_RODS = 0;
  const MAX_RODS = 10;

  /** Colores disponibles para las cañas (nombre visible + valor). */
  const ROD_COLORS = [
    ['Blanco', '#f2f2f2'], ['Rojo', '#ef4444'], ['Naranja', '#f97316'], ['Amarillo', '#facc15'], ['Verde', '#22c55e'],
    ['Turquesa', '#2dd4bf'], ['Azul', '#3b82f6'], ['Morado', '#a855f7'], ['Rosa', '#ec4899'], ['Gris', '#9ca3af']
  ];
  /** Orden en que se asignan colores a las cañas nuevas. */
  const COLOR_ORDER = ['#22c55e', '#f97316', '#3b82f6', '#ef4444', '#facc15', '#a855f7', '#2dd4bf', '#ec4899', '#f2f2f2', '#9ca3af'];

  /* ---------- Catálogo de alarmas ----------
     leds: posición del centro de cada LED en % del ancho/alto de la imagen.
     size: diámetro del LED en % del ancho de la imagen. */
  const ALARM_BRANDS = [
    { id: 'delkim', name: 'Delkim', logo: 'img/brands/delkim.png' },
    { id: 'fox', name: 'Fox', logo: 'img/brands/fox.png' },
    { id: 'nash', name: 'Nash', logo: 'img/brands/nash.png' },
    { id: 'sonik', name: 'Sonik', logo: 'img/brands/sonik.png' },
    { id: 'att', name: 'ATT', logo: 'img/brands/att.png' }
  ];
  // Ordenadas por marca y, dentro de cada marca, de la más nueva a la más antigua.
  // scale: alto real relativo (medidas del fabricante o, si no las publica, a partir del tornillo de 3/8").
  const ALARMS = {
    'delkim-evr': {"brand": "delkim", "name": "EV-R", "aspect": 0.355, "leds": [[12.48, 8.35], [87.65, 8.35]], "size": 10.5, "scale": 0.839, "year": 2026, "mm": [37.4, 105.5]},
    'delkim-txid': {"brand": "delkim", "name": "TXI-D v2", "aspect": 0.3588, "leds": [[11.1, 8.9], [87.3, 8.9]], "size": 8.5, "scale": 0.846, "year": 2023, "mm": [38.0, 106.4]},
    'delkim-evd': {"brand": "delkim", "name": "EV-D", "aspect": 0.3578, "leds": [[11, 8.5], [86.7, 8.5]], "size": 7.5, "scale": 0.812, "year": 2020, "mm": [36.5, 102.2]},
    'delkim-txid-2': {"brand": "delkim", "name": "TXI-D", "aspect": 0.3609, "leds": [[13.7, 8.3], [87.6, 8.6]], "size": 8, "scale": 0.84, "year": 2019, "mm": [38.0, 105.7]},
    'fox-micron-sx': {"brand": "fox", "name": "Micron SX", "aspect": 0.5148, "leds": [[21.2, 4.5], [75.8, 4.3]], "size": 6.5, "scale": 0.839, "year": 2025, "mm": [54.5, 105.5]},
    'fox-mini-micron-x': {"brand": "fox", "name": "Mini Micron X", "aspect": 0.37, "leds": [[17, 3.5], [81, 3.5]], "size": 9, "scale": 0.812, "year": 2020, "mm": [37.7, 102.2]},
    'fox-micron-mx': {"brand": "fox", "name": "Micron MX", "aspect": 0.5355, "leds": [[25.2, 5.3]], "size": 6.5, "scale": 0.839, "year": 2019, "mm": [56.5, 105.5]},
    'fox-micron-rxplus': {"brand": "fox", "name": "Micron RX+", "aspect": 0.5321, "leds": [[25.1, 3.8], [73.1, 4.1]], "size": 8.0, "scale": 0.928, "year": 2017, "mm": [62.3, 116.8]},
    'nash-siren-r2': {"brand": "nash", "name": "Siren R2", "aspect": 0.3266, "leds": [[86, 43.5]], "size": 7, "scale": 0.981, "year": 2023, "mm": [40.3, 123.4]},
    'nash-siren-r4': {"brand": "nash", "name": "Siren R4", "aspect": 0.3367, "leds": [[17.6, 38.3], [82.4, 38.4]], "size": 7.4, "scale": 0.981, "year": 2021, "mm": [41.4, 123.4]},
    'nash-siren-r3': {"brand": "nash", "name": "Siren R3", "aspect": 0.3139, "leds": [[16.7, 42.6], [84.7, 42.6]], "size": 7.2, "scale": 0.981, "year": 2016, "mm": [38.8, 123.4]},
    'nash-siren-s5': {"brand": "nash", "name": "Siren S5", "aspect": 0.3935, "leds": [[73, 40.5], [84.5, 36]], "size": 7, "scale": 0.769, "year": 2015, "mm": [38.0, 96.7]},
    'sonik-herox': {"brand": "sonik", "name": "Herox", "aspect": 0.3582, "leds": [[14.7, 4], [84, 4]], "size": 9, "scale": 0.963, "year": 2024, "mm": [43.6, 121.2]},
    'sonik-gizmo-2': {"brand": "sonik", "name": "Gizmo 2", "aspect": 0.2887, "leds": [[17, 28], [83, 28]], "size": 12, "scale": 0.963, "year": 2023, "mm": [34.9, 121.2], "segs": [[7.09, 0.91, 13.5, 2.92], [7.09, 4.42, 13.5, 2.92], [7.09, 7.92, 13.5, 2.92], [7.09, 11.42, 13.5, 2.92], [7.09, 14.92, 13.5, 2.92], [79.41, 0.91, 13.5, 2.92], [79.41, 4.42, 13.5, 2.92], [79.41, 7.92, 13.5, 2.92], [79.41, 11.42, 13.5, 2.92], [79.41, 14.92, 13.5, 2.92]]},
    'sonik-gizmo': {"brand": "sonik", "name": "Gizmo", "aspect": 0.2605, "leds": [], "size": 14, "scale": 1.0, "year": 2019, "mm": [32.7, 125.8], "segs": [[7.43, 0.93, 10.86, 2.97], [7.43, 4.49, 10.86, 2.97], [7.43, 8.05, 10.86, 2.97], [7.43, 11.62, 10.86, 2.97], [7.43, 15.18, 10.86, 2.97], [84.38, 0.93, 10.29, 2.97], [84.38, 4.49, 10.29, 2.97], [84.38, 8.05, 10.29, 2.97], [84.38, 11.62, 10.29, 2.97], [84.38, 15.18, 10.29, 2.97]]},
    'sonik-sks': {"brand": "sonik", "name": "SKS", "aspect": 0.3209, "leds": [[12, 4.5], [82, 4.5]], "size": 8, "scale": 0.928, "year": 2018, "mm": [37.6, 116.8]},
    'att-atta': {"brand": "att", "name": "ATTa", "aspect": 0.3533, "leds": [], "roller": [33.04, 36.28, 35.71, 14.2, "data:image/png;base64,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"], "size": 22, "scale": 0.788, "year": 2025, "mm": [34.9, 99.1]},
    'att-atts': {"brand": "att", "name": "ATTs", "aspect": 0.4395, "leds": [], "roller": [31.19, 31.85, 35.78, 19.35, "data:image/png;base64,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"], "size": 24, "scale": 0.617, "year": 2014, "mm": [34.0, 77.6]},
  };
  const DEFAULT_ALARM = 'delkim-evr';
  const INITIAL_DEFAULT_ALARM = 'delkim-txid';   // predeterminada al instalar la app (TXI-D v2)
  const alarmOf = rod => ALARMS[rod.alarm] || ALARMS[DEFAULT_ALARM];

  /** Imagen de una alarma con sus LED, ajustada a una caja de alto máximo `h` y ancho máximo `maxW` (px). */
  function alarmHtml(id, h, maxW, hd) {
    const a = ALARMS[id] || ALARMS[DEFAULT_ALARM];
    // Todas a la misma escala real (referencia: el tornillo, que es igual en todas)
    const w = Math.min(maxW, h * (a.scale || 1) * a.aspect);
    const hh = w / a.aspect;
    const leds = a.leds.map(([x, y]) => `<span class="led" style="left:${x}%;top:${y}%;width:${a.size}%"></span>`).join('')
      // rodillo transparente que se ilumina entero (ATT)
      + (a.roller ? (([x, y, w, h, mask]) => `<span class="led-roller-glow" style="left:${x - w * .25}%;top:${y - h * .2}%;width:${w * 1.5}%;height:${h * 1.4}%"></span><span class="led-roller" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%;-webkit-mask-image:url(${mask});mask-image:url(${mask})"></span>`)(a.roller) : '')
      // LED cuadrados de los cuernos (Sonik Gizmo y Gizmo 2: 5 por cuerno)
      + (a.segs || []).map(([x, y, w, h]) => `<span class="led-seg" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"></span>`).join('')
      + (a.bars || []).map(([x, y, w, h]) => `<span class="led-bar" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"></span><span class="led-bar-glow" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"></span>`).join('');
    return `<span class="alarm-img" style="width:${w.toFixed(1)}px;height:${hh.toFixed(1)}px"><img src="img/alarms/${hd ? 'hd/' : ''}${id in ALARMS ? id : DEFAULT_ALARM}.png" alt="">${leds}</span>`;
  }

  const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

  /* ---------- Estado ---------- */

  const makeRod = (name, color, alarm = DEFAULT_ALARM) => ({
    id: newId(),
    name,
    color,
    alarm,                   // modelo de alarma (clave de ALARMS)
    status: 'idle',          // 'idle' | 'running' | 'paused'
    startedAt: null,         // timestamp del tramo en marcha
    accumulatedMs: 0,
    baits: [],               // cebo o combinación puesta (ids de BAITS, máx. 3)
    comboName: null,         // nombre de la combinación guardada, si se eligió una
    baitOffsetMs: 0,         // tiempo de caña en el agua cuando se puso el cebo
    baitAlerted: false,      // ya se avisó de que el cebo está agotado
    aroma: null              // aroma aplicado (id de state.aromas)
  });

  const defaultState = () => ({
    rods: [],                  // la primera vez no hay ninguna caña montada
    sessionId: null,           // id de la sesión en curso
    sessionName: '',           // nombre de la sesión en curso
    sessionStart: null,        // timestamp del primer INICIAR de la sesión
    sessions: [],              // sesiones terminadas: [{ id, name, start, end }]
    history: [],               // picadas: [{ id, sessionId, rodId, rod, rodName, rodColor, at, elapsedMs }]
    theme: 'system',           // 'light' | 'dark' | 'system' (al instalar: como el sistema)
    finishHintSeen: false,
    biteAskTime: true,         // registro diferido de picadas: activado de serie
    biteAskSet: true,
    alarmMuted: false,         // silenciar el pitido de las picadas
    sessionNotif: true,        // notificación fija de la sesión en curso        // al pulsar PICADA, preguntar hace cuánto fue
    defaultTone: 'mid',        // tono predeterminado del pitido (clave de ALARM_TONES): medio de serie
    toneDefaultSet: true,
    alarmHintSeen: false,
    tourSeen: false,           // tutorial visto u omitido
    uiMode: 'log',             // 'simple' (solo cronómetros) | 'log' (cuaderno de bitácora: todo)
    lastBackupAt: null,        // fecha de la última copia de seguridad guardada
    weather: null,             // último tiempo descargado (Open-Meteo)
    water: { body: 'medium', mode: 'auto', manual: null },   // tipo de agua y temperatura manual
    locationEnabled: false,    // el usuario ya activó la ubicación
    favBaits: [],              // cebos marcados como favoritos
    combos: [],                // combinaciones guardadas: [{ id, name, baits: [ids] }]
    aromas: [],                // aromas guardados: [{ id, name, type }]
    defaultAlarm: INITIAL_DEFAULT_ALARM,  // alarma predeterminada para las cañas nuevas (clave de ALARMS)
    defaultColor: '#22c55e',              // color de LED predeterminado: verde (null: uno distinto para cada caña)
    colorDefaultSet: true                 // desde la 3.9.12 el verde viene marcado de serie
  });

  let FIRST_RUN = false;
  try { FIRST_RUN = !localStorage.getItem(STORAGE_KEY); } catch (e) { /* nada */ }
  let state = load();

  /** Carga el estado desde localStorage, adaptando datos de versiones anteriores. */
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const data = JSON.parse(raw);
      const base = defaultState();

      let rods = Array.isArray(data.rods) ? data.rods.slice(0, MAX_RODS) : base.rods;
      rods = rods.map((r, i) => Object.assign(makeRod(`CAÑA ${i + 1}`, COLOR_ORDER[i % COLOR_ORDER.length]), r));
      // Cebos de la versión 1.6 que ahora se agrupan en uno genérico
      const aliases = window.BAIT_ALIASES || {};
      const resolve = id => { let x = id, n = 0; while (x && x in aliases && n++ < 3) x = aliases[x]; return x; };
      rods.forEach(r => {
        // Hasta la 1.9 cada caña tenía un solo cebo (r.bait)
        const ids = Array.isArray(r.baits) && r.baits.length ? r.baits : (r.bait ? [r.bait] : []);
        r.baits = [...new Set(ids.map(resolve).filter(Boolean))].slice(0, 3);
        delete r.bait;
        if (r.baits.length < 2) r.comboName = null;
      });
      if (Array.isArray(data.favBaits)) data.favBaits = [...new Set(data.favBaits.map(resolve).filter(Boolean))];

      const history = (Array.isArray(data.history) ? data.history : []).map(e => {
        // Registros antiguos: solo guardaban el número de caña
        if (!e.rodId && rods[e.rod - 1]) e.rodId = rods[e.rod - 1].id;
        if (!e.rodColor) e.rodColor = (rods.find(r => r.id === e.rodId) || {}).color || '#9ca3af';
        return e;
      });

      return {
        rods,
        sessionId: data.sessionId ?? (data.sessionStart ? newId() : null),
        sessionName: typeof data.sessionName === 'string' ? data.sessionName : '',
        sessionStart: data.sessionStart ?? null,
        sessions: Array.isArray(data.sessions) ? data.sessions : [],
        history,
        theme: ['light', 'dark', 'system'].includes(data.theme) ? data.theme : 'system',
        uiMode: data.uiMode === 'simple' ? 'simple' : 'log',
        finishHintSeen: !!data.finishHintSeen,
        biteAskTime: data.biteAskSet ? !!data.biteAskTime : true,   // hasta la 3.9.42 venía apagado: se activa una vez
        biteAskSet: true,
        alarmMuted: !!data.alarmMuted,
        sessionNotif: data.sessionNotif !== false,
        // Hasta la 3.9.27 no había tono predeterminado de serie: se marca el medio una vez
        defaultTone: ['xlow', 'low', 'mid', 'high', 'xhigh'].includes(data.defaultTone) ? data.defaultTone : (data.toneDefaultSet ? null : 'mid'),
        toneDefaultSet: true,
        alarmHintSeen: !!data.alarmHintSeen,
        tourSeen: !!data.tourSeen,
        lastBackupAt: data.lastBackupAt ?? null,
        weather: data.weather && data.weather.daily ? data.weather : null,
        water: Object.assign({ body: 'medium', mode: 'auto', manual: null }, data.water || {}),
        locationEnabled: !!data.locationEnabled,
        favBaits: Array.isArray(data.favBaits) ? data.favBaits : [],
        combos: (Array.isArray(data.combos) ? data.combos : [])
          .map(c => ({ ...c, baits: [...new Set((c.baits || []).map(resolve).filter(Boolean))] }))
          .filter(c => c.baits.length > 1),
        aromas: (Array.isArray(data.aromas) ? data.aromas : []).map(x => ({ id: x.id, name: x.name })),
        defaultAlarm: data.defaultAlarm === undefined ? INITIAL_DEFAULT_ALARM : (data.defaultAlarm in ALARMS ? data.defaultAlarm : null),
        // Hasta la 3.9.11 no había color predeterminado de serie: se marca el verde una vez
        defaultColor: !data.colorDefaultSet ? (ROD_COLORS.some(([, c]) => c === data.defaultColor) ? data.defaultColor : '#22c55e')
          : ROD_COLORS.some(([, c]) => c === data.defaultColor) ? data.defaultColor : null,
        colorDefaultSet: true
      };
    } catch (e) {
      console.warn('No se pudo leer el estado guardado', e);
      return defaultState();
    }
  }

  /** Guarda el estado completo. Se llama tras cada acción del usuario. */
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (e) { console.warn('No se pudo guardar', e); }
  }

  /* ---------- Utilidades de tiempo y formato ---------- */

  const now = () => Date.now();

  function elapsedOf(rod) {
    const running = rod.status === 'running' && rod.startedAt;
    return Math.max(0, rod.accumulatedMs + (running ? now() - rod.startedAt : 0));
  }

  const pad = n => String(n).padStart(2, '0');

  /** Formato HH:MM:SS (las horas pueden superar 99). */
  function fmt(ms) {
    const s = Math.floor(ms / 1000);
    return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  }

  /** Duración legible: "5 h 12 min" o "38 min". */
  function fmtDuration(ms) {
    const m = Math.round(ms / 60000);
    return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
  }

  const fmtClock = ts => new Date(ts).toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const fmtHM = ts => new Date(ts).toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' });
  const fmtDay = ts => new Date(ts).toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const fmtShortDate = ts => new Date(ts).toLocaleDateString(LOC, { day: '2-digit', month: '2-digit', year: 'numeric' });

  /** Convierte #rrggbb en rgba() con la opacidad indicada. */
  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
  }

  /** Variables CSS de color (para usar en style="..."). */
  const colorVars = c => `--rc:${c};--rc-soft:${rgba(c, .16)};--rc-glow:${rgba(c, .75)}`;

  /* ---------- Acciones de las cañas ---------- */

  function startRod(i) {
    const rod = state.rods[i];
    if (rod.status === 'running') return;
    rod.status = 'running';
    rod.startedAt = now();
    if (document.querySelector('.alarm-hint')) closeAlarmHint();
    const newSession = !state.sessionStart;
    if (!state.sessionStart) state.sessionStart = rod.startedAt;
    if (!state.sessionId) state.sessionId = newId();
    ensureSessionName();
    commit();
    if (newSession && !state.finishHintSeen) setTimeout(showFinishHint, 700);
  }

  /** La primera vez que empieza una sesión, señala el botón de terminarla. */
  function closeFinishHint() {
    const h = document.querySelector('.finish-hint');
    if (!h) return false;
    h.classList.remove('show'); setTimeout(() => h.remove(), 220);
    $('#finishBtn').classList.remove('spot');
    return true;
  }
  function showFinishHint() {
    if (document.querySelector('.finish-hint') || !state.sessionStart) return;
    state.finishHintSeen = true; commit();
    const btn = $('#finishBtn');
    const r = btn.getBoundingClientRect();
    const h = document.createElement('div');
    h.className = 'finish-hint';
    h.setAttribute('role', 'dialog');
    h.style.top = `${Math.round(r.bottom + 12)}px`;
    h.style.setProperty('--arrow-right', `${Math.round(window.innerWidth - r.right + r.width / 2 - 8)}px`);
    h.innerHTML = `<b>${T('La sesión ha empezado')}</b>
      <p>${T('Cuando acabes de pescar, pulsa el botón rojo para cerrar la sesión y guardarla en el historial con todas sus picadas.')}</p>
      <button class="btn btn-primary" data-hint="ok">${T('ENTENDIDO')}</button>`;
    document.body.appendChild(h);
    btn.classList.add('spot');
    requestAnimationFrame(() => h.classList.add('show'));
    h.addEventListener('click', e => { if (e.target.closest('[data-hint]')) closeFinishHint(); });
  }

  function pauseRod(i) {
    const rod = state.rods[i];
    if (rod.status !== 'running') return;
    rod.accumulatedMs = elapsedOf(rod);
    rod.startedAt = null;
    rod.status = 'paused';
    commit();
  }

  function resetRod(i) {
    const rod = state.rods[i];
    rod.status = 'idle';
    rod.startedAt = null;
    rod.accumulatedMs = 0;
    rod.baitOffsetMs = 0;
    rod.baitAlerted = false;
    commit();
  }

  /**
   * Sonido de alarma de picada: dos pitidos cortos en el mismo tono, como un
   * detector de picadas. Cada caña suena en un tono algo distinto.
   */
  let audioCtx = null;
  // Tonos del pitido (frecuencia base en Hz). «Medio» es el de siempre.
  const ALARM_TONES = [['xlow', 'Muy grave', 1150], ['low', 'Grave', 1480], ['mid', 'Medio', 1850], ['high', 'Agudo', 2300], ['xhigh', 'Muy agudo', 2800]];
  const toneBase = key => (ALARM_TONES.find(t => t[0] === key) || ALARM_TONES[2])[2];
  /* Sonido de cada marca, medido sobre grabaciones reales (frecuencia, timbre y ritmo):
     - Delkim: pitidos de timbre muy rico (picos en ~1400, 1670, 2780, 3280, 3900 y 5000 Hz) que alternan
               el tono dominante (~3280 / ~5000 Hz) y se aceleran según corre el hilo
               (160 → 70 → 45 → 25 ms); timbre rico, muy «zumbón».
     - Fox: zumbido de onda cuadrada de ~375 Hz con la resonancia del cono en ~1880 Hz; pitidos de ~90 ms.
     - Nash: tono casi puro de ~2745 Hz; pitidos cortos de ~46 ms que acaban en tono continuo.
     - Sonik: ~2590 Hz con su 2.º armónico y un trémolo marcado (10 Hz, 60 %); pitido corto y otro largo.
     - ATT (receptor ATTx): tono casi puro (grabado a ~3680 Hz; el medio se deja en 2900 Hz para que el
               agudo no se pase de lo que reproduce bien un altavoz de móvil); cae al 70 % tras el ataque; pitidos de 200 y 280 ms.
     Cada patrón: [múltiplo de frecuencia, ms sonando, ms de silencio]. */
  const SOUND_PROFILES = {
    // voces: parciales [múltiplo de la frecuencia base, intensidad]; patrón: [voz, ms sonando, ms de silencio]
    // Delkim TXi-D (grabación real): serie armónica de ~555 Hz con el 5.º armónico (~2775 Hz) dominante;
    // pitido suelto largo (~395 ms) y carrera de pulsos de ~25 ms cada ~38 ms que alternan dos tonos
    delkim: { base: 2774, vol: 0.2,
              tones: { xlow: 0.5, low: 0.7, mid: 1, high: 1.13, xhigh: 1.27 },   // Delkim: graves más graves y agudos más contenidos
              voices: [[[0.4, 0.3], [0.6, 0.1], [0.8, 0.06], [1, 1], [1.2, 0.19], [1.4, 0.36], [1.6, 0.24], [1.8, 0.12], [2, 0.13], [2.2, 0.06]],
                       // en carrera rápida alterna con este otro tono (serie de ~466 Hz, más brillante): el «trino» brusco de la Delkim
                       [[0.504, 0.162], [0.8399, 0.18], [1.0079, 0.54], [1.1759, 0.54], [1.3439, 0.33], [1.5119, 0.27], [1.6799, 0.54], [1.8479, 0.51], [2.0159, 0.18]]],
              pattern: [[0, 395, 260], [0, 60, 30], [0, 40, 22], [1, 30, 17], [0, 28, 17], [1, 28, 15], [0, 25, 13], [1, 25, 13], [0, 25, 13], [1, 25, 13], [0, 25, 13], [1, 25, 13], [0, 30, 0]] },
    fox:    { base: 375, vol: 0.24, voices: [[[1, 0.5], [2, 0.05], [3, 0.4], [5, 1], [7, 0.09], [9, 0.06]]],
              pattern: [[0, 90, 28], [0, 90, 28], [0, 95, 0]] },
    // Fox Micron RX+ (grabación de una carrera real): onda cuadrada de ~258 Hz con armónicos impares hasta el 13.º,
    // muy marcado el 7.º (~1810 Hz); pitido suelto ~95 ms; en carrera pulsos de ~23 ms cada ~52 ms
    foxrx:  { base: 258, vol: 0.16, voices: [[[1, 0.9], [3, 0.4], [5, 0.4], [7, 1], [9, 0.5], [11, 0.32], [13, 0.25]]],
              pattern: [[0, 95, 110], [0, 100, 0]] },
    nash:   { base: 2745, vol: 0.30, voices: [[[1, 1], [2, 0.02], [3, 0.008]]],
              pattern: [[0, 46, 60], [0, 46, 26], [0, 46, 26], [0, 280, 0]] },
    sonik:  { base: 2590, vol: 0.30, trem: [10, 0.6], voices: [[[1, 1], [2, 0.06], [1.61, 0.04]]],
              pattern: [[0, 70, 80], [0, 280, 0]] },
    att:    { base: 2900, vol: 0.30, decay: [0.7, 0.06], voices: [[[1, 1], [2, 0.09]]],
              pattern: [[0, 200, 150], [0, 280, 0]] }
  };
  const TONE_MULT = { xlow: 0.64, low: 0.8, mid: 1, high: 1.24, xhigh: 1.52 };
  function soundProfile(alarmId) {
    if (alarmId === 'fox-micron-rxplus') return SOUND_PROFILES.foxrx;
    const brand = (ALARMS[alarmId] || {}).brand;
    return SOUND_PROFILES[brand] || SOUND_PROFILES.delkim;
  }
  function getAudio() {
    if (!audioCtx) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* nada */ }   // iPhone: que suene aunque esté en silencio
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      try { const b = audioCtx.createBuffer(1, 1, 22050), src = audioCtx.createBufferSource(); src.buffer = b; src.connect(audioCtx.destination); src.start(0); } catch (e) { /* nada */ }
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  /** Programa un pitido de la marca en el instante t (voz vi, d segundos, frecuencia base f). */
  function scheduleBeep(ctx, prof, t, vi, d, f, dest) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(prof.vol, t + 0.003);
    if (prof.decay) {                                   // ataque fuerte y caída suave (ATT)
      g.gain.setTargetAtTime(prof.vol * prof.decay[0], t + 0.003, prof.decay[1]);
      g.gain.setValueAtTime(prof.vol * (prof.decay[0] + (1 - prof.decay[0]) * Math.exp(-(d - 0.009) / prof.decay[1])), t + d - 0.006);
    } else g.gain.setValueAtTime(prof.vol, Math.max(t + 0.003, t + d - 0.006));
    g.gain.linearRampToValueAtTime(0, t + d);
    let into = g;
    if (prof.trem) {                                    // trémolo (Sonik)
      const am = ctx.createGain(), lfo = ctx.createOscillator(), dep = ctx.createGain();
      am.gain.value = 1 - prof.trem[1] / 2; lfo.frequency.value = prof.trem[0]; dep.gain.value = prof.trem[1] / 2;
      lfo.connect(dep).connect(am.gain); lfo.start(t); lfo.stop(t + d + 0.02);
      am.connect(g); into = am;
    }
    g.connect(dest);
    prof.voices[vi % prof.voices.length].forEach(([h, a]) => {
      const fr = f * h;
      if (fr > 16000) return;
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine'; o.frequency.value = fr; og.gain.value = a;
      o.connect(og).connect(into); o.start(t); o.stop(t + d + 0.02);
    });
  }
  /** Salida común: filtro suave y volumen general. */
  function soundOut(ctx, level = 0.5) {
    const master = ctx.createGain(); master.gain.value = level;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 9000;
    lp.connect(master).connect(ctx.destination);
    return lp;
  }
  function biteSound(rodIndex = 0, toneKey = null, alarmId = null) {
    if (state.alarmMuted && !toneKey) return;          // silenciado (la prueba de tonos sí suena)
    try {
      const ctx = getAudio();
      const rod = state.rods[rodIndex] || {};
      const prof = soundProfile(alarmId || rod.alarm || state.defaultAlarm);
      // Tono elegido (o el predeterminado) dentro de la gama de ese modelo; sin tono, cada caña algo distinta
      const rodTone = toneKey || rod.tone || state.defaultTone;
      const mult = rodTone ? ((prof.tones || TONE_MULT)[rodTone] || 1) : 1 + (rodIndex % 6) * 0.075;
      const out = soundOut(ctx);
      let t = ctx.currentTime + 0.02;
      prof.pattern.forEach(([vi, on, off]) => {
        scheduleBeep(ctx, prof, t, vi, on / 1000, prof.base * mult, out);
        t += on / 1000 + off / 1000;
      });
    } catch (_) { /* sin audio disponible */ }
  }

  /* ---------- Simulador de carrera (para gastar bromas) ---------- */
  // Cuanto más tiempo se mantiene pulsada la alarma, más rápida es la carrera:
  // [ms sonando lento → rápido], [ms de silencio lento → rápido]
  const SIM_ALARMS = ['delkim-txid', 'fox-micron-rxplus', 'nash-siren-r4', 'sonik-gizmo-2', 'att-atta'];
  const SIM_RUN = {
    delkim: { on: [120, 25], gap: [150, 14], ramp: 800 },
    fox:    { on: [95, 23], gap: [110, 29], ramp: 900 },   // RX+: de pitidos sueltos a ~19 pulsos/s
    nash:   { on: [46, 46], gap: [160, 40], ramp: 500, sustain: 450 },   // un par de pitidos y luego tono continuo sin cortes
    sonik:  { on: [70, 70], gap: [160, 40], ramp: 500, sustain: 450 },   // como la Nash: tono continuo (con su temblor)
    att:    { on: [200, 200], gap: [160, 40], ramp: 500, sustain: 450 }   // pitido y luego tono continuo
  };
  /** Tono continuo de la marca hasta que se llame a la función que devuelve. */
  function sustainTone(ctx, prof, f, dest) {
    const t = ctx.currentTime + 0.005;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(prof.vol, t + 0.004);
    if (prof.decay) g.gain.setTargetAtTime(prof.vol * prof.decay[0], t + 0.004, prof.decay[1]);   // caída suave (ATT)
    g.connect(dest);
    let into = g;
    const oscs = [];
    if (prof.trem) {                                    // trémolo (Sonik)
      const am = ctx.createGain(), lfo = ctx.createOscillator(), dep = ctx.createGain();
      am.gain.value = 1 - prof.trem[1] / 2; lfo.frequency.value = prof.trem[0]; dep.gain.value = prof.trem[1] / 2;
      lfo.connect(dep).connect(am.gain); lfo.start(t); oscs.push(lfo);
      am.connect(g); into = am;
    }
    prof.voices[0].forEach(([h, a]) => {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f * h; og.gain.value = a;
      o.connect(og).connect(into); o.start(t); oscs.push(o);
    });
    return () => {
      const n = ctx.currentTime;
      g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0, n + 0.008);
      oscs.forEach(o => { try { o.stop(n + 0.02); } catch (e) { /* nada */ } });
    };
  }
  function openRunSim() {
    if (document.querySelector('.sim')) return;
    let color = state.defaultColor || '#22c55e';
    let simTone = state.defaultTone || 'mid';
    let simId = SIM_ALARMS[0];
    const el = document.createElement('div');
    el.className = 'sim';
    const toneBtns = () => ALARM_TONES.map(([k, n], ti) => `
      <button class="sim-tone${k === simTone ? ' on' : ''}" data-simtone="${k}" aria-label="${T(n)}">
        <span class="tone-bars">${[0, 1, 2, 3, 4].map(j => `<i class="${j <= ti ? 'on' : ''}" style="height:${30 + j * 17}%"></i>`).join('')}</span>
        <span>${T(n)}</span></button>`).join('');
    el.innerHTML = `
      <div class="sim-head">
        <div><h2>${T('Simulador de carrera')}</h2><p>${T('Mantén pulsada una alarma: cuanto más tiempo, más rápida es la carrera.')}</p></div>
        ${SIM_ONLY ? `<div class="sim-web-top">
          <button class="sim-x sim-theme" data-webtheme aria-label="Light / dark"><svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg><svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button>
          <a class="sim-x" href="/" aria-label="chronocarp.app"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></a></div>` : `<button class="sim-x" data-sim="close" aria-label="${T('Cerrar')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`}
      </div>
      <div class="sim-brands">${SIM_ALARMS.map(id => {
        const br = ALARM_BRANDS.find(x => x.id === ALARMS[id].brand);
        return `<button class="sim-brand${id === simId ? ' on' : ''}" data-simpick="${id}" aria-label="${br.name}"><img src="${br.logo}" alt="${br.name}"></button>`;
      }).join('')}</div>
      <div class="sim-stage"></div>
      <div class="sim-label">${T('Tono del pitido')}</div>
      <div class="sim-tones">${toneBtns()}</div>
      <div class="sim-label">${T('Color de los LED')}</div>
      <div class="sim-colors">${ROD_COLORS.map(([n, c]) => `<button class="sim-color${c === color ? ' on' : ''}" data-simcolor="${c}" style="background:${c}" aria-label="${n}"></button>`).join('')}</div>
      <button class="sim-prog" data-sim="prog"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg>${T('Programar carrera')}</button>${SIM_ONLY ? `
      <div class="sim-web">
        <p class="sim-web-vol">${T('Sube el volumen y quita el modo silencio.')}</p>
        <div class="sim-web-card">
          <a class="sim-web-get" href="https://github.com/Shazan17/chronocarp/releases" target="_blank" rel="noopener"><img src="icons/logo.png" alt=""><span><b>${T('Descarga Chronocarp para Android')}</b><small>${T('La app gratis para cronometrar tus cañas, apuntar picadas y descubrir qué cebos funcionan.')}</small></span></a>
          <button class="sim-web-x" data-webx aria-label="${T('Cerrar')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
        </div>
      </div>` : ''}`;
    document.body.appendChild(el);
    const stage = el.querySelector('.sim-stage');
    const drawAlarm = () => {
      const wide = SIM_ONLY && window.innerWidth >= 900;   // web en el ordenador: alarma más grande
      const h = Math.max(200, Math.min(wide ? 560 : 360, (stage.clientHeight - 40) * .84));
      const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)).join(',');
      stage.innerHTML = `<span class="sim-alarm" data-simalarm="${simId}" style="${colorVars(color)};--halo:${rgb}"><span class="sim-halo"></span>${alarmHtml(simId, h, wide ? 420 : Math.min(260, window.innerWidth - 80), true)}</span>
        <span class="sim-name">${ALARMS[simId].name}</span>`;
    };
    lockScroll();
    requestAnimationFrame(() => { drawAlarm(); el.classList.add('show'); });
    if (SIM_ONLY) {                                      // aviso flotante de descarga (móvil): se puede cerrar
      const card = el.querySelector('.sim-web-card');
      let closed = false; try { closed = sessionStorage.getItem('cc-web-cta') === '0'; } catch (e) { /* nada */ }
      if (closed && card) card.remove(); else el.classList.add('has-cta');
      const th = el.querySelector('[data-webtheme]');
      if (th) th.addEventListener('click', e => {
        e.stopPropagation();
        const light = !document.documentElement.classList.contains('light');
        document.documentElement.classList.toggle('light', light);
        try { localStorage.setItem('cc-theme', light ? 'light' : 'dark'); } catch (err) { /* nada */ }
      });
      const x = el.querySelector('[data-webx]');
      if (x) x.addEventListener('click', e => { e.stopPropagation(); card.remove(); el.classList.remove('has-cta'); try { sessionStorage.setItem('cc-web-cta', '0'); } catch (err) { /* nada */ } });
    }
    if (SIM_ONLY) { let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (!el.querySelector('.sim-alarm.lit')) drawAlarm(); }, 150); }); }

    let run = null;
    const stop = () => {
      if (!run) return;
      clearTimeout(run.timer); clearTimeout(run.offTimer); clearInterval(run.vibInt);
      if (run.sustainStop) run.sustainStop();
      try { if (navigator.vibrate) navigator.vibrate(0); } catch (e) { /* nada */ }
      const a = run.el;
      a.classList.remove('lit');
      a.classList.add('latch');                          // el LED queda encendido un rato, como en las de verdad
      clearTimeout(a._latch); a._latch = setTimeout(() => a.classList.remove('latch'), 6000);
      run = null;
    };
    const buzz = ms => { try { if (navigator.vibrate) navigator.vibrate(Math.min(ms, 60)); } catch (e) { /* nada */ } };
    const start = a => {
      stop();
      let ctx; try { ctx = getAudio(); } catch (e) { ctx = null; }
      const id = a.dataset.simalarm, prof = soundProfile(id), rp = SIM_RUN[ALARMS[id].brand];
      const out = ctx ? soundOut(ctx, 0.75) : null;
      const f = prof.base * ((prof.tones || TONE_MULT)[simTone] || 1);
      run = { el: a, t0: performance.now(), n: 0 };
      a.classList.remove('latch');
      const tick = () => {
        if (!run) return;
        if (rp.sustain && performance.now() - run.t0 >= rp.sustain) {   // tono continuo mientras se mantenga pulsado
          a.classList.add('lit');
          if (ctx) run.sustainStop = sustainTone(ctx, prof, f, out);
          run.vibInt = setInterval(() => buzz(35), 110);                 // vibración suave a pulsos (se corta al soltar)
          return;
        }
        const s = Math.min(1, (performance.now() - run.t0) / (rp.ramp || 2600));   // velocidad de la carrera
        const ease = 1 - Math.pow(1 - s, 2);
        const on = rp.on[0] + (rp.on[1] - rp.on[0]) * ease, gap = rp.gap[0] + (rp.gap[1] - rp.gap[0]) * ease;
        if (ctx) scheduleBeep(ctx, prof, ctx.currentTime + 0.005, on < 46 && run.n % 2 ? 1 : 0, on / 1000, f, out);   // los tonos alternan solo cuando la carrera ya va rápida
        run.n++;
        a.classList.add('lit');
        buzz(on);
        run.offTimer = setTimeout(() => a.classList.remove('lit'), on);
        run.timer = setTimeout(tick, on + gap);
      };
      tick();
    };
    /* Carreras automáticas (programadas): cada tipo con su forma y cada vez distinta */
    const rnd = (a, b) => a + Math.random() * (b - a);
    // Velocidades [ms desde el inicio, 0..1]. No tienen final: se van alargando hasta que el usuario la pare.
    const runKeys = kind => {
      const k = []; let t = 0;
      const add = (dt, sp) => { t += dt; k.push([t, sp]); };
      if (kind === 'carreron') {                        // arrancada a tope desde el primer pitido
        k.push([0, 0]); add(rnd(700, 1100), 0.02);      // un par de pitidos sueltos de aviso…
        add(rnd(150, 260), 1);                          // …y arrancada fuerte
      } else {                                          // carrera: avisa, arranca sin llegar a tope y la carpa va cambiando de ritmo
        k.push([0, 0]); add(rnd(600, 1100), 0.04);
        add(rnd(700, 1200), rnd(0.3, 0.42)); add(rnd(700, 1200), rnd(0.45, 0.56));
        if (Math.random() < 0.7) { add(rnd(500, 900), rnd(0.18, 0.26)); add(rnd(500, 900), rnd(0.24, 0.34)); }
      }
      const more = () => {
        if (kind === 'carreron') add(rnd(500, 1300), rnd(0.86, 1));
        else if (Math.random() < 0.2) add(rnd(500, 900), rnd(0.15, 0.25));   // la carpa afloja un momento
        else add(rnd(800, 1800), rnd(0.28, 0.56));
      };
      return { k, more };
    };
    const autoRun = (a, kind) => {
      stop();
      let ctx; try { ctx = getAudio(); } catch (e) { ctx = null; }
      const id = a.dataset.simalarm, prof = soundProfile(id), rp = SIM_RUN[ALARMS[id].brand];
      const out = ctx ? soundOut(ctx, 0.75) : null;
      const f = prof.base * ((prof.tones || TONE_MULT)[simTone] || 1);
      const me = run = { el: a, t0: performance.now(), n: 0 };
      a.classList.remove('latch');
      const beep = (on, vi) => {
        if (ctx) scheduleBeep(ctx, prof, ctx.currentTime + 0.005, vi, on / 1000, f, out);
        a.classList.add('lit'); buzz(on);
        clearTimeout(me.offTimer); me.offTimer = setTimeout(() => a.classList.remove('lit'), on);
      };
      if (kind === 'toque') {                           // toques sueltos y espaciados, en grupos, sin parar hasta que se cancele
        let left = 0;
        const next = () => {
          if (run !== me) return;
          let wait;
          if (left <= 0) { left = 2 + Math.floor(Math.random() * 3); wait = me.n ? rnd(4000, 10000) : 0; }
          else wait = rnd(1100, 2800);
          me.timer = setTimeout(() => {
            if (run !== me) return;
            beep(rp.on[0] * rnd(0.6, 1.1), 0); me.n++; left--;
            if (Math.random() < 0.25) { me.timer = setTimeout(() => { if (run !== me) return; beep(rp.on[0] * rnd(0.4, 0.7), 0); next(); }, rnd(140, 240)); return; }
            next();
          }, wait);
        };
        next();
        return;
      }
      const rk = runKeys(kind), keys = rk.k;
      const speed = t => {
        while (t >= keys[keys.length - 1][0]) rk.more();
        for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) {
          const [t0, s0] = keys[i - 1], [t1, s1] = keys[i];
          return s0 + (s1 - s0) * (t - t0) / (t1 - t0);
        }
        return keys[keys.length - 1][1];
      };
      const susOn = () => {
        if (me.sus) return; me.sus = true;
        clearTimeout(me.offTimer); a.classList.add('lit');
        if (ctx) me.sustainStop = sustainTone(ctx, prof, f, out);
        me.vibInt = setInterval(() => buzz(35), 110);
      };
      const susOff = () => {
        if (!me.sus) return; me.sus = false;
        if (me.sustainStop) { me.sustainStop(); me.sustainStop = null; }
        clearInterval(me.vibInt); me.vibInt = null;
        a.classList.remove('lit');
      };
      const tick = () => {
        if (run !== me) return;
        const sp = speed(performance.now() - me.t0);
        if (rp.sustain && sp >= 0.8) { susOn(); me.timer = setTimeout(tick, 60); return; }   // tono continuo
        if (me.sus) { susOff(); me.timer = setTimeout(tick, rnd(60, 120)); return; }
        const e = 1 - Math.pow(1 - sp, 2);
        const on = (rp.on[0] + (rp.on[1] - rp.on[0]) * e) * rnd(0.85, 1.15);
        let gap = (rp.gap[0] + (rp.gap[1] - rp.gap[0]) * e) * rnd(0.75, 1.3);
        if (sp < 0.15) gap *= 1 + 3 * (1 - sp / 0.15);   // al principio y al final, pitidos sueltos
        beep(on, on < 46 && me.n % 2 ? 1 : 0);
        me.n++;
        me.timer = setTimeout(tick, on + gap);
      };
      tick();
    };
    el.addEventListener('pointerdown', e => {
      const a = e.target.closest('[data-simalarm]');
      if (!a) return;
      e.preventDefault();
      try { a.setPointerCapture(e.pointerId); } catch (err) { /* nada */ }
      start(a);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => el.addEventListener(ev, stop));
    document.addEventListener('visibilitychange', stop);
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('click', e => {
      const pk = e.target.closest('[data-simpick]');
      if (pk) { stop(); simId = pk.dataset.simpick; el.querySelectorAll('.sim-brand').forEach(b => b.classList.toggle('on', b === pk)); drawAlarm(); return; }
      const tn = e.target.closest('[data-simtone]');
      if (tn) { simTone = tn.dataset.simtone; el.querySelector('.sim-tones').innerHTML = toneBtns(); return; }
      const c = e.target.closest('[data-simcolor]');
      if (c) { color = c.dataset.simcolor; el.querySelectorAll('.sim-color').forEach(b => b.classList.toggle('on', b === c)); const a = el.querySelector('.sim-alarm'); if (a) a.setAttribute('style', `${colorVars(color)};--halo:${[1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)).join(',')}`); return; }
      if (e.target.closest('[data-sim="prog"]')) { openProg(); return; }
      if (e.target.closest('[data-sim="close"]')) closeRunSim();
    });

    /* ---- Carrera programada: pantalla en negro y la alarma salta sola pasado un tiempo ---- */
    const PROG_DELAYS = [[15, '15 s'], [30, '30 s'], [60, '1 min'], [120, '2 min'], [300, '5 min'], [600, '10 min'], [0, 'Al azar']];
    const PROG_LENGTHS = [['toque', 'Toque'], ['carrera', 'Carrera'], ['carreron', 'Carrerón']];
    let progDelay = 60, progLen = 'carrera', prog = null;
    let wakeLock = null;
    const keepAwake = on => {
      try { if (nativeBridge && nativeBridge.setKeepAwake) { nativeBridge.setKeepAwake(on); return; } } catch (e) { /* nada */ }
      try {                                                // versión web: que la pantalla no se apague
        if (on && navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { wakeLock = l; }).catch(() => {});
        else if (!on && wakeLock) { wakeLock.release(); wakeLock = null; }
      } catch (e) { /* nada */ }
    };
    const openProg = () => {
      stop();
      const sh = document.createElement('div');
      sh.className = 'sim-sheet';
      const chips = () => `
        <div class="sim-sheet-card">
          <h3>${T('Programar carrera')}</h3>
          <p>${T('La pantalla se quedará en negro y la alarma sonará sola pasado el tiempo que elijas, hasta que la pares. Deja el móvil escondido cerca de tu compañero.')}</p>
          <div class="sim-vol"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg><span>${T('Recuerda subir el volumen al máximo: ¡a tu compañero le hará más ilusión!')}</span></div>
          <div class="sim-label">${T('Sonará dentro de')}</div>
          <div class="sim-chips">${PROG_DELAYS.map(([v, l]) => `<button class="sim-chip${v === progDelay ? ' on' : ''}" data-pdelay="${v}">${v ? l : T(l)}</button>`).join('')}</div>
          <div class="sim-label">${T('Duración')}</div>
          <div class="sim-chips three">${PROG_LENGTHS.map(([v, l]) => `<button class="sim-chip${v === progLen ? ' on' : ''}" data-plen="${v}">${T(l)}</button>`).join('')}</div>
          <div class="sim-sheet-btns"><button class="sim-btn" data-p="cancel">${T('Cancelar')}</button><button class="sim-btn main" data-p="go">${T('Empezar')}</button></div>
        </div>`;
      sh.innerHTML = chips();
      el.appendChild(sh);
      requestAnimationFrame(() => sh.classList.add('show'));
      const closeSh = () => { sh.classList.remove('show'); setTimeout(() => sh.remove(), 200); };
      sh.addEventListener('pointerdown', e => e.stopPropagation());
      sh.addEventListener('click', e => {
        e.stopPropagation();
        const d = e.target.closest('[data-pdelay]'), l = e.target.closest('[data-plen]');
        if (d) { progDelay = +d.dataset.pdelay; sh.innerHTML = chips(); return; }
        if (l) { progLen = l.dataset.plen; sh.innerHTML = chips(); return; }
        if (e.target === sh || e.target.closest('[data-p="cancel"]')) { closeSh(); return; }
        if (e.target.closest('[data-p="go"]')) { closeSh(); armProg(); }
      });
    };
    const fmtLeft = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
    const endProg = () => {
      if (!prog) return;
      clearTimeout(prog.fire); clearTimeout(prog.end); clearInterval(prog.cd);
      stop(); keepAwake(false);
      prog.ov.remove(); prog = null;
    };
    const armProg = () => {
      try { getAudio(); } catch (e) { /* nada */ }       // el audio se desbloquea ahora, con el toque
      const delay = (progDelay || (60 + Math.random() * 540)) * 1000;
      const ov = document.createElement('div');
      ov.className = 'sim-black';
      ov.innerHTML = `<div class="sim-black-cd"></div><div class="sim-black-hint">${T('Toca dos veces para cancelar')}</div>`;
      el.appendChild(ov);
      keepAwake(true);
      const at = Date.now() + delay;
      prog = { ov, at, lastTap: 0 };
      const cd = ov.querySelector('.sim-black-cd');
      const paint = () => { cd.textContent = progDelay ? fmtLeft(at - Date.now()) : '· · ·'; };
      paint(); prog.cd = setInterval(paint, 500);
      prog.fire = setTimeout(() => {
        clearInterval(prog.cd); cd.textContent = '';
        const a = el.querySelector('.sim-alarm');
        ov.querySelector('.sim-black-hint').textContent = T('Toca dos veces para parar');
        if (a) autoRun(a, progLen);
      }, delay);
      ov.addEventListener('pointerdown', e => {
        e.stopPropagation(); e.preventDefault();
        const t = Date.now();
        if (t - prog.lastTap < 450) endProg(); else prog.lastTap = t;
      });
      ov.addEventListener('pointerup', e => e.stopPropagation());
    };

    el._stop = () => { endProg(); stop(); document.removeEventListener('visibilitychange', stop); };
  }
  function closeRunSim() {
    const el = document.querySelector('.sim');
    if (!el || SIM_ONLY) return false;
    if (el._stop) el._stop();
    el.classList.remove('show');
    setTimeout(() => el.remove(), 220);
    unlockScroll();
    return true;
  }

  /** Registra una picada: fecha/hora, caña y tiempo que llevaba el montaje en el agua. */
  /*
   * Protección contra picadas falsas:
   *  - solo se puede registrar con la caña PESCANDO (tras una picada queda en pausa
   *    hasta que se pulse CONTINUAR o INICIAR al volver a lanzar);
   *  - se ignoran los toques repetidos en menos de 1,5 s;
   *  - si hubo otra picada en la misma caña hace menos de 1 min, se pide confirmación;
   *  - el aviso de la picada permite DESHACERLA.
   */
  const BITE_DEBOUNCE_MS = 1500;
  const BITE_CONFIRM_MS = 60000;
  const lastBiteTap = {};
  let biteBusy = false;

  /** Guarda una picada en la caña a la hora indicada y la deja en pausa. */
  function applyBite(rod, at) {
    const i = state.rods.indexOf(rod);
    if (!state.sessionId) state.sessionId = newId();
    const elapsed = Math.max(0, rod.accumulatedMs + (rod.startedAt ? Math.max(0, at - rod.startedAt) : 0));
    const entry = {
      id: newId(),
      sessionId: state.sessionId,
      rodId: rod.id,
      rod: i + 1,
      rodName: rod.name,
      rodColor: rod.color,
      at,
      elapsedMs: elapsed,
      baitName: rodBaits(rod).length ? rodBaitLabel(rod) : null,
      baitIds: rodBaits(rod).map(b => b.id),
      aromaName: (aromaById(rod.aroma) || {}).name || null,
      pressureTrend: state.weather ? trendKey(pressureTrend(state.weather)) : null,
      waterTemp: waterTemp().t
    };
    state.history.unshift(entry);
    state.history.sort((a, b) => b.at - a.at);
    // Con la picada se para el cronómetro de esa caña (queda en pausa)
    rod.accumulatedMs = elapsed;
    rod.startedAt = null;
    rod.status = 'paused';
    lastBiteNote = `¡Picada en ${rod.name} a las ${fmtHM(at)}!`;
    commit();
    return entry;
  }
  let lastBiteNote = '';

  /** Aplica las picadas marcadas desde la notificación (aunque la app estuviera cerrada). */
  function applyPendingActions() {
    const br = window.AndroidBridge;
    if (!br || !br.takePendingActions) return;
    let list = [];
    try { list = JSON.parse(br.takePendingActions() || '[]'); } catch (e) { list = []; }
    const done = [];
    list.sort((a, b) => a.at - b.at).forEach(a => {
      if (a.type !== 'bite') return;
      const rod = state.rods.find(r => r.id === a.rodId);
      if (!rod || rod.status !== 'running') return;
      applyBite(rod, a.at);
      done.push(rod);
    });
    if (!done.length) return;
    done.forEach(r => flashAlarm(r.id));
    // Las picadas recién registradas (la más reciente de cada caña), de la más antigua a la más nueva
    const ids = done.map(r => (state.history.find(e => e.rodId === r.id) || {}).id).filter(Boolean);
    const saveCatches = async () => {
      for (const id of ids) {
        const e = state.history.find(x => x.id === id);
        if (e && !e.catch) await catchDialog(e, { fromBite: true });
      }
    };
    if (ids.length === 1) {
      const e = state.history.find(x => x.id === ids[0]);
      const rod = done[0];
      const undo = { label: 'DESHACER', onClick: () => undoBite(rod.id, e.id) };
      toast(`Picada en ${rod.name} registrada desde la notificación a las ${fmtHM(e.at)}.`,
        isSimple() ? undo : [{ label: 'GUARDAR CAPTURA', onClick: saveCatches }, undo], 15000);
    } else {
      toast(`${ids.length} picadas registradas desde la notificación.`, isSimple() ? null : { label: 'GUARDAR CAPTURAS', onClick: saveCatches }, 15000);
    }
  }
  window.onNativeActions = () => { try { applyPendingActions(); } catch (e) { /* nada */ } };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) window.onNativeActions(); });

  /* ---------- Ruleta: ¿hace cuánto fue la picada? ---------- */
  const BITE_AGO_MIN = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 75, 90, 105, 120, 150, 180, 240, 300, 360];
  function agoLabel(m) {
    if (!m) return T('Ahora mismo');
    if (m < 60) return T('Hace {0} min', m);
    const h = Math.floor(m / 60), r = m % 60;
    return r ? T('Hace {0} h {1} min', h, r) : T('Hace {0} h', h);
  }
  /** Devuelve los milisegundos «hace cuánto» elegidos, o null si se cancela. */
  function biteTimePicker(rod) {
    const maxMin = Math.floor((now() - rod.startedAt) / 60000);
    const vals = BITE_AGO_MIN.filter(m => m <= maxMin);
    const ITEM = 48;
    return openModal({
      title: `¿Cuándo fue la picada en ${rod.name}?`,
      text: '',
      okLabel: 'REGISTRAR PICADA',
      custom: el => {
        let idx = 0;
        el.innerHTML = `
          <div class="wheel" style="${colorVars(rod.color)}">
            <div class="wheel-band"></div>
            <div class="wheel-list">${vals.map((m, k) => `<div class="wheel-item" data-k="${k}">${agoLabel(m)}</div>`).join('')}</div>
          </div>
          <div class="wheel-info"><b class="wheel-at"></b><span class="wheel-el"></span></div>`;
        const list = el.querySelector('.wheel-list');
        const items = [...list.children];
        const info = () => {
          const at = now() - vals[idx] * 60000;
          el.querySelector('.wheel-at').textContent = T('Picada a las {0}', fmtHM(at));
          el.querySelector('.wheel-el').textContent = T('{0} en el agua', fmt(Math.max(0, rod.accumulatedMs + at - rod.startedAt)));
        };
        let raf = null;
        const paint = () => {
          raf = null;
          const pos = list.scrollTop / ITEM;
          items.forEach((it, k) => {
            const d = Math.min(3, Math.abs(k - pos));
            it.style.opacity = (1 - d * .28).toFixed(2);
            it.style.transform = `scale(${(1 - d * .09).toFixed(3)}) rotateX(${((k - pos) * -18).toFixed(1)}deg)`;
            it.classList.toggle('on', d < .5);
          });
          const n = Math.max(0, Math.min(vals.length - 1, Math.round(pos)));
          if (n !== idx) { idx = n; info(); try { if (navigator.vibrate) navigator.vibrate(4); } catch (e) { /* nada */ } }
        };
        list.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(paint); }, { passive: true });
        list.addEventListener('click', e => {
          const it = e.target.closest('.wheel-item');
          if (it) list.scrollTo({ top: Number(it.dataset.k) * ITEM, behavior: 'smooth' });
        });
        info(); paint();
        return () => vals[idx] * 60000;
      }
    });
  }

  async function registerBite(i) {
    const rod = state.rods[i];
    if (!rod) return;
    const t = now();
    if (t - (lastBiteTap[rod.id] || 0) < BITE_DEBOUNCE_MS || biteBusy) return;   // doble toque
    lastBiteTap[rod.id] = t;
    if (rod.status === 'idle') {
      toast(`${rod.name} no está en el agua. Pulsa INICIAR primero.`);
      return;
    }
    const prev = state.history.find(e => e.rodId === rod.id);
    // En pausa también se puede marcar picada. Si la pausa viene de una picada ya registrada
    // (el cronómetro no ha vuelto a correr), se pide confirmación para no duplicarla.
    const pausedAfterBite = rod.status === 'paused' && prev && prev.sessionId === state.sessionId && Math.abs(prev.elapsedMs - rod.accumulatedMs) < 2000;
    if (prev && (t - prev.at < BITE_CONFIRM_MS || pausedAfterBite)) {
      biteBusy = true;
      const ago = t - prev.at;
      const ok = await confirmDialog('¿Otra picada en la misma caña?',
        pausedAfterBite
          ? `${rod.name} está en pausa desde la picada de las ${fmtHM(prev.at)}${ago < 3600000 ? ` (hace ${ago < 60000 ? `${Math.round(ago / 1000)} s` : `${Math.round(ago / 60000)} min`})` : ''}. ¿Ha habido otra picada? Si ha sido sin querer, cancela para no falsear las estadísticas.`
          : `Hace ${Math.round(ago / 1000)} s ya registraste una picada en ${rod.name}. Si ha sido sin querer, cancela para no falsear las estadísticas.`,
        'SÍ, REGISTRAR');
      biteBusy = false;
      if (!ok || rod.status === 'idle') return;
    }
    // Modo «elegir cuándo fue»: ruleta para indicar hace cuánto picó (solo con la caña pescando)
    let at = now();
    if (state.biteAskTime && rod.status === 'running' && rod.startedAt) {
      biteBusy = true;
      const off = await biteTimePicker(rod);
      biteBusy = false;
      if (off === null || rod.status !== 'running') return;
      at = Math.max(rod.startedAt, now() - off);
    }
    biteSound(i);
    const entry = applyBite(rod, at);
    flashAlarm(rod.id);
    if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
    const rodId = rod.id, entryId = entry.id;
    // La captura no se abre sola: el aviso ofrece guardarla (también se puede hacer luego desde el historial)
    const undo = { label: 'DESHACER', onClick: () => undoBite(rodId, entryId) };
    toast(`¡Picada en ${rod.name}! · ${fmt(entry.elapsedMs)} en el agua · cronómetro parado`, isSimple() ? undo : [
      { label: 'GUARDAR CAPTURA', onClick: () => { const e = state.history.find(x => x.id === entryId); if (e) catchDialog(e, { fromBite: true }); } },
      undo
    ], 12000);
  }

  /** Deshace una picada registrada por error: la borra y la caña sigue como si nada. */
  function undoBite(rodId, entryId) {
    const entry = state.history.find(e => e.id === entryId);
    if (!entry) return;
    state.history = state.history.filter(e => e.id !== entryId);
    lastBiteNote = '';
    const rod = state.rods.find(r => r.id === rodId);
    // Si la caña sigue en la pausa que puso la picada, vuelve a contar desde la picada
    if (rod && rod.status === 'paused' && rod.accumulatedMs === entry.elapsedMs) {
      rod.status = 'running';
      rod.startedAt = entry.at;
    }
    lastBiteTap[rodId] = 0;
    commit();
    toast(`Picada eliminada${rod ? ` · ${rod.name} sigue pescando` : ''}.`);
  }

  /**
   * Picadas duplicadas ya guardadas: misma caña y menos de 30 s después de la
   * anterior (típico de pulsar PICADA varias veces). Se conserva la primera.
   */
  const DUP_WINDOW_MS = 30000;
  function findDuplicateBites() {
    const byRod = {};
    state.history.forEach(e => { const k = `${e.sessionId || ''}|${e.rodId || e.rodName}`; (byRod[k] = byRod[k] || []).push(e); });
    const dups = [];
    Object.values(byRod).forEach(list => {
      list.sort((a, b) => a.at - b.at);
      let keep = list[0];
      for (let k = 1; k < list.length; k++) {
        if (list[k].at - keep.at < DUP_WINDOW_MS) dups.push(list[k].id);
        else keep = list[k];
      }
    });
    return dups;
  }

  async function cleanDuplicateBites() {
    const dups = findDuplicateBites();
    if (!dups.length) return;
    const ok = await confirmDialog('¿Limpiar picadas duplicadas?',
      `Se han encontrado ${dups.length} ${dups.length === 1 ? 'picada registrada' : 'picadas registradas'} menos de 30 s después de otra en la misma caña. Se borrarán y se conservará la primera de cada grupo.`,
      'LIMPIAR', true);
    if (!ok) return;
    const set = new Set(dups);
    state.history = state.history.filter(e => !set.has(e.id));
    commit();
    toast(`${dups.length} ${dups.length === 1 ? 'picada duplicada eliminada' : 'picadas duplicadas eliminadas'}.`);
  }

  /** Aviso con botón para limpiar duplicados (en historial y estadísticas). */
  function dupNoticeHtml() {
    const n = findDuplicateBites().length;
    return n ? `<div class="dup-notice"><span><b>${n} ${n === 1 ? 'picada parece duplicada' : 'picadas parecen duplicadas'}</b> (misma caña, menos de 30 s).</span><button class="btn btn-ghost" data-cleandups="1">LIMPIAR</button></div>` : '';
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-cleandups]')) cleanDuplicateBites(); });

  /** Primer color de la paleta que no esté usando ninguna caña. */
  function nextFreeColor() {
    const used = new Set(state.rods.map(r => r.color));
    return COLOR_ORDER.find(c => !used.has(c)) || COLOR_ORDER[state.rods.length % COLOR_ORDER.length];
  }

  /** Primer nombre "CAÑA N" que no esté repetido. */
  function nextFreeName() {
    const used = new Set(state.rods.map(r => r.name));
    let n = state.rods.length + 1;
    while (used.has(`CAÑA ${n}`)) n++;
    return `CAÑA ${n}`;
  }

  function addRod() {
    if (state.rods.length >= MAX_RODS) { toast(`Máximo ${MAX_RODS} cañas.`); return; }
    const prev = state.rods[state.rods.length - 1];
    const alarm = state.defaultAlarm in ALARMS ? state.defaultAlarm : (prev ? prev.alarm : DEFAULT_ALARM);
    state.rods.push(makeRod(nextFreeName(), state.defaultColor || nextFreeColor(), alarm));
    commit();
    const last = rodsEl.lastElementChild;
    if (last) last.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function removeRod(i) {
    if (state.rods.length <= MIN_RODS) return;
    state.rods.splice(i, 1);
    commit();
  }

  /** Pone todos los cronómetros a cero y deja la app lista para una sesión nueva. */
  function clearSession() {
    state.rods.forEach(r => { r.status = 'idle'; r.startedAt = null; r.accumulatedMs = 0; r.baitOffsetMs = 0; r.baitAlerted = false; });
    state.sessionStart = null;
    state.sessionId = null;
    state.sessionNameAuto = false;
    lastBiteNote = '';
    state.sessionName = '';
  }

  const defaultSessionName = () => `${T('SESIÓN').toUpperCase()} ${fmtShortDate(state.sessionStart || now())}`;

  /** Nombre automático de la sesión: lugar (si hay ubicación) y día, p. ej. "BUENDÍA · 3 DIC". */
  function autoSessionName() {
    const day = new Date(state.sessionStart || now()).toLocaleDateString(LOC, { day: 'numeric', month: 'short' }).replace('.', '').toUpperCase();
    const place = state.weather && state.weather.place ? state.weather.place.split(',')[0].trim().toUpperCase() : '';
    return (place ? `${place} · ${day}` : `${T('SESIÓN').toUpperCase()} ${day}`).slice(0, 40);
  }
  /** Pone el nombre automático si la sesión no tiene uno puesto por el usuario. */
  function ensureSessionName() {
    if (!state.sessionStart) return;
    if (!state.sessionName || state.sessionNameAuto) {
      const n = autoSessionName();
      if (n !== state.sessionName) { state.sessionName = n; state.sessionNameAuto = true; return true; }
    }
    return false;
  }

  function commit() { save(); render(); syncBaitAlarms(); try { gcPhotos(); } catch (e) { /* aún no está listo */ } }

  /* ---------- Interfaz: cañas ---------- */

  const $ = SIM_ONLY ? sel => document.querySelector(sel) || document.createElement('div') : sel => document.querySelector(sel);   // en la web del simulador no existe el resto de la app
  const rodsEl = $('#rods');

  const ICONS = {
    play:  '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l12-7.5z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14" stroke-width="3.2"/></svg>',
    fish:  '<svg viewBox="0 0 24 24"><path d="M3 12c3-4 7-6 11-6 3 0 5 2 6 6-1 4-3 6-6 6-4 0-8-2-11-6Z"/><path d="M3 12 1 9m2 3-2 3"/><circle cx="16" cy="11" r="1" fill="currentColor"/></svg>',
    pen:   '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/></svg>',
    reset: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    thermo: '<svg viewBox="0 0 24 24"><path d="M10 13.5V5a2 2 0 1 1 4 0v8.5a4 4 0 1 1-4 0Z"/><path d="M12 9v7"/></svg>',
    pin:   '<svg viewBox="0 0 24 24"><path d="M12 21s-6-5.3-6-11a6 6 0 1 1 12 0c0 5.7-6 11-6 11Z"/><circle cx="12" cy="10" r="2"/></svg>',
    drop:  '<svg viewBox="0 0 24 24"><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z"/><path d="M9.5 15a2.5 2.5 0 0 0 2.5 2.5"/></svg>',
    share: '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8 15.8 6.2M8.2 13.2l7.6 4.6"/></svg>',
    hook:  '<svg viewBox="0 0 24 24"><path d="M15 3v9a5 5 0 0 1-10 0v-2l3 3"/><circle cx="15" cy="3" r="1"/></svg>'
  };

  const STATUS_LABEL = { idle: 'FUERA DEL AGUA', running: 'PESCANDO', paused: 'PAUSADA' };

  /** Dibuja las tarjetas de todas las cañas. */
  function renderRods() {
    const single = state.rods.length <= MIN_RODS;
    rodsEl.innerHTML = state.rods.map((rod, i) => {
      const main = rod.status === 'idle'
        ? `<button class="btn btn-primary" data-act="main">${ICONS.play} INICIAR</button>`
        : rod.status === 'running'
          ? `<button class="btn btn-pause" data-act="main">${ICONS.pause} PAUSAR</button>`
          : `<button class="btn btn-resume" data-act="main">${ICONS.play} CONTINUAR</button>`;
      return `
      <article class="rod ${rod.status}" data-i="${i}" data-id="${rod.id}" style="${colorVars(rod.color)}">
        <div class="alarm-col">
          <button class="alarm" data-act="alarm" aria-label="Cambiar alarma y color de ${escapeHtml(rod.name)}">
            ${alarmHtml(rod.alarm, 150, 82)}
          </button>
        </div>
        <div class="rod-body">
          <button class="rod-name" data-act="rename" aria-label="Cambiar nombre"><span>${escapeHtml(rod.name)}</span>${ICONS.pen}</button>
          <div class="rod-head">
            <span class="badge">${STATUS_LABEL[rod.status]}</span>
            <button class="reset-btn" data-act="reset" aria-label="Reiniciar cronómetro"${rod.status === 'idle' && rod.accumulatedMs === 0 ? ' disabled' : ''}>${ICONS.reset}</button>
            <button class="del-btn" data-act="delete" aria-label="Eliminar caña"${single ? ' disabled' : ''}>${ICONS.trash}</button>
          </div>
          ${baitRowHtml(rod)}
          ${aromaRowHtml(rod)}
          <div class="rod-time" aria-live="off">${fmt(elapsedOf(rod))}</div>
          <div class="rod-actions">
            ${main}
            <button class="btn btn-bite" data-act="bite"${rod.status === 'idle' ? ' disabled' : ''}>${ICONS.fish} PICADA</button>
          </div>
        </div>
      </article>`;
    }).join('');

    // Animaciones: entrada de cañas nuevas, cambio de estado y cebo cambiado
    [...rodsEl.children].forEach((card, i) => {
      const rod = state.rods[i];
      if (!knownRods) { card.classList.add('enter'); card.style.setProperty('--d', `${i * 70}ms`); }
      else if (!knownRods.has(rod.id)) card.classList.add('enter');
      else if (prevStatus[rod.id] && prevStatus[rod.id] !== rod.status) card.classList.add('changed');
      if (baitSwap.has(rod.id)) { const r = card.querySelector('.bait-row'); if (r) r.classList.add('swap'); }
      prevStatus[rod.id] = rod.status;
    });
    baitSwap.clear();
    knownRods = new Set(state.rods.map(r => r.id));
    if (!state.rods.length) rodsEl.innerHTML = `
      <div class="rods-empty" style="${colorVars(state.defaultColor || '#22c55e')}">
        <span class="empty-alarm" style="${colorVars(state.defaultColor || '#22c55e')}">${alarmHtml(state.defaultAlarm in ALARMS ? state.defaultAlarm : DEFAULT_ALARM, 110, 80)}</span>
        <strong>Sin cañas montadas</strong>
        <span class="empty-sub">Añade tus cañas para empezar a cronometrar, controlar los cebos y apuntar las picadas.</span>
        ${state.sessionStart ? `<span class="empty-session"><i class="live-dot"></i>La sesión sigue en curso · <b class="empty-session-time">${fmt(now() - state.sessionStart)}</b></span>` : ''}
        <button class="btn btn-primary empty-add" data-empty="add"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg> AÑADIR CAÑA</button>
        ${state.sessionStart ? '<button class="btn empty-finish" data-empty="finish">TERMINAR SESIÓN</button>' : ''}
      </div>`;

    $('#addRodBtn').hidden = !state.rods.length || state.rods.length >= MAX_RODS;
    syncSessionNotif();
    renderNotifWarn();
    $('#rodCount').textContent = `${state.rods.length}/${MAX_RODS}`;
    if (!state.alarmHintSeen) maybeAlarmHint();
  }

  /* ---------- Aviso la primera vez: tocar la alarma para cambiarla ---------- */
  let alarmHintTimer = null;
  function maybeAlarmHint() {
    if (document.querySelector('.alarm-hint')) { placeAlarmHint(); return; }
    clearTimeout(alarmHintTimer);
    alarmHintTimer = setTimeout(() => {
      if (state.alarmHintSeen || !state.rods.length || state.sessionStart || document.querySelector('.alarm-hint, .welcome, .finish-hint, .tour') || (TOUR_ENABLED && FIRST_RUN && !state.tourSeen)) return;
      if (!$('#viewRods').classList.contains('active') || !$('#modal').hidden) return;
      showAlarmHint();
    }, 900);
  }
  function placeAlarmHint() {
    const h = document.querySelector('.alarm-hint');
    const a = rodsEl.querySelector('.rod .alarm');
    if (!h || !a) return;
    const r = a.getBoundingClientRect(), card = a.closest('.rod').getBoundingClientRect();
    h.style.top = `${Math.round(r.bottom + window.scrollY + 14)}px`;
    h.style.left = `${Math.round(card.left + 6)}px`;
    h.style.setProperty('--arrow-x', `${Math.round(r.left + r.width / 2 - card.left - 6 - 8)}px`);
    h.style.setProperty('--rc', getComputedStyle(a.closest('.rod')).getPropertyValue('--rc') || '#22c55e');
  }
  function showAlarmHint() {
    const h = document.createElement('div');
    h.className = 'alarm-hint';
    h.setAttribute('role', 'status');
    h.innerHTML = `<b>${T('Personaliza tu alarma')}</b>
      <p>${T('Toca la alarma para elegir marca, modelo y color de los LED.')}</p>
      <button class="btn btn-primary" data-ah="ok">${T('ENTENDIDO')}</button>`;
    document.body.appendChild(h);
    placeAlarmHint();
    // La alarma pita y enciende sus LED mientras sale el aviso
    const first = state.rods[0];
    if (first) {
      // Solo parpadean los LED (sin la sacudida de la tarjeta de las picadas)
      const card = rodsEl.querySelector(`[data-id="${first.id}"]`);
      if (card) { card.classList.add('bite-flash'); setTimeout(() => card.classList.remove('bite-flash'), 2400); }
      biteSound(0);
    }
    requestAnimationFrame(() => h.classList.add('show'));
    h.addEventListener('click', e => { if (e.target.closest('[data-ah]')) closeAlarmHint(); });
    // Tocar cualquier otra parte también lo cierra (y la pulsación sigue su curso)
    setTimeout(() => document.addEventListener('pointerdown', function off(e) {
      if (e.target.closest('.alarm-hint') || !document.querySelector('.alarm-hint')) { if (!document.querySelector('.alarm-hint')) document.removeEventListener('pointerdown', off, true); return; }
      document.removeEventListener('pointerdown', off, true);
      closeAlarmHint();
    }, true), 0);
  }
  function closeAlarmHint() {
    const h = document.querySelector('.alarm-hint');
    if (!state.alarmHintSeen) { state.alarmHintSeen = true; save(); }
    if (!h) return false;
    h.classList.remove('show'); setTimeout(() => h.remove(), 250);
    return true;
  }
  window.addEventListener('resize', () => placeAlarmHint());

  let knownRods = null;                 // ids ya dibujados (para animar solo las cañas nuevas)
  const prevStatus = {};                // último estado dibujado de cada caña
  const baitSwap = new Set();           // cañas a las que se acaba de cambiar el cebo
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /** Hace parpadear los LED de la alarma de una caña (al registrar picada). */
  function flashAlarm(rodId) {
    const card = rodsEl.querySelector(`[data-id="${rodId}"]`);
    if (!card) return;
    card.classList.add('bite-flash', 'bite-anim');
    setTimeout(() => card.classList.remove('bite-flash', 'bite-anim'), 2400);
  }

  /** Si el nombre no cabe, se desplaza en bucle (marquesina); si cabe, queda fijo. */
  function fitSessionName() {
    const el = $('#sessionName');
    const text = el.dataset.text || '';
    el.classList.remove('marquee');
    el.textContent = text;
    if (!state.sessionName || el.scrollWidth <= el.clientWidth + 1) return;
    const safe = escapeHtml(text);
    el.innerHTML = `<span class="marquee-track"><span>${safe}</span><span aria-hidden="true">${safe}</span></span>`;
    el.classList.add('marquee');
    const w = el.querySelector('.marquee-track > span').offsetWidth;
    el.style.setProperty('--mq-dist', `-${w}px`);
    el.style.setProperty('--mq-dur', `${Math.max(6, w / 32 + 2.5)}s`);
  }
  let fitTimer;
  window.addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(fitSessionName, 150); });

  function renderSession() {
    const nameEl = $('#sessionName');
    const text = state.sessionName || 'Sin nombre';
    if (nameEl.dataset.text !== text) {
      nameEl.dataset.text = text;
      nameEl.textContent = text;
      requestAnimationFrame(fitSessionName);
    }
    nameEl.classList.toggle('unnamed', !state.sessionName);
    const live = !!state.sessionStart;
    $('#sessionState').textContent = live ? 'En curso' : 'Sin empezar';
    $('.topbar').classList.toggle('live', live);
  }

  function render() {
    renderSession();
    renderConditions();
    renderRods();
    tick();
    renderHistory();
    renderStats();
  }

  /** Refresca solo los números (cronómetros y sesión). */
  function tick() {
    state.rods.forEach((rod, i) => {
      const card = rodsEl.children[i];
      if (!card) return;
      card.querySelector('.rod-time').textContent = fmt(elapsedOf(rod));
      updateBaitRow(card, rod);
    });
    checkBaitExpiry();
    $('#sessionTime').textContent = state.sessionStart ? fmt(now() - state.sessionStart) : '00:00:00';
    const est = document.querySelector('.empty-session-time');
    if (est && state.sessionStart) est.textContent = fmt(now() - state.sessionStart);
  }

  rodsEl.addEventListener('click', async e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const i = Number(btn.closest('.rod').dataset.i);
    const rod = state.rods[i];
    if (!rod) return;

    switch (btn.dataset.act) {
      case 'main':
        rod.status === 'running' ? pauseRod(i) : startRod(i);   // INICIAR / PAUSAR / CONTINUAR
        break;
      case 'bite':
        registerBite(i);
        break;
      case 'bait':
        openBait(rod);
        break;
      case 'aroma':
        openAroma(rod);
        break;
      case 'reset':
        if (await confirmDialog(`¿Reiniciar ${rod.name}?`, `El cronómetro (${fmt(elapsedOf(rod))}) volverá a cero. Las otras cañas no se verán afectadas.`, 'REINICIAR')) resetRod(i);
        break;
      case 'delete': {
        const extra = rod.status !== 'idle' ? ` Su cronómetro (${fmt(elapsedOf(rod))}) se perderá.` : '';
        if (await confirmDialog(`¿Eliminar ${rod.name}?`, `La caña desaparecerá de la pantalla.${extra} Sus picadas se conservan en el historial.`, 'ELIMINAR', true)) {
          const idx = state.rods.findIndex(r => r.id === rod.id);
          if (idx >= 0) {
            const card = rodsEl.querySelector(`[data-id="${rod.id}"]`);
            if (card) {
              card.style.height = `${card.offsetHeight}px`;
              void card.offsetHeight;
              card.classList.add('leaving');
              await sleep(300);
            }
            removeRod(state.rods.findIndex(r => r.id === rod.id));
            if (!state.rods.length && state.sessionStart) {
              await sleep(250);
              const nm = state.sessionName ? `«${state.sessionName}»` : 'actual';
              const end = await openModal({
                title: 'La sesión continúa',
                text: `Has quitado todas las cañas, pero la sesión ${nm} sigue en curso (${fmt(now() - state.sessionStart)}) y el tiempo sigue contando. Puedes seguir y montar cañas nuevas, o terminarla ahora.`,
                okLabel: 'TERMINAR SESIÓN', cancelLabel: 'SEGUIR LA SESIÓN'
              });
              if (end !== null && end !== false) $('#finishBtn').click();
            }
          }
        }
        break;
      }
      case 'alarm': {
        closeAlarmHint();
        const res = await alarmDialog(rod);
        if (res) { rod.alarm = res.alarm; rod.color = res.color; if (res.tone) rod.tone = res.tone; commit(); }
        break;
      }
      case 'rename': {
        const name = await promptDialog('Nombre de la caña', 'Por ejemplo: IZQUIERDA, BOYA, CERCA…', rod.name);
        if (name !== null) {
          rod.name = name.trim().toUpperCase().slice(0, 24) || `CAÑA ${i + 1}`;
          commit();
        }
        break;
      }
    }
  });

  $('#addRodBtn').addEventListener('click', addRod);
  rodsEl.addEventListener('click', e => {
    if (e.target.closest('[data-empty="add"]')) addRod();
    else if (e.target.closest('[data-empty="finish"]')) $('#finishBtn').click();
  });

  /* ---------- Notificación fija "Sesión en curso" ---------- */
  let notifOn = null;            // lo que dice Android: true / false (null = sin puente)
  function renderNotifWarn() {
    const el = $('#notifWarn');
    const br = window.AndroidBridge;
    if (br && br.notificationsEnabled) { try { notifOn = !!br.notificationsEnabled(); } catch (e) { /* nada */ } }
    const show = notifOn === false && !!state.sessionStart && state.sessionNotif !== false;
    el.hidden = !show;
    if (show && !el.innerHTML) el.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0M3 3l18 18"/></svg>
      <span><b>Notificaciones desactivadas</b>Sin ellas no verás la sesión en curso ni los botones de picada fuera de la app.</span>
      <button class="btn btn-primary" data-notif="on">ACTIVAR</button>`;
  }
  $('#notifWarn').addEventListener('click', e => {
    if (!e.target.closest('[data-notif]')) return;
    const br = window.AndroidBridge;
    if (br && br.enableNotifications) br.enableNotifications();
  });
  window.onNotifPermission = v => {
    notifOn = v === 'on';
    if (notifOn) { lastSessionNotif = null; syncSessionNotif(); }
    renderNotifWarn();
  };

  let lastSessionNotif = null;
  function syncSessionNotif() {
    const br = window.AndroidBridge;
    if (!br || !br.setSessionNotification) return;
    const active = !!state.sessionStart && state.sessionNotif !== false;
    let data = { active: false };
    if (active) {
      const total = state.rods.length;
      const fishing = state.rods.filter(r => r.status === 'running').length;
      const bites = state.history.filter(h => h.sessionId === state.sessionId).length;
      const minute = t => Math.round(t / 60000) * 60000;      // horas redondeadas: la notificación no cambia cada segundo
      const rods = state.rods.map(r => {
        const o = { id: r.id, name: r.name, color: r.color, status: r.status };
        if (r.status === 'running') {
          o.since = Math.round(now() - elapsedOf(r));
          const st = isSimple() ? null : baitStatus(r);
          o.detail = isSimple() ? T('Pescando') : !st ? `${T('Pescando')} · ${T('sin cebo elegido')}`
            : st.remaining > 0 ? `${T(st.label)} · ${T('cambio a las {0}', fmtHM(minute(now() + st.remaining)))}`
            : `${T(st.label)} · ${T('cebo agotado')}`;
        } else if (r.status === 'paused') {
          o.elapsed = Math.round(r.accumulatedMs);
          const lastRodBite = state.history.find(h => h.rodId === r.id && h.sessionId === state.sessionId);
          o.detail = lastRodBite && Math.abs(lastRodBite.elapsedMs - r.accumulatedMs) < 2000
            ? `${T('Picada a las {0}', fmtHM(lastRodBite.at))} · ${T('en pausa')}` : T('En pausa');
        } else o.detail = T('Fuera del agua');
        return o;
      });
      const wt = waterTemp();
      const w = state.weather, c = w && w.current;
      let weather = '';
      if (c && !isSimple()) {
        const tr = pressureTrend(w);
        weather = [
          `${fmtNum(c.temperature_2m, 0)}°`,
          `${fmtNum(c.pressure_msl, 0)} hPa${tr === null ? '' : tr < -0.8 ? ' ↓' : tr > 0.8 ? ' ↑' : ' ='}`,
          `${fmtNum(c.wind_speed_10m, 0)} km/h ${compass(c.wind_direction_10m)}`,
          T(WEATHER_CODES[c.weather_code] || '')
        ].filter(Boolean).join('  ·  ');
      }
      const act = isSimple() ? null : activityNow();
      const best = act ? bestWindow(activityForecast(12)) : null;
      const lastBite = state.history.find(h => h.sessionId === state.sessionId);
      data = {
        active: true,
        title: state.sessionName || T('Sesión en curso'),
        start: state.sessionStart,
        total, fishing, bites, rods,
        water: isSimple() ? (lastBite ? fmtHM(lastBite.at) : '—') : wt.t !== null ? `${fmtNum(wt.t)}°` : '—',
        weather,
        actScore: act ? act.score : null,
        actColor: act ? activityColor(act.score) : null,
        activity: act ? `${T(act.label)}${best ? ` · ${T('mejor franja {0}–{1}', fmtHM(best.from), fmtHM(best.to))}` : ''}` : '',
        // textos de la notificación nativa en el idioma del móvil
        lbl: { dur: T('Duración'), rods: T('Cañas'), bites: T('Picadas'), water: isSimple() ? T('Última picada') : T('Agua'), act: T('Actividad'), weather: T('Tiempo'),
               last: T('Última picada'), rodsTitle: T('Cañas'), condTitle: T('Condiciones'), sub: T('En curso'), bite: T('Picada'),
               biteAt: R('Picada a las {0}'), paused: T('en pausa'), more1: R('+ {0} caña más'), more: R('+ {0} cañas más'), none: T('Sin cañas montadas'),
               fishingOf: R('{0}/{1} pescando'), bite1: R('{0} picada'), biteN: R('{0} picadas') },
        lastBite: lastBite ? `${lastBite.rodName} · ${fmtHM(lastBite.at)}` : ''
      };
    }
    const sig = JSON.stringify(data);
    if (sig === lastSessionNotif) return;
    if (active && (!lastSessionNotif || !JSON.parse(lastSessionNotif).active)) setTimeout(askNotificationPermission, 0);
    lastSessionNotif = sig;
    try { br.setSessionNotification(sig); } catch (e) { /* sin puente */ }
  }

  /* ---------- Sesión: nombre y terminar ---------- */

  $('#sessionBtn').addEventListener('click', async () => {
    const name = await promptDialog('Nombre de la sesión', 'Por ejemplo: EMBALSE DE BUENDÍA, NOCHE EN EL RÍO…', state.sessionName || defaultSessionName(), 40);
    if (name === null) return;
    state.sessionName = name.trim().slice(0, 40);
    state.sessionNameAuto = false;          // ya lo ha puesto el usuario: no se toca más
    commit();
  });

  $('#finishBtn').addEventListener('click', async () => {
    closeFinishHint();
    const active = state.sessionStart || state.history.some(e => e.sessionId && e.sessionId === state.sessionId);
    if (!active) {
      toast('No hay ninguna sesión en marcha. Pulsa INICIAR en una caña para empezar.');
      return;
    }
    const bites = state.history.filter(e => e.sessionId === state.sessionId).length;
    const bitesTxt = `${bites} ${bites === 1 ? 'picada' : 'picadas'}`;
    const name = await openModal({
      title: 'Terminar sesión',
      text: `Guárdala con su fecha y ${bitesTxt} en el historial, o descártala. En los dos casos los cronómetros volverán a cero.`,
      okLabel: 'GUARDAR', input: state.sessionName || defaultSessionName(), maxLength: 40,
      extra: { label: 'DESCARTAR SIN GUARDAR', value: DISCARD }
    });
    if (name === null) return;
    if (name === DISCARD) {
      const msg = bites
        ? `No se guardará en el historial y se borrarán sus ${bitesTxt}. Todos los cronómetros volverán a cero. No se puede deshacer.`
        : 'No se guardará en el historial. Todos los cronómetros volverán a cero.';
      if (!await confirmDialog('¿Descartar la sesión?', msg, 'DESCARTAR', true)) return;
      const id = state.sessionId;
      if (id) state.history = state.history.filter(e => e.sessionId !== id);
      clearSession();
      commit();
      toast('Sesión descartada.');
      return;
    }
    const end = now();
    state.sessions.unshift({
      id: state.sessionId || newId(),
      name: name.trim().slice(0, 40) || defaultSessionName(),
      start: state.sessionStart || end,
      end,
      waterTemp: waterTemp().t,
      place: state.weather ? state.weather.place || '' : '',
      weather: weatherSnapshot()
    });
    const savedId = state.sessions[0].id;
    const bolo = bites === 0 ? { ...state.sessions[0], rods: state.rods.length } : null;
    clearSession();
    commit();
    if (bolo && bolo.end - bolo.start >= BOLO_MIN_MS) { showBoloDiploma(bolo); return; }   // diploma de bolo
    toast('Sesión guardada en el historial.', { label: 'COMPARTIR', onClick: () => shareSession(savedId) });
  });

  /* =========================================================
     Capturas: especie, tipo de carpa, peso y foto de cada picada
     ========================================================= */

  const SPECIES = ['Carpa', 'Amur', 'Siluro', 'Barbo', 'Tenca', 'Esturión', 'Otra'];
  const CARP_TYPES = ['Común', 'Espejo', 'Royal', 'Lineal', 'Cuero', 'Koi', 'Fantasma'];

  /** Fotos en IndexedDB (no ocupan el espacio limitado de localStorage). Clave: id de la picada. */
  const PhotoStore = (() => {
    let dbp = null;
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      try {
        const r = indexedDB.open('chronocarp-fotos', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('fotos');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      } catch (e) { rej(e); }
    }));
    const run = (mode, fn) => open().then(db => new Promise((res, rej) => {
      const t = db.transaction('fotos', mode);
      const req = fn(t.objectStore('fotos'));
      t.oncomplete = () => res(req ? req.result : undefined);
      t.onerror = () => rej(t.error);
    }));
    return {
      put: (id, blob) => run('readwrite', s => s.put(blob, id)),
      get: id => run('readonly', s => s.get(id)),
      del: id => run('readwrite', s => s.delete(id)),
      keys: () => run('readonly', s => s.getAllKeys()),
      clear: () => run('readwrite', s => s.clear())
    };
  })();

  const photoUrls = new Map();          // id -> objectURL (caché para no recrearlas)
  async function photoUrl(id) {
    if (photoUrls.has(id)) return photoUrls.get(id);
    try {
      const blob = await PhotoStore.get(id);
      if (!blob) return null;
      const u = URL.createObjectURL(blob);
      photoUrls.set(id, u);
      return u;
    } catch (e) { return null; }
  }
  function forgetPhotoUrl(id) {
    const u = photoUrls.get(id);
    if (u) { URL.revokeObjectURL(u); photoUrls.delete(id); }
  }
  /** Rellena las <img data-photo="id"> de un contenedor. */
  function hydratePhotos(root) {
    root.querySelectorAll('img[data-photo]').forEach(async img => {
      const u = await photoUrl(img.dataset.photo);
      if (u) { img.src = u; img.closest('.catch-thumb, .best-fish-photo')?.classList.add('ready'); }
      else img.closest('.catch-thumb, .best-fish-photo')?.remove();
    });
  }

  /** Reduce la foto a 1600 px como máximo y la pasa a JPEG (unos 200–400 KB). */
  async function shrinkPhoto(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const max = 1600, k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      return await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.85));
    } finally { URL.revokeObjectURL(url); }
  }

  /** Borra fotos de picadas que ya no existen (al borrar picadas, sesiones o el historial). */
  let gcTimer = null;
  function gcPhotos() {
    clearTimeout(gcTimer);
    gcTimer = setTimeout(async () => {
      try {
        const alive = new Set(state.history.flatMap(e => [e.id, e.id + ':map']));
        for (const k of await PhotoStore.keys()) if (!alive.has(k)) { await PhotoStore.del(k); forgetPhotoUrl(k); }
      } catch (e) { /* sin IndexedDB */ }
    }, 800);
  }

  const fmtKg = kg => `${fmtNum(kg, kg < 10 ? 2 : 1)} kg`;
  const parseKg = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) && n > 0 && n < 200 ? Math.round(n * 1000) / 1000 : null; };

  /** Texto corto de la captura: "Carpa espejo · 14,20 kg". */
  function catchLabel(c) {
    if (!c) return '';
    if (c.outcome === 'lost') return T('Se soltó');
    const who = c.species === 'Carpa' && c.carpType ? T(`Carpa ${c.carpType.toLowerCase()}`) : T(c.species || 'Captura');
    return [who, c.weightKg ? fmtKg(c.weightKg) : ''].filter(Boolean).join(' · ');
  }

  /** Foto a pantalla completa; se cierra tocando. */
  function openPhoto(src) {
    const v = document.createElement('div');
    v.className = 'photo-viewer';
    v.innerHTML = `<img src="${src}" alt="Foto de la captura"><button class="photo-viewer-close" aria-label="Cerrar">✕</button>`;
    v.onclick = () => { v.classList.add('closing'); setTimeout(() => v.remove(), 200); };
    document.body.appendChild(v);
  }

  /** Ventana para guardar la captura de una picada. */
  async function catchDialog(entry, { fromBite = false } = {}) {
    const prev = entry.catch || {};
    let outcome = prev.outcome || 'caught';
    let species = prev.species || 'Carpa';
    let carpType = prev.carpType || null;
    let weight = prev.weightKg ? prev.weightKg.toLocaleString(LOC, { maximumFractionDigits: 3, useGrouping: false }) : '';
    let newBlob = null;               // foto nueva elegida
    let removePhoto = false;
    let shownUrl = prev.photo ? await photoUrl(entry.id) : null;
    let undo = false;
    let spot = entry.spot || null;     // { rod: {lat,lon}, bait: {lat,lon}, img }
    let mapBlob = null;                // captura nueva del mapa (se guarda con GUARDAR CAPTURA)
    let mapUrl = spot && spot.img ? await photoUrl(entry.id + ':map') : null;
    if (fromBite) hideToast();          // el "deshacer" pasa a estar dentro del menú

    const res = await openModal({
      title: fromBite ? `¡Picada en ${entry.rodName}!` : `Picada · ${entry.rodName}`,
      text: '',
      okLabel: 'GUARDAR CAPTURA',
      full: true,
      custom: (el, done) => {
        const draw = () => {
          const caught = outcome === 'caught';
          el.innerHTML = `
            <p class="catch-sub">${fmtClock(entry.at)} · ${fmt(entry.elapsedMs)} en el agua${entry.baitName ? ` · ${escapeHtml(entry.baitName)}` : ''}</p>
            <div class="seg catch-outcome">
              <button class="seg-btn${caught ? ' selected' : ''}" data-outcome="caught">Captura</button>
              <button class="seg-btn${!caught ? ' selected' : ''}" data-outcome="lost">Se soltó</button>
            </div>
            ${caught ? `
            <div class="picker-label">Especie</div>
            <div class="chips catch-chips">${SPECIES.map(s => `<button class="chip${s === species ? ' selected' : ''}" data-species="${s}">${s}</button>`).join('')}</div>
            ${species === 'Carpa' ? `
            <div class="picker-label">Tipo de carpa</div>
            <div class="chips catch-chips">${CARP_TYPES.map(t => `<button class="chip${t === carpType ? ' selected' : ''}" data-carp="${t}">${t}</button>`).join('')}</div>` : ''}
            <div class="picker-label">Peso</div>
            <div class="weight-row">
              <input id="catchWeight" class="field weight-input" type="text" inputmode="decimal" placeholder="${(0).toLocaleString(LOC, { minimumFractionDigits: 2 })}" maxlength="6" value="${escapeHtml(weight)}" autocomplete="off">
              <span class="weight-unit">kg</span>
            </div>
            <div class="picker-label">Foto</div>
            <input id="catchPhotoInput" type="file" accept="image/*" hidden>
            ${shownUrl ? `
            <div class="catch-photo">
              <img src="${shownUrl}" alt="Foto de la captura">
              <div class="catch-photo-actions">
                <button class="btn btn-ghost" data-photo-act="change">CAMBIAR</button>
                <button class="btn btn-ghost danger" data-photo-act="remove">QUITAR</button>
              </div>
            </div>` : `
            <button class="photo-drop" data-photo-act="add">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>
              <strong>Añadir foto</strong><small>Haz una foto o elige una de la galería</small>
            </button>`}` : `
            <p class="catch-lost">Se guardará como picada perdida, sin datos de pez.</p>`}
            <div class="picker-label spot-label">Posición del cebo</div>
            ${spot ? `
            <button class="spot-row${mapUrl ? ' has-map' : ''}" data-spot>
              ${mapUrl ? `<img class="spot-map" src="${mapUrl}" alt="">` : ''}
              <span class="spot-info">${ICONS.pin}<span><b>${SpotMap.describe(spot)}</b><small>de la caña</small></span><i>CAMBIAR</i></span>
            </button>` : `
            <button class="spot-row empty" data-spot>
              ${ICONS.pin}<span><b>Marcar en el mapa</b><small>Toca en la vista de satélite dónde estaba el cebo</small></span>
            </button>`}
            ${fromBite ? `<button class="catch-undo" data-undo>¿Ha sido sin querer? <b>DESHACER PICADA</b></button>` : ''}`;
        };
        el.onclick = e => {
          const t = e.target;
          const o = t.closest('[data-outcome]'), sp = t.closest('[data-species]'), ct = t.closest('[data-carp]'), ph = t.closest('[data-photo-act]');
          if (t.closest('[data-undo]')) { undo = true; done(null); return; }
          if (t.closest('[data-spot]')) {
            const w = el.querySelector('#catchWeight');
            if (w) weight = w.value.replace(/[^0-9.,]/g, '');
            pickSpot(entry, spot).then(async r => {
              if (r === undefined) return;
              spot = r; mapBlob = null; mapUrl = null;
              draw();
              if (spot) {
                const rodC = state.rods.find(x => x.id === entry.rodId);
                const bl = await SpotMap.snapshot(spot, rodC ? rodC.color : (entry.rodColor || '#22c55e'));
                if (bl && spot === r) { mapBlob = bl; mapUrl = URL.createObjectURL(bl); draw(); }
              }
            });
            return;
          }
          if (o) outcome = o.dataset.outcome;
          else if (sp) { species = sp.dataset.species; if (species !== 'Carpa') carpType = null; }
          else if (ct) carpType = carpType === ct.dataset.carp ? null : ct.dataset.carp;
          else if (ph) {
            const act = ph.dataset.photoAct;
            if (act === 'remove') { newBlob = null; removePhoto = true; shownUrl = null; }
            else { el.querySelector('#catchPhotoInput').click(); return; }
          } else return;
          draw();
        };
        el.oninput = e => { if (e.target.id === 'catchWeight') weight = e.target.value.replace(/[^0-9.,]/g, ''); };
        el.onchange = async e => {
          if (e.target.id !== 'catchPhotoInput') return;
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          try {
            newBlob = await shrinkPhoto(file);
            removePhoto = false;
            if (shownUrl && shownUrl.startsWith('blob:') && !photoUrls.has(entry.id)) URL.revokeObjectURL(shownUrl);
            shownUrl = URL.createObjectURL(newBlob);
            draw();
          } catch (err) { toast('No se pudo leer esa foto.'); }
        };
        draw();
        return () => true;
      }
    });
    if (undo) { undoBite(entry.rodId, entry.id); return false; }
    if (!res) return false;

    const e = state.history.find(x => x.id === entry.id);
    if (!e) return false;
    const mapKey = e.id + ':map';
    if (spot) {
      e.spot = { rod: spot.rod, bait: spot.bait };
      try {
        if (mapBlob) { await PhotoStore.put(mapKey, mapBlob); forgetPhotoUrl(mapKey); e.spot.img = true; }
        else if (spot.img && entry.spot && entry.spot.img && entry.spot.bait === spot.bait) e.spot.img = true;
        else { await PhotoStore.del(mapKey); forgetPhotoUrl(mapKey); }
      } catch (err) { /* sin IndexedDB */ }
    } else {
      delete e.spot;
      try { await PhotoStore.del(mapKey); forgetPhotoUrl(mapKey); } catch (err) { /* nada */ }
    }
    if (outcome === 'lost') {
      e.catch = { outcome: 'lost' };
      removePhoto = !!prev.photo;
      newBlob = null;
    } else {
      e.catch = { outcome: 'caught', species, carpType: species === 'Carpa' ? carpType : null, weightKg: parseKg(weight), photo: !!(newBlob || (prev.photo && !removePhoto)) };
    }
    try {
      if (newBlob) { await PhotoStore.put(e.id, newBlob); forgetPhotoUrl(e.id); }
      else if (removePhoto) { await PhotoStore.del(e.id); forgetPhotoUrl(e.id); }
    } catch (err) {
      if (newBlob) { e.catch.photo = false; toast('No se pudo guardar la foto en el móvil.'); }
    }
    commit();
    if (e.catch.outcome === 'caught') toast(`Captura guardada: ${catchLabel(e.catch)}.`);
    return true;
  }

  /* ---------- Interfaz: historial ---------- */

  function entryHtml(e) {
    const rod = state.rods.find(r => r.id === e.rodId);
    const color = rod ? rod.color : (e.rodColor || '#9ca3af');
    return `
      <div class="entry" style="${colorVars(color)}">
        <div class="entry-rod"><span class="entry-dot"></span></div>
        <button class="entry-main" data-catch="${e.id}">
          <strong>${escapeHtml(e.rodName)} · ${fmtClock(e.at)}</strong>
          <small>En el agua: <b>${fmt(e.elapsedMs)}</b>${e.baitName ? ` · ${escapeHtml(e.baitName)}` : ''}${e.aromaName ? ` · aroma ${escapeHtml(e.aromaName)}` : ''}${typeof e.waterTemp === 'number' ? ` · agua ${fmtNum(e.waterTemp)} °C` : ''}${e.spot && window.SpotMap ? ` · cebo a ${SpotMap.describe(e.spot)}` : ''}</small>
          ${e.catch ? `<span class="catch-tag${e.catch.outcome === 'lost' ? ' lost' : ''}">${escapeHtml(catchLabel(e.catch))}</span>`
                    : '<span class="catch-tag add">+ Añadir captura</span>'}
        </button>
        ${e.catch && e.catch.photo ? `<span class="catch-thumb"><img data-photo="${e.id}" alt=""></span>` : ''}
        <button class="entry-del" data-id="${e.id}" aria-label="Borrar registro">${ICONS.trash}</button>
      </div>`;
  }

  function renderHistory() {
    const h = state.history;
    $('#historyCount').textContent = h.length;

    // Resumen de la sesión en curso: picadas por caña
    const current = state.sessionId ? h.filter(e => e.sessionId === state.sessionId) : [];
    $('#summaryTitle').textContent = !state.sessionStart ? 'Sin sesión en curso' : state.sessionName ? `En curso · ${state.sessionName}` : 'Sesión en curso';
    if (state.rods.length) {
      $('#summary').innerHTML = state.rods.map(rod => `
      <div class="summary-item" style="${colorVars(rod.color)}"><b>${current.filter(e => e.rodId === rod.id).length}</b><span>${escapeHtml(rod.name)}</span></div>`).join('');
    } else {
      // Sin cañas montadas: total de la sesión o un aviso
      $('#summary').innerHTML = current.length
        ? `<div class="summary-item"><b>${current.length}</b><span>${current.length === 1 ? 'picada' : 'picadas'}</span></div>
           <p class="summary-empty">No hay cañas montadas ahora mismo. Añádelas en la pestaña Cañas para seguir sumando picadas.</p>`
        : `<p class="summary-empty">${state.sessionStart
            ? 'La sesión sigue en curso, pero no hay cañas montadas. Añádelas en la pestaña <b>Cañas</b>.'
            : 'No hay ninguna caña montada. Añade tus cañas en la pestaña <b>Cañas</b> y pon una a pescar para empezar la sesión.'}</p>`;
    }

    let html = dupNoticeHtml();

    // 1) Picadas de la sesión en curso
    if (current.length) {
      html += `<h3 class="group-title">Picadas de esta sesión</h3>`;
      html += `<button class="btn btn-ghost btn-block share-current" data-share="current">${ICONS.share} COMPARTIR RESUMEN DE ESTA SESIÓN</button>`;
      html += current.map(entryHtml).join('');
    }

    // 2) Sesiones guardadas, de más reciente a más antigua
    const savedIds = new Set();
    for (const s of state.sessions) {
      savedIds.add(s.id);
      const list = h.filter(e => e.sessionId === s.id);
      html += `
        <section class="session-card">
          <div class="session-head">
            <button class="session-title" data-rename="${s.id}">
              <strong>${escapeHtml(s.name)}</strong>
              <small>${fmtDay(s.start)}</small>
              <small>${fmtHM(s.start)} – ${fmtHM(s.end)} · ${fmtDuration(s.end - s.start)} · ${list.length} ${list.length === 1 ? 'picada' : 'picadas'}</small>
              ${typeof s.waterTemp === 'number' || s.place ? `<small>${[s.place ? escapeHtml(s.place) : '', typeof s.waterTemp === 'number' ? `agua ${fmtNum(s.waterTemp)} °C` : ''].filter(Boolean).join(' · ')}</small>` : ''}
            </button>
            <button class="entry-del share" data-share="${s.id}" aria-label="Compartir resumen">${ICONS.share}</button>
            <button class="entry-del" data-session="${s.id}" aria-label="Borrar sesión">${ICONS.trash}</button>
          </div>
          ${list.map(entryHtml).join('')}
        </section>`;
    }

    // 3) Picadas antiguas sin sesión, agrupadas por día
    const loose = h.filter(e => !(e.sessionId && (savedIds.has(e.sessionId) || e.sessionId === state.sessionId)));
    let lastDay = '';
    for (const e of loose) {
      const day = fmtDay(e.at);
      if (day !== lastDay) { html += `<h3 class="group-title">Sin sesión · ${day}</h3>`; lastDay = day; }
      html += entryHtml(e);
    }

    if (!html) {
      $('#historyList').innerHTML = '<p class="empty">Aún no hay picadas ni sesiones guardadas.<br>Pulsa <b>PICADA</b> en una caña cuando tengas acción y usa el botón de la bandera para terminar y guardar la sesión.</p>';
      $('#clearHistoryBtn').hidden = true;
      return;
    }
    $('#historyList').innerHTML = html;
    hydratePhotos($('#historyList'));
    $('#clearHistoryBtn').hidden = false;
  }

  $('#historyList').addEventListener('click', async e => {
    const catchBtn = e.target.closest('[data-catch]');
    if (catchBtn) { const en = state.history.find(x => x.id === catchBtn.dataset.catch); if (en) catchDialog(en); return; }
    const thumb = e.target.closest('.catch-thumb');
    if (thumb) { const img = thumb.querySelector('img'); if (img && img.src) openPhoto(img.src); return; }
    const shareBtn = e.target.closest('[data-share]');
    if (shareBtn) { shareSession(shareBtn.dataset.share); return; }
    const renameBtn = e.target.closest('[data-rename]');
    if (renameBtn) {
      const s = state.sessions.find(x => x.id === renameBtn.dataset.rename);
      if (!s) return;
      const name = await promptDialog('Nombre de la sesión', fmtDay(s.start), s.name, 40);
      if (name !== null && name.trim()) { s.name = name.trim().slice(0, 40); commit(); }
      return;
    }

    const btn = e.target.closest('.entry-del');
    if (!btn) return;

    if (btn.dataset.session) {
      const s = state.sessions.find(x => x.id === btn.dataset.session);
      if (!s) return;
      const n = state.history.filter(x => x.sessionId === s.id).length;
      if (await confirmDialog(`¿Borrar la sesión ${s.name}?`, T('Se eliminará la sesión del {0} y sus {1}. No se puede deshacer.', fmtShortDate(s.start), T(n === 1 ? '{0} picada' : '{0} picadas', n)), 'BORRAR', true)) {
        state.sessions = state.sessions.filter(x => x.id !== s.id);
        state.history = state.history.filter(x => x.sessionId !== s.id);
        commit();
      }
      return;
    }

    const entry = state.history.find(x => x.id === btn.dataset.id);
    if (!entry) return;
    if (await confirmDialog('¿Borrar este registro?', `${entry.rodName} · ${fmtClock(entry.at)} · ${fmt(entry.elapsedMs)} en el agua.`, 'BORRAR', true)) {
      state.history = state.history.filter(x => x.id !== entry.id);
      commit();
    }
  });

  $('#clearHistoryBtn').addEventListener('click', async () => {
    const parts = [];
    if (state.sessions.length) parts.push(T(state.sessions.length === 1 ? '{0} sesión' : '{0} sesiones', state.sessions.length));
    if (state.history.length) parts.push(T(state.history.length === 1 ? '{0} picada' : '{0} picadas', state.history.length));
    const what = parts.length === 2 ? T('{0} y {1}', parts[0], parts[1]) : parts.join('');
    if (await confirmDialog('¿Borrar todo el historial?', T('Se eliminarán {0}. Esta acción no se puede deshacer.', what), 'BORRAR TODO', true)) {
      state.history = [];
      state.sessions = [];
      commit();
    }
  });

  /* =========================================================
     Condiciones: ubicación, tiempo y temperatura del agua
     ========================================================= */

  const BAITS = window.BAITS || [];
  const BAIT_CATEGORIES = window.BAIT_CATEGORIES || [];
  const BAIT_ALIASES = window.BAIT_ALIASES || {};
  const baitById = id => BAITS.find(b => b.id === (BAIT_ALIASES[id] || id)) || null;
  const BAIT_ICONS = window.BAIT_ICONS || {};
  const baitImg = (b, cls = 'bait-img') => BAIT_ICONS[b.id] ? `<img class="${cls}" src="${BAIT_ICONS[b.id]}" alt="">` : `<span class="${cls}">${ICONS.hook}</span>`;
  const isFav = id => (state.favBaits || []).includes(id);

  /** Inercia térmica (días) según la profundidad media del agua. */
  const WATER_BODIES = {
    shallow: { name: 'Poco profunda', hint: 'menos de 2 m', tau: 3 },
    medium:  { name: 'Media', hint: '2 a 6 m', tau: 6 },
    deep:    { name: 'Profunda', hint: 'más de 6 m', tau: 10 }
  };
  const REF_TEMP = 15;                 // °C a los que están referidos los tiempos de los cebos
  const WEATHER_MAX_AGE = 60 * 60000;  // refresco automático cada hora

  const WEATHER_CODES = {
    0: 'Despejado', 1: 'Casi despejado', 2: 'Parcialmente nuboso', 3: 'Cubierto',
    45: 'Niebla', 48: 'Niebla con escarcha', 51: 'Llovizna débil', 53: 'Llovizna', 55: 'Llovizna intensa',
    56: 'Llovizna helada', 57: 'Llovizna helada intensa', 61: 'Lluvia débil', 63: 'Lluvia', 65: 'Lluvia intensa',
    66: 'Lluvia helada', 67: 'Lluvia helada intensa', 71: 'Nieve débil', 73: 'Nieve', 75: 'Nieve intensa', 77: 'Granizo fino',
    80: 'Chubascos débiles', 81: 'Chubascos', 82: 'Chubascos fuertes', 85: 'Chubascos de nieve', 86: 'Chubascos de nieve fuertes',
    95: 'Tormenta', 96: 'Tormenta con granizo', 99: 'Tormenta con granizo fuerte'
  };

  const fmtNum = (n, d = 1) => Number(n).toLocaleString(LOC, { minimumFractionDigits: 0, maximumFractionDigits: d });
  const compass = deg => T('dir.' + ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(((deg % 360) + 360) % 360 / 45) % 8]).replace(/^dir\./, '');

  let weatherStatus = 'idle';          // 'idle' | 'loading' | 'error'
  let weatherError = '';

  /** Petición HTTP: por el puente nativo en el APK (sin problemas de CORS) o con fetch en la web. */
  const httpPending = {};
  let httpSeq = 0;
  function httpGet(url) {
    if (nativeBridge && nativeBridge.httpGet) {
      return new Promise((resolve, reject) => {
        const id = `h${++httpSeq}`;
        httpPending[id] = { resolve, reject };
        nativeBridge.httpGet(id, url);
        setTimeout(() => { if (httpPending[id]) { delete httpPending[id]; reject(new Error('timeout')); } }, 25000);
      });
    }
    return fetch(url).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); });
  }
  window.onHttpResult = (id, status, body) => {
    const p = httpPending[id];
    if (!p) return;
    delete httpPending[id];
    if (status >= 200 && status < 300) p.resolve(body);
    else p.reject(new Error(`HTTP ${status}`));
  };

  /** Ubicación: nativa en el APK (pide el permiso de Android) o la del navegador. */
  let locationPending = null;
  function getLocation() {
    if (nativeBridge && nativeBridge.requestLocation) {
      return new Promise((resolve, reject) => {
        locationPending = { resolve, reject };
        nativeBridge.requestLocation();
        setTimeout(() => { if (locationPending) { locationPending = null; reject(new Error('timeout')); } }, 40000);
      });
    }
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) { reject(new Error('unavailable')); return; }
      navigator.geolocation.getCurrentPosition(
        p => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
        e => reject(new Error(e.code === 1 ? 'denied' : 'unavailable')),
        { enableHighAccuracy: false, timeout: 30000, maximumAge: 15 * 60000 });
    });
  }
  /**
   * GPS en tiempo real para situar la caña: llama a cb({ lat, lon, acc, final })
   * con la última posición conocida al instante y luego con cada lectura mejor.
   * Devuelve una función para dejar de escuchar.
   */
  let gpsCb = null;
  window.onNativeGps = json => {
    let d = {};
    try { d = JSON.parse(json); } catch (_) { d = { error: 'unavailable' }; }
    if (gpsCb) gpsCb(d);
  };
  function watchGps(cb) {
    if (nativeBridge && nativeBridge.requestPreciseLocation) {
      gpsCb = cb;
      nativeBridge.requestPreciseLocation();
      return () => { if (gpsCb === cb) gpsCb = null; try { nativeBridge.stopPreciseLocation && nativeBridge.stopPreciseLocation(); } catch (e) { /* nada */ } };
    }
    if (!navigator.geolocation) { setTimeout(() => cb({ error: 'unavailable' }), 0); return () => {}; }
    let best = Infinity, stopped = false;
    const id = navigator.geolocation.watchPosition(
      p => {
        if (stopped || p.coords.accuracy > best) return;
        best = p.coords.accuracy;
        const fin = best <= 12;
        cb({ lat: p.coords.latitude, lon: p.coords.longitude, acc: best, final: fin });
        if (fin) stop();
      },
      e => cb({ error: e.code === 1 ? 'denied' : 'unavailable' }),
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 120000 });
    const timer = setTimeout(() => { if (!stopped) { stop(); cb({ final: true, done: true }); } }, 25000);
    function stop() { stopped = true; clearTimeout(timer); navigator.geolocation.clearWatch(id); }
    return stop;
  }

  /**
   * Mapa para situar el cebo de una picada. Devuelve el sitio nuevo
   * ({ rod, bait }), null si se quita, o undefined si se cierra sin cambios.
   */
  async function pickSpot(entry, current) {
    if (!window.SpotMap) return undefined;
    // La caña: la de esta picada, o la última que se situó para esa caña en la sesión; si no, el GPS
    const sameRod = state.history
      .filter(x => x.id !== entry.id && x.rodId === entry.rodId && x.sessionId === entry.sessionId && x.spot && x.spot.rod)
      .sort((a, b) => b.at - a.at)[0];
    const rodPos = (current && current.rod) || (sameRod && sameRod.spot.rod) || null;
    const w = state.weather;
    const ref = (current && current.bait) || rodPos || (w && { lat: w.lat, lon: w.lon }) || null;
    const others = state.history
      .filter(x => x.id !== entry.id && x.spot && x.spot.bait && (!ref || SpotMap.distance(ref, x.spot.bait) < 5000))
      .map(x => ({ lat: x.spot.bait.lat, lon: x.spot.bait.lon, color: x.rodColor }));
    const rod = state.rods.find(r => r.id === entry.rodId);
    try {
      const res = await SpotMap.open({
        title: `${entry.rodName} · ${fmtClock(entry.at)}`,
        color: rod ? rod.color : (entry.rodColor || '#22c55e'),
        rod: rodPos,
        bait: current && current.bait,
        others,
        watchGps,
        fallbackCenter: w ? { lat: w.lat, lon: w.lon } : null
      });
      if (res === 'remove') return null;
      if (!res) return undefined;
      const r6 = v => Math.round(v * 1e6) / 1e6;
      return { rod: { lat: r6(res.rod.lat), lon: r6(res.rod.lon) }, bait: { lat: r6(res.bait.lat), lon: r6(res.bait.lon) } };
    } catch (e) {
      toast('No se pudo abrir el mapa.');
      return undefined;
    }
  }

  window.onNativeLocation = json => {
    const p = locationPending;
    locationPending = null;
    if (!p) return;
    let d = {};
    try { d = JSON.parse(json); } catch (_) {}
    if (d.error) p.reject(new Error(d.error)); else p.resolve({ lat: d.lat, lon: d.lon, acc: d.acc });
  };

  async function reverseGeocode(lat, lon) {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=12&accept-language=es&lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;
      const a = (JSON.parse(await httpGet(url)).address) || {};
      const place = a.village || a.town || a.city || a.municipality || a.county || '';
      const region = a.province || a.state || '';
      return [place, region].filter(Boolean).join(', ');
    } catch (_) { return ''; }
  }

  /** Consulta el tiempo (Open-Meteo) para la ubicación actual y lo guarda. */
  async function refreshWeather({ silent = false } = {}) {
    if (weatherStatus === 'loading') return;
    weatherStatus = 'loading'; weatherError = '';
    renderConditions();
    try {
      const { lat, lon } = await getLocation();
      const url = 'https://api.open-meteo.com/v1/forecast'
        + `?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}`
        + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day'
        + '&hourly=pressure_msl,wind_speed_10m,cloud_cover,precipitation,weather_code,is_day&daily=temperature_2m_mean,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_sum'
        + '&past_days=14&forecast_days=2&timezone=auto';
      const d = JSON.parse(await httpGet(url));
      if (!d.current || !d.daily) throw new Error('respuesta');
      const prev = state.weather;
      const moved = !prev || Math.abs(prev.lat - lat) > 0.05 || Math.abs(prev.lon - lon) > 0.05;
      const place = moved || !prev.place ? await reverseGeocode(lat, lon) : prev.place;
      state.weather = {
        lat, lon, place, fetchedAt: now(),
        current: d.current,
        daily: d.daily,
        hourly: d.hourly
      };
      state.locationEnabled = true;
      weatherStatus = 'idle';
      commit();
    } catch (e) {
      weatherStatus = 'error';
      const m = e.message;
      weatherError = m === 'denied' ? 'Permiso de ubicación denegado. Actívalo en los ajustes de Android.'
        : m === 'disabled' ? 'La ubicación del móvil está desactivada.'
        : m === 'timeout' ? 'No se pudo obtener la ubicación o el tiempo a tiempo. Inténtalo de nuevo.'
        : 'No se pudo consultar el tiempo. Comprueba la conexión.';
      renderConditions();
      if (!silent) toast(weatherError);
    }
  }

  /** Índice del día de hoy dentro de daily.time. */
  function todayIndex(w) {
    const today = (w.current.time || '').slice(0, 10);
    const i = w.daily.time.indexOf(today);
    return i >= 0 ? i : w.daily.time.length - 2;
  }

  /**
   * Temperatura del agua estimada: la media diaria del aire pasa por un filtro
   * con inercia (tipo air2water simplificado) según la profundidad del agua.
   */
  function estimateWater(w, body) {
    const tau = (WATER_BODIES[body] || WATER_BODIES.medium).tau;
    const means = w.daily.temperature_2m_mean.slice(0, todayIndex(w) + 1).filter(v => v !== null && v !== undefined);
    if (!means.length) return null;
    const OFFSET = 1;                       // el agua superficial suele estar algo más templada que la media del aire
    let tw = means.slice(0, 3).reduce((a, b) => a + b, 0) / Math.min(3, means.length) + OFFSET;
    for (const m of means.slice(3)) tw += (m + OFFSET - tw) / tau;
    return Math.min(32, Math.max(1, tw));
  }

  /** Temperatura del agua que usa la app: manual, estimada o desconocida. */
  function waterTemp() {
    const wset = state.water || {};
    if (wset.mode === 'manual' && typeof wset.manual === 'number') return { t: wset.manual, source: 'manual' };
    if (state.weather) {
      const t = estimateWater(state.weather, wset.body);
      if (t !== null) return { t: Math.round(t * 10) / 10, source: 'auto' };
    }
    return { t: null, source: 'none' };
  }

  /** Tendencia de la presión en las últimas 3 horas (hPa). */
  function pressureTrend(w) {
    const h = w.hourly;
    if (!h || !h.time) return null;
    const key = (w.current.time || '').slice(0, 13) + ':00';
    const i = h.time.indexOf(key);
    if (i < 3) return null;
    const a = h.pressure_msl[i - 3], b = h.pressure_msl[i];
    return (a == null || b == null) ? null : b - a;
  }

  const trendArrow = d => d === null ? '' : d > 0.8 ? '↗' : d < -0.8 ? '↘' : '→';
  const trendText = d => d === null ? '' : d > 0.8 ? 'subiendo' : d < -0.8 ? 'bajando' : 'estable';

  /* =========================================================
     Iconos del tiempo, fase lunar e índice de actividad de la carpa
     ========================================================= */

  /** Icono del cielo según el código WMO de Open-Meteo y si es de día. */
  function weatherIcon(code, isDay = true) {
    const sun = '<circle cx="12" cy="12" r="4.2" fill="#facc15" stroke="#facc15"/><g stroke="#facc15" stroke-width="1.8"><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></g>';
    const moon = '<path d="M17.5 14.6A6.5 6.5 0 1 1 10.2 6a5.2 5.2 0 0 0 7.3 8.6Z" fill="#e5e7eb" stroke="#e5e7eb"/>';
    const cloud = (x = 0, y = 0, c = '#cbd5e1') => `<path transform="translate(${x} ${y})" d="M7 18.5h10a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.6 1.6A3.3 3.3 0 0 0 7 18.5Z" fill="${c}" stroke="${c}" stroke-width="1"/>`;
    const small = isDay ? '<g transform="translate(.5 .5) scale(.58)">' + sun + '</g>' : '<g transform="translate(.5 .5) scale(.6)">' + moon + '</g>';
    const drops = (n = 3, c = '#60a5fa') => `<g stroke="${c}" stroke-width="1.8">${[7.5, 11.5, 15.5].slice(0, n).map(x => `<path d="M${x} 20.5l-1 2.5"/>`).join('')}</g>`;
    let inner;
    if (code === 0) inner = isDay ? sun : moon;
    else if (code === 1 || code === 2) inner = small + cloud(1.5, 1);
    else if (code === 3) inner = cloud(0, -1.5, '#94a3b8');
    else if (code === 45 || code === 48) inner = '<g stroke="#94a3b8" stroke-width="2"><path d="M4 9h16M3 13h18M5 17h14"/></g>';
    else if (code >= 51 && code <= 57) inner = cloud(0, -3, '#94a3b8') + drops(2, '#93c5fd');
    else if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) inner = cloud(0, -3, '#94a3b8') + drops(3);
    else if ((code >= 71 && code <= 77) || code === 85 || code === 86) inner = cloud(0, -3, '#94a3b8') + '<g fill="#f8fafc"><circle cx="8" cy="21" r="1.2"/><circle cx="12" cy="22" r="1.2"/><circle cx="16" cy="21" r="1.2"/></g>';
    else if (code >= 95) inner = cloud(0, -3, '#64748b') + '<path d="M12.5 15.5 10 20h3l-1.5 3.5" stroke="#facc15" stroke-width="1.8" fill="none"/>';
    else inner = cloud();
    return `<svg class="wx-icon" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
  }

  /** Fase lunar (0 = nueva, 0,5 = llena) a partir de una luna nueva conocida. */
  function moonPhase(ts = now()) {
    const synodic = 29.530588853;
    const ref = Date.UTC(2000, 0, 6, 18, 14);
    return (((ts - ref) / 86400000 / synodic) % 1 + 1) % 1;
  }
  function moonInfo(ts = now()) {
    const p = moonPhase(ts);
    const names = ['Luna nueva', 'Luna creciente', 'Cuarto creciente', 'Gibosa creciente', 'Luna llena', 'Gibosa menguante', 'Cuarto menguante', 'Luna menguante'];
    const name = names[Math.round(p * 8) % 8];
    const illum = Math.round((1 - Math.cos(2 * Math.PI * p)) / 2 * 100);
    const nearNewOrFull = Math.min(p, Math.abs(p - 0.5), 1 - p) < 0.07;
    return { p, name, illum, nearNewOrFull };
  }

  const lerp = (x, pts) => {        // interpolación lineal sobre [[x, y], …]
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
    return pts[pts.length - 1][1];
  };

  /**
   * Índice de actividad de la carpa (0–100 %). Estimación orientativa que combina:
   *  - temperatura del agua (pesa más): come activamente por encima de 18–20 °C,
   *    óptimo 20–25 °C, menos por debajo de 15–16 °C y casi nada bajo 8 °C;
   *  - tendencia de la presión: bajando favorece, subiendo con fuerza frena;
   *  - luz y hora: amanecer, atardecer y días cubiertos favorecen; sol fuerte a mediodía frena;
   *  - viento: una brisa moderada ayuda, la calma total o el viento fuerte no;
   *  - cielo: lluvia ligera favorece; tormenta o nieve frenan;
   *  - luna: pequeño extra cerca de luna nueva o llena.
   */
  function carpActivity({ water, trend, pressure, wind, cloud, code, ts, sunrise, sunset }) {
    const f = [];
    if (typeof water === 'number') {
      const v = lerp(water, [[4, .04], [8, .15], [12, .38], [16, .62], [18, .82], [20, 1], [25, 1], [28, .8], [31, .5]]);
      f.push({ key: 'agua', name: 'Temperatura del agua', w: 35, v,
        txt: water < 8 ? 'Agua muy fría: la carpa apenas come.' : water < 16 ? 'Agua fresca: come, pero con menos intensidad.' : water <= 25 ? 'Temperatura ideal para que la carpa coma.' : 'Agua muy caliente: puede buscar refugio y comer menos.' });
    }
    if (trend !== null && trend !== undefined) {
      let v = trend < -2 ? 1 : trend < -0.8 ? .95 : trend <= 0.8 ? .72 : trend <= 2 ? .45 : .28;
      if (typeof pressure === 'number') v += pressure < 1008 ? .06 : pressure > 1025 ? -.08 : 0;
      f.push({ key: 'presion', name: 'Presión', w: 22, v: Math.max(0, Math.min(1, v)),
        txt: trend < -0.8 ? 'Bajando: suele activar la alimentación.' : trend <= 0.8 ? 'Estable: condiciones predecibles.' : 'Subiendo: los peces suelen volverse más cautos.' });
    }
    if (ts && sunrise && sunset) {
      const nearEdge = Math.min(Math.abs(ts - sunrise), Math.abs(ts - sunset)) < 90 * 60000;
      const night = ts < sunrise || ts > sunset;
      const midday = !night && Math.abs(ts - (sunrise + sunset) / 2) < 2.5 * 3600000;
      const c = typeof cloud === 'number' ? cloud : 50;
      let v = nearEdge ? 1 : night ? .74 : c > 70 ? .8 : c > 35 ? .62 : .45;
      if (midday && c < 35 && typeof water === 'number' && water > 22) v -= .12;
      f.push({ key: 'luz', name: 'Luz y hora', w: 20, v: Math.max(0, v),
        txt: nearEdge ? 'Cerca del amanecer o atardecer: horas punta.' : night ? 'De noche: actividad moderada.' : c > 70 ? 'Día cubierto: luz suave, buena confianza.' : c > 35 ? 'Nubes y claros.' : 'Sol fuerte: suele frenar la alimentación.' });
    }
    if (typeof wind === 'number') {
      const v = lerp(wind, [[0, .55], [4, .8], [8, 1], [20, 1], [30, .72], [45, .38], [60, .2]]);
      f.push({ key: 'viento', name: 'Viento', w: 13, v,
        txt: wind < 4 ? 'Casi sin viento: agua quieta.' : wind <= 20 ? 'Brisa moderada: remueve el agua y la oxigena.' : wind <= 35 ? 'Viento fuerte.' : 'Viento muy fuerte: difícil presentar bien.' });
    }
    if (typeof code === 'number') {
      const v = code >= 95 ? .25 : (code >= 71 && code <= 77) || code === 85 || code === 86 ? .3 : code === 65 || code === 82 ? .5
        : (code >= 51 && code <= 63) || code === 80 || code === 81 ? .92 : code === 45 || code === 48 ? .72 : code === 3 ? .8 : code === 2 ? .68 : .58;
      f.push({ key: 'cielo', name: 'Cielo', w: 10, v, txt: WEATHER_CODES[code] || '' });
    }
    if (!f.length) return null;
    const wsum = f.reduce((a, x) => a + x.w, 0);
    let score = f.reduce((a, x) => a + x.w * x.v, 0) / wsum * 100;
    const moon = moonInfo(ts || now());
    if (moon.nearNewOrFull) score += 3;
    score = Math.round(Math.max(0, Math.min(100, score)));
    const label = score >= 80 ? 'Muy buena' : score >= 62 ? 'Buena' : score >= 45 ? 'Media' : score >= 28 ? 'Baja' : 'Muy baja';
    return { score, label, factors: f, moon, partial: !f.find(x => x.key === 'agua') };
  }

  /** Actividad ahora con los datos actuales. */
  function activityNow() {
    const w = state.weather;
    if (!w || !w.current) return null;
    const c = w.current, ti = todayIndex(w);
    const sr = w.daily.sunrise && w.daily.sunrise[ti] ? new Date(w.daily.sunrise[ti]).getTime() : null;
    const ss = w.daily.sunset && w.daily.sunset[ti] ? new Date(w.daily.sunset[ti]).getTime() : null;
    return carpActivity({
      water: waterTemp().t, trend: pressureTrend(w), pressure: c.pressure_msl, wind: c.wind_speed_10m,
      cloud: c.cloud_cover, code: c.weather_code, ts: now(), sunrise: sr, sunset: ss
    });
  }

  /** Actividad prevista hora a hora para las próximas horas (con la previsión de Open-Meteo). */
  function activityForecast(hours = 12) {
    const w = state.weather;
    const h = w && w.hourly;
    if (!h || !h.time || !h.wind_speed_10m) return [];
    const water = waterTemp().t;
    const startKey = (w.current.time || '').slice(0, 13) + ':00';
    let i0 = h.time.indexOf(startKey);
    if (i0 < 0) i0 = h.time.findIndex(t => new Date(t).getTime() >= now() - 3600000);
    if (i0 < 0) return [];
    const out = [];
    for (let i = i0 + 1; i <= i0 + hours && i < h.time.length; i++) {
      const day = h.time[i].slice(0, 10);
      const di = w.daily.time.indexOf(day);
      const sr = di >= 0 ? new Date(w.daily.sunrise[di]).getTime() : null;
      const ss = di >= 0 ? new Date(w.daily.sunset[di]).getTime() : null;
      const tr = i >= 3 && h.pressure_msl[i] != null && h.pressure_msl[i - 3] != null ? h.pressure_msl[i] - h.pressure_msl[i - 3] : null;
      const a = carpActivity({ water, trend: tr, pressure: h.pressure_msl[i], wind: h.wind_speed_10m[i], cloud: h.cloud_cover[i],
        code: h.weather_code ? h.weather_code[i] : undefined, ts: new Date(h.time[i]).getTime(), sunrise: sr, sunset: ss });
      if (a) out.push({ t: h.time[i], ts: new Date(h.time[i]).getTime(), score: a.score, code: h.weather_code ? h.weather_code[i] : null, day: h.is_day ? !!h.is_day[i] : true });
    }
    return out;
  }

  /** Mejor franja de 2 h en la previsión. */
  function bestWindow(fc) {
    if (fc.length < 2) return null;
    let best = null;
    for (let i = 0; i < fc.length - 1; i++) {
      const s = (fc[i].score + fc[i + 1].score) / 2;
      if (!best || s > best.s) best = { s, from: fc[i].ts, to: fc[i + 1].ts + 3600000 };
    }
    return best;
  }

  const activityColor = s => s >= 80 ? '#22c55e' : s >= 62 ? '#84cc16' : s >= 45 ? '#facc15' : s >= 28 ? '#f97316' : '#ef4444';

  const conditionsEl = $('#conditions');
  let condMode = null;                  // para animar solo cuando cambia el tipo de tarjeta

  function markCond(mode) {
    if (condMode !== null && condMode !== mode && conditionsEl.firstElementChild) conditionsEl.firstElementChild.classList.add('appear');
    condMode = mode;
  }

  function renderConditions() {
    // Si llega la ubicación y el nombre de la sesión es el automático, se completa con el lugar
    try { if (ensureSessionName()) { save(); renderSession(); } } catch (e) { /* aún no está listo */ }
    const w = state.weather;
    const wt = waterTemp();
    const loading = weatherStatus === 'loading';

    if (!w && wt.source !== 'manual') {
      conditionsEl.innerHTML = `
        <button class="cond-empty" data-cond="${loading ? '' : 'locate'}">
          <span class="cond-icon">${ICONS.thermo}</span>
          <span class="cond-empty-text">
            <strong>Temperatura del agua</strong>
            <small>${loading ? 'Obteniendo ubicación y tiempo…' : weatherStatus === 'error' ? escapeHtml(weatherError) : 'Activa la ubicación para estimarla con el tiempo de tu zona y calcular la duración de los cebos.'}</small>
          </span>
          <span class="cond-cta">${loading ? '<span class="spinner"></span>' : 'ACTIVAR'}</span>
        </button>`;
      markCond('empty');
      return;
    }

    const c = w ? w.current : null;
    const trend = w ? pressureTrend(w) : null;
    const act = activityNow();
    const best = bestWindow(activityForecast(12));
    const age = w ? Math.round((now() - w.fetchedAt) / 60000) : 0;
    const ageTxt = !w ? '' : age < 1 ? 'ahora mismo' : age < 60 ? `hace ${age} min` : `a las ${fmtHM(w.fetchedAt)}`;
    conditionsEl.innerHTML = `
      <button class="cond-card" data-cond="detail">
        <span class="cond-water">
          <span class="cond-label">Temp. del agua</span>
          <span class="cond-temp">${wt.t === null ? '—' : fmtNum(wt.t)}<small>°C</small></span>
          <span class="cond-src">${wt.source === 'manual' ? 'Medida a mano' : 'Estimada por el tiempo'}</span>
        </span>
        ${c ? `<span class="cond-grid">
          <span class="cond-sky">${weatherIcon(c.weather_code, c.is_day !== 0)}<em>${WEATHER_CODES[c.weather_code] || ''}</em></span>
          <span><b>${fmtNum(c.temperature_2m, 0)}°</b>aire</span>
          <span><b>${fmtNum(c.wind_speed_10m, 0)}</b>km/h ${compass(c.wind_direction_10m)}</span>
          <span><b>${fmtNum(c.pressure_msl, 0)}</b>hPa ${trendArrow(trend)}</span>
          <span><b>${fmtNum(c.cloud_cover, 0)}%</b>nubes</span>
        </span>` : '<span class="cond-grid cond-grid-empty">Sin datos del tiempo</span>'}
        ${act ? `<span class="cond-activity" style="--ac:${activityColor(act.score)}">
          <span class="cond-label">Actividad de la carpa</span>
          <span class="act-line"><span class="act-bar"><i style="width:${act.score}%"></i></span><b>${act.score} %</b><em>${act.label}</em></span>
          ${best ? `<small>Mejor franja próxima: <b>${fmtHM(best.from)}–${fmtHM(best.to)}</b></small>` : ''}
        </span>` : ''}
        <span class="cond-foot">
          ${w ? `<span>${ICONS.pin}${escapeHtml(w.place || `${w.lat.toFixed(2)}, ${w.lon.toFixed(2)}`)}</span><span>${loading ? 'Actualizando…' : `Actualizado ${ageTxt}`}</span>` : '<span>Temperatura introducida a mano</span>'}
        </span>
      </button>`;
    markCond('card');
    try { syncSessionNotif(); } catch (e) { /* aún no está lista */ }
  }

  conditionsEl.addEventListener('click', e => {
    const b = e.target.closest('[data-cond]');
    if (!b || !b.dataset.cond) return;
    if (b.dataset.cond === 'locate') refreshWeather();
    else conditionsDialog();
  });

  /** Sección "Actividad de la carpa" de la ficha de condiciones. */
  function activityHtml() {
    const act = activityNow();
    if (!act) return '';
    const fc = activityForecast(12);
    const best = bestWindow(fc);
    return `
      <div class="act-hero" style="--ac:${activityColor(act.score)}">
        <span class="cond-label">Actividad de la carpa ahora</span>
        <span class="act-big">${act.score}<small>%</small></span>
        <span class="act-label">${act.label}</span>
        <span class="act-bar big"><i style="width:${act.score}%"></i></span>
      </div>
      <div class="factor-list">${act.factors.map(f => `
        <div class="factor">
          <span class="factor-top"><strong>${f.name}</strong><b>${Math.round(f.v * 100)} %</b></span>
          <span class="act-bar" style="--ac:${activityColor(f.v * 100)}"><i style="width:${Math.round(f.v * 100)}%"></i></span>
          <small>${escapeHtml(f.txt)}</small>
        </div>`).join('')}
        <div class="factor">
          <span class="factor-top"><strong>Luna</strong><b>${act.moon.illum} %</b></span>
          <small>${act.moon.name}${act.moon.nearNewOrFull ? ': cerca de luna nueva o llena, se suma un pequeño extra.' : '.'}</small>
        </div>
      </div>
      ${fc.length ? `
      <div class="picker-label">Próximas ${fc.length} horas</div>
      <div class="act-chart">${fc.map(h => `
        <span class="act-col${best && h.ts >= best.from && h.ts < best.to ? ' best' : ''}" style="--ac:${activityColor(h.score)}">
          <em>${h.score}</em><i style="height:${Math.max(6, h.score)}%"></i>
          ${h.code !== null && h.code !== undefined ? weatherIcon(h.code, h.day) : ''}<small>${h.t.slice(11, 13)}</small>
        </span>`).join('')}
      </div>
      ${best ? `<p class="act-best">Mejor franja: <b>${fmtHM(best.from)}–${fmtHM(best.to)}</b> (≈ ${Math.round(best.s)} %)</p>` : ''}` : ''}
      <p class="method-note">Estimación orientativa para carpa a partir de la temperatura del agua (lo que más pesa), la tendencia de la presión, la luz y la hora, el viento y el cielo. ${act.partial ? 'Sin temperatura del agua el cálculo es menos fiable. ' : ''}Cada agua es distinta: úsalo como guía.</p>`;
  }

  /** Detalle de condiciones: datos del tiempo, método, tipo de agua y temperatura manual. */
  async function conditionsDialog() {
    const ws = Object.assign({ body: 'medium', mode: 'auto', manual: null }, state.water);
    let body = ws.body, mode = ws.mode, manual = ws.manual;

    const res = await openModal({
      title: 'Condiciones',
      text: '',
      okLabel: 'GUARDAR',
      custom: (el, done) => {
        const draw = () => {
          const w = state.weather;
          const est = w ? estimateWater(w, body) : null;
          const shown = mode === 'manual' && typeof manual === 'number' ? manual : est;
          const c = w && w.current;
          const trend = w ? pressureTrend(w) : null;
          const ti = w ? todayIndex(w) : 0;
          const means = w ? w.daily.temperature_2m_mean.slice(Math.max(0, ti - 13), ti + 1) : [];
          const days = w ? w.daily.time.slice(Math.max(0, ti - 13), ti + 1) : [];
          const lo = Math.min(...means), hi = Math.max(...means);
          const span = Math.max(1, hi - lo);
          el.innerHTML = `
            <div class="water-hero">
              <span class="cond-label">Temperatura del agua ${mode === 'manual' ? '· manual' : '· estimada'}</span>
              <span class="water-big">${shown === null || shown === undefined ? '—' : fmtNum(shown)}<small>°C</small></span>
              ${mode === 'manual' && est !== null ? `<span class="water-sub">Estimación automática: ${fmtNum(est)} °C</span>` : ''}
            </div>
            ${activityHtml()}

            <div class="picker-label">Tipo de agua</div>
            <div class="seg">${Object.entries(WATER_BODIES).map(([k, v]) => `
              <button class="seg-btn${k === body ? ' selected' : ''}" data-body="${k}"><b>${v.name}</b><small>${v.hint}</small></button>`).join('')}
            </div>

            <div class="picker-label">Medición propia</div>
            <div class="manual-row">
              <input id="manualTemp" type="number" inputmode="decimal" step="0.1" min="0" max="35" placeholder="°C del termómetro" value="${mode === 'manual' && typeof manual === 'number' ? manual : ''}">
              <button class="btn btn-ghost" data-manual="${mode === 'manual' ? 'auto' : 'set'}">${mode === 'manual' ? 'USAR ESTIMACIÓN' : 'USAR ESTA'}</button>
            </div>

            ${c ? `
            <div class="picker-label">Tiempo ahora ${w.place ? `· ${escapeHtml(w.place)}` : ''}</div>
            <div class="detail-list">
              <div><span>Cielo</span><b class="sky-cell">${weatherIcon(c.weather_code, c.is_day !== 0)}${WEATHER_CODES[c.weather_code] || '—'}</b></div>
              <div><span>Aire</span><b>${fmtNum(c.temperature_2m)} °C <small>sensación ${fmtNum(c.apparent_temperature)} °C</small></b></div>
              <div><span>Humedad</span><b>${fmtNum(c.relative_humidity_2m, 0)} %</b></div>
              <div><span>Viento</span><b>${fmtNum(c.wind_speed_10m, 0)} km/h ${compass(c.wind_direction_10m)} <small>rachas ${fmtNum(c.wind_gusts_10m, 0)}</small></b></div>
              <div><span>Presión</span><b>${fmtNum(c.pressure_msl, 0)} hPa ${trendArrow(trend)} <small>${trend === null ? '' : `${trendText(trend)} (${trend > 0 ? '+' : ''}${fmtNum(trend)} en 3 h)`}</small></b></div>
              <div><span>Nubosidad</span><b>${fmtNum(c.cloud_cover, 0)} %</b></div>
              <div><span>Precipitación</span><b>${fmtNum(c.precipitation)} mm <small>hoy ${fmtNum(w.daily.precipitation_sum[ti] || 0)} mm</small></b></div>
              <div><span>Amanecer / atardecer</span><b>${(w.daily.sunrise[ti] || '').slice(11, 16)} · ${(w.daily.sunset[ti] || '').slice(11, 16)}</b></div>
              <div><span>Hoy</span><b>${fmtNum(w.daily.temperature_2m_min[ti])}° / ${fmtNum(w.daily.temperature_2m_max[ti])}° <small>media ${fmtNum(w.daily.temperature_2m_mean[ti])}°</small></b></div>
            </div>

            <div class="picker-label">Media diaria del aire · 14 días</div>
            <div class="mini-chart">${means.map((m, i) => `
              <span class="mini-bar" title="${days[i]}: ${fmtNum(m)} °C"><i style="height:${12 + (m - lo) / span * 88}%"></i></span>`).join('')}
            </div>
            <div class="mini-axis"><span>${fmtNum(lo)}°</span><span>hace 14 días → hoy</span><span>${fmtNum(hi)}°</span></div>
            ` : ''}

            <p class="method-note">La temperatura del agua se estima con la media diaria del aire de los últimos 14 días, aplicando la inercia térmica del tipo de agua (modelo simplificado tipo air2water). Es orientativa: si llevas termómetro, introduce tu medición.</p>
            <div class="cond-actions">
              <button class="btn btn-ghost" data-refresh="1">${ICONS.reset} ACTUALIZAR UBICACIÓN Y TIEMPO</button>
            </div>
            <p class="attribution">Datos meteorológicos: Open-Meteo.com · Lugar: © OpenStreetMap</p>`;
        };
        el.onclick = e => {
          const b = e.target.closest('[data-body]');
          const m = e.target.closest('[data-manual]');
          const r = e.target.closest('[data-refresh]');
          if (b) { body = b.dataset.body; draw(); }
          else if (m) {
            if (m.dataset.manual === 'auto') { mode = 'auto'; draw(); }
            else {
              const v = parseFloat(String($('#manualTemp').value).replace(',', '.'));
              if (isNaN(v) || v < 0 || v > 35) { toast('Escribe una temperatura entre 0 y 35 °C.'); return; }
              manual = Math.round(v * 10) / 10; mode = 'manual'; draw();
            }
          } else if (r) done('refresh');
        };
        draw();
        return () => ({ body, mode, manual });
      }
    });

    if (res === 'refresh') { refreshWeather(); return; }
    if (res) { state.water = res; commit(); }
  }

  /* =========================================================
     Cebos y combinaciones: efectividad según la temperatura
     ========================================================= */

  const MAX_COMBO = 3;

  /** Minutos de efectividad de un cebo a la temperatura indicada (o a 15 °C si no se conoce). */
  function baitLifeMin(bait, t) {
    const temp = t === null || t === undefined ? REF_TEMP : Math.min(30, Math.max(2, t));
    return bait.base * Math.pow(bait.q10 || 2, (REF_TEMP - temp) / 10);
  }

  /** Cebos (objetos) puestos en una caña: uno solo o una combinación. */
  const rodBaits = rod => (rod.baits || []).map(baitById).filter(Boolean);
  const baitsLabel = list => list.map(b => b.name).join(' + ');
  const rodBaitLabel = rod => {
    const l = rodBaits(rod);
    return l.length > 1 && rod.comboName ? rod.comboName : baitsLabel(l);
  };
  const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  const savedComboFor = ids => (state.combos || []).find(c => sameSet(c.baits, ids)) || null;

  /**
   * Efectividad de un montaje: cada cebo aporta su tiempo de atracción y el
   * porcentaje es la atracción que le queda sumando la de todos:
   *   E(t) = Σ max(0, vida_i − t) / Σ vida_i
   * Así pesa más el cebo que más dura y el montaje sigue atrayendo hasta que
   * se agota el último (el boilie sigue trabajando cuando el maíz ya no).
   */
  function comboLifeMs(list, t) {
    return list.length ? Math.max(...list.map(b => baitLifeMin(b, t))) * 60000 : 0;
  }
  function comboPct(list, t, inWaterMs) {
    const lives = list.map(b => baitLifeMin(b, t) * 60000);
    const total = lives.reduce((a, b) => a + b, 0);
    return total ? lives.reduce((a, l) => a + Math.max(0, l - inWaterMs), 0) / total : 0;
  }

  /** Estado del cebo o combinación de una caña. */
  function baitStatus(rod) {
    const baits = rodBaits(rod);
    if (!baits.length) return null;
    const wt = waterTemp();
    const lifeMs = comboLifeMs(baits, wt.t);
    const inWater = Math.max(0, elapsedOf(rod) - (rod.baitOffsetMs || 0));
    const remaining = lifeMs - inWater;
    const pct = Math.max(0, Math.min(1, comboPct(baits, wt.t, inWater)));
    const level = pct <= 0 ? 'out' : pct < 0.2 ? 'low' : pct < 0.5 ? 'mid' : 'ok';
    const comps = baits.map(b => {
      const l = baitLifeMin(b, wt.t) * 60000;
      return { bait: b, lifeMs: l, pct: Math.max(0, Math.min(1, 1 - inWater / l)), out: wt.t !== null && (wt.t < b.min || wt.t > b.max) };
    });
    return {
      baits, bait: baits[0], combo: baits.length > 1, label: rodBaitLabel(rod),
      wt, lifeMs, inWater, remaining, pct, level, comps, outOfRange: comps.some(c => c.out)
    };
  }

  const LEVEL_TEXT = { ok: 'Eficaz', mid: 'Perdiendo fuerza', low: 'Casi sin efectividad', out: 'Agotado' };

  /** Imagen de un cebo o pila de imágenes de una combinación. */
  const baitStack = (list, cls) => list.length === 1
    ? baitImg(list[0], cls)
    : `<span class="bait-stack ${cls}-stack">${list.map(b => baitImg(b, cls)).join('')}</span>`;

  /** Texto corto de la línea del cebo en la tarjeta de la caña. */
  function baitLineText(rod, st) {
    if (rod.status === 'idle') return `Dura ≈ ${fmtDuration(st.lifeMs)}${st.wt.t !== null ? ` a ${fmtNum(st.wt.t)} °C` : ''}`;
    if (st.level === 'out') return `Agotado · relanza con cebo nuevo`;
    const pre = rod.status === 'paused' ? 'En pausa · ' : '';
    return `${pre}${Math.round(st.pct * 100)} % · pérdida de efectividad en ${fmtDuration(st.remaining)}`;
  }

  function baitRowHtml(rod) {
    const st = baitStatus(rod);
    if (!st) {
      return `<button class="bait-row bait-empty" data-act="bait">${ICONS.hook}<span>Elegir cebo o combinación</span></button>`;
    }
    return `
      <button class="bait-row lvl-${st.level}${rod.status === 'idle' ? ' idle' : ''}" data-act="bait">
        <span class="bait-top">
          ${baitStack(st.baits, 'bait-thumb')}<span class="bait-name">${escapeHtml(st.label)}</span>
          ${st.combo ? `<span class="combo-badge">${st.baits.length}</span>` : ''}
          ${st.outOfRange ? '<span class="bait-warn" title="Fuera de su rango de temperatura">!</span>' : ''}
        </span>
        <span class="bait-meta">${baitLineText(rod, st)}</span>
        <span class="bait-bar"><i style="width:${rod.status === 'idle' ? 100 : Math.round(st.pct * 100)}%"></i></span>
      </button>`;
  }

  /** Actualiza solo la línea del cebo (se llama en cada refresco de pantalla). */
  function updateBaitRow(card, rod) {
    const row = card.querySelector('.bait-row');
    if (!row || row.classList.contains('bait-empty')) return;
    const st = baitStatus(rod);
    if (!st) return;
    const lvl = `lvl-${st.level}`;
    ['lvl-ok', 'lvl-mid', 'lvl-low', 'lvl-out'].forEach(c => row.classList.toggle(c, c === lvl));
    row.classList.toggle('idle', rod.status === 'idle');
    const meta = row.querySelector('.bait-meta');
    const txt = baitLineText(rod, st);
    if (meta.textContent !== txt) meta.textContent = txt;
    row.querySelector('.bait-bar i').style.width = `${rod.status === 'idle' ? 100 : Math.round(st.pct * 100)}%`;
  }

  /** Aviso dentro de la app cuando un cebo se agota con la app abierta. */
  function checkBaitExpiry() {
    let changed = false;
    state.rods.forEach(rod => {
      if (rod.status !== 'running' || rod.baitAlerted) return;
      const st = baitStatus(rod);
      if (!st || st.remaining > 0) return;
      rod.baitAlerted = true;
      changed = true;
      flashAlarm(rod.id);
      if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 200]);
      const rodId = rod.id;
      toast(`${rod.name}: ${st.combo ? 'la combinación' : 'el cebo'} (${st.label}) ha perdido su efectividad. Relanza con cebo nuevo.`, {
        label: 'CEBO NUEVO',
        onClick: () => {
          const r = state.rods.find(x => x.id === rodId);
          if (r) { refreshBait(r); toast(`${r.name}: tiempo del cebo a cero.`); }
        }
      });
    });
    if (changed) save();
  }

  /** Reinicia el reloj del cebo (cebo nuevo o relanzado) sin tocar el cronómetro de la caña. */
  function refreshBait(rod) {
    rod.baitOffsetMs = elapsedOf(rod);
    rod.baitAlerted = false;
    commit();
  }

  /** Programa en Android las notificaciones de cebo agotado (funcionan con la app cerrada). */
  function syncBaitAlarms() {
    if (!nativeBridge || !nativeBridge.syncBaitAlarms) return;
    const list = [];
    if (!isSimple()) state.rods.forEach(rod => {
      if (rod.status !== 'running' || rod.baitAlerted) return;
      const st = baitStatus(rod);
      if (!st || st.remaining <= 0) return;
      list.push({
        id: rod.id,
        at: Math.round(now() + st.remaining),
        title: `${T('Cebo agotado')} · ${rod.name}`,
        text: `${T(st.label)}: ${T('{0} en el agua', fmtDuration(st.lifeMs))}${st.wt.t !== null ? ` (${T('agua ≈ {0} °C', fmtNum(st.wt.t))})` : ''}. ${T('Relanza con cebo nuevo.')}`
      });
    });
    try { nativeBridge.syncBaitAlarms(JSON.stringify(list)); } catch (_) {}
  }

  let notifAsked = false;
  function askNotificationPermission() {
    if (notifAsked) return;
    notifAsked = true;
    if (nativeBridge && nativeBridge.requestNotificationPermission) nativeBridge.requestNotificationPermission();
  }

  /**
   * Selector de cebo: un cebo, una combinación nueva (hasta 3) o una combinación guardada.
   * Devuelve { ids, name } o null.
   */
  function baitPickerDialog(rod) {
    const current = (rod.baits || []).map(id => (baitById(id) || {}).id).filter(Boolean);
    let cat = 'all';
    let query = '';
    let multi = current.length > 1;
    let sel = multi ? current.slice() : [];
    let saving = false;
    let firstDraw = true;
    const wt = waterTemp();
    const norm = t => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const catName = id => (BAIT_CATEGORIES.find(c => c.id === id) || {}).name || '';

    return openModal({
      title: current.length ? `Cambiar cebo · ${rod.name}` : `Cebo para ${rod.name}`,
      text: '',
      hideOk: true,
      full: true,
      custom: (el, done) => {
        el.innerHTML = `
          <div class="picker-head sheet-head">
            <p class="picker-info">${wt.t === null
              ? 'Sin temperatura del agua: los tiempos se calculan para 15 °C.'
              : `Tiempos para el agua a <b>${fmtNum(wt.t)} °C</b>${wt.source === 'manual' ? ' (manual)' : ' (estimada)'}.`}</p>
            <div class="mode-switch">
              <button data-mode="single">Cebo simple</button>
              <button data-mode="multi">Cebo combinado</button>
              <span class="mode-thumb"></span>
            </div>
            <input id="baitSearch" class="search" type="search" placeholder="Buscar cebo…" autocomplete="off">
            <div class="chips"></div>
          </div>
          <div class="bait-list"></div>
          <div class="combo-bar"></div>`;
        const listEl = el.querySelector('.bait-list');
        const chipsEl = el.querySelector('.chips');
        const barEl = el.querySelector('.combo-bar');

        const drawChips = () => {
          const combos = state.combos || [];
          if (cat === 'combos' && !combos.length) cat = 'all';
          chipsEl.innerHTML = [['all', 'Todos'], ['fav', `<span class="chip-star">${STAR_SVG}</span>Favoritos`], ...(combos.length ? [['combos', 'Combinaciones']] : []),
            ...BAIT_CATEGORIES.map(c => [c.id, c.name])]
            .map(([id, n]) => `<button class="chip${id === cat ? ' selected' : ''}" data-cat="${id}">${n}</button>`).join('');
        };

        const itemHtml = b => {
          const life = baitLifeMin(b, wt.t) * 60000;
          const out = wt.t !== null && (wt.t < b.min || wt.t > b.max);
          const fav = isFav(b.id);
          const pos = sel.indexOf(b.id);
          const isCurrent = !multi && current.length === 1 && current[0] === b.id;
          return `
            <div class="bait-item${isCurrent || pos >= 0 ? ' selected' : ''}">
              <button class="bait-pick" data-bait="${b.id}">
                ${multi ? `<span class="sel-dot${pos >= 0 ? ' on' : ''}">${pos >= 0 ? pos + 1 : ''}</span>` : ''}
                ${baitImg(b, 'bait-pic')}
                <span class="bait-item-main">
                  <strong>${escapeHtml(b.name)}${isCurrent ? ' <span class="tag">ACTUAL</span>' : ''}</strong>
                  <span class="bait-item-time">≈ ${fmtDuration(life)}</span>
                  <small>${catName(b.cat)} · <span class="nw">ideal ${b.min}–${b.max} °C</span>${out ? ` · <em>${wt.t < b.min ? 'agua fría' : 'agua caliente'}</em>` : ''}</small>
                </span>
              </button>
              <button class="fav-btn${fav ? ' on' : ''}" data-fav="${b.id}" aria-label="${fav ? 'Quitar de favoritos' : 'Marcar como favorito'}">${STAR_SVG}</button>
            </div>`;
        };

        const comboHtml = c => {
          const list = c.baits.map(baitById).filter(Boolean);
          if (list.length < 2) return '';
          const isCurrent = sameSet(c.baits, current);
          return `
            <div class="bait-item combo-item${isCurrent ? ' selected' : ''}">
              <button class="bait-pick" data-combo="${c.id}">
                ${baitStack(list, 'bait-pic')}
                <span class="bait-item-main">
                  <strong>${escapeHtml(c.name)}${isCurrent ? ' <span class="tag">ACTUAL</span>' : ''}</strong>
                  <span class="bait-item-time">≈ ${fmtDuration(comboLifeMs(list, wt.t))}</span>
                  <small>${escapeHtml(baitsLabel(list))}</small>
                </span>
              </button>
              <button class="fav-btn del" data-delcombo="${c.id}" aria-label="Borrar combinación">${ICONS.trash}</button>
            </div>`;
        };

        const drawList = () => {
          const q = norm(query.trim());
          const match = b => !q || norm(b.name + ' ' + (window.I18N ? I18N.tr(b.name) : '') + ' ' + (b.en || '')).includes(q);
          const combos = (state.combos || []).filter(c => !q || norm(c.name + ' ' + baitsLabel(c.baits.map(baitById).filter(Boolean))).includes(q));
          let html = '';
          if (cat === 'all') {
            const favs = BAITS.filter(b => isFav(b.id) && match(b));
            const rest = BAITS.filter(b => !isFav(b.id) && match(b));
            if (combos.length) html += `<div class="list-label">Combinaciones guardadas</div>${combos.map(comboHtml).join('')}`;
            if (favs.length) html += `<div class="list-label list-label-star">${STAR_SVG}Favoritos</div>${favs.map(itemHtml).join('')}`;
            if (combos.length || favs.length) html += '<div class="list-label">Todos los cebos</div>';
            html += rest.map(itemHtml).join('');
          } else if (cat === 'fav') {
            const favs = BAITS.filter(b => isFav(b.id) && match(b));
            html = favs.length ? favs.map(itemHtml).join('')
              : '<p class="empty">Aún no tienes favoritos.<br>Toca la estrella de un cebo para añadirlo.</p>';
          } else if (cat === 'combos') {
            html = combos.map(comboHtml).join('');
          } else {
            html = BAITS.filter(b => b.cat === cat && match(b)).map(itemHtml).join('');
          }
          listEl.innerHTML = html || '<p class="empty">No hay cebos con ese nombre.</p>';
          listEl.classList.toggle('stagger', firstDraw);
          firstDraw = false;
        };

        const drawBar = () => {
          el.querySelector('.mode-switch').classList.toggle('multi', multi);
          barEl.classList.toggle('show', multi);
          if (!multi) { barEl.innerHTML = ''; return; }
          const list = sel.map(baitById).filter(Boolean);
          const saved = list.length > 1 ? savedComboFor(sel) : null;
          if (saving) {
            barEl.innerHTML = `
              <div class="combo-save">
                <input id="comboName" type="text" maxlength="30" placeholder="Nombre de la combinación" value="${escapeHtml(baitsLabel(list))}">
                <button class="btn btn-ghost" data-savecancel="1">${ICONS.reset}</button>
                <button class="btn btn-primary" data-saveok="1">GUARDAR</button>
              </div>`;
            setTimeout(() => { const i = el.querySelector('#comboName'); if (i) { i.focus(); i.select(); } }, 30);
            return;
          }
          barEl.innerHTML = `
            <div class="combo-sel">
              ${list.length ? list.map(b => `<span class="combo-chip" data-unsel="${b.id}">${baitImg(b, 'bait-chip-img')}${escapeHtml(b.name)}<i>×</i></span>`).join('<span class="plus">+</span>')
                : '<span class="combo-hint">Toca hasta 3 cebos para combinarlos</span>'}
            </div>
            <div class="combo-foot">
              <span class="combo-life">${list.length ? `≈ <b>${fmtDuration(comboLifeMs(list, wt.t))}</b>${list.length > 1 ? ' en total' : ''}` : ''}</span>
              <button class="btn btn-ghost" data-savecombo="1"${list.length < 2 || saved ? ' disabled' : ''}>${saved ? 'GUARDADA ✓' : 'GUARDAR'}</button>
              <button class="btn btn-primary" data-usecombo="1"${list.length ? '' : ' disabled'}>USAR</button>
            </div>`;
        };

        const confirmSave = () => {
          const list = sel.map(baitById).filter(Boolean);
          const name = (el.querySelector('#comboName').value || '').trim().slice(0, 30) || baitsLabel(list);
          state.combos = [...(state.combos || []), { id: newId(), name, baits: sel.slice() }];
          save();
          saving = false;
          drawChips(); drawList(); drawBar();
          toast(`Combinación «${name}» guardada.`);
        };

        el.onclick = e => {
          const t = e.target;
          const m = t.closest('[data-mode]');
          const c = t.closest('[data-cat]');
          const f = t.closest('[data-fav]');
          const b = t.closest('[data-bait]');
          const cb = t.closest('[data-combo]');
          const dc = t.closest('[data-delcombo]');
          const un = t.closest('[data-unsel]');
          if (m) {
            multi = m.dataset.mode === 'multi';
            if (multi && !sel.length && current.length === 1) sel = current.slice();
            saving = false;
            drawList(); drawBar();
          } else if (c) {
            cat = c.dataset.cat;
            drawChips(); drawList();
            listEl.scrollIntoView({ block: 'nearest' });
          } else if (f) {
            const id = f.dataset.fav;
            state.favBaits = isFav(id) ? state.favBaits.filter(x => x !== id) : [...(state.favBaits || []), id];
            save();
            drawList();
          } else if (dc) {
            const combo = (state.combos || []).find(x => x.id === dc.dataset.delcombo);
            if (!combo) return;
            const idx = state.combos.indexOf(combo);
            state.combos = state.combos.filter(x => x !== combo);
            save(); drawChips(); drawList(); drawBar();
            toast(`Combinación «${combo.name}» borrada.`, {
              label: 'DESHACER',
              onClick: () => { state.combos.splice(idx, 0, combo); save(); drawChips(); drawList(); drawBar(); }
            });
          } else if (cb) {
            const combo = (state.combos || []).find(x => x.id === cb.dataset.combo);
            if (combo) done({ ids: combo.baits.slice(), name: combo.name });
          } else if (b) {
            const id = b.dataset.bait;
            if (!multi) { done({ ids: [id], name: null }); return; }
            if (sel.includes(id)) sel = sel.filter(x => x !== id);
            else if (sel.length >= MAX_COMBO) { toast(`Una combinación puede llevar como máximo ${MAX_COMBO} cebos.`); return; }
            else sel = [...sel, id];
            saving = false;
            drawList(); drawBar();
          } else if (un) {
            sel = sel.filter(x => x !== un.dataset.unsel);
            drawList(); drawBar();
          } else if (t.closest('[data-savecombo]')) { saving = true; drawBar(); }
          else if (t.closest('[data-savecancel]')) { saving = false; drawBar(); }
          else if (t.closest('[data-saveok]')) confirmSave();
          else if (t.closest('[data-usecombo]') && sel.length) {
            const saved = sel.length > 1 ? savedComboFor(sel) : null;
            done({ ids: sel.slice(), name: saved ? saved.name : null });
          }
        };
        el.oninput = e => { if (e.target.id === 'baitSearch') { query = e.target.value; drawList(); } };
        el.onkeydown = e => { if (e.target.id === 'comboName' && e.key === 'Enter') confirmSave(); };
        drawChips(); drawList(); drawBar();
        return () => null;
      }
    });
  }

  /** Ficha del cebo o combinación de una caña. Devuelve 'refresh' | 'change' | 'remove' | 'savecombo' | null. */
  function baitDetailDialog(rod) {
    const st0 = baitStatus(rod);
    return openModal({
      title: st0.label,
      text: '',
      hideOk: true,
      custom: (el, done) => {
        const draw = () => {
          const st = baitStatus(rod);
          if (!st) return;
          const b = st.bait;
          const catName = id => (BAIT_CATEGORIES.find(c => c.id === id) || {}).name || '';
          const running = rod.status === 'running';
          const idle = rod.status === 'idle';
          const endTxt = idle ? 'Empieza a contar al pulsar INICIAR'
            : st.remaining <= 0 ? `Agotado hace ${fmtDuration(-st.remaining)}`
            : running ? `A las ${fmtHM(now() + st.remaining)} (en ${fmtDuration(st.remaining)})`
            : `Quedan ${fmtDuration(st.remaining)} (caña en pausa)`;
          const saved = st.combo ? savedComboFor(st.baits.map(x => x.id)) : null;
          const warn = st.comps.filter(c => c.out).map(c =>
            `${c.bait.name}: ideal ${c.bait.min}–${c.bait.max} °C, ${st.wt.t < c.bait.min ? 'suelta poca atracción con agua tan fría' : 'con agua tan caliente se deshace muy rápido'}`);
          el.innerHTML = `
            <div class="bait-hero lvl-${st.level}" style="${colorVars(rod.color)}">
              ${baitStack(st.baits, 'bait-hero-img')}
              ${!st.combo && b.en && b.en !== b.name && !(window.I18N && I18N.active) ? `<span class="bait-en">${escapeHtml(b.en)}</span>` : ''}
              ${st.combo ? `<span class="bait-en">Combinación de ${st.baits.length} cebos${saved ? ' · guardada' : ''}</span>` : ''}
              <span class="bait-pct">${idle ? '100' : Math.round(st.pct * 100)}<small>%</small></span>
              <span class="bait-state">${idle ? 'Listo para lanzar' : LEVEL_TEXT[st.level]}</span>
              <span class="bait-bar big"><i style="width:${idle ? 100 : Math.round(st.pct * 100)}%"></i></span>
            </div>
            ${warn.length ? `<p class="warn-box">Con el agua a ${fmtNum(st.wt.t)} °C: ${warn.map(escapeHtml).join('. ')}.</p>` : ''}
            ${st.combo ? `
              <div class="picker-label">Cebos del montaje</div>
              <div class="comp-list" style="${colorVars(rod.color)}">${st.comps.map(c => `
                <div class="comp">
                  ${baitImg(c.bait, 'bait-pic')}
                  <span class="comp-main">
                    <strong>${escapeHtml(c.bait.name)}</strong>
                    <small>Solo: ≈ ${fmtDuration(c.lifeMs)} · ${idle ? 'sin empezar' : c.pct <= 0 ? 'agotado' : `${Math.round(c.pct * 100)} %`}</small>
                    <span class="bait-bar"><i style="width:${idle ? 100 : Math.round(c.pct * 100)}%"></i></span>
                  </span>
                </div>`).join('')}
              </div>` : ''}
            <div class="detail-list">
              <div><span>${st.combo ? 'Tipos' : 'Tipo'}</span><b>${[...new Set(st.baits.map(x => catName(x.cat)))].join(', ')}</b></div>
              <div><span>En el agua</span><b>${fmt(st.inWater)}</b></div>
              <div><span>Vida estimada${st.combo ? ' (hasta el último cebo)' : ''}</span><b>${fmtDuration(st.lifeMs)} <small>${st.wt.t === null ? 'a 15 °C (sin dato del agua)' : `con el agua a ${fmtNum(st.wt.t)} °C`}</small></b></div>
              <div><span>Se agota</span><b>${endTxt}</b></div>
              ${st.combo ? '' : `<div><span>Referencia a 15 °C</span><b>${fmtDuration(b.base * 60000)}</b></div>
              <div><span>Rango ideal</span><b>${b.min}–${b.max} °C</b></div>`}
            </div>
            ${st.combo ? st.baits.map(x => `<p class="bait-note"><b>${escapeHtml(x.name)}:</b> ${escapeHtml(x.note)}</p>`).join('') : `<p class="bait-note">${escapeHtml(b.note)}</p>`}
            <p class="method-note">${st.combo
              ? 'Cálculo de la combinación: cada cebo aporta su tiempo de atracción según la temperatura del agua, y el porcentaje es la atracción que le queda al montaje sumando la de todos. Pesa más el cebo que más dura: cuando se agota el más corto el montaje baja, pero sigue atrayendo hasta que se agota el último.'
              : `Cálculo orientativo: duración de referencia a 15 °C corregida por la temperatura del agua (el deshecho y la liberación de atracción se aceleran unas ${fmtNum(b.q10)} veces por cada 10 °C más).`} Recibirás un aviso cuando llegue a 0 %.</p>
            <div class="bait-actions">
              <button class="btn btn-primary" data-do="refresh">${ICONS.reset} CEBO NUEVO</button>
              <button class="btn btn-pause" data-do="change">CAMBIAR</button>
            </div>
            ${st.combo && !saved ? '<button class="btn btn-ghost modal-extra" data-do="savecombo">GUARDAR COMBINACIÓN</button>' : ''}
            <button class="btn btn-danger-outline modal-extra" data-do="remove">QUITAR CEBO</button>`;
        };
        el.onclick = e => { const d = e.target.closest('[data-do]'); if (d) done(d.dataset.do); };
        draw();
        const timer = setInterval(draw, 1000);
        el._cleanup = () => clearInterval(timer);       // se detiene al cerrar la ventana
        return () => null;
      }
    });
  }

  async function openBait(rod) {
    if (!rodBaits(rod).length) {
      const r = await baitPickerDialog(rod);
      if (r) setBaits(rod, r.ids, r.name);
      return;
    }
    const act = await baitDetailDialog(rod);
    if (act === 'refresh') { refreshBait(rod); toast(`${rod.name}: tiempo del cebo a cero.`); }
    else if (act === 'remove') { rod.baits = []; rod.comboName = null; rod.baitAlerted = false; commit(); }
    else if (act === 'change') {
      const r = await baitPickerDialog(rod);
      if (r) setBaits(rod, r.ids, r.name);
    } else if (act === 'savecombo') {
      const ids = rodBaits(rod).map(b => b.id);
      const name = await promptDialog('Guardar combinación', 'Ponle un nombre para encontrarla rápido en el selector.', baitsLabel(rodBaits(rod)), 30);
      if (name === null) return;
      const n = name.trim().slice(0, 30) || baitsLabel(rodBaits(rod));
      state.combos = [...(state.combos || []), { id: newId(), name: n, baits: ids }];
      rod.comboName = n;
      commit();
      toast(`Combinación «${n}» guardada.`);
    }
  }

  function setBaits(rod, ids, name) {
    rod.baits = ids.filter(id => baitById(id)).slice(0, MAX_COMBO);
    rod.comboName = rod.baits.length > 1 ? (name || null) : null;
    rod.baitOffsetMs = elapsedOf(rod);
    rod.baitAlerted = false;
    baitSwap.add(rod.id);
    commit();
    askNotificationPermission();
    const st = baitStatus(rod);
    if (st) toast(`${rod.name}: ${st.label} · ${st.combo ? 'atrae en total' : 'dura'} ≈ ${fmtDuration(st.lifeMs)}${st.wt.t !== null ? ` con el agua a ${fmtNum(st.wt.t)} °C` : ''}.`);
  }

  /* =========================================================
     Aromas guardados aplicables con un toque
     ========================================================= */

  /** Aromas más habituales en carpfishing (sugerencias para añadir con un toque). */
  const SUGGESTED_AROMAS = [
    'Scopex', 'Tutti Frutti', 'Piña', 'Krill', 'Fresa', 'Calamar', 'Robin Red', 'Ajo', 'Chufa', 'Mejillón',
    'Cangrejo', 'Pescado', 'Plátano', 'Coco', 'Vainilla', 'Avellana', 'Mango', 'Miel', 'Anís', 'Mantequilla',
    'Hígado', 'Betaína', 'Ácido butírico'
  ];
  const aromaById = id => (state.aromas || []).find(a => a.id === id) || null;
  const aromaByName = name => (state.aromas || []).find(a => a.name.toLowerCase() === name.toLowerCase()) || null;

  function aromaRowHtml(rod) {
    const a = aromaById(rod.aroma);
    return a
      ? `<button class="aroma-chip on" data-act="aroma">${ICONS.drop}<span>${escapeHtml(a.name)}</span></button>`
      : `<button class="aroma-chip" data-act="aroma">${ICONS.drop}<span>Añadir aroma</span></button>`;
  }

  /** Ventana de aromas: aplicar uno guardado o sugerido, crear uno nuevo, borrar o quitar. */
  function aromaDialog(rod) {
    return openModal({
      title: `Aroma · ${rod.name}`,
      text: '',
      hideOk: true,
      full: true,
      custom: (el, done) => {
        const draw = () => {
          const list = state.aromas || [];
          const sugg = SUGGESTED_AROMAS.filter(n => !aromaByName(n));
          el.innerHTML = `
            <div class="sheet-head">
              <div class="aroma-add">
                <input id="aromaName" type="text" maxlength="28" placeholder="Escribe un aroma nuevo…" autocomplete="off">
                <button class="btn btn-primary" data-addaroma="1">AÑADIR</button>
              </div>
            </div>
            <div class="picker-label">Tus aromas · toca uno para aplicarlo</div>
            <div class="aroma-list">${list.length ? list.map(a => `
              <div class="bait-item aroma-item${a.id === rod.aroma ? ' selected' : ''}">
                <button class="bait-pick" data-aroma="${a.id}">
                  <span class="aroma-ico">${ICONS.drop}</span>
                  <span class="bait-item-main"><strong>${escapeHtml(a.name)}${a.id === rod.aroma ? ' <span class="tag">ACTUAL</span>' : ''}</strong></span>
                </button>
                <button class="fav-btn del" data-delaroma="${a.id}" aria-label="Borrar aroma">${ICONS.trash}</button>
              </div>`).join('') : '<p class="stat-empty">Aún no tienes aromas guardados. Escribe uno arriba o elige uno de los sugeridos.</p>'}
            </div>
            ${sugg.length ? `
            <div class="picker-label">Sugeridos · los más usados en carpfishing</div>
            <div class="sugg-chips">${sugg.map(n => `<button class="chip sugg" data-sugg="${escapeHtml(n)}">＋ ${escapeHtml(n)}</button>`).join('')}</div>` : ''}
            ${rod.aroma ? '<button class="btn btn-danger-outline modal-extra" data-noaroma="1">QUITAR AROMA DE ESTA CAÑA</button>' : ''}`;
        };
        const addName = raw => {
          const name = (raw || '').trim().slice(0, 28);
          if (!name) { toast('Escribe el nombre del aroma.'); const i = el.querySelector('#aromaName'); if (i) i.focus(); return; }
          const exists = aromaByName(name);
          const aroma = exists || { id: newId(), name };
          if (!exists) state.aromas = [aroma, ...(state.aromas || [])];
          save();
          done({ apply: aroma.id, added: !exists });
        };
        el.onclick = e => {
          const t = e.target;
          const ap = t.closest('[data-aroma]');
          const del = t.closest('[data-delaroma]');
          const sg = t.closest('[data-sugg]');
          if (t.closest('[data-addaroma]')) addName(el.querySelector('#aromaName').value);
          else if (sg) addName(sg.dataset.sugg);
          else if (ap) done({ apply: ap.dataset.aroma });
          else if (t.closest('[data-noaroma]')) done('remove');
          else if (del) {
            const a = aromaById(del.dataset.delaroma);
            if (!a) return;
            const idx = state.aromas.indexOf(a);
            state.aromas = state.aromas.filter(x => x !== a);
            save(); draw();
            toast(`Aroma «${a.name}» borrado.`, { label: 'DESHACER', onClick: () => { state.aromas.splice(idx, 0, a); save(); draw(); } });
          }
        };
        el.onkeydown = e => { if (e.target.id === 'aromaName' && e.key === 'Enter') addName(e.target.value); };
        draw();
        return () => null;
      }
    });
  }

  async function openAroma(rod) {
    const r = await aromaDialog(rod);
    if (!r) return;
    if (r === 'remove') { rod.aroma = null; baitSwap.add(rod.id); commit(); return; }
    const a = aromaById(r.apply);
    if (!a) return;
    rod.aroma = a.id;
    baitSwap.add(rod.id);
    commit();
    toast(`${rod.name}: aroma ${a.name}${r.added ? ' guardado y' : ''} aplicado.`);
  }

  /* =========================================================
     Estadísticas
     ========================================================= */

  let statsFilter = 'all';               // 'all' | '30d' | 'current'
  // Pestaña predeterminada: la sesión en curso si la hay; si no, «Todo». Se respeta lo que elija el usuario
  // hasta que empiece o termine una sesión.
  let statsAuto = true, statsAutoKey = null;
  function statsDefault() {
    const key = state.sessionStart ? state.sessionId || 'on' : 'off';
    if (key !== statsAutoKey) { statsAutoKey = key; statsAuto = true; }
    if (statsAuto) statsFilter = state.sessionStart ? 'current' : 'all';
  }
  const TREND_LABEL = { up: 'Subiendo', stable: 'Estable', down: 'Bajando' };
  const trendKey = d => d === null || d === undefined ? null : d > 0.8 ? 'up' : d < -0.8 ? 'down' : 'stable';

  /** Picadas y sesiones que entran en el filtro elegido. */
  function statsData() {
    const since = statsFilter === '30d' ? now() - 30 * 86400000 : 0;
    let bites = state.history.slice();
    let sessions = state.sessions.slice();
    if (statsFilter.startsWith('session:')) {
      // Una sesión terminada concreta (selector de sesiones)
      const id = statsFilter.slice(8);
      const ses = state.sessions.find(x => x.id === id);
      bites = bites.filter(e => e.sessionId === id);
      return { bites, nSessions: ses ? 1 : 0, fishedMs: ses ? Math.max(0, ses.end - ses.start) : 0, session: ses };
    }
    if (statsFilter === 'current') {
      bites = state.sessionId ? bites.filter(e => e.sessionId === state.sessionId) : [];
      sessions = [];
    } else if (since) {
      bites = bites.filter(e => e.at >= since);
      sessions = sessions.filter(s => s.end >= since);
    }
    let fishedMs = sessions.reduce((a, s) => a + Math.max(0, s.end - s.start), 0);
    let nSessions = sessions.length;
    if (state.sessionStart) {
      fishedMs += now() - state.sessionStart;
      nSessions += 1;
    }
    return { bites, nSessions, fishedMs };
  }

  /** Cuenta por clave y ordena de mayor a menor. */
  function countBy(items, keyFn) {
    const m = new Map();
    items.forEach(e => {
      const k = keyFn(e);
      if (k === null || k === undefined || k === '') return;
      const v = m.get(k) || { key: k, n: 0, ms: 0 };
      v.n++; v.ms += e.elapsedMs || 0;
      m.set(k, v);
    });
    return [...m.values()].sort((a, b) => b.n - a.n);
  }

  function barRows(rows, { max = 8, avg = false, icons = null } = {}) {
    if (!rows.length) return '<p class="stat-empty">Sin datos todavía.</p>';
    const top = rows[0].n;
    return rows.slice(0, max).map(r => `
      <div class="stat-row">
        ${icons ? `<span class="stat-ico">${icons(r.key) || ''}</span>` : ''}
        <span class="stat-name">${escapeHtml(String(r.key))}${avg ? `<small>media en el agua ${fmtDuration(r.ms / r.n)}</small>` : ''}</span>
        <span class="stat-bar"><i style="width:${Math.max(6, r.n / top * 100)}%"></i></span>
        <b>${r.n}</b>
      </div>`).join('');
  }

  const pctOf = (n, total) => total ? Math.round(n / total * 100) : 0;

  let statsSesOpen = false;      // lista del selector de sesión desplegada
  function renderStats() {
    const el = $('#stats');
    if (!el) return;
    statsDefault();
    const { bites, nSessions, fishedMs } = statsData();
    const total = bites.length;
    if (statsFilter.startsWith('session:') && !state.sessions.some(x => 'session:' + x.id === statsFilter)) statsFilter = 'all';
    // Selector de sesión: cuarta casilla; al elegirla aparece debajo la lista de sesiones
    const picking = statsFilter.startsWith('session:');
    const sesSel = picking ? (() => {
      const cur = state.sessions.find(x => statsFilter === 'session:' + x.id) || state.sessions[0];
      const nBites = id => state.history.filter(e => e.sessionId === id).length;
      const bitesTxt = n => n === 1 ? T('1 picada') : T('{0} picadas', n);
      const meta = x => `${new Date(x.start).toLocaleDateString(LOC, { day: 'numeric', month: 'short', year: 'numeric' })} · ${fmtDuration(Math.max(0, x.end - x.start))} · ${bitesTxt(nBites(x.id))}`;
      return `
      <div class="ses-pick${statsSesOpen ? ' open' : ''}">
        <button class="ses-pick-btn" data-sesopen aria-expanded="${statsSesOpen}">
          <svg class="ses-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg>
          <span><b>${escapeHtml(cur.name)}</b><small>${meta(cur)}</small></span>
          <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>
        </button>
        ${statsSesOpen ? `<div class="ses-list">${state.sessions.map(x => `
          <button class="ses-item${x.id === cur.id ? ' selected' : ''}" data-sespick="${x.id}">
            <span><b>${escapeHtml(x.name)}</b><small>${meta(x)}</small></span>
            ${x.id === cur.id ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : ''}
          </button>`).join('')}</div>` : ''}
      </div>`;
    })() : '';
    const chipList = [['all', 'Todo'], ['30d', 'Últimos 30 días'], ['current', 'Sesión en curso']];
    if (state.sessions.length) chipList.push(['pick', 'Selector de sesión']);
    const chips = `<div class="chips chips-scroll">` + chipList
      .map(([k, n]) => `<button class="chip${k === statsFilter || (k === 'pick' && picking) ? ' selected' : ''}" data-sfilter="${k}">${n}</button>`).join('') + `</div>` + sesSel;

    if (!total) {
      el.innerHTML = `${chips}
        <div class="stat-kpis">
          <div><b>0</b><span>picadas</span></div><div><b>${nSessions}</b><span>sesiones</span></div><div><b>${fmtDuration(fishedMs)}</b><span>de pesca</span></div>
        </div>
        <p class="empty">Aún no hay picadas en este periodo.<br>Las estadísticas se irán llenando con cada <b>PICADA</b> que registres: cebo, aroma, hora, temperatura del agua y presión.</p>`;
      revealStatsChip(el);
      return;
    }

    const byBait = countBy(bites, e => e.baitName || 'Sin cebo anotado');
    const byAroma = countBy(bites, e => e.aromaName || null);
    const byTemp = countBy(bites, e => typeof e.waterTemp !== 'number' ? null
      : e.waterTemp < 8 ? 'Menos de 8 °C' : e.waterTemp < 12 ? '8–12 °C' : e.waterTemp < 16 ? '12–16 °C' : e.waterTemp < 20 ? '16–20 °C' : '20 °C o más');
    const tempOrder = ['Menos de 8 °C', '8–12 °C', '12–16 °C', '16–20 °C', '20 °C o más'];
    byTemp.sort((a, b) => tempOrder.indexOf(a.key) - tempOrder.indexOf(b.key));
    const byTrend = countBy(bites, e => e.pressureTrend ? TREND_LABEL[e.pressureTrend] : null);
    const hours = Array(12).fill(0);
    bites.forEach(e => { hours[Math.floor(new Date(e.at).getHours() / 2)]++; });
    const hMax = Math.max(...hours);
    const bestH = hours.indexOf(hMax);
    const avgMs = bites.reduce((a, e) => a + (e.elapsedMs || 0), 0) / total;
    const perHour = fishedMs > 0 ? total / (fishedMs / 3600000) : 0;

    // Frases destacadas
    const insights = [];
    if (byBait[0] && byBait[0].key !== 'Sin cebo anotado') insights.push(`Tu cebo con más picadas es <b>${escapeHtml(byBait[0].key)}</b> (${pctOf(byBait[0].n, total)} %).`);
    if (hMax > 0) insights.push(`La franja con más acción es de <b>${pad(bestH * 2)}:00 a ${pad(bestH * 2 + 2)}:00</b>.`);
    if (byTrend[0]) insights.push(`Con la presión <b>${byTrend[0].key.toLowerCase()}</b> llegaron el ${pctOf(byTrend[0].n, byTrend.reduce((a, r) => a + r.n, 0))} % de las picadas con dato.`);
    if (byTemp.length) { const t = byTemp.slice().sort((a, b) => b.n - a.n)[0]; insights.push(`Más picadas con el agua entre <b>${t.key}</b>.`); }

    const iconFor = name => {
      const ids = (bites.find(e => e.baitName === name) || {}).baitIds;
      const list = (ids || []).map(baitById).filter(Boolean);
      return list.length ? baitStack(list, 'bait-thumb') : '';
    };

    el.innerHTML = `
      ${chips}
      <div class="stat-kpis">
        <div><b>${total}</b><span>picadas</span></div>
        <div><b>${nSessions}</b><span>${nSessions === 1 ? 'sesión' : 'sesiones'}</span></div>
        <div><b>${fmtDuration(fishedMs)}</b><span>de pesca</span></div>
        <div><b>${perHour ? fmtNum(perHour, 2) : '—'}</b><span>picadas / hora</span></div>
        <div><b>${fmtDuration(avgMs)}</b><span>media en el agua</span></div>
        <div><b>${nSessions ? fmtNum(total / nSessions, 1) : '—'}</b><span>por sesión</span></div>
      </div>
      ${dupNoticeHtml()}
      ${insights.length ? `<div class="insights">${insights.map(t => `<p>${t}</p>`).join('')}</div>` : ''}

      ${catchStatsHtml(bites)}

      ${biteMapCardHtml(bites)}

      <h3 class="group-title">Cebos y combinaciones</h3>
      <div class="stat-card">${barRows(byBait, { avg: true, icons: iconFor })}</div>

      <h3 class="group-title">Aromas</h3>
      <div class="stat-card">${barRows(byAroma, { avg: true })}</div>

      <h3 class="group-title">Hora del día</h3>
      <div class="stat-card">
        <div class="hour-chart">${hours.map((n, i) => `<span class="hour-bar${n && n === hMax ? ' best' : ''}" title="${pad(i * 2)}–${pad(i * 2 + 2)} h: ${n}"><em>${n || ''}</em><i style="height:${hMax ? Math.max(n ? 8 : 2, n / hMax * 100) : 2}%"></i></span>`).join('')}</div>
        <div class="hour-axis"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>24 h</span></div>
      </div>

      <h3 class="group-title">Temperatura del agua</h3>
      <div class="stat-card">${barRows(byTemp, { max: 6 })}</div>

      <h3 class="group-title">Tendencia de la presión</h3>
      <div class="stat-card">${barRows(byTrend, { max: 3 })}</div>
`;
    hydratePhotos(el);
    revealStatsChip(el);
  }

  /** Que la casilla elegida se vea entera aunque la fila esté deslizada. */
  function revealStatsChip(el) {
    const row = el.querySelector('.chips-scroll'), chip = row && row.querySelector('.chip.selected');
    if (!chip) return;
    const l = chip.offsetLeft - row.offsetLeft, r = l + chip.offsetWidth;
    if (r > row.scrollLeft + row.clientWidth) row.scrollLeft = r - row.clientWidth + 12;
    else if (l < row.scrollLeft) row.scrollLeft = Math.max(0, l - 12);
  }

  /** Tarjeta "Mapa de picadas" de estadísticas. */
  function biteMapCardHtml(bites) {
    // Solo para una sesión: la que está en curso o una elegida en el selector
    if (!(statsFilter === 'current' || statsFilter.startsWith('session:'))) return '';
    const n = bites.filter(e => e.spot && e.spot.bait).length;
    return `
      <h3 class="group-title">Mapa de picadas</h3>
      <div class="stat-card bitemap-card">
        ${ICONS.pin}
        <b>${n ? (n === 1 ? '1 picada con posición' : T('{0} picadas con posición', n)) : 'Aún no hay picadas con posición'}</b>
        <p>${n ? 'Velas en el mapa de satélite, coloreadas por caña o por cebo.' : 'Marca la posición del cebo al guardar una captura y aparecerán aquí.'}</p>
        ${n ? '<button class="btn btn-primary" data-bitemap>VER MAPA</button>' : ''}
      </div>`;
  }

  async function openBiteMap() {
    const { bites } = statsData();
    const sessName = id => { const ss = state.sessions.find(x => x.id === id); return ss ? (ss.place || ss.name.split(' · ')[0]) : (state.weather && state.weather.place) || ''; };
    const points = bites.filter(e => e.spot && e.spot.bait).map(e => ({
      lat: e.spot.bait.lat, lon: e.spot.bait.lon, rod: e.spot.rod || null,
      rodName: e.rodName, rodColor: e.rodColor || '#22c55e',
      baitName: e.baitName ? (window.I18N ? I18N.tr(e.baitName) : e.baitName) : null,
      at: e.at, when: `${fmtDay(e.at)} · ${fmtHM(e.at)}`,
      catchText: e.catch ? catchLabel(e.catch) : '',
      place: sessName(e.sessionId)
    }));
    if (!points.length || !window.SpotMap) return;
    const ses = statsFilter.startsWith('session:') ? state.sessions.find(x => 'session:' + x.id === statsFilter) : null;
    const period = ses ? ses.name : ({ all: 'Todo', '30d': 'Últimos 30 días', current: 'Sesión en curso' }[statsFilter] || '');
    try {
      await SpotMap.openBites({ title: T('Mapa de picadas'), sub: `${points.length === 1 ? T('1 picada') : T('{0} picadas', points.length)} · ${T(period)}`, points });
    } catch (e) { toast('No se pudo abrir el mapa.'); }
  }

  /** Bloque "Capturas" de estadísticas: totales, mayor pez y desglose por tipo. */
  function catchStatsHtml(bites) {
    const withData = bites.filter(e => e.catch);
    if (!withData.length) return '';
    const caught = withData.filter(e => e.catch.outcome === 'caught');
    const lost = withData.length - caught.length;
    const weighed = caught.filter(e => e.catch.weightKg);
    const totalKg = weighed.reduce((a, e) => a + e.catch.weightKg, 0);
    const best = weighed.slice().sort((a, b) => b.catch.weightKg - a.catch.weightKg)[0];
    const byType = countBy(caught, e => e.catch.species === 'Carpa' ? (e.catch.carpType ? `Carpa ${e.catch.carpType.toLowerCase()}` : 'Carpa') : e.catch.species);
    return `
      <h3 class="group-title">Capturas</h3>
      <div class="stat-kpis">
        <div><b>${caught.length}</b><span>${caught.length === 1 ? 'captura' : 'capturas'}</span></div>
        <div><b>${pctOf(caught.length, withData.length)} %</b><span>picadas a red</span></div>
        <div><b>${weighed.length ? fmtKg(totalKg) : '—'}</b><span>peso total</span></div>
        <div><b>${weighed.length ? fmtKg(totalKg / weighed.length) : '—'}</b><span>peso medio</span></div>
        <div><b>${lost}</b><span>${lost === 1 ? 'se soltó' : 'se soltaron'}</span></div>
        <div><b>${best ? fmtKg(best.catch.weightKg) : '—'}</b><span>la más grande</span></div>
      </div>
      ${best ? `
      <button class="best-fish" data-catch-open="${best.id}">
        ${best.catch.photo ? `<span class="best-fish-photo"><img data-photo="${best.id}" alt=""></span>` : '<span class="best-fish-icon">🏆</span>'}
        <span class="best-fish-text"><small>Tu pez más grande</small><strong>${escapeHtml(catchLabel(best.catch))}</strong>
          <small>${fmtDay(best.at)} · ${escapeHtml(best.rodName)}${best.baitName ? ` · ${escapeHtml(best.baitName)}` : ''}</small></span>
      </button>` : ''}
      ${byType.length ? `<div class="stat-card">${barRows(byType, { max: 7 })}</div>` : ''}`;
  }

  $('#stats').addEventListener('change', e => {
    const sel = e.target.closest('[data-ssel]');
    if (sel && sel.value) { statsAuto = false; statsFilter = 'session:' + sel.value; renderStats(); }
  });
  $('#stats').addEventListener('click', e => {
    const c = e.target.closest('[data-sfilter]');
    if (e.target.closest('[data-sesopen]')) { statsSesOpen = !statsSesOpen; renderStats(); return; }
    const sp = e.target.closest('[data-sespick]');
    if (sp) { statsAuto = false; statsFilter = 'session:' + sp.dataset.sespick; statsSesOpen = false; renderStats(); return; }
    if (c) {
      statsSesOpen = false;
      statsAuto = false;
      if (c.dataset.sfilter === 'pick') {
        // Sin sesión elegida todavía: la última terminada
        if (!statsFilter.startsWith('session:') && state.sessions.length) statsFilter = 'session:' + state.sessions[0].id;
      } else statsFilter = c.dataset.sfilter;
      renderStats();
      return;
    }
    if (e.target.closest('[data-bitemap]')) { openBiteMap(); return; }
    const b = e.target.closest('[data-catch-open]');
    if (b) { const en = state.history.find(x => x.id === b.dataset.catchOpen); if (en) catchDialog(en); }
  });

  /* =========================================================
     Resumen de sesión para compartir (imagen + texto)
     ========================================================= */

  /** Datos de una sesión guardada (id) o de la sesión en curso ('current'). */
  function sessionSummary(id) {
    const cur = id === 'current';
    const s = cur ? null : state.sessions.find(x => x.id === id);
    if (!cur && !s) return null;
    const sid = cur ? state.sessionId : s.id;
    const bites = state.history.filter(e => sid && e.sessionId === sid).sort((a, b) => a.at - b.at);
    const start = cur ? (state.sessionStart || now()) : s.start;
    const end = cur ? now() : s.end;
    const w = cur ? weatherSnapshot() : (s.weather || null);
    return {
      name: cur ? (state.sessionName || defaultSessionName()) : s.name,
      start, end,
      place: cur ? (state.weather ? state.weather.place || '' : '') : (s.place || ''),
      waterTemp: cur ? waterTemp().t : (typeof s.waterTemp === 'number' ? s.waterTemp : null),
      weather: w,
      bites,
      byBait: countBy(bites, e => e.baitName || null),
      byAroma: countBy(bites, e => e.aromaName || null)
    };
  }

  /** Foto del tiempo actual para guardarla con la sesión o la picada. */
  function weatherSnapshot() {
    const w = state.weather;
    if (!w || !w.current) return null;
    const c = w.current;
    return { air: c.temperature_2m, wind: c.wind_speed_10m, windDir: c.wind_direction_10m, pressure: c.pressure_msl, trend: trendKey(pressureTrend(w)), code: c.weather_code };
  }

  function summaryText(sum) {
    const caught = sum.bites.filter(e => e.catch && e.catch.outcome === 'caught');
    const big = caught.filter(e => e.catch.weightKg).sort((a, b) => b.catch.weightKg - a.catch.weightKg)[0];
    const n = sum.bites.length;
    const lines = [
      sum.name,
      `${new Date(sum.start).toLocaleDateString(LOC, { day: 'numeric', month: 'short', year: 'numeric' })}, ${fmtHM(sum.start)}–${fmtHM(sum.end)}${sum.place ? ` · ${sum.place}` : ''}`,
      [T(n === 1 ? '{0} picada' : '{0} picadas', n),
       caught.length ? T(caught.length === 1 ? '{0} captura' : '{0} capturas', caught.length) : '',
       big ? T('la mayor {0}', fmtKg(big.catch.weightKg)) : '',
       sum.waterTemp !== null ? T('agua {0} °C', fmtNum(sum.waterTemp)) : ''].filter(Boolean).join(' · ')
    ];
    if (sum.byBait.length) lines.push(T('Cebo: {0}', sum.byBait.slice(0, 2).map(b => I18N.tr(b.key)).join(', ')));
    if (sum.byAroma && sum.byAroma.length) lines.push(T('Aroma: {0}', sum.byAroma.slice(0, 2).map(a => I18N.tr(a.key)).join(', ')));
    lines.push('Chronocarp');
    return lines.join('\n');
  }



  const loadImg = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

  /** Dibuja la tarjeta del resumen (1080 px de ancho) y devuelve un PNG en base64. */
  async function drawSummary(sum) {
    const W = 1080, P = 72;
    const maxBites = 10;
    const shownBites = sum.bites.slice(-maxBites);
    const baitRows = sum.byBait.slice(0, 4);
    const aromaRows = (sum.byAroma || []).slice(0, 4);
    const H = 760 + (sum.weather ? 90 : 0) + (shownBites.length ? 110 + shownBites.length * 122 : 150) + (baitRows.length ? 110 + baitRows.length * 96 : 0)
      + (aromaRows.length ? 110 + aromaRows.length * 72 : 0) + 120;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const F = (w, s) => `${w} ${s}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    const M = s => `600 ${s}px "Roboto Mono", ui-monospace, monospace`;
    const rr = (x, y, w, h, r, fill, stroke) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); } };
    const text = (t, x, y, font, color, align = 'left') => { g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
    const fit = (t, font, maxW) => { g.font = font; if (g.measureText(t).width <= maxW) return t; while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1); return t + '…'; };

    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    // cabecera
    const logo = await loadImg(window.CHRONOCARP_LOGO || 'icons/logo.png');
    if (logo) g.drawImage(logo, P, P, 132, 132);
    text('CHRONOCARP', P + 160, P + 52, F(800, 30), '#8a8a8a');
    text(fit(sum.name.toUpperCase(), F(800, 52), W - P * 2 - 160), P + 160, P + 112, F(800, 52), '#f2f2f2');
    let y = P + 200;
    text(`${fmtDay(sum.start)}`.replace(/^./, c => c.toUpperCase()), P, y, F(500, 34), '#cfcfcf');
    y += 48;
    text(`${fmtHM(sum.start)} – ${fmtHM(sum.end)}${sum.place ? `  ·  ${sum.place}` : ''}`, P, y, F(400, 32), '#8a8a8a');

    // cifras
    y += 50;
    const boxW = (W - P * 2 - 40) / 3;
    [[fmtDuration(sum.end - sum.start), T('de pesca')], [String(sum.bites.length), T(sum.bites.length === 1 ? 'picada' : 'picadas')],
     [sum.waterTemp !== null ? `${fmtNum(sum.waterTemp)}°` : '—', T('agua')]].forEach(([v, l], i) => {
      const x = P + i * (boxW + 20);
      rr(x, y, boxW, 190, 28, '#111', '#222');
      text(fit(v, M(64), boxW - 30), x + boxW / 2, y + 102, M(64), '#f2f2f2', 'center');
      text(l.toUpperCase(), x + boxW / 2, y + 152, F(700, 26), '#8a8a8a', 'center');
    });
    y += 190;

    if (sum.weather) {
      y += 70;
      const wtx = `${T('Aire')} ${fmtNum(sum.weather.air, 0)}°  ·  ${T('Viento')} ${fmtNum(sum.weather.wind, 0)} km/h ${compass(sum.weather.windDir)}  ·  ${fmtNum(sum.weather.pressure, 0)} hPa ${sum.weather.trend === 'up' ? '↗' : sum.weather.trend === 'down' ? '↘' : '→'}`;
      text(fit(wtx, F(500, 32), W - P * 2), P, y, F(500, 32), '#cfcfcf');
      y += 20;
    }

    // picadas
    y += 90;
    text(T('Picadas').toUpperCase(), P, y, F(800, 28), '#8a8a8a');
    y += 26;
    if (!shownBites.length) {
      y += 70;
      text(T('Sin picadas esta vez. ¡La próxima!'), P, y, F(500, 36), '#cfcfcf');
      y += 30;
    } else {
      if (sum.bites.length > shownBites.length) text(T('últimas {0} de {1}', shownBites.length, sum.bites.length), W - P, y - 26, F(500, 26), '#5a5a5a', 'right');
      shownBites.forEach(e => {
        y += 16;
        rr(P, y, W - P * 2, 106, 20, '#0f0f0f', '#1e1e1e');
        g.fillStyle = e.rodColor || '#9ca3af';
        g.beginPath(); g.arc(P + 38, y + 40, 11, 0, Math.PI * 2); g.fill();
        text(fmtHM(e.at), P + 70, y + 52, M(32), '#f2f2f2');
        const tw = W - P * 2 - 400;
        const head = `${e.rodName}${e.catch ? ` · ${catchLabel(e.catch)}` : ''}`;
        text(fit(head, F(700, 28), tw), P + 190, y + 46, F(700, 28), '#f2f2f2');
        // el aroma siempre entero: si no cabe todo, se recorta el nombre del cebo
        const aro = e.aromaName ? T('aroma {0}', T(e.aromaName)) : '';
        g.font = F(500, 25);
        const aroW = aro ? g.measureText((e.baitName ? ' · ' : '') + aro).width : 0;
        const baitTxt = e.baitName ? fit(I18N.tr(e.baitName), F(500, 25), Math.max(80, tw - aroW)) : '';
        const sub = [baitTxt, aro].filter(Boolean).join(' · ');
        if (sub) text(fit(sub, F(500, 25), tw), P + 190, y + 82, F(500, 25), '#9a9a9a');
        text(fmt(e.elapsedMs), W - P - 24, y + 52, M(28), '#8a8a8a', 'right');
        y += 106;
      });
    }

    // cebos
    if (baitRows.length) {
      y += 90;
      text(T('CEBOS QUE PICARON'), P, y, F(800, 28), '#8a8a8a');
      y += 26;
      const top = baitRows[0].n;
      for (const r of baitRows) {
        y += 20;
        const ids = (sum.bites.find(e => e.baitName === r.key) || {}).baitIds || [];
        let ix = P;
        for (const b of ids.map(baitById).filter(Boolean)) {
          const im = BAIT_ICONS[b.id] ? await loadImg(BAIT_ICONS[b.id]) : null;
          if (im) g.drawImage(im, ix, y, 72, 72);
          ix += 44;
        }
        const tx = Math.max(P + 100, ix + 40);
        text(fit(I18N.tr(r.key), F(700, 30), W - P - tx - 200), tx, y + 34, F(700, 30), '#f2f2f2');
        rr(tx, y + 50, (W - P - tx - 90) * (r.n / top), 12, 6, '#f2f2f2');
        text(String(r.n), W - P, y + 48, M(40), '#f2f2f2', 'right');
        y += 76;
      }
    }

    // aromas
    if (aromaRows.length) {
      y += 90;
      text(T('AROMAS QUE PICARON'), P, y, F(800, 28), '#8a8a8a');
      y += 26;
      const top = aromaRows[0].n;
      for (const r of aromaRows) {
        y += 16;
        text(fit(I18N.tr(r.key), F(700, 30), W - P * 2 - 200), P, y + 30, F(700, 30), '#f2f2f2');
        rr(P, y + 42, (W - P * 2 - 90) * (r.n / top), 10, 5, '#f2f2f2');
        text(String(r.n), W - P, y + 42, M(40), '#f2f2f2', 'right');
        y += 56;
      }
    }

    // pie y recorte del espacio sobrante
    const endH = Math.min(H, y + 170);
    text(T('Registrado con Chronocarp'), W / 2, endH - 56, F(500, 26), '#5a5a5a', 'center');
    if (endH < H) {
      const out = document.createElement('canvas');
      out.width = W; out.height = endH;
      out.getContext('2d').drawImage(cv, 0, 0);
      return out.toDataURL('image/png');
    }
    return cv.toDataURL('image/png');
  }

  /* ---------- Diploma de bolo: sesión guardada sin ninguna picada ---------- */
  const BOLO_MIN_MS = 30 * 60000;   // el diploma sale en sesiones de al menos media hora sin picadas
  const BOLO_EXCUSES = ['La presión estaba cayendo.', 'Ayer estaban comiendo.', 'El viento venía del lado malo.', 'La luna no acompañaba.',
    'Había demasiado cebo en el agua.', 'Estaban todas en la otra orilla.', 'El agua estaba demasiado fría.', 'Los de al lado hacían demasiado ruido.',
    'Acaban de desovar y no tienen hambre.', 'Han soltado agua de la presa.', 'El agua estaba demasiado clara.', 'Con luna llena comen cuando les da la gana.',
    'Había un cormorán pescando justo delante.', 'Pasó una barca por encima de los montajes.', 'El embalse había bajado un metro.', 'Estaban arriba tomando el sol.',
    'Los cangrejos se comieron todos los cebos.', 'Estaban comiendo en superficie y yo pescando a fondo.', 'Ese sabor de boilie ya no funciona aquí.',
    'El de enfrente cebó con el doble de kilos.', 'Ayer sacaron una de 20 kilos en este mismo puesto.', 'Estaban todas metidas en los juncos.',
    'El viento giró a media noche.', 'Se acercaba tormenta y se pusieron nerviosas.', 'Hacía demasiado calor.', 'Todavía no habían encontrado el cebo.',
    'Era mi primera vez en este puesto.', 'Les ha pillado el cambio de hora.', 'Me dejé la caña de la suerte en casa.', 'Las dejo bien cebadas para la próxima.',
    'Seguro que picaron justo después de recoger.', 'El agua venía revuelta por la lluvia.', 'Me tocó el peor puesto del sorteo.', 'Había demasiada gente en la orilla.',
    'El agua estaba verde de algas.', 'Estaban comiendo naturales y pasaban de las boilies.', 'Mi compañero no se calló en toda la noche.',
    'El montaje era perfecto: la culpa es de las carpas.', 'La previsión decía otra cosa.', 'Había demasiada maleza en el fondo.'];
  /** Saca una excusa sin repetir hasta que hayan salido todas (el mazo se guarda en el móvil). */
  function nextBoloExcuse() {
    let deck = [];
    try { deck = JSON.parse(localStorage.getItem('cc-bolo-deck') || '[]').filter(i => i < BOLO_EXCUSES.length); } catch (e) { deck = []; }
    if (!deck.length) {
      deck = BOLO_EXCUSES.map((_, i) => i);
      for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    }
    const i = deck.pop();
    try { localStorage.setItem('cc-bolo-deck', JSON.stringify(deck)); } catch (e) { /* nada */ }
    return BOLO_EXCUSES[i];
  }
  const boloRank = h => h < 4 ? 'Bolo exprés' : h < 12 ? 'Bolo con honores' : h < 24 ? 'Bolo de leyenda' : 'Gran bolo de honor';

  /** Sello rojo de «0 picadas» (canvas cuadrado, fondo transparente), con el estilo limpio de la app. */
  function drawBoloSeal(size = 300) {
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const g = cv.getContext('2d'), c = size / 2, RED = '#ef4444';
    const SANS = (w, z) => `${w} ${Math.round(z)}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    g.translate(c, c); g.rotate(-0.2);
    g.fillStyle = 'rgba(239, 68, 68, .12)'; g.beginPath(); g.arc(0, 0, c * 0.94, 0, Math.PI * 2); g.fill();
    g.strokeStyle = RED; g.fillStyle = RED;
    g.lineWidth = size * 0.022; g.beginPath(); g.arc(0, 0, c * 0.93, 0, Math.PI * 2); g.stroke();
    g.lineWidth = size * 0.008; g.beginPath(); g.arc(0, 0, c * 0.58, 0, Math.PI * 2); g.stroke();
    const ring = `${T('Bolo certificado').toUpperCase()} · CHRONOCARP · `;
    g.font = SANS(800, size * 0.068); g.textAlign = 'center'; g.textBaseline = 'middle';
    const r = c * 0.755;
    for (let i = 0; i < ring.length; i++) { g.save(); g.rotate(i / ring.length * Math.PI * 2); g.translate(0, -r); g.fillText(ring[i], 0, 0); g.restore(); }
    g.font = `700 ${Math.round(size * 0.34)}px "Roboto Mono", ui-monospace, monospace`; g.fillText('0', 0, -size * 0.035);
    g.font = SANS(800, size * 0.062); g.fillText(T('Picadas').toUpperCase(), 0, size * 0.16);
    return cv;
  }
  const BOLO_SEAL = { x: 0.8, y: 0.225, size: 0.22 };   // posición del sello (fracción del ancho/alto del diploma)

  /* Firma del jurado: trazos a mano (no una fuente) que se dibujan como con un boli de verdad. */
  const BOLO_SIG = { x: 618 / 1080, y: 1110 / 1350, w: 420 / 1080, h: 160 / 1350 };
  // Letras de «Chronocarp» en trazo único (EMS Allure, licencia SIL OFL): [avance, trazos]
  const SIG_GLYPHS = [[690.0,[[[296.0,-362.0],[403.0,-372.0],[526.0,-441.0],[617.0,-526.0],[658.0,-608.0],[639.0,-680.0],[564.0,-712.0],[375.0,-662.0],[249.0,-576.0],[110.0,-419.0],[41.0,-280.0],[12.6,-132.0],[59.9,-25.2],[189.0,31.5],[346.0,15.8],[476.0,-34.6],[595.0,-113.0],[668.0,-189.0]]]],[561.0,[[[-31.5,-183.0],[113.0,-315.0],[343.0,-482.0],[447.0,-605.0],[469.0,-702.0],[394.0,-718.0],[324.0,-662.0],[255.0,-586.0],[180.0,-457.0],[101.0,-309.0],[12.6,-31.5],[110.0,-148.0],[192.0,-252.0],[287.0,-315.0],[328.0,-334.0],[350.0,-312.0],[340.0,-261.0],[290.0,-183.0],[261.0,-75.6],[284.0,-18.9],[350.0,-18.9],[413.0,-63.0],[482.0,-129.0],[529.0,-183.0]]]],[369.0,[[[-31.5,-183.0],[34.6,-287.0],[154.0,-463.0],[47.2,-391.0],[47.2,-365.0],[59.9,-356.0],[258.0,-353.0],[145.0,-214.0],[81.9,-101.0],[97.6,-22.0],[186.0,-28.4],[296.0,-132.0],[337.0,-183.0]]]],[391.0,[[[195.0,-337.0],[142.0,-365.0],[66.1,-315.0],[-6.3,-233.0],[-40.9,-161.0],[-56.7,-75.6],[12.6,-9.4],[101.0,-40.9],[183.0,-110.0],[230.0,-208.0],[239.0,-246.0],[239.0,-284.0],[220.0,-284.0]],[[167.0,-158.0],[183.0,-101.0],[214.0,-72.4],[255.0,-75.6],[296.0,-110.0],[359.0,-183.0]]]],[580.0,[[[148.0,-328.0],[41.0,-25.2],[183.0,-186.0],[271.0,-280.0],[334.0,-318.0],[381.0,-337.0],[394.0,-312.0],[331.0,-195.0],[290.0,-101.0],[293.0,-47.2],[328.0,-15.8],[387.0,-25.2],[450.0,-69.3],[513.0,-132.0],[548.0,-183.0]]]],[391.0,[[[195.0,-337.0],[142.0,-365.0],[66.1,-315.0],[-6.3,-233.0],[-40.9,-161.0],[-56.7,-75.6],[12.6,-9.4],[101.0,-40.9],[183.0,-110.0],[230.0,-208.0],[239.0,-246.0],[239.0,-284.0],[220.0,-284.0]],[[167.0,-158.0],[183.0,-101.0],[214.0,-72.4],[255.0,-75.6],[296.0,-110.0],[359.0,-183.0]]]],[346.0,[[[243.0,-306.0],[239.0,-350.0],[198.0,-365.0],[101.0,-328.0],[-15.8,-208.0],[-47.2,-170.0],[-72.4,-110.0],[-66.1,-66.1],[-47.2,-25.2],[56.7,-15.8],[186.0,-56.7],[268.0,-123.0],[315.0,-183.0]]]],[526.0,[[[495.0,-183.0],[457.0,-132.0],[406.0,-78.8],[331.0,-31.5],[271.0,-18.9],[243.0,-63.0],[255.0,-142.0],[296.0,-274.0],[277.0,-243.0],[176.0,-145.0],[69.3,-56.7],[-18.9,-18.9],[-63.0,-66.1],[-56.7,-154.0],[34.6,-261.0],[148.0,-331.0],[230.0,-356.0],[312.0,-356.0],[324.0,-343.0]]]],[369.0,[[[-31.5,-183.0],[34.6,-287.0],[154.0,-463.0],[47.2,-391.0],[47.2,-365.0],[59.9,-356.0],[258.0,-353.0],[145.0,-214.0],[81.9,-101.0],[97.6,-22.0],[186.0,-28.4],[296.0,-132.0],[337.0,-183.0]]]],[356.0,[[[25.2,-359.0],[-72.4,-56.7],[-176.0,192.0],[-227.0,350.0],[-255.0,369.0],[-91.4,-37.8],[-44.1,-12.6],[85.0,-63.0],[208.0,-135.0],[258.0,-227.0],[268.0,-299.0],[227.0,-346.0],[139.0,-321.0],[72.5,-274.0],[15.8,-198.0],[-25.2,-148.0],[-91.4,-31.5]]]]];
  function sigStrokes() {
    if (sigStrokes.cache) return sigStrokes.cache;
    // estilo firma: C enorme, el resto cada vez más pequeño y apretado, inclinada y con latigazo final
    const opt = { cap: 1.9, capAdv: 0.7, squeeze: 0.7, shrink: 0.45, rise: 90, slant: 0.3 };
    const raw = []; let x = 0;
    SIG_GLYPHS.forEach(([adv, sts], i) => {
      const t = i / (SIG_GLYPHS.length - 1), cap = i === 0 ? opt.cap : 1;
      const sy = cap * (1 - opt.shrink * t), sx = cap * opt.squeeze * (i === 0 ? 1 : 1 - opt.shrink * 0.6 * t), rise = -opt.rise * t;
      sts.forEach(st => raw.push(st.map(([a, b]) => [x + a * sx, b * sy + rise])));
      x += adv * sx * (i === 0 ? opt.capAdv : 1);
    });
    const sw = []; for (let k = 0; k <= 40; k++) { const t = k / 40, u = 1 - t; sw.push([u * u * -40 + 2 * u * t * x * 0.45 + t * t * (x + 120), u * u * 120 + 2 * u * t * 200 + t * t * -80]); }
    raw.push(sw);
    const chaikin = pts => { for (let k = 0; k < 2; k++) { const o = [pts[0]]; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; o.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); } o.push(pts[pts.length - 1]); pts = o; } return pts; };
    let st = raw.map(r => chaikin(r.map(([a, b]) => [a - b * opt.slant, b])));
    // encajar en el hueco de 420 × 160
    const all = st.flat(), minx = Math.min(...all.map(p => p[0])), maxx = Math.max(...all.map(p => p[0])), miny = Math.min(...all.map(p => p[1])), maxy = Math.max(...all.map(p => p[1]));
    const sc = Math.min(340 / (maxx - minx), 128 / (maxy - miny)), ox = 210 - (maxx - minx) * sc / 2, oy = 80 - (maxy - miny) * sc / 2;
    st = st.map(r => r.map(([a, b]) => [ox + (a - minx) * sc, oy + (b - miny) * sc]));
    return (sigStrokes.cache = st);
  }
  /** Dibuja la firma hasta la fracción f (0..1) en un contexto de 420 × 160 (escalado por sc). */
  function paintSignature(g, f = 1, sc = 1) {
    const strokes = sigStrokes();
    const lens = strokes.map(st => { let L = 0; for (let i = 1; i < st.length; i++) L += Math.hypot(st[i][0] - st[i - 1][0], st[i][1] - st[i - 1][1]); return L; });
    const total = lens.reduce((a, b) => a + b, 0);
    let left = f * total;
    g.save(); g.scale(sc, sc); g.strokeStyle = '#f2f2f2'; g.lineCap = 'round'; g.lineJoin = 'round';
    strokes.forEach((st, si) => {
      if (left <= 0) return;
      let acc = 0;
      for (let i = 1; i < st.length; i++) {
        const seg = Math.hypot(st[i][0] - st[i - 1][0], st[i][1] - st[i - 1][1]);
        if (left <= 0) break;
        const r = Math.min(1, left / seg);
        const pos = lens[si] ? acc / lens[si] : 0;
        g.lineWidth = Math.max(1, 4 * Math.min(1, pos / 0.08 + 0.25, (1 - pos) / 0.15 + 0.15));   // más fino donde el trazo va rápido y en las puntas
        g.beginPath(); g.moveTo(st[i - 1][0], st[i - 1][1]);
        g.lineTo(st[i - 1][0] + (st[i][0] - st[i - 1][0]) * r, st[i - 1][1] + (st[i][1] - st[i - 1][1]) * r); g.stroke();
        acc += seg; left -= seg;
      }
    });
    g.restore();
  }
  function drawBoloSignature() {
    const cv = document.createElement('canvas'); cv.width = 420; cv.height = 160;
    paintSignature(cv.getContext('2d'));
    return cv;
  }

  /** Ruido de lápiz firmando (grabación real recortada a 1 s). */
  let penAudio = null;
  const loadPen = () => { try { penAudio = penAudio || new Audio('sounds/firma.mp3'); penAudio.preload = 'auto'; penAudio.load(); } catch (e) { /* nada */ } };
  function playPenSound() {
    try { loadPen(); penAudio.currentTime = 0; penAudio.volume = 1; const p = penAudio.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* nada */ }
  }
  /** Firma en vivo, de un solo trazo y a la velocidad de una firma real. */
  function animateSignature(cv, total = 1000) {
    const g = cv.getContext('2d'), sc = cv.width / 420, t0 = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / total);
      const f = k < 0.12 ? (k * k) / 0.24 : (k - 0.06) / 0.94;   // arranca despacio y luego va de un tirón
      g.clearRect(0, 0, cv.width, cv.height);
      paintSignature(g, Math.min(1, f), sc);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  /** Golpe seco del sello sobre la mesa (sintetizado). */
  function playStampSound() {
    let ctx; try { ctx = getAudio(); } catch (e) { return; }
    const t = ctx.currentTime + 0.005;
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
    og.gain.setValueAtTime(0.9, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(og).connect(ctx.destination); o.start(t); o.stop(t + 0.25);
    const sr = ctx.sampleRate, n = Math.round(sr * 0.08), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.012));
    const src = ctx.createBufferSource(); src.buffer = buf;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    const ng = ctx.createGain(); ng.gain.value = 0.6;
    src.connect(lp).connect(ng).connect(ctx.destination); src.start(t);
  }

  /** Diploma de bolo (1080 × 1350) con la misma estética que la tarjeta de resumen de la sesión. */
  async function drawDiploma(b, withSeal = true, withSig = withSeal) {
    const W = 1080, H = 1350, P = 72;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const F = (w, z) => `${w} ${z}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    const M = (w, z) => `${w} ${z}px "Roboto Mono", ui-monospace, monospace`;
    const rr = (x, y, w, h, r, fill, stroke) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); } };
    const text = (t, x, y, font, color, align = 'left', ls = 0) => { g.font = font; g.fillStyle = color; g.textAlign = align; if ('letterSpacing' in g) g.letterSpacing = `${ls}px`; g.fillText(t, x, y); if ('letterSpacing' in g) g.letterSpacing = '0px'; };
    const fit = (t, font, maxW) => { g.font = font; if (g.measureText(t).width <= maxW) return t; while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1); return t + '…'; };
    const fitFont = (t, mk, size, min, maxW) => { let z = size; g.font = mk(z); while (z > min && g.measureText(t).width > maxW) { z--; g.font = mk(z); } return mk(z); };
    const wrap = (t, font, maxW) => { g.font = font; const out = []; let line = ''; t.split(' ').forEach(w => { const n = line ? `${line} ${w}` : w; if (g.measureText(n).width > maxW && line) { out.push(line); line = w; } else line = n; }); if (line) out.push(line); return out; };

    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    // cabecera, igual que el resumen
    const logo = await loadImg(window.CHRONOCARP_LOGO || 'icons/logo.png');
    if (logo) g.drawImage(logo, P, P, 124, 124);
    text('CHRONOCARP', P + 152, P + 48, F(800, 28), '#8a8a8a');
    const title = T('Diploma de bolo');
    text(title, P + 152, P + 106, fitFont(title, z => F(800, z), 54, 34, W - P * 2 - 152 - 230), '#f2f2f2');
    const day = new Date(b.start).toLocaleDateString(LOC, { day: 'numeric', month: 'long', year: 'numeric' });
    text(fit(`${day}${b.place ? `  ·  ${b.place}` : ''}`, F(500, 30), W - P * 2 - 250), P, 262, F(500, 30), '#8a8a8a');

    // tarjeta principal: lo que ha aguantado
    let y = 304;
    rr(P, y, W - P * 2, 280, 32, '#0f0f0f', '#222');
    text(T('Ha resistido').toUpperCase(), P + 48, y + 64, F(800, 26), '#8a8a8a', 'left', 3);
    const dur = fmtDuration(b.end - b.start);
    text(dur, P + 48, y + 166, fitFont(dur, z => M(700, z), 104, 60, W - P * 2 - 96), '#f2f2f2');
    const rodsTxt = b.rods === 1 ? T('con 1 caña en el agua') : T('con {0} cañas en el agua', b.rods);
    const l2 = `${rodsTxt} ${T('sin una sola picada.')}`;
    text(l2, P + 48, y + 232, fitFont(l2, z => F(500, z), 32, 22, W - P * 2 - 96), '#cfcfcf');

    // cifras
    y += 280 + 24;
    const bw = (W - P * 2 - 24) / 2;
    [[String(b.rods), T(b.rods === 1 ? 'Caña' : 'Cañas'), '#f2f2f2'], ['0', T('Picadas'), '#ef4444']].forEach(([v, l, col], i) => {
      const x = P + i * (bw + 24);
      rr(x, y, bw, 170, 28, '#111', '#222');
      text(v, x + bw / 2, y + 98, M(700, 72), col, 'center');
      text(l.toUpperCase(), x + bw / 2, y + 140, F(700, 26), '#8a8a8a', 'center');
    });

    // categoría (rango), en tarjeta como el resto
    y += 170 + 24;
    const rank = T(boloRank((b.end - b.start) / 3600000));
    rr(P, y, W - P * 2, 130, 28, '#0f0f0f', '#1e1e1e');
    rr(P + 28, y + 28, 6, 74, 3, '#ef4444');
    text(T('Categoría').toUpperCase(), P + 60, y + 52, F(800, 24), '#8a8a8a', 'left', 3);
    text(fit(rank, F(800, 40), W - P * 2 - 100), P + 60, y + 102, F(800, 40), '#f2f2f2');
    // excusa oficial
    y += 130 + 24;
    const exLines = wrap(T(b.excuse), F(600, 36), W - P * 2 - 100).slice(0, 2);
    const eh = 96 + exLines.length * 48;
    rr(P, y, W - P * 2, eh, 28, '#0f0f0f', '#1e1e1e');
    rr(P + 28, y + 30, 6, eh - 60, 3, '#f2f2f2');
    text(T('Excusa oficial').toUpperCase(), P + 60, y + 58, F(800, 24), '#8a8a8a', 'left', 3);
    exLines.forEach((l, i) => text(l, P + 60, y + 108 + i * 48, F(600, 36), '#f2f2f2'));

    // firmas, como en un diploma: fecha a la izquierda y firma del jurado a la derecha
    const ly = H - 104, cw = 360, lx = P + cw / 2, sx = W - P - cw / 2;
    g.strokeStyle = '#3a3a3a'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(lx - cw / 2, ly); g.lineTo(lx + cw / 2, ly); g.moveTo(sx - cw / 2, ly); g.lineTo(sx + cw / 2, ly); g.stroke();
    text(new Date(b.start).toLocaleDateString(LOC, { day: '2-digit', month: '2-digit', year: 'numeric' }), lx, ly - 22, M(600, 34), '#f2f2f2', 'center');
    text(T('Fecha').toUpperCase(), lx, ly + 40, F(700, 22), '#5a5a5a', 'center', 3);
    // firma con letra manuscrita (Mrs Saint Delafield, licencia OFL)
    if (withSig) g.drawImage(drawBoloSignature(), BOLO_SIG.x * W, BOLO_SIG.y * H, BOLO_SIG.w * W, BOLO_SIG.h * H);
    text(fit(T('El jurado de Chronocarp').toUpperCase(), F(700, 22), cw), sx, ly + 40, F(700, 22), '#5a5a5a', 'center', 3);

    if (withSeal) {
      const sz = W * BOLO_SEAL.size;
      g.drawImage(drawBoloSeal(Math.round(sz)), W * BOLO_SEAL.x - sz / 2, H * BOLO_SEAL.y - sz / 2, sz, sz);
    }
    return cv.toDataURL('image/png');
  }

  /** Aplausos (grabación real recortada a ~3 s con desvanecimiento). */
  let applauseAudio = null;
  const loadApplause = () => { try { applauseAudio = applauseAudio || new Audio('sounds/aplausos.mp3'); applauseAudio.preload = 'auto'; applauseAudio.load(); } catch (e) { /* nada */ } };
  function playApplause() {
    try { loadApplause(); applauseAudio.currentTime = 0; applauseAudio.volume = 0.9; const p = applauseAudio.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* nada */ }
  }

  async function showBoloDiploma(b) {
    b = { ...b, excuse: nextBoloExcuse() };
    loadApplause(); loadPen();
    let base, png;
    try { [base, png] = await Promise.all([drawDiploma(b, false, false), drawDiploma(b, true, true)]); } catch (e) { console.warn(e); toast('Sesión guardada en el historial.'); return; }
    const seal = drawBoloSeal(360).toDataURL('image/png');
    const ok = await openModal({
      title: 'Sesión sin picadas',
      text: 'Guardada en el historial. Por aguantar sin rendirte, aquí tienes tu diploma.',
      okLabel: 'COMPARTIR',
      custom: el => {
        el.innerHTML = `<div class="bolo-wrap"><img class="bolo-paper" src="${base}" alt="${T('Diploma de bolo')}">
          <canvas class="bolo-sig" width="840" height="320" style="left:${BOLO_SIG.x * 100}%;top:${BOLO_SIG.y * 100}%;width:${BOLO_SIG.w * 100}%"></canvas>
          <img class="bolo-seal" src="${seal}" alt="" style="left:${BOLO_SEAL.x * 100}%;top:${BOLO_SEAL.y * 100}%;width:${BOLO_SEAL.size * 100}%"></div>`;
        const wrap = el.querySelector('.bolo-wrap');
        el.closest('.modal-card').classList.add('bolo');
        // 1) se firma con ruido de boli, 2) se estampa el sello con su golpe, 3) aplausos
        const at = (ms, fn) => setTimeout(() => { if (document.body.contains(wrap)) fn(); }, ms);
        at(600, () => { animateSignature(wrap.querySelector('.bolo-sig'), 1000); playPenSound(); });
        at(1750, () => wrap.classList.add('stamp'));
        at(2130, () => { wrap.classList.add('hit'); playStampSound(); });
        at(2350, playApplause);
        return () => true;
      }
    });
    document.querySelector('.modal-card').classList.remove('bolo');
    if (!ok) return;
    const fileName = 'Chronocarp-diploma-de-bolo.png', txt = T('Diploma de bolo · Chronocarp');
    if (nativeBridge && nativeBridge.shareImage) { nativeBridge.shareImage(png.split(',')[1], txt, fileName); return; }
    try {
      const blob = await (await fetch(png)).blob();
      const file = new File([blob], fileName, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: txt }); return; }
    } catch (_) {}
    const a = document.createElement('a'); a.href = png; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
  }

  window.onShareError = () => toast('No se pudo compartir el resumen.');

  /** Muestra la vista previa del resumen y lo comparte (WhatsApp, Telegram, galería…). */
  async function shareSession(id) {
    const sum = sessionSummary(id);
    if (!sum) return;
    let png;
    try { png = await drawSummary(sum); } catch (e) { console.warn(e); toast('No se pudo crear la imagen del resumen.'); return; }
    const txt = summaryText(sum);
    const ok = await openModal({
      title: 'Resumen de la sesión',
      text: '',
      okLabel: 'COMPARTIR',
      custom: el => { el.innerHTML = `<img class="share-preview" src="${png}" alt="Resumen de la sesión">`; return () => true; }
    });
    if (!ok) return;
    const fileName = `Chronocarp-${sum.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40) || 'sesion'}.png`;
    if (nativeBridge && nativeBridge.shareImage) {
      nativeBridge.shareImage(png.split(',')[1], txt, fileName);
      return;
    }
    try {
      const blob = await (await fetch(png)).blob();
      const file = new File([blob], fileName, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: txt }); return; }
    } catch (_) {}
    const a = document.createElement('a');
    a.href = png; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
    toast('Imagen del resumen descargada.');
  }

  /* ---------- Copia de seguridad (Google Drive u otra ubicación) ---------- */

  const BACKUP_APP = 'CarpRodTimer';
  let pendingBackupAt = null;

  function renderBackupInfo() {
    $('#backupInfo').textContent = state.lastBackupAt
      ? `Última copia: ${fmtDay(state.lastBackupAt)}, ${fmtHM(state.lastBackupAt)}`
      : 'Aún no has hecho ninguna copia.';
    renderBackupBanner();
  }

  /* Recordatorio de copia: si hay historial y hace más de 30 días sin copia (o nunca la hubo,
     con picadas de hace más de 30 días). "Más tarde" lo aplaza 7 días. */
  const BACKUP_EVERY = 30 * 864e5, BACKUP_SNOOZE = 7 * 864e5, BACKUP_SNOOZE_KEY = 'chronocarp.backupSnooze';
  function renderBackupBanner() {
    const el = $('#backupBanner');
    if (!el) return;
    const oldest = state.history.length ? Math.min(...state.history.map(e => e.at)) : null;
    const ref = state.lastBackupAt || oldest;
    let snooze = 0;
    try { snooze = +localStorage.getItem(BACKUP_SNOOZE_KEY) || 0; } catch (e) { /* nada */ }
    const show = !!ref && state.history.length > 0 && now() - ref > BACKUP_EVERY && now() > snooze;
    el.hidden = !show;
    if (!show) return;
    const days = Math.floor((now() - ref) / 864e5);
    el.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11M7.5 9.5 12 14l4.5-4.5M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17"/></svg>
      <span><b>Haz una copia de seguridad</b>${state.lastBackupAt
        ? T('Hace {0} días que no guardas tu historial y tus fotos.', days)
        : 'Aún no has guardado nunca tu historial y tus fotos.'}</span>
      <button class="btn btn-primary" data-bk="go">COPIA</button>
      <button class="upd-x" data-bk="later" aria-label="Más tarde"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
  }
  $('#backupBanner').addEventListener('click', e => {
    const b = e.target.closest('[data-bk]');
    if (b && b.dataset.bk === 'later') {
      try { localStorage.setItem(BACKUP_SNOOZE_KEY, String(now() + BACKUP_SNOOZE)); } catch (err) { /* nada */ }
      renderBackupBanner();
      return;
    }
    $('#backupBtn').click();
  });

  function backupFileName(ts) {
    const d = new Date(ts);
    return `Chronocarp-copia-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  }

  const blobToDataUrl = b => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(b); });
  /** Todas las imágenes guardadas (fotos de capturas y mapas de posición), sin excepción. */
  async function collectPhotos() {
    const out = {};
    try {
      for (const k of await PhotoStore.keys()) {
        const b = await PhotoStore.get(k);
        if (b) { const d = await blobToDataUrl(b); if (d) out[k] = d; }
      }
    } catch (err) { /* sin fotos */ }
    return out;
  }
  /** Otros ajustes que la app guarda fuera del estado principal. */
  const EXTRA_KEYS = [BACKUP_SNOOZE_KEY, 'chronocarp.update'];
  function collectExtras() {
    const out = {};
    EXTRA_KEYS.forEach(k => { try { const v = localStorage.getItem(k); if (v !== null) out[k] = v; } catch (e) { /* nada */ } });
    return out;
  }

  const BK_ICONS = {
    phone: '<svg viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 8v6M9.5 11.5 12 14l2.5-2.5M10.5 18h3"/></svg>',
    share: '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/></svg>',
    cloud: '<svg viewBox="0 0 24 24"><path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8H7Z"/><path d="M12 16v-6M9.5 12.5 12 10l2.5 2.5"/></svg>'
  };
  /** Dónde guardar la copia: en el móvil, compartirla o elegir carpeta/nube. */
  function backupWhere() {
    const opts = [
      ['downloads', BK_ICONS.phone, 'En el móvil', 'Se guarda al momento en Descargas › Chronocarp.'],
      ['share', BK_ICONS.share, 'Enviar o compartir', 'Por WhatsApp, Telegram, correo… o a tu nube: Drive, Dropbox, OneDrive.'],
      ['pick', BK_ICONS.cloud, 'Elegir dónde guardar', 'Abre el selector de Android: Google Drive, tarjeta SD, otra carpeta…']
    ];
    return openModal({
      title: 'Guardar copia de seguridad',
      text: '',
      hideOk: true,
      custom: (el, done) => {
        el.innerHTML = `<div class="bk-opts">${opts.map(([k, ic, t, d]) => `
          <button class="bk-opt" data-bkw="${k}"><span class="bk-ic">${ic}</span><span class="bk-tx"><b>${t}</b><small>${d}</small></span>
            <svg class="bk-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`).join('')}</div>`;
        el.onclick = e => { const b = e.target.closest('[data-bkw]'); if (b) done(b.dataset.bkw); };
        return () => null;
      }
    });
  }

  $('#backupBtn').addEventListener('click', async () => {
    const native = nativeBridge && nativeBridge.saveBackup;
    const where = native ? await backupWhere() : 'web';
    if (!where) return;
    const at = now();
    const photos = await collectPhotos();
    let zones = [];
    try { zones = window.SpotMap ? await SpotMap.exportZones() : []; } catch (e) { zones = []; }
    const json = JSON.stringify({ app: BACKUP_APP, format: 3, exportedAt: at, data: Object.assign({}, state, { lastBackupAt: at }),
      photos, extras: collectExtras(), zones });
    pendingBackupAt = at;
    const name = backupFileName(at);
    if (where === 'downloads' && nativeBridge.saveBackupToDownloads) nativeBridge.saveBackupToDownloads(json, name);
    else if (where === 'share' && nativeBridge.shareBackup) nativeBridge.shareBackup(json, name);
    else if (native) nativeBridge.saveBackup(json, name);     // abre el selector de Android
    else {
      // Versión web: descarga directa del archivo
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      window.onBackupSaved('ok');
    }
  });

  /** Respuesta de Android al guardar: 'ok' | 'cancel' | 'error'. */
  window.onBackupSaved = result => {
    if (result === 'ok' || result === 'downloads' || result === 'shared') {
      state.lastBackupAt = pendingBackupAt || now();
      save(); renderBackupInfo();
      if (result === 'downloads') toast('Copia guardada en Descargas › Chronocarp.');
      else if (result === 'ok') toast('Copia de seguridad guardada.');
    } else if (result === 'error') {
      toast('No se pudo guardar la copia. Inténtalo de nuevo.');
    }
    pendingBackupAt = null;
  };

  $('#restoreBtn').addEventListener('click', () => {
    if (nativeBridge && nativeBridge.openBackup) nativeBridge.openBackup();
    else $('#restoreInput').click();
  });

  $('#restoreInput').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) window.onBackupLoaded(await file.text());
  });

  /** Recibe el contenido del archivo elegido (null si se canceló) y lo restaura tras confirmar. */
  window.onBackupLoaded = async text => {
    if (text === null || text === undefined) return;          // el usuario canceló
    let backup = null;
    try { backup = JSON.parse(text); } catch (_) {}
    const d = backup && backup.data;
    if (!backup || backup.app !== BACKUP_APP || !d || !Array.isArray(d.rods)) {
      toast('Ese archivo no es una copia de Chronocarp.');
      return;
    }
    const nS = Array.isArray(d.sessions) ? d.sessions.length : 0;
    const nH = Array.isArray(d.history) ? d.history.length : 0;
    const when = backup.exportedAt ? `${fmtDay(backup.exportedAt)}, ${fmtHM(backup.exportedAt)}` : 'fecha desconocida';
    const ok = await confirmDialog('¿Restaurar esta copia?',
      T('Copia del {0}: {1}. Se reemplazarán todos los datos que tienes ahora en el móvil.', when,
        T('{0} y {1}', [T(d.rods.length === 1 ? '{0} caña' : '{0} cañas', d.rods.length), T(nS === 1 ? '{0} sesión' : '{0} sesiones', nS)].join(', '),
          T(nH === 1 ? '{0} picada' : '{0} picadas', nH))
        + (backup.photos && Object.keys(backup.photos).length ? T(Object.keys(backup.photos).length === 1 ? ', con {0} foto' : ', con {0} fotos', Object.keys(backup.photos).length) : '')),
      'RESTAURAR', true);
    if (!ok) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(d)); } catch (_) {}
    try { Object.entries(backup.extras || {}).forEach(([k, v]) => { if (EXTRA_KEYS.includes(k)) localStorage.setItem(k, v); }); } catch (_) {}
    // Fotos de las capturas (copias desde la 3.6)
    try {
      await PhotoStore.clear(); photoUrls.forEach(u => URL.revokeObjectURL(u)); photoUrls.clear();
      for (const [id, dataUrl] of Object.entries(backup.photos || {})) await PhotoStore.put(id, await (await fetch(dataUrl)).blob());
    } catch (_) {}
    state = load();
    if (!state.lastBackupAt) state.lastBackupAt = backup.exportedAt || null;
    commit();
    applyTheme(true);
    applyUiMode();
    renderBiteAsk();
    renderNotifSwitch();
    renderMuteSwitch();
    syncSessionNotif();
    renderBackupInfo();
    // Mapas sin conexión: zonas con su nombre y foto; las imágenes de satélite se vuelven a descargar
    if (Array.isArray(backup.zones) && backup.zones.length && window.SpotMap) {
      SpotMap.importZones(backup.zones).then(() => { renderZonesInfo(); }).catch(() => null);
    }
    toast('Copia restaurada.');
  };

  /* ---------- Teclado: el campo donde se escribe no queda tapado ---------- */
  const isTyping = el => el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['file', 'checkbox', 'radio', 'button'].includes(el.type)));
  const revealField = () => {
    const el = document.activeElement;
    if (isTyping(el)) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  document.addEventListener('focusin', e => { if (isTyping(e.target)) { setTimeout(revealField, 320); setTimeout(revealField, 650); } });
  window.addEventListener('resize', () => setTimeout(revealField, 60));
  window.onKeyboard = open => { document.documentElement.classList.toggle('kb-open', !!open); if (open) setTimeout(revealField, 80); };

  /* ---------- Tipo de interfaz: simple o cuaderno de bitácora ---------- */
  const isSimple = () => state.uiMode === 'simple';
  // Ilustraciones de los modos: una caña de verdad, con la alarma predeterminada
  const illusAlarm = h => alarmHtml(state.defaultAlarm in ALARMS ? state.defaultAlarm : DEFAULT_ALARM, h, h);
  const UI_ILLUS = {
    simple: () => `<span class="il2 il2-simple running" style="${colorVars(state.defaultColor || '#22c55e')}">
      ${illusAlarm(70)}
      <span class="il2-time">02:14:37</span>
      <span class="il2-status"><i></i>PESCANDO</span>
    </span>`,
    log: () => `<span class="il2 il2-log running" style="${colorVars(state.defaultColor || '#22c55e')}">
      <span class="il2-head">${illusAlarm(44)}<span><span class="il2-time">02:14:37</span><span class="il2-status"><i></i>PESCANDO</span></span></span>
      <span class="il2-rows">
        <span class="il2-row">${ICONS.fish}<b>12 kg</b></span>
        <span class="il2-row">${ICONS.thermo}<b>17 °C</b></span>
      </span>
      <span class="il2-bars">${[30, 55, 40, 85, 60, 45, 70].map((v, i) => `<i style="height:${v}%"${i === 3 ? ' class="on"' : ''}></i>`).join('')}</span>
    </span>`
  };
  const UI_MODES = [
    ['log', 'Cuaderno de bitácora', 'Todo Chronocarp: cebos, aromas, tiempo, actividad de la carpa, capturas con foto y mapa, historial y estadísticas.'],
    ['simple', 'Simple', 'Solo los cronómetros de las cañas: iniciar, pausar y marcar picadas. Sin cebos, tiempo, capturas ni estadísticas.']
  ];
  const uiModeCards = sel => UI_MODES.map(([k, n, d]) => `
      <button class="ui-mode${sel === k ? ' selected' : ''}" data-uimode="${k}" aria-pressed="${sel === k}">
        <span class="ui-illus">${UI_ILLUS[k]()}</span>
        <span class="ui-text"><b>${T(n)}</b><small>${T(d)}</small></span>
        <span class="check"></span>
      </button>`).join('');
  function renderUiModes() {
    const el = $('#uiModes');
    if (!el) return;
    el.innerHTML = uiModeCards(state.uiMode) + `<p class="ui-note">${'Al cambiar no se borra nada: tus sesiones, picadas y capturas siguen guardadas y vuelven a verse en el cuaderno de bitácora.'}</p>`;
  }
  /** Primera vez que se abre la app: elegir el tipo de interfaz. */
  function welcomeModes() {
    return new Promise(done => {
      let sel = state.uiMode || 'log';
      const w = document.createElement('div');
      w.className = 'welcome';
      w.innerHTML = `
        <div class="welcome-card" role="dialog" aria-modal="true" aria-labelledby="welcomeTitle">
          <img class="welcome-logo" src="icons/logo.png" alt="">
          <h2 id="welcomeTitle">${T('Bienvenido a Chronocarp')}</h2>
          <p class="welcome-lead">${T('¿Cómo quieres usar la app?')}</p>
          <div class="ui-modes">${uiModeCards(sel)}</div>
          <p class="welcome-hint"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg><span>${T('Puedes cambiarlo cuando quieras en Ajustes.')}</span></p>
          <button class="btn btn-primary btn-block" data-welcome="go">${T('EMPEZAR')}</button>
        </div>`;
      document.body.appendChild(w);
      playIntro(w);
      w.addEventListener('click', e => {
        const m = e.target.closest('[data-uimode]');
        if (m) { sel = m.dataset.uimode; w.querySelector('.ui-modes').innerHTML = uiModeCards(sel); return; }
        if (e.target.closest('[data-welcome]')) {
          state.uiMode = sel; commit(); applyUiMode();
          w.classList.remove('show'); setTimeout(() => w.remove(), 250);
          done();
        }
      });
    });
  }
  /** Intro de la primera vez: el logo aparece en el centro y sube hasta su sitio en la bienvenida. */
  function playIntro(w) {
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !Element.prototype.animate) { requestAnimationFrame(() => w.classList.add('show')); return; }
    w.classList.add('intro');
    const target = w.querySelector('.welcome-logo');
    const fly = document.createElement('div');
    fly.className = 'intro-logo';
    fly.innerHTML = '<img src="icons/logo.png" alt="">';
    document.body.appendChild(fly);
    let finished = false;
    const finish = () => {
      if (finished) return; finished = true;
      w.classList.add('landed');                     // el logo de la tarjeta ocupa su sitio
      fly.remove();
      requestAnimationFrame(() => requestAnimationFrame(() => w.classList.add('show')));   // ahora entra el selector
      setTimeout(() => w.classList.remove('intro', 'landed'), 900);
    };
    // 1) Aparece en el centro (centrado con CSS: no depende de medir la pantalla)
    fly.animate([{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 600, easing: 'cubic-bezier(.22,.9,.24,1)', fill: 'both' });
    setTimeout(() => {
      if (!document.body.contains(w)) { fly.remove(); return; }
      // 2) Sube hasta donde estará el logo de la tarjeta (todavía invisible)
      const t = target.getBoundingClientRect(), f = fly.getBoundingClientRect();
      if (!t.width || !f.width) { finish(); return; }
      const dx = (t.left + t.width / 2) - (f.left + f.width / 2);
      const dy = (t.top + t.height / 2) - (f.top + f.height / 2);
      const k = t.width / f.width;
      const move = fly.animate([{ transform: 'translate(0px, 0px) scale(1)' }, { transform: `translate(${dx}px, ${dy}px) scale(${k})` }],
        { duration: 850, easing: 'cubic-bezier(.65,0,.25,1)', fill: 'forwards' });
      move.onfinish = finish;
      setTimeout(finish, 1300);                      // por si la animación no avisa al terminar
    }, 1100);
  }
  /** Aplica el tipo de interfaz: clases de la página y pestañas visibles. */
  function applyUiMode() {
    const simple = isSimple();
    document.documentElement.classList.toggle('ui-simple', simple);
    document.querySelectorAll('.tab').forEach(t => {
      const hide = simple && (t.dataset.view === 'viewHistory' || t.dataset.view === 'viewStats');
      t.hidden = hide;
    });
    const vis = visibleTabs();
    $('.tabbar').style.setProperty('--tabs', vis.length);
    let active = vis.findIndex(t => t.classList.contains('active'));
    if (active < 0) { vis[0].click(); active = 0; }
    $('.tabbar').dataset.active = active;
    renderUiModes();
  }
  $('#uiModes').addEventListener('click', e => {
    const b = e.target.closest('[data-uimode]');
    if (!b || b.dataset.uimode === state.uiMode) return;
    state.uiMode = b.dataset.uimode;
    commit();
    applyUiMode();
    toast(isSimple() ? 'Interfaz simple: solo los cronómetros de las cañas.' : 'Cuaderno de bitácora: se ve todo.');
  });

  /* ---------- Acerca de ---------- */
  const WORDMARK = `<svg class="wordmark" role="img" aria-label="Chronocarp" xmlns="http://www.w3.org/2000/svg" viewBox="0 -515 6521 515"><path fill="currentColor" d="M566 0H168Q98 0 49.0 -46.5Q0 -93 0 -163V-352Q0 -422 49.0 -468.5Q98 -515 168 -515H566V-395H168Q120 -395 120 -352V-163Q120 -120 168 -120H566Z M1165 0H1044V-198H736V0H616V-515H736V-318H1044V-515H1165Z M1819 0H1655L1398 -289H1707Q1740 -289 1740 -342Q1740 -395 1707 -395H1335V0H1215V-515H1714Q1783 -515 1823 -461Q1860 -412 1860 -342Q1860 -272 1823 -223Q1783 -169 1714 -169H1668Z M2548 -163Q2548 -93 2499.0 -46.5Q2450 0 2380 0H2078Q2008 0 1959.0 -46.5Q1910 -93 1910 -163V-352Q1910 -422 1959.0 -468.5Q2008 -515 2078 -515H2380Q2450 -515 2499.0 -468.5Q2548 -422 2548 -352ZM2428 -163V-352Q2428 -395 2380 -395H2078Q2030 -395 2030 -352V-163Q2030 -120 2078 -120H2380Q2428 -120 2428 -163Z M3147 0H3027L2718 -347V0H2598V-515H2718L3027 -171V-515H3147Z M3835 -163Q3835 -93 3786.0 -46.5Q3737 0 3667 0H3365Q3295 0 3246.0 -46.5Q3197 -93 3197 -163V-352Q3197 -422 3246.0 -468.5Q3295 -515 3365 -515H3667Q3737 -515 3786.0 -468.5Q3835 -422 3835 -352ZM3715 -163V-352Q3715 -395 3667 -395H3365Q3317 -395 3317 -352V-163Q3317 -120 3365 -120H3667Q3715 -120 3715 -163Z M4451 0H4053Q3983 0 3934.0 -46.5Q3885 -93 3885 -163V-352Q3885 -422 3934.0 -468.5Q3983 -515 4053 -515H4451V-395H4053Q4005 -395 4005 -352V-163Q4005 -120 4053 -120H4451Z M5132 0H5012V-164H4696V-284H5012V-356Q5012 -395 4986 -395H4646Q4621 -395 4621 -356V0H4501V-356Q4501 -421 4541.5 -468.0Q4582 -515 4646 -515H4986Q5051 -515 5091.5 -468.0Q5132 -421 5132 -356Z M5786 0H5622L5365 -289H5674Q5707 -289 5707 -342Q5707 -395 5674 -395H5302V0H5182V-515H5681Q5750 -515 5790 -461Q5827 -412 5827 -342Q5827 -272 5790 -223Q5750 -169 5681 -169H5635Z M6521 -341Q6521 -272 6483 -223Q6442 -168 6375 -168H5997V0H5877V-515H6375Q6442 -515 6483 -460Q6521 -410 6521 -341ZM6401 -341Q6401 -395 6375 -395H5997V-288H6375Q6401 -288 6401 -341Z"/></svg>`;
  async function aboutDialog() {
    let version = '';
    try { version = nativeBridge && nativeBridge.getAppVersion ? nativeBridge.getAppVersion() : ''; } catch (e) { /* nada */ }
    const res = await openModal({
      title: 'Acerca de Chronocarp',
      text: '',
      okLabel: canSelfUpdate() ? 'BUSCAR ACTUALIZACIONES' : 'CERRAR',
      custom: el => {
        el.innerHTML = `
          <div class="about">
            <div class="about-head">
              <img src="icons/logo.png" alt="">
              <div><b>${WORDMARK}</b><span>${version ? T('Versión {0}', escapeHtml(version)) : ''}</span></div>
            </div>
            <p>Cronómetro de cañas para carpfishing: tiempos de cebo, picadas, capturas y condiciones.</p>
            <p>Desarrollado por <b>Shazan17</b>. Gratuita y sin anuncios.</p>
            <h4>Marcas</h4>
            <p class="about-small">Chronocarp no está afiliada a Delkim, Fox, Nash, Sonik ni ATT, ni patrocinada por ellas. Las marcas, logotipos y nombres de producto pertenecen a sus respectivos propietarios y solo se usan para identificar los modelos de alarma.</p>
            <h4>Datos y mapas</h4>
            <p class="about-small">Previsión del tiempo: Open-Meteo. Nombre de la zona: © colaboradores de OpenStreetMap (Nominatim). Imagen de satélite: © Esri, Maxar, Earthstar Geographics. Mapa: Leaflet (licencia BSD-2).</p>
            <h4>Tus datos</h4>
            <p class="about-small">Tus sesiones, capturas y fotos se guardan solo en tu móvil y Chronocarp no tiene cuentas. Para el tiempo y el mapa se consulta a Open-Meteo, OpenStreetMap y Esri con la ubicación de la zona, sin ningún dato personal.</p>
          </div>`;
        return () => true;
      }
    });
    if (res && canSelfUpdate()) {
      await checkUpdates(true);
      if (update) updateDialog(); else toast('Tienes la última versión.');
    }
  }
  $('#aboutBtn').addEventListener('click', aboutDialog);

  /* ---------- Web, soporte, privacidad y recomendar ---------- */
  window.onLinkError = () => toast('No se pudo abrir el enlace. Escríbenos a support@chronocarp.app');
  function openLink(url) {
    if (nativeBridge && nativeBridge.openUrl) { nativeBridge.openUrl(url); return; }
    if (url.startsWith('mailto:')) location.href = url; else window.open(url, '_blank', 'noopener');
  }
  document.querySelectorAll('[data-link]').forEach(b => b.addEventListener('click', async () => {
    const k = b.dataset.link;
    if (k === 'mail') {
      let v = '';
      try { v = nativeBridge && nativeBridge.getAppVersion ? nativeBridge.getAppVersion() : ''; } catch (e) { /* nada */ }
      openLink('mailto:support@chronocarp.app?subject=' + encodeURIComponent('Chronocarp' + (v ? ' ' + v : '')));
    } else if (k === 'share') {
      const txt = T('Mira Chronocarp, una app gratis para cronometrar las cañas, apuntar picadas y ver qué cebos funcionan:') + ' https://chronocarp.app';
      if (nativeBridge && nativeBridge.shareText) { nativeBridge.shareText(txt); return; }
      try { if (navigator.share) { await navigator.share({ text: txt }); return; } } catch (e) { return; }
      openLink('https://chronocarp.app/');
    } else openLink(k);
  }));

  /* ---------- Mapas sin conexión ---------- */
  if (window.SpotMap) {
    // Nombre propuesto para una zona: el sitio de la previsión si está cerca
    SpotMap.setPlaceResolver((lat, lon) => {
      const w = state.weather;
      return w && w.place && SpotMap.distance({ lat, lon }, { lat: w.lat, lon: w.lon }) < 8000 ? w.place : '';
    });
  }
  async function renderZonesInfo() {
    if (!window.SpotMap) return;
    let n = 0;
    try { n = await SpotMap.zoneCount(); } catch (e) { /* nada */ }
    $('#zonesInfo').textContent = n
      ? (n === 1 ? T('Tienes 1 zona guardada para usar sin cobertura.') : T('Tienes {0} zonas guardadas para usar sin cobertura.', n))
      : 'Guarda en casa la zona de tu pesquero y el mapa de satélite funcionará allí aunque no haya cobertura.';
  }
  $('#zonesBtn').addEventListener('click', async () => {
    try {
      await SpotMap.openZones({ center: () => state.weather ? { lat: state.weather.lat, lon: state.weather.lon } : null });
    } catch (e) { toast('No se pudo abrir el mapa.'); }
    renderZonesInfo();
  });
  renderZonesInfo();
  $('#brandLogo').addEventListener('click', aboutDialog);

  /* ---------- Botón atrás de Android ----------
     Orden: foto ampliada → mapa → ventana abierta → aviso → pestaña Cañas.
     Devuelve 'exit' solo cuando no queda nada que cerrar. */
  window.onNativeBack = () => {
    if (closeRunSim()) return 'handled';
    if (closeAlarmHint()) return 'handled';
    if (closeFinishHint()) return 'handled';
    if (document.querySelector('.welcome')) return 'handled';
    const viewer = document.querySelector('.photo-viewer');
    if (viewer) { const x = viewer.querySelector('.photo-viewer-close'); if (x) x.click(); else viewer.remove(); return 'handled'; }
    const sheet = document.querySelector('.mv-sheet');
    if (sheet) { const x = sheet.querySelector('[data-sheet="cancel"]'); if (x) x.click(); return 'handled'; }
    const maps = document.querySelectorAll('.mapview');
    if (maps.length) { const x = maps[maps.length - 1].querySelector('[data-mv="close"]'); if (x) x.click(); return 'handled'; }
    if (!$('#modal').hidden) {
      const x = [$('#modalClose'), $('#modalCancel')].find(b => b && !b.hidden && b.offsetParent !== null);
      if (x) x.click();
      return 'handled';                   // una ventana sin botón de cerrar (p. ej. instalando) no se cierra
    }
    if (!$('#toast').hidden) { hideToast(); return 'handled'; }
    const tabs = visibleTabs();
    if (tabs.length && !tabs[0].classList.contains('active')) { tabs[0].click(); return 'handled'; }
    return 'exit';
  };

  /* ---------- Pestañas ---------- */

  const visibleTabs = () => [...document.querySelectorAll('.tab')].filter(t => !t.hidden);
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const tabs = visibleTabs();
      const from = tabs.findIndex(t => t.classList.contains('active'));
      const to = tabs.indexOf(tab);
      if (from === to) return;
      document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
      $('.tabbar').dataset.active = to;
      document.querySelectorAll('.view').forEach(v => {
        const on = v.id === tab.dataset.view;
        v.classList.remove('from-left', 'from-right');
        v.classList.toggle('active', on);
        if (on) { void v.offsetWidth; v.classList.add(to > from ? 'from-right' : 'from-left'); }
      });
      window.scrollTo(0, 0);
    });
  });

  /* ---------- Modal (confirmar / escribir / elegir color) ---------- */

  const DISCARD = Symbol('discard');
  let modalGen = 0;

  /** Clava la pantalla de detrás mientras hay una ventana abierta (también con el dedo). */
  let lockedY = null;
  function lockScroll() {
    if (lockedY !== null) return;
    lockedY = window.scrollY;
    const b = document.body.style;
    b.position = 'fixed'; b.top = `-${lockedY}px`; b.left = '0'; b.right = '0'; b.width = '100%';
    document.documentElement.classList.add('modal-open');
  }
  function unlockScroll() {
    if (lockedY === null) return;
    const b = document.body.style;
    b.position = b.top = b.left = b.right = b.width = '';
    document.documentElement.classList.remove('modal-open');
    window.scrollTo(0, lockedY);
    lockedY = null;
  }
  const modal = $('#modal'), modalInput = $('#modalInput'), modalOk = $('#modalOk'), modalSwatches = $('#modalSwatches');

  function openModal({ title, text, okLabel = 'ACEPTAR', danger = false, input = null, maxLength = 24, swatches = null, extra = null, custom = null, hideOk = false, cancelLabel = 'CANCELAR', full = false, screen = false }) {
    return new Promise(resolve => {
      hideToast();          // un aviso pendiente no debe quedar encima del diálogo
      $('#modalTitle').textContent = title;
      $('#modalText').textContent = text;
      $('#modalText').hidden = !text;
      modalOk.textContent = okLabel;
      modalOk.className = `btn ${danger ? 'btn-danger-solid' : 'btn-primary'}`;
      modalOk.hidden = !!swatches || hideOk;
      $('#modalCancel').textContent = cancelLabel;
      modalInput.hidden = input === null;
      modalInput.maxLength = maxLength;
      modalSwatches.hidden = !swatches;
      const customEl = $('#modalCustom');
      customEl.hidden = !custom;
      let close = null;
      const getCustom = custom ? custom(customEl, v => close && close(v)) : null;
      $('.modal-card').classList.toggle('wide', !!custom);
      $('.modal-card').classList.toggle('full', !!full);
      $('.modal-card').classList.toggle('screen', !!screen);
      $('#modal').classList.toggle('screen', !!screen);
      const extraBtn = $('#modalExtra');
      extraBtn.hidden = !extra;
      if (extra) extraBtn.textContent = extra.label;
      if (swatches) {
        modalSwatches.innerHTML = ROD_COLORS.map(([name, c]) =>
          `<button class="swatch${c === swatches ? ' selected' : ''}" data-color="${c}" style="background:${c}" aria-label="${name}"></button>`).join('');
      }
      if (input !== null) modalInput.value = input;
      const myGen = ++modalGen;
      modal.classList.remove('closing');
      const card = $('.modal-card');
      card.style.animation = 'none'; void card.offsetHeight; card.style.animation = '';
      modal.hidden = false;
      lockScroll();                                            // el fondo no se desplaza
      $('.modal-card').scrollTop = 0;
      customEl.scrollTop = 0;
      card.classList.remove('scrolled');
      customEl.onscroll = () => card.classList.toggle('scrolled', customEl.scrollTop > 4);
      $('#modalClose').hidden = !custom;
      // Donde está la X no hace falta otro botón para cerrar
      $('#modalCancel').hidden = !!custom;
      $('.modal-actions').hidden = !!custom && (hideOk || !!swatches);
      if (input !== null) setTimeout(() => { modalInput.focus(); modalInput.select(); }, 50);

      close = result => {
        if (customEl._cleanup) { customEl._cleanup(); customEl._cleanup = null; }
        $('#modalClose').onclick = null;
        modalOk.onclick = $('#modalCancel').onclick = modal.onclick = modalInput.onkeydown = modalSwatches.onclick = extraBtn.onclick = customEl.onclick = customEl.oninput = customEl.onkeydown = customEl.onscroll = null;
        // Animación de salida; si se abre otra ventana mientras tanto, no se toca
        modal.classList.add('closing');
        setTimeout(() => {
          if (modalGen !== myGen) return;
          modal.hidden = true;
          unlockScroll();
          modal.classList.remove('closing');
          customEl.innerHTML = '';
        }, 190);
        resolve(result);
      };
      modalOk.onclick = () => close(getCustom ? getCustom() : input !== null ? modalInput.value : true);
      const cancelValue = (input !== null || custom) ? null : false;
      $('#modalCancel').onclick = () => close(cancelValue);
      $('#modalClose').onclick = () => close(cancelValue);
      modal.onclick = e => { if (e.target === modal) close(cancelValue); };
      modalInput.onkeydown = e => { if (e.key === 'Enter') modalOk.click(); };
      extraBtn.onclick = () => close(extra ? extra.value : null);
      modalSwatches.onclick = e => { const b = e.target.closest('.swatch'); if (b) close(b.dataset.color); };
    });
  }

  const confirmDialog = (title, text, okLabel, danger = false) => openModal({ title, text, okLabel, danger });
  const promptDialog = (title, text, value, maxLength = 24, okLabel = 'GUARDAR') => openModal({ title, text, okLabel, input: value, maxLength });
  /** Selector de marca, modelo de alarma y color de los LED. Devuelve { alarm, color } o null. */
  /** Marca (o quita) la alarma predeterminada de las cañas nuevas. */
  function toggleDefaultAlarm(id) {
    if (state.defaultAlarm === id) { state.defaultAlarm = null; save(); renderUiModes(); return; }
    state.defaultAlarm = id;
    commit();
    renderUiModes();
  }
  /** Marca (o quita) el color de LED predeterminado. */
  function toggleDefaultColor(c) {
    if (state.defaultColor === c) { state.defaultColor = null; commit(); renderUiModes(); return; }
    state.defaultColor = c;
    commit();
    renderUiModes();
  }
  /** Marca (o quita) el tono predeterminado del pitido. */
  function toggleDefaultTone(k) {
    if (state.defaultTone === k) { state.defaultTone = null; save(); return; }
    state.defaultTone = k;
    save();
  }
  const STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.6l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/></svg>';

  function alarmDialog(rod) {
    let alarm = rod.alarm in ALARMS ? rod.alarm : DEFAULT_ALARM;
    let brand = ALARMS[alarm].brand;
    let color = rod.color;
    let tone = ALARM_TONES.some(t => t[0] === rod.tone) ? rod.tone : null;   // null: el predeterminado (o el de siempre)

    return openModal({
      title: `Alarma de ${rod.name}`,
      text: '',
      okLabel: 'GUARDAR',
      custom: el => {
        let first = true;
        const draw = () => {
          const models = Object.entries(ALARMS).filter(([, a]) => a.brand === brand);
          const prevTabs = el.querySelector('.brand-tabs');
          const keepScroll = prevTabs ? prevTabs.scrollLeft : 0;
          el.innerHTML = `
            <div class="picker-label">Marca</div>
            <div class="brand-tabs">${ALARM_BRANDS.map(b => `
              <button class="brand-tab${b.id === brand ? ' selected' : ''}" data-brand="${b.id}" aria-label="${b.name}">
                <img src="${b.logo}" alt="${b.name}">
              </button>`).join('')}
            </div>
            <div class="picker-label">Modelo</div>
            <div class="model-grid" style="${colorVars(color)}">${models.map(([id, a]) => `
              <button class="model-card${id === alarm ? ' selected' : ''}" data-model="${id}">
                ${id === state.defaultAlarm ? `<span class="model-default" aria-label="Predeterminada">${STAR_SVG}</span>` : ''}
                <span class="model-img">${alarmHtml(id, 118, 64)}</span>
                <span class="model-name">${a.name}</span>
                ${a.year ? `<span class="model-year">${a.year}</span>` : ''}
              </button>`).join('')}
            </div>
            <div class="picker-label">Color de los LED</div>
            <div class="swatches">${ROD_COLORS.map(([name, c]) =>
              `<button class="swatch${c === color ? ' selected' : ''}${c === state.defaultColor ? ' is-default' : ''}${c === '#f2f2f2' ? ' light' : ''}" data-color="${c}" style="background:${c}" aria-label="${name}">${c === state.defaultColor ? `<span class="swatch-default">${STAR_SVG}</span>` : ''}</button>`).join('')}
            </div>
            <div class="picker-label">Tono del pitido</div>
            <div class="tone-list">${ALARM_TONES.map(([k, n], ti) => `
              <button class="tone-opt${(tone || state.defaultTone || 'mid') === k ? ' selected' : ''}" data-tone="${k}" aria-pressed="${(tone || state.defaultTone || 'mid') === k}">
                ${k === state.defaultTone ? `<span class="tone-default" aria-label="Predeterminado">${STAR_SVG}</span>` : ''}
                <span class="tone-bars">${[0, 1, 2, 3, 4].map(j => `<i class="${j <= ti ? 'on' : ''}" style="height:${30 + j * 17}%"></i>`).join('')}</span>
                <span class="tone-name">${T(n)}</span>
              </button>`).join('')}
            </div>
            <p class="default-hint">${STAR_SVG}<span>Mantén pulsado para marcar una alarma, un color o un tono como predeterminado.</span></p>`;
          const tabs = el.querySelector('.brand-tabs');
          if (first) {
            first = false;
            const reveal = () => {
              const t = el.querySelector('.brand-tabs'), sel = t && t.querySelector('.selected');
              if (sel && sel.offsetLeft + sel.offsetWidth > t.scrollLeft + t.clientWidth) t.scrollLeft = sel.offsetLeft - 8;
            };
            requestAnimationFrame(reveal); setTimeout(reveal, 120);
          } else tabs.scrollLeft = keepScroll;
        };
        // Mantener pulsado una alarma o un color: predeterminado
        let pressTimer = null, pressStart = null, longFired = false;
        const cancelPress = () => { clearTimeout(pressTimer); pressTimer = null; };
        el.onpointerdown = e => {
          const t = e.target.closest('[data-model], [data-color], [data-tone]');
          if (!t) return;
          longFired = false;
          pressStart = { x: e.clientX, y: e.clientY };
          cancelPress();
          t.classList.add('pressing');
          pressTimer = setTimeout(() => {
            pressTimer = null;
            longFired = true;
            t.classList.remove('pressing');
            try { if (navigator.vibrate) navigator.vibrate(35); } catch (err) { /* nada */ }
            if (t.dataset.model) toggleDefaultAlarm(t.dataset.model);
            else if (t.dataset.tone) toggleDefaultTone(t.dataset.tone);
            else toggleDefaultColor(t.dataset.color);
            draw();
          }, 550);
        };
        el.onpointermove = e => { if (pressTimer && pressStart && Math.hypot(e.clientX - pressStart.x, e.clientY - pressStart.y) > 10) { cancelPress(); el.querySelectorAll('.pressing').forEach(x => x.classList.remove('pressing')); } };
        el.onpointerup = el.onpointercancel = el.onpointerleave = () => { cancelPress(); el.querySelectorAll('.pressing').forEach(x => x.classList.remove('pressing')); };
        el.oncontextmenu = e => { if (e.target.closest('[data-model], [data-color], [data-tone]')) e.preventDefault(); };
        el.onclick = e => {
          if (longFired) { longFired = false; return; }
          const b = e.target.closest('[data-brand]');
          const m = e.target.closest('[data-model]');
          const c = e.target.closest('[data-color]');
          const tn = e.target.closest('[data-tone]');
          if (tn) { tone = tn.dataset.tone; biteSound(0, tone, alarm); draw(); return; }
          if (b) {
            brand = b.dataset.brand;
            if (ALARMS[alarm].brand !== brand) alarm = Object.keys(ALARMS).find(k => ALARMS[k].brand === brand);
          } else if (m) alarm = m.dataset.model;
          else if (c) color = c.dataset.color;
          else return;
          draw();
        };
        draw();
        return () => ({ alarm, color, tone });
      }
    });
  }

  /* ---------- Aviso breve (toast) ---------- */

  let toastTimer = null;
  /** Aviso breve. `action` puede ser un botón { label, onClick } o dos [principal, secundario]. */
  function toast(text, action = null, ms = null) {
    const el = $('#toast');
    const acts = Array.isArray(action) ? action : (action ? [action] : []);
    $('#toastText').textContent = text;
    [['#toastAction', acts[0]], ['#toastAction2', acts[1]]].forEach(([sel, a]) => {
      const btn = $(sel);
      btn.hidden = !a;
      btn.onclick = null;
      if (a) { btn.textContent = a.label; btn.onclick = () => { hideToast(); a.onClick(); }; }
    });
    el.classList.toggle('two', acts.length > 1);
    const x = $('#toastClose');
    x.hidden = !acts.length;                     // con botones, se puede cerrar a mano
    el.classList.toggle('has-x', !!acts.length);
    x.onclick = hideToast;
    clearTimeout(toastTimer);
    el.classList.remove('out');
    if (!el.hidden) { el.style.animation = 'none'; void el.offsetHeight; el.style.animation = ''; }
    el.hidden = false;
    toastTimer = setTimeout(hideToast, ms || (acts.length ? 7000 : 3500));
  }
  function hideToast() {
    const el = $('#toast');
    clearTimeout(toastTimer);
    el.classList.add('out');
    toastTimer = setTimeout(() => { el.hidden = true; el.classList.remove('out'); }, 200);
  }

  /* ---------- Tema: modo día, modo noche o como el sistema ---------- */

  const nativeBridge = window.AndroidBridge || null;
  const THEME_ICONS = {
    light:  '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>',
    dark:   '<svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/></svg>',
    system: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17A8.5 8.5 0 0 0 12 3.5Z" fill="currentColor"/></svg>'
  };
  const THEME_OPTIONS = [
    ['light', 'Modo día', 'Fondo claro, se lee mejor a pleno sol.'],
    ['dark', 'Modo noche', 'Fondo negro, no deslumbra de noche y gasta menos batería.'],
    ['system', 'Como el sistema', 'Cambia solo según el modo oscuro de tu móvil.']
  ];

  /** ¿El sistema está en modo oscuro? En el APK lo dice Android; en la web, el navegador. */
  function systemIsDark() {
    if (nativeBridge && nativeBridge.isSystemDark) { try { return nativeBridge.isSystemDark(); } catch (_) {} }
    return !window.matchMedia || window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  /** Aplica el tema elegido (con una transición suave si cambia). */
  function applyTheme(animate = false) {
    const mode = state.theme || 'dark';
    const dark = mode === 'system' ? systemIsDark() : mode === 'dark';
    const root = document.documentElement;
    const was = root.classList.contains('light');
    if (animate && was === dark) {
      root.classList.add('theme-anim');
      setTimeout(() => root.classList.remove('theme-anim'), 450);
    }
    root.classList.toggle('light', !dark);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#000000' : '#f2f2ef');
    if (nativeBridge && nativeBridge.setDarkTheme) { try { nativeBridge.setDarkTheme(dark); } catch (_) {} }
    renderThemeList();
  }

  // Android avisa cuando el usuario cambia el modo oscuro del sistema
  window.onSystemTheme = () => { if (state.theme === 'system') applyTheme(true); };
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(() => { if (state.theme === 'system') applyTheme(true); });
  }

  function renderThemeList() {
    const el = $('#themeList');
    if (!el) return;
    const cur = state.theme || 'system';
    el.innerHTML = THEME_OPTIONS.map(([k, n, d]) => `
      <button class="theme-opt${cur === k ? ' selected' : ''}" data-theme="${k}">
        <span class="ti">${THEME_ICONS[k]}</span>
        <span><strong>${n}</strong><small>${d}</small></span>
        <span class="check"></span>
      </button>`).join('');
  }
  function renderBiteAsk() {
    const b = $('#biteAskBtn');
    if (!b) return;
    b.classList.toggle('on', !!state.biteAskTime);
    b.setAttribute('aria-checked', String(!!state.biteAskTime));
  }
  function renderNotifSwitch() {
    const b = $('#notifBtn');
    if (!b) return;
    const on = state.sessionNotif !== false;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  }
  function renderMuteSwitch() {
    const b = $('#muteBtn');
    if (!b) return;
    b.classList.toggle('on', !!state.alarmMuted);
    b.setAttribute('aria-checked', String(!!state.alarmMuted));
  }
  $('#simBtn').addEventListener('click', openRunSim);
  $('#muteBtn').addEventListener('click', () => {
    state.alarmMuted = !state.alarmMuted;
    save(); renderMuteSwitch();
    toast(state.alarmMuted ? 'Pitido silenciado.' : 'Pitido activado.');
  });
  $('#notifBtn').addEventListener('click', () => {
    state.sessionNotif = state.sessionNotif === false;
    save(); renderNotifSwitch();
    syncSessionNotif(); renderNotifWarn();
    toast(state.sessionNotif ? 'Notificación de la sesión activada.' : 'Notificación de la sesión desactivada.');
  });
  $('#biteAskBtn').addEventListener('click', () => {
    state.biteAskTime = !state.biteAskTime;
    save(); renderBiteAsk();
    toast(state.biteAskTime ? 'Al pulsar PICADA podrás elegir hace cuánto fue.' : 'Las picadas se marcan en el momento de pulsar.');
  });

  $('#themeList').addEventListener('click', e => {
    const b = e.target.closest('[data-theme]');
    if (!b || b.dataset.theme === state.theme) return;
    state.theme = b.dataset.theme;
    save();
    applyTheme(true);
  });


  /* ---------- Actualizaciones (versión distribuida fuera de Google Play) ----------
     Se consulta la última versión publicada en GitHub Releases. Si es más nueva
     que la instalada, sale un aviso; al pulsar ACTUALIZAR se descarga el APK
     y se instala con el instalador de Android (los datos se conservan). */
  const UPDATE_REPO = 'Shazan17/chronocarp';          // usuario/repositorio de GitHub
  const UPDATE_CHECK_EVERY = 6 * 3600e3;
  const UPDATE_KEY = 'chronocarp.update';
  let update = null;                                   // { version, url, notes, size }
  let updating = null;                                 // diálogo de progreso abierto

  const verParts = v => String(v || '0').replace(/^v/i, '').split(/[.\-+]/).map(x => parseInt(x, 10) || 0);
  function newerVersion(a, b) {                        // ¿a es más nueva que b?
    const x = verParts(a), y = verParts(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    }
    return false;
  }
  const canSelfUpdate = () => !!(nativeBridge && nativeBridge.installUpdate && nativeBridge.getAppVersion) && !(nativeBridge.isStoreBuild && nativeBridge.isStoreBuild());   // en Google Play actualiza la tienda

  /** Notas de la versión: admite secciones por idioma ("## en", "## fr"…); si no, el texto tal cual. */
  function releaseNotes(body) {
    const txt = String(body || '').replace(/\r/g, '');
    const lang = (window.I18N && I18N.lang) || 'es';
    const parts = txt.split(/^##\s*([a-z]{2})\s*$/m);
    if (parts.length > 1) {
      const map = {};
      for (let i = 1; i < parts.length; i += 2) map[parts[i]] = parts[i + 1].trim();
      return map[lang] || map.en || map.es || parts[2].trim();   // sin su idioma: en inglés
    }
    return txt.trim();
  }

  async function checkUpdates(force = false) {
    if (!canSelfUpdate() || !UPDATE_REPO) return;
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(UPDATE_KEY) || '{}'); } catch (e) { /* nada */ }
    const current = nativeBridge.getAppVersion();
    if (!force && saved.checkedAt && now() - saved.checkedAt < UPDATE_CHECK_EVERY) {
      update = saved.found && newerVersion(saved.found.version, current) ? saved.found : null;
      renderUpdateBanner();
      return;
    }
    try {
      const r = JSON.parse(await httpGet(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`));
      const apk = (r.assets || []).find(a => /\.apk$/i.test(a.name));
      const version = String(r.tag_name || r.name || '').replace(/^v/i, '');
      const found = apk && version ? { version, url: apk.browser_download_url, size: apk.size, notes: r.body || '' } : null;
      localStorage.setItem(UPDATE_KEY, JSON.stringify({ checkedAt: now(), found, later: saved.later }));
      update = found && newerVersion(found.version, current) ? found : null;
    } catch (e) { /* sin conexión: ya se mirará */ }
    renderUpdateBanner();
  }

  function renderUpdateBanner() {
    const el = $('#updateBanner');
    let later = null;
    try { later = JSON.parse(localStorage.getItem(UPDATE_KEY) || '{}').later; } catch (e) { /* nada */ }
    const show = !!update && !(later && later.version === update.version && now() - later.at < 24 * 3600e3);
    el.hidden = !show;
    if (!show) return;
    el.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 20h14"/></svg>
      <span><b>${T('Nueva versión disponible: {0}', escapeHtml(update.version))}</b>${T('Toca para ver las novedades.')}</span>
      <button class="btn btn-primary" data-upd="go">${T('ACTUALIZAR')}</button>
      <button class="upd-x" data-upd="later" aria-label="${T('Más tarde')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
  }
  $('#updateBanner').addEventListener('click', e => {
    const b = e.target.closest('[data-upd]');
    if (b && b.dataset.upd === 'later') {
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem(UPDATE_KEY) || '{}'); } catch (err) { /* nada */ }
      saved.later = { version: update.version, at: now() };
      localStorage.setItem(UPDATE_KEY, JSON.stringify(saved));
      renderUpdateBanner();
      return;
    }
    updateDialog();
  });

  /** Novedades de la versión y botón para actualizar. */
  async function updateDialog() {
    if (!update) return;
    const notes = releaseNotes(update.notes);
    const lines = notes.split('\n').map(l => l.trim()).filter(Boolean);
    const html = lines.map(l => /^[-*•]\s+/.test(l) ? `<li>${escapeHtml(l.replace(/^[-*•]\s+/, ''))}</li>` : `<p>${escapeHtml(l.replace(/^#+\s*/, ''))}</p>`)
      .join('').replace(/(<li>.*?<\/li>)+/g, m => `<ul>${m}</ul>`);
    const ok = await openModal({
      title: T('Chronocarp {0}', update.version),
      text: '',
      okLabel: T('ACTUALIZAR'),
      cancelLabel: T('MÁS TARDE'),
      custom: el => {
        el.innerHTML = `
          <div class="upd-notes">${html || `<p>${T('Mejoras y correcciones.')}</p>`}</div>
          <p class="upd-meta">${update.size ? `${fmtNum(update.size / 1048576, 1)} MB · ` : ''}${T('Tus sesiones, historial y fotos se conservan.')}</p>`;
        return () => true;
      }
    });
    if (ok) startUpdate();
  }

  async function startUpdate() {
    if (!canSelfUpdate() || !update) return;
    if (nativeBridge.canInstallUpdates && !nativeBridge.canInstallUpdates()) {
      const go = await confirmDialog(T('Permitir actualizaciones'),
        T('Android necesita que permitas a Chronocarp instalar sus actualizaciones. Se abrirán los ajustes: activa «Permitir de esta fuente» y vuelve a la app.'),
        T('ABRIR AJUSTES'));
      if (!go) return;
      nativeBridge.openInstallPermission();
      return;                                          // sigue en onInstallPermission
    }
    showUpdateProgress();
    nativeBridge.installUpdate(update.url);
  }
  window.onInstallPermission = st => {
    if (st === 'granted') startUpdate();
    else toast(T('Sin ese permiso no se puede actualizar desde la app.'));
  };

  function showUpdateProgress() {
    updating = { pct: 0, state: 'download' };
    openModal({
      title: T('Actualizando Chronocarp'),
      text: '',
      hideOk: true,
      cancelLabel: T('OCULTAR'),
      custom: el => {
        updating.el = el;
        drawUpdateProgress();
        return () => true;
      }
    }).then(() => { if (updating) updating.el = null; });
  }
  function drawUpdateProgress() {
    if (!updating || !updating.el) return;
    const u = updating;
    const label = u.state === 'download' ? T('Descargando… {0} %', u.pct)
      : u.state === 'installing' ? T('Instalando…')
      : u.state === 'confirm' ? T('Confirma la instalación en la ventana de Android.')
      : '';
    u.el.innerHTML = `
      <div class="upd-bar"><i style="width:${u.state === 'download' ? u.pct : 100}%"></i></div>
      <p class="upd-meta">${label}</p>
      <p class="upd-meta">${T('Al terminar, Chronocarp se cerrará un momento para actualizarse. Vuelve a abrirla y seguirá todo como estaba.')}</p>`;
  }
  window.onUpdateProgress = pct => { if (updating) { updating.pct = +pct || 0; updating.state = 'download'; drawUpdateProgress(); } };
  window.onUpdateState = st => {
    if (!updating) updating = { pct: 100 };
    if (st === 'installing' || st === 'confirm') { updating.state = st; drawUpdateProgress(); return; }
    const wasOpen = !!(updating && updating.el);
    updating = null;
    if (wasOpen) $('#modalCancel').click();
    if (st === 'cancel') toast(T('Actualización cancelada.'));
    else if (st === 'error') toast(T('No se pudo actualizar. Revisa la conexión e inténtalo de nuevo.'));
  };

  /* ---------- Ciclo de vida: volver del segundo plano ---------- */

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      state = load();          // por si hay otra pestaña/ventana abierta con la app
      render();
      renderBackupInfo();
      applyTheme();
      maybeRefreshWeather();
      syncBaitAlarms();
      checkUpdates();
    }
  });
  window.addEventListener('pageshow', () => tick());
  window.addEventListener('storage', e => { if (e.key === STORAGE_KEY) { state = load(); render(); } });

  /* ---------- Utilidades ---------- */

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- Arranque ---------- */

  /** Refresca el tiempo si la ubicación está activada y los datos tienen más de una hora. */
  function maybeRefreshWeather() {
    if (isSimple()) return;              // la interfaz simple no muestra el tiempo
    if (state.locationEnabled && (!state.weather || now() - state.weather.fetchedAt > WEATHER_MAX_AGE)) refreshWeather({ silent: true });
  }

  try { if (window.I18N) I18N.start(); } catch (e) { /* sin traducción */ }
  if (SIM_ONLY) {                                        // página web del simulador: solo el simulador
    document.body.classList.add('sim-only');
    [...document.body.children].forEach(n => { if (n.tagName !== 'SCRIPT' && n.id !== 'toast') n.style.display = 'none'; });   // oculta el resto de la app
    document.title = T('Simulador de carrera') + ' · Chronocarp';
    openRunSim();
    return;
  }

  /* ---------- Tutorial: recorrido guiado por la pantalla de cañas ---------- */
  // Desactivado en la 1.0.2: se activa en la 1.0.3
  var TOUR_ENABLED = false;
  const TOUR_STEPS = [
    { t: 'Te enseño lo básico', d: 'Un recorrido rápido por la pantalla de las cañas. Menos de un minuto.', intro: true },
    { sel: '#addRodBtn, [data-empty="add"]', t: 'Añade tus cañas', d: 'Pulsa AÑADIR CAÑA por cada caña que montes, hasta 10. Para seguir el recorrido te añado la primera.', fx: 'add', noRods: true },
    { sel: '#rods .rod .alarm', t: 'Personaliza tu alarma', d: 'Toca la alarma para elegir marca, modelo y color de los LED.', fx: 'alarm' },
    { sel: '#rods .rod .rod-name', t: 'Ponle nombre a cada caña', d: 'Toca el nombre para cambiarlo: IZQUIERDA, BOYA, CERCA…' },
    { sel: '#rods .rod [data-act="main"]', t: 'Caña al agua', d: 'Pulsa INICIAR cuando lances: el cronómetro cuenta el tiempo que la caña lleva pescando. Usa PAUSAR cuando la saques del agua.' },
    { sel: '#rods .rod [data-act="bite"]', t: '¿Picada?', d: 'Pulsa PICADA y queda guardada con la hora, el cebo y las condiciones. Después puedes apuntar la captura con peso y foto.' },
    { sel: '#rods .rod [data-act="bait"]', t: 'Elige el cebo', d: 'La app calcula cuánto dura según la temperatura del agua y te avisa cuando toca relanzar con cebo nuevo.' },
    { sel: '#conditions', t: 'Condiciones', d: 'Tiempo, temperatura del agua y actividad de la carpa en tu zona. Tócalo para ver el detalle.' },
    { sel: '#finishBtn', scroll: false, t: 'Termina la sesión', d: 'Cuando acabes de pescar, pulsa el botón rojo para cerrar la sesión y guardarla en el historial con todas sus picadas.', fx: 'finish' },
    { sel: '.tabbar', scroll: false, t: 'Historial, estadísticas y ajustes', d: 'Repasa tus sesiones, mira qué cebos y horas funcionan mejor y cambia los ajustes. Puedes volver a ver este tutorial en Ajustes.' }
  ];
  const tourEl = sel => [...document.querySelectorAll(sel)].find(e => tourVisible(e)) || null;
  const tourVisible = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };

  function startTour() {
    if (document.querySelector('.tour')) return;
    closeAlarmHint(); closeFinishHint();
    const rodsTab = document.querySelector('.tab[data-view="viewRods"]');
    if (rodsTab && !rodsTab.classList.contains('active')) rodsTab.click();
    const usable = st => st.intro || (st.noRods ? !state.rods.length : !!tourEl(st.sel));
    const nextIdx = from => { for (let k = from; k < TOUR_STEPS.length; k++) if (usable(TOUR_STEPS[k])) return k; return -1; };
    const steps = TOUR_STEPS;
    let i = 0;
    const ov = document.createElement('div');
    ov.className = 'tour';
    ov.innerHTML = '<div class="tour-hole"></div><div class="tour-tip" role="dialog" aria-modal="true" aria-live="polite"></div>';
    document.body.appendChild(ov);
    const hole = ov.querySelector('.tour-hole'), tip = ov.querySelector('.tour-tip');

    function end(completed) {
      if (completed) { state.alarmHintSeen = true; state.finishHintSeen = true; }
      state.tourSeen = true; save();
      $('#finishBtn').classList.remove('spot');
      ov.classList.remove('show'); setTimeout(() => ov.remove(), 250);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place);
    }
    function place() {
      const st = steps[i];
      const el = st.sel && tourEl(st.sel);
      const vw = window.innerWidth, vh = window.innerHeight;
      const tw = Math.min(380, vw - 28);
      tip.style.width = `${tw}px`;
      if (!el) {
        // Sin elemento: todo oscurecido y el cuadro en el centro
        hole.style.cssText = `left:${vw / 2}px;top:${vh / 2}px;width:0;height:0`;
        tip.classList.add('center'); tip.classList.remove('arrow-up', 'arrow-down');
        tip.style.left = `${(vw - tw) / 2}px`; tip.style.top = '';
        return;
      }
      tip.classList.remove('center');
      // Rectángulo que abarca el elemento y todo lo que asoma de él (la imagen de la alarma sobresale del botón)
      const r = [el, ...el.querySelectorAll('*')].reduce((u, n) => {
        const b = n.getBoundingClientRect();
        if (!b.width || !b.height) return u;
        return { left: Math.min(u.left, b.left), top: Math.min(u.top, b.top), right: Math.max(u.right, b.right), bottom: Math.max(u.bottom, b.bottom) };
      }, { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
      r.width = r.right - r.left; r.height = r.bottom - r.top;
      const pad = st.fx === 'alarm' ? 10 : 6;
      const rad = st.fx === 'alarm' ? 14 : (parseFloat(getComputedStyle(el).borderTopLeftRadius) || 12);
      hole.style.cssText = `left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px;border-radius:${rad + pad}px`;
      // El cuadro no tapa la tarjeta de la caña entera (alarma incluida), solo se pone encima o debajo de ella
      const box = (st.avoid && el.closest(st.avoid) || el).getBoundingClientRect();
      const th = tip.offsetHeight, gap = pad + 18;   // la flechita (unos 11 px) queda fuera del recuadro blanco
      const spaceBelow = vh - (box.bottom + gap), spaceAbove = box.top - gap;
      let top, below;
      if (spaceBelow >= th + 10) { top = box.bottom + gap; below = true; }
      else if (spaceAbove >= th + 10) { top = box.top - gap - th; below = false; }
      else { top = r.bottom + gap; below = true; if (top + th > vh - 10) { top = r.top - gap - th; below = false; } }
      top = Math.max(10, Math.min(top, vh - th - 10));
      const cx = r.left + r.width / 2;
      const left = Math.max(14, Math.min(cx - tw / 2, vw - tw - 14));
      tip.style.top = `${top}px`; tip.style.left = `${left}px`;
      tip.style.setProperty('--arrow-x', `${Math.max(18, Math.min(cx - left - 8, tw - 34))}px`);
      tip.classList.toggle('arrow-up', below);
      tip.classList.toggle('arrow-down', !below);
    }
    function show() {
      const st = steps[i];
      const el = st.sel && tourEl(st.sel);
      if (el && st.scroll !== false) {
        const box = (st.avoid && el.closest(st.avoid)) || el;
        const r = box.getBoundingClientRect(), hdr = 84;
        if (r.top < hdr || r.bottom > window.innerHeight - 90) window.scrollBy({ top: r.top - hdr - 6, behavior: 'instant' });
      }
      const last = nextIdx(i + 1) === -1;
      tip.innerHTML = st.intro
        ? `<b>${T(st.t)}</b><p>${T(st.d)}</p>
           <div class="tour-actions"><button class="btn btn-ghost" data-tour="skip">${T('Ahora no')}</button><button class="btn btn-primary" data-tour="next">${T('VER TUTORIAL')}</button></div>`
        : `<b>${T(st.t)}</b><p>${T(st.d)}</p>
           <div class="tour-actions"><button class="btn btn-ghost" data-tour="skip">${T('Saltar')}</button><button class="btn btn-primary" data-tour="next">${last ? T('ENTENDIDO') : T('SIGUIENTE')}</button></div>`;
      if (st.fx === 'alarm') {
        const card = el && el.closest('.rod');
        if (card) { card.classList.add('bite-flash'); setTimeout(() => card.classList.remove('bite-flash'), 2400); }
        try { biteSound(0); } catch (e) { /* nada */ }
      }
      tip.querySelectorAll('.btn').forEach(b => fitText(b, 10));
      // La página puede moverse un poco al añadir la caña o al hacer scroll: se recoloca unas cuantas veces
      requestAnimationFrame(place);
      [150, 400, 800, 1500].forEach(ms => setTimeout(() => { if (document.body.contains(ov)) place(); }, ms));
    }
    window.addEventListener('scroll', place, { passive: true });
    ov.addEventListener('click', e => {
      const b = e.target.closest('[data-tour]');
      if (!b) return;
      if (b.dataset.tour === 'skip') return end(false);
      if (steps[i].fx === 'add' && !state.rods.length) addRod();
      const n = nextIdx(i + 1);
      if (n === -1) return end(true);
      i = n; requestAnimationFrame(show);
    });
    window.addEventListener('resize', place);
    show();
    requestAnimationFrame(() => ov.classList.add('show'));
  }
  /** Si una traducción no cabe en su sitio, se reduce la letra poco a poco antes de llegar a cortarla. */
  function fitText(el, minPx) {
    el.style.fontSize = '';
    const cs = getComputedStyle(el);
    const avail = () => el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    // Ancho real del texto (con decimales): scrollWidth redondea y deja pasar cortes de medio píxel
    const textW = () => [...el.childNodes].reduce((w, n) => {
      if (n.nodeType !== 3) return w;
      const rg = document.createRange(); rg.selectNodeContents(n); return w + rg.getBoundingClientRect().width;
    }, 0);
    if (!el.clientWidth) return;
    let f = parseFloat(cs.fontSize);
    while (textW() > avail() - 1 && f > minPx) { f -= .5; el.style.fontSize = f + 'px'; }
  }
  function fitTabs() { document.querySelectorAll('.tab > span').forEach(sp => fitText(sp, 9.5)); }
  window.addEventListener('resize', fitTabs);
  // Las etiquetas se traducen después de cargar: se reajustan cada vez que cambia su texto
  try { new MutationObserver(() => requestAnimationFrame(fitTabs)).observe($('.tabbar'), { subtree: true, childList: true, characterData: true }); } catch (e) { /* nada */ }
  setTimeout(fitTabs, 50); setTimeout(fitTabs, 600); setTimeout(fitTabs, 2000);

  render();
  applyUiMode();
  renderThemeList();
  renderBiteAsk();
  renderNotifSwitch();
  renderMuteSwitch();
  if (FIRST_RUN) welcomeModes().then(() => { if (TOUR_ENABLED) setTimeout(startTour, 450); });
  if ($('#tourBtn')) {
    $('#tourBtn').hidden = !TOUR_ENABLED;
    $('#tourBtn').addEventListener('click', () => setTimeout(startTour, 150));
  }
  try { $('#aboutVersion').textContent = nativeBridge && nativeBridge.getAppVersion ? T('Versión {0}', nativeBridge.getAppVersion()) : T('Acerca de Chronocarp'); } catch (e) { /* nada */ }
  setTimeout(() => window.onNativeActions(), 300);
  setTimeout(() => checkUpdates(), 1500);
  renderBackupInfo();
  save();                       // guarda ya el formato nuevo (ids de caña, etc.)
  syncBaitAlarms();
  maybeRefreshWeather();
  setInterval(() => { if (document.visibilityState === 'visible') { maybeRefreshWeather(); renderConditions(); } }, 5 * 60000);
  applyTheme();

  // Solo refresco visual: el tiempo real sale siempre de las marcas de tiempo.
  setInterval(() => { if (document.visibilityState === 'visible') tick(); }, 250);

  // Registro del Service Worker (modo sin conexión e instalación como PWA)
  // (En el APK los archivos ya van dentro de la app; el Service Worker solo se usa en la versión web)
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('service-worker.js').catch(err => console.warn('SW no registrado', err));
    });
  }
})();
