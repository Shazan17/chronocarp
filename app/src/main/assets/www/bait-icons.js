/* =========================================================
   Chronocarp — ilustraciones de los cebos (SVG propio,
   sin fondo). Se usan como <img src="data:image/svg+xml,...">
   para que cada dibujo tenga sus degradados independientes.
   ========================================================= */

(() => {
  // Esfera con volumen: degradado radial + brillo
  const ball = (id, cx, cy, r, light, dark, extra = '') => `
    <defs><radialGradient id="${id}" cx="36%" cy="32%" r="72%">
      <stop offset="0" stop-color="${light}"/><stop offset=".65" stop-color="${dark}"/><stop offset="1" stop-color="#000" stop-opacity=".55"/>
    </radialGradient></defs>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id})"/>
    ${extra}
    <ellipse cx="${cx - r * .33}" cy="${cy - r * .38}" rx="${r * .28}" ry="${r * .17}" fill="#fff" opacity=".45" transform="rotate(-25 ${cx - r * .33} ${cy - r * .38})"/>`;

  // Motas sobre una esfera (textura de boilie)
  const specks = (cx, cy, r, color, n = 9, seed = 1) => {
    let s = '', x = seed;
    for (let i = 0; i < n; i++) {
      x = (x * 9301 + 49297) % 233280;
      const a = (x / 233280) * Math.PI * 2;
      x = (x * 9301 + 49297) % 233280;
      const d = Math.sqrt(x / 233280) * r * .78;
      s += `<circle cx="${(cx + Math.cos(a) * d).toFixed(1)}" cy="${(cy + Math.sin(a) * d).toFixed(1)}" r="${(r * .055).toFixed(1)}" fill="${color}" opacity=".55"/>`;
    }
    return s;
  };

  // Grano de maíz
  const kernel = (id, x, y, rot, c1, c2, gloss = .4) => `
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
    <g transform="translate(${x} ${y}) rotate(${rot})">
      <path d="M-9 -8 Q0 -14 9 -8 Q11 2 5 10 Q0 13 -5 10 Q-11 2 -9 -8Z" fill="url(#${id})"/>
      <path d="M-3 7 Q0 9 3 7" stroke="#b7791f" stroke-width="1.4" fill="none" opacity=".6"/>
      <ellipse cx="-3" cy="-6" rx="3.5" ry="2" fill="#fff" opacity="${gloss}"/>
    </g>`;

  // Chufa (tubérculo arrugado)
  const tiger = (id, x, y, rot, c1, c2, rings = '#5b3216', gloss = .25) => `
    <defs><radialGradient id="${id}" cx="38%" cy="34%" r="75%"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></radialGradient></defs>
    <g transform="translate(${x} ${y}) rotate(${rot}) scale(1.45)">
      <ellipse rx="15" ry="11.5" fill="url(#${id})"/>
      <path d="M-10 -7 Q-13 0 -10 7M-4 -10 Q-7 0 -4 10M3 -10.5 Q0 0 3 10.5M9 -8 Q6.5 0 9 8" stroke="${rings}" stroke-width="1.3" fill="none" opacity=".55"/>
      <circle cx="13.5" cy="0" r="1.6" fill="${rings}" opacity=".8"/>
      <ellipse cx="-5" cy="-6" rx="5" ry="2.2" fill="#fff" opacity="${gloss}"/>
    </g>`;

  // Gusano blanco / caster (cápsula segmentada)
  const grub = (id, x, y, rot, c1, c2, seg = '#000', w = 26, h = 10) => `
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
    <g transform="translate(${x} ${y}) rotate(${rot})">
      <rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="url(#${id})"/>
      ${[-.3, -.1, .1, .3].map(f => `<path d="M${(f * w).toFixed(1)} ${-h / 2 + 1} v${h - 2}" stroke="${seg}" stroke-width=".9" opacity=".22"/>`).join('')}
      <ellipse cx="${-w * .15}" cy="${-h * .22}" rx="${w * .25}" ry="${h * .12}" fill="#fff" opacity=".45"/>
    </g>`;

  const S = inner => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${inner}</svg>`;

  const icons = {
    'boilie-fondo': S(ball('g', 32, 33, 20, '#e0a35a', '#9a5a22', specks(32, 33, 20, '#5a2e0e', 10, 3))),
    'dumbbell': S(`
      <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7b26a"/><stop offset=".6" stop-color="#a3622a"/><stop offset="1" stop-color="#5e3412"/></linearGradient>
      <radialGradient id="e" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#d99a55"/><stop offset="1" stop-color="#8a4f1d"/></radialGradient></defs>
      <path d="M14 20 H46 Q52 32 46 44 H14 Q8 32 14 20Z" fill="url(#g)"/>
      <ellipse cx="46" cy="32" rx="6.5" ry="12" fill="url(#e)"/>
      ${specks(30, 32, 12, '#5a2e0e', 8, 7)}
      <path d="M16 24 H40" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".35"/>`),
    'mini-boilie': S(ball('a', 21, 38, 11, '#f0b8a0', '#b4553d', specks(21, 38, 11, '#5e1f12', 5, 2))
      + ball('b', 43, 40, 10, '#e9c06a', '#a8741f', specks(43, 40, 10, '#5b3a0b', 5, 5))
      + ball('c', 32, 21, 10, '#d7a067', '#8f5523', specks(32, 21, 10, '#4d2a0d', 5, 9))),
    'hard-hookbait': S(ball('g', 32, 33, 20, '#c8575a', '#6e1a22', specks(32, 33, 20, '#2b0508', 8, 11)
      + '<circle cx="32" cy="33" r="3" fill="#1b0306" opacity=".85"/><circle cx="32" cy="33" r="20" fill="none" stroke="#fff" stroke-width="1.2" opacity=".12"/>')),
    'soluble': S(ball('g', 30, 28, 17, '#f3d58b', '#b98a2c', specks(30, 28, 17, '#6d4c0f', 6, 13))
      + '<g fill="#e7c06a">' + [[18, 50, 2.6, .9], [27, 54, 2.1, .75], [36, 51, 2.8, .85], [44, 55, 1.8, .6], [23, 59, 1.5, .5], [40, 60, 1.3, .45], [49, 47, 1.6, .55], [12, 44, 1.5, .5]]
        .map(([x, y, r, o]) => `<circle cx="${x}" cy="${y}" r="${r}" opacity="${o}"/>`).join('') + '</g>'),

    'popup': S(ball('g', 32, 24, 15, '#fff3a6', '#f2c200')
      + '<path d="M32 40 V50" stroke="#9ca3af" stroke-width="1.6" stroke-dasharray="2 2.2"/>'
      + '<path d="M26 53 Q32 49 38 53 L35 58 H29Z" fill="#6b7280"/>'),
    'wafter': S(ball('g', 32, 27, 16, '#fff7ec', '#e2c9a6', specks(32, 27, 16, '#a1784a', 6, 17))
      + '<path d="M18 50 q4 -3 8 0 t8 0 t8 0 t8 0" stroke="#9ca3af" stroke-width="1.8" fill="none" stroke-linecap="round" opacity=".7"/>'
      + '<path d="M22 56 q4 -3 8 0 t8 0 t8 0" stroke="#9ca3af" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".45"/>'),
    'cork-dust': S(ball('g', 32, 32, 20, '#ead5b0', '#b48a55', specks(32, 32, 20, '#7a5329', 16, 21) + specks(32, 32, 18, '#f7ead2', 8, 23))),
    'balanced': S(ball('a', 32, 41, 15, '#d99a55', '#8a4f1d', specks(32, 41, 15, '#4d2a0d', 6, 27))
      + ball('b', 32, 19, 10, '#ffc2dc', '#ec4899')),
    'critically-balanced': S(ball('g', 32, 26, 15, '#c4f5c9', '#22a34a')
      + '<path d="M32 41 L24 53 H40Z" fill="#9ca3af"/>'
      + '<path d="M12 41 H52" stroke="#e5e7eb" stroke-width="2" stroke-linecap="round" opacity=".7"/>'),

    'pellet-anzuelo': S(`
      <defs><linearGradient id="s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#4a2a14"/><stop offset=".5" stop-color="#7a4a26"/><stop offset="1" stop-color="#3b200e"/></linearGradient>
      <radialGradient id="t" cx="40%" cy="40%" r="70%"><stop offset="0" stop-color="#a26a3c"/><stop offset="1" stop-color="#5e3517"/></radialGradient></defs>
      <path d="M12 26 V40 A20 8 0 0 0 52 40 V26Z" fill="url(#s)"/>
      <ellipse cx="32" cy="26" rx="20" ry="8" fill="url(#t)"/>
      <ellipse cx="32" cy="26" rx="4" ry="1.7" fill="#1e0f05"/>
      ${specks(32, 26, 14, '#2c170a', 7, 31).replace(/r="[\d.]+"/g, 'r=".9"')}
      <ellipse cx="24" cy="23.5" rx="6" ry="1.6" fill="#fff" opacity=".25"/>`),
    'expander': S(`
      <defs><radialGradient id="g" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#f1d6a6"/><stop offset="1" stop-color="#b98845"/></radialGradient></defs>
      <ellipse cx="32" cy="33" rx="21" ry="15" fill="url(#g)"/>
      ${specks(32, 33, 15, '#8a6230', 14, 37)}
      <ellipse cx="25" cy="25" rx="7" ry="3" fill="#fff" opacity=".35"/>`),

    'maiz-artificial': S(kernel('a', 23, 34, -18, '#fff36b', '#f5b400', .65) + kernel('b', 41, 30, 16, '#fff36b', '#f5b400', .65)
      + '<path d="M10 52 Q32 42 54 52" stroke="#d1d5db" stroke-width="1.4" fill="none" opacity=".5"/>'),
    'chufa-artificial': S(tiger('g', 32, 32, -12, '#f7c58a', '#c27a2c', '#7a3d0c', .55)),
    'semillas-artificiales': S(
      [[20, 26, '#4b5563', '#111827'], [36, 22, '#fef3c7', '#d6b25e'], [46, 34, '#4b5563', '#111827'], [28, 40, '#fef3c7', '#d6b25e'], [16, 44, '#fda4af', '#e11d48'], [40, 48, '#4b5563', '#111827']]
        .map(([x, y, c1, c2], i) => ball(`s${i}`, x, y, 6.5, c1, c2)).join('')),
    'gusano-artificial': S(grub('a', 30, 26, -15, '#ff8a8a', '#dc2626', '#000', 28, 10) + grub('b', 34, 42, 12, '#fff7ed', '#f5d0a9', '#000', 28, 10)),

    'maiz-dulce': S(kernel('a', 21, 36, -25, '#ffe066', '#e3a008') + kernel('b', 37, 26, 10, '#ffe066', '#e3a008') + kernel('c', 43, 44, 35, '#ffe066', '#e3a008')),
    'chufa': S(tiger('g', 32, 32, -12, '#b77b45', '#6d3d16')),
    'altramuz': S(`
      <defs><radialGradient id="g" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#fff2b8"/><stop offset="1" stop-color="#d8b34a"/></radialGradient></defs>
      <ellipse cx="32" cy="33" rx="20" ry="16" fill="url(#g)"/>
      <ellipse cx="32" cy="33" rx="20" ry="16" fill="none" stroke="#b08a2a" stroke-width="1.2" opacity=".5"/>
      <path d="M44 27 q4 3 2 7" stroke="#8a6a1a" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      <ellipse cx="24" cy="26" rx="7" ry="3" fill="#fff" opacity=".45"/>`),
    'cacahuete': S(`
      <defs><radialGradient id="g" cx="40%" cy="35%" r="80%"><stop offset="0" stop-color="#f0d2a0"/><stop offset="1" stop-color="#b98a4e"/></radialGradient></defs>
      <path d="M14 27 C14 15 30 14 32 24 C34 18 44 16 49 23 C55 31 50 42 42 41 C38 41 35 39 33 37 C31 44 22 49 16 44 C11 40 11 33 14 27Z" fill="url(#g)" transform="rotate(-10 32 32)"/>
      <g stroke="#8a6232" stroke-width="1" opacity=".45" fill="none" transform="rotate(-10 32 32)">
        <path d="M18 24 L22 36M24 20 L27 33M38 22 L40 33M44 23 L45 35M22 22 Q30 26 26 40M40 21 Q46 28 42 39"/>
      </g>
      <ellipse cx="22" cy="23" rx="5" ry="2.2" fill="#fff" opacity=".35"/>`),

    'lombriz': S(`
      <path d="M10 44 C16 30 26 50 32 36 S46 18 54 26" stroke="#7c2d3a" stroke-width="9" fill="none" stroke-linecap="round"/>
      <path d="M10 44 C16 30 26 50 32 36 S46 18 54 26" stroke="#c0596b" stroke-width="7" fill="none" stroke-linecap="round"/>
      <path d="M10 44 C16 30 26 50 32 36 S46 18 54 26" stroke="#7c2d3a" stroke-width="7" fill="none" stroke-dasharray="1 3.5" opacity=".5"/>
      <path d="M27 40 h6" stroke="#e8a1ad" stroke-width="7" stroke-linecap="round" opacity=".55"/>`),
    'asticot': S(grub('a', 26, 26, -20, '#fffaf0', '#e9d8b6') + grub('b', 38, 40, 15, '#fffaf0', '#e9d8b6')
      + '<circle cx="15" cy="30" r="1.2" fill="#111"/><circle cx="50" cy="43" r="1.2" fill="#111"/>'),
    'caster': S(grub('a', 26, 27, -20, '#d38b52', '#8a3f17', '#000', 24, 11) + grub('b', 39, 40, 15, '#a35a2c', '#5a2410', '#000', 24, 11)),
    'pan': S(`
      <defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d79a52"/><stop offset="1" stop-color="#9c5f22"/></linearGradient></defs>
      <path d="M12 50 V28 C12 12 52 12 52 28 V50 Q52 54 48 54 H16 Q12 54 12 50Z" fill="url(#c)"/>
      <path d="M16 49 V29 C16 17 48 17 48 29 V49 Q48 50 47 50 H17 Q16 50 16 49Z" fill="#fbf1da"/>
      ${specks(32, 36, 12, '#d9c39a', 12, 41)}
      <ellipse cx="25" cy="25" rx="6" ry="2.4" fill="#fff" opacity=".45"/>`),
    'carne': S(`
      <path d="M32 12 L52 22 L32 32 L12 22Z" fill="#f4a3a8"/>
      <path d="M12 22 L32 32 V54 L12 44Z" fill="#d76f78"/>
      <path d="M52 22 L32 32 V54 L52 44Z" fill="#b5515b"/>
      <g fill="#ffe4e6" opacity=".8"><circle cx="26" cy="20" r="1.6"/><circle cx="36" cy="18" r="1.2"/><circle cx="40" cy="24" r="1.4"/><circle cx="20" cy="36" r="1.3"/><circle cx="24" cy="44" r="1"/><circle cx="42" cy="38" r="1.2"/><circle cx="46" cy="30" r="1"/></g>
      <path d="M20 19 L32 13" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".35"/>`),
    'gamba': S(`
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb08a"/><stop offset="1" stop-color="#e2582f"/></linearGradient></defs>
      <path d="M44 16 C56 22 56 42 42 48 C34 51 24 49 18 44 L13 47 L12 40 L18 39 C24 42 32 42 36 38 C44 32 42 24 36 20 Z" fill="url(#g)"/>
      <g stroke="#b7411f" stroke-width="1.2" fill="none" opacity=".55">
        <path d="M45 22 C50 26 50 30 47 33"/><path d="M47 30 C49 35 46 40 42 42"/><path d="M42 39 C39 44 33 45 28 44"/>
      </g>
      <circle cx="39" cy="21" r="1.6" fill="#1f2937"/>
      <path d="M38 18 C30 10 20 10 12 14M40 18 C34 8 26 6 18 6" stroke="#e2582f" stroke-width="1.1" fill="none" stroke-linecap="round"/>
      <path d="M36 44 l-2 6M31 45 l-2 6M26 44 l-3 5" stroke="#e2582f" stroke-width="1.3" stroke-linecap="round"/>
      <ellipse cx="47" cy="24" rx="3" ry="1.6" fill="#fff" opacity=".45" transform="rotate(50 47 24)"/>`),

    'pasta-anzuelo': S(`
      <defs><radialGradient id="g" cx="38%" cy="32%" r="78%"><stop offset="0" stop-color="#ffb37a"/><stop offset="1" stop-color="#d9622b"/></radialGradient></defs>
      <path d="M14 34 C12 22 24 13 34 15 C46 16 54 26 50 38 C47 48 34 53 24 49 C17 46 15 40 14 34Z" fill="url(#g)"/>
      <path d="M24 30 C28 24 38 24 40 32 C41 38 34 41 30 37" stroke="#b44a1c" stroke-width="1.8" fill="none" opacity=".45" stroke-linecap="round"/>
      <ellipse cx="25" cy="23" rx="6" ry="2.6" fill="#fff" opacity=".4"/>`),
    'masa': S(`
      <defs><radialGradient id="g" cx="40%" cy="34%" r="78%"><stop offset="0" stop-color="#fff6e3"/><stop offset="1" stop-color="#d8bf8f"/></radialGradient></defs>
      <ellipse cx="32" cy="35" rx="21" ry="17" fill="url(#g)"/>
      <g stroke="#b99e6b" stroke-width="1.1" fill="none" opacity=".55">
        <path d="M24 33 a8 6 0 0 1 16 0"/><path d="M21 37 a11 8 0 0 1 22 0"/><path d="M27 30 a5 3.5 0 0 1 10 0"/>
      </g>
      <ellipse cx="24" cy="26" rx="6" ry="2.4" fill="#fff" opacity=".5"/>`)
  };

  window.BAIT_ICONS = {};
  for (const [id, svg] of Object.entries(icons)) {
    window.BAIT_ICONS[id] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace(/\s+/g, ' '));
  }
})();
