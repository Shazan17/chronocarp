/* =========================================================
   Chronocarp — catálogo de cebos
   ---------------------------------------------------------
   base:  minutos de efectividad estimados con el agua a 15 °C.
   q10:   cuánto se acelera la pérdida de efectividad por cada
          10 °C más (2 = el doble de rápido). En frío dura más.
   min/max: rango de temperatura del agua en el que el cebo
          rinde bien.
   Fuentes orientativas: tiempos de disolución publicados por
   fabricantes (pellets de anzuelo 8–12 h, hard hookbaits ~48 h,
   pastas de 30 min a 2 h) y experiencia publicada en prensa
   especializada. Son estimaciones: ajústalas a tu agua.
   ========================================================= */

window.BAIT_CATEGORIES = [
  { id: 'boilies',    name: 'Boilies' },
  { id: 'hookbaits',  name: 'Pop-ups y equilibrados' },
  { id: 'pellets',    name: 'Pellets' },
  { id: 'artificial', name: 'Imitaciones' },
  { id: 'particles',  name: 'Semillas y frutos' },
  { id: 'natural',    name: 'Naturales' },
  { id: 'pastes',     name: 'Pastas y masas' }
];

window.BAITS = [
  // ---------- Boilies ----------
  { id: 'boilie-fondo', cat: 'boilies', name: 'Boilie de fondo', en: 'Bottom bait', base: 480, q10: 2.0, min: 6, max: 28,
    note: 'Boilie que se queda en el fondo. Suelta atracción durante varias horas y se va ablandando. Si es de harina de pescado, por debajo de unos 10 °C el aceite apenas se libera.' },
  { id: 'dumbbell', cat: 'boilies', name: 'Dumbbell', en: 'Dumbbell', base: 600, q10: 1.9, min: 6, max: 28,
    note: 'Boilie cilíndrico de anzuelo, normalmente algo más duro. No rueda y se queda bien asentado en el fondo.' },
  { id: 'mini-boilie', cat: 'boilies', name: 'Mini boilie', en: 'Mini boilie', base: 240, q10: 2.0, min: 4, max: 28,
    note: 'Boilies de 8–12 mm. Al ser pequeños se deshacen antes y las carpas los cogen con menos desconfianza; buenos en agua fría.' },
  { id: 'hard-hookbait', cat: 'boilies', name: 'Hard hookbait', en: 'Hard hookbait', base: 1440, q10: 1.8, min: 4, max: 30,
    note: 'Boilie endurecido pensado para durar mucho: los fabricantes hablan de unas 48 h hasta deshacerse. Ideal con cangrejos o peces pequeños.' },
  { id: 'soluble', cat: 'boilies', name: 'Hookbait soluble', en: 'Soluble hookbait', base: 60, q10: 2.2, min: 4, max: 28,
    note: 'Se deshace a propósito en poco tiempo y deja una nube de atracción junto al anzuelo. Relanza en cuanto se agote.' },

  // ---------- Pop-ups y equilibrados ----------
  { id: 'popup', cat: 'hookbaits', name: 'Pop-up', en: 'Pop-up', base: 330, q10: 1.7, min: 2, max: 30,
    note: 'Flota por encima del plomo. Atrae por la vista y el aroma; el aroma se agota antes. Cámbialo cuando pierda flotabilidad.' },
  { id: 'wafter', cat: 'hookbaits', name: 'Wafter', en: 'Wafter', base: 300, q10: 1.9, min: 4, max: 30,
    note: 'Cae muy despacio y se posa suave. Absorbe agua y pierde el equilibrio con el tiempo.' },
  { id: 'cork-dust', cat: 'hookbaits', name: 'Hookbait de corcho', en: 'Cork dust hookbait', base: 360, q10: 1.8, min: 4, max: 30,
    note: 'Lleva polvo de corcho en la masa para flotar sin perder el sabor del boilie. Aguanta la flotabilidad bastante tiempo.' },
  { id: 'balanced', cat: 'hookbaits', name: 'Hookbait equilibrado', en: 'Balanced hookbait', base: 300, q10: 1.9, min: 4, max: 30,
    note: 'Compensado para contrarrestar el peso del anzuelo (por ejemplo, boilie con pop-up encima). Se va empapando y pierde el equilibrio.' },
  { id: 'critically-balanced', cat: 'hookbaits', name: 'Críticamente equilibrado', en: 'Critically balanced', base: 240, q10: 1.9, min: 4, max: 30,
    note: 'Ajustado para que el anzuelo apenas se hunda. Es lo más sensible y lo primero que se desequilibra al absorber agua: revísalo a menudo.' },

  // ---------- Pellets ----------
  { id: 'pellet-anzuelo', cat: 'pellets', name: 'Pellet de anzuelo', en: 'Hookbait pellet', base: 600, q10: 2.0, min: 10, max: 30,
    note: 'Pellet grande taladrado, muy aceitoso. Un fabricante indica de 8 a 12 h de disolución media según tamaño y temperatura.' },
  { id: 'expander', cat: 'pellets', name: 'Pellet expander', en: 'Expander pellet', base: 60, q10: 2.0, min: 4, max: 28,
    note: 'Pellet hinchado y blando para el anzuelo. Se ablanda rápido.' },

  // ---------- Imitaciones ----------
  { id: 'maiz-artificial', cat: 'artificial', name: 'Imitación de maíz', en: 'Artificial corn', base: 180, q10: 1.5, min: 2, max: 30,
    note: 'No se deshace nunca. El aroma impregnado dura unas horas; después solo atrae por la vista.' },
  { id: 'chufa-artificial', cat: 'artificial', name: 'Imitación de chufa', en: 'Artificial tiger nut', base: 180, q10: 1.5, min: 2, max: 30,
    note: 'Flota o se equilibra según el modelo. Dura indefinidamente; el aroma, unas horas.' },
  { id: 'semillas-artificiales', cat: 'artificial', name: 'Imitación de semillas', en: 'Artificial particles', base: 150, q10: 1.5, min: 2, max: 30,
    note: 'Cáñamo, trigo o similares de plástico para pescar sobre camas de semillas. Atraen por la vista.' },
  { id: 'gusano-artificial', cat: 'artificial', name: 'Imitación de gusano', en: 'Artificial maggot', base: 120, q10: 1.5, min: 2, max: 30,
    note: 'Asticots de plástico o goma: no se los comen los peces pequeños. El aroma se pierde pronto.' },

  // ---------- Semillas y frutos ----------
  { id: 'maiz-dulce', cat: 'particles', name: 'Maíz dulce', en: 'Sweetcorn', base: 180, q10: 2.0, min: 6, max: 30,
    note: 'La piel aguanta, pero el azúcar y el color se lavan en pocas horas. Atrae también a peces pequeños.' },
  { id: 'chufa', cat: 'particles', name: 'Chufa', en: 'Tiger nut', base: 1440, q10: 1.4, min: 6, max: 30,
    note: 'Prácticamente no se deshace en el pelo y aleja a los peces pequeños. Muy duradera.' },
  { id: 'altramuz', cat: 'particles', name: 'Altramuces', en: 'Lupins', base: 900, q10: 1.6, min: 8, max: 30,
    note: 'Semilla grande, plana y muy firme. Aguanta muchas horas en el pelo.' },
  { id: 'cacahuete', cat: 'particles', name: 'Cacahuetes', en: 'Peanuts', base: 600, q10: 1.7, min: 8, max: 30,
    note: 'Muy aceitosos. Prepáralos bien cocidos y comprueba que estén permitidos en tu masa de agua.' },

  // ---------- Naturales ----------
  { id: 'lombriz', cat: 'natural', name: 'Lombrices', en: 'Worms', base: 60, q10: 2.0, min: 4, max: 26,
    note: 'Su atractivo es el movimiento. Con el agua caliente mueren y dejan de moverse antes.' },
  { id: 'asticot', cat: 'natural', name: 'Gusanos (asticot)', en: 'Maggots', base: 45, q10: 2.0, min: 4, max: 26,
    note: 'Muy activos al principio. Los peces pequeños los atacan rápido.' },
  { id: 'caster', cat: 'natural', name: 'Caster', en: 'Caster', base: 60, q10: 2.0, min: 6, max: 26,
    note: 'Crisálida del asticot. Crujiente y muy atractiva; con el tiempo se oscurece y empieza a flotar.' },
  { id: 'pan', cat: 'natural', name: 'Pan', en: 'Bread', base: 20, q10: 2.0, min: 4, max: 30,
    note: 'Se deshace muy rápido: relanza a menudo. En superficie, la corteza dura algo más.' },
  { id: 'carne', cat: 'natural', name: 'Carne', en: 'Meat hookbait', base: 180, q10: 2.0, min: 8, max: 28,
    note: 'Luncheon meat y similares. Sueltan grasa y aroma, y se van desmigando con las horas.' },
  { id: 'gamba', cat: 'natural', name: 'Camarón o gamba', en: 'Shrimp', base: 240, q10: 2.0, min: 6, max: 28,
    note: 'Cebo marino firme que suelta aminoácidos. Ojo con los cangrejos, que lo encuentran enseguida.' },

  // ---------- Pastas y masas ----------
  { id: 'pasta-anzuelo', cat: 'pastes', name: 'Pasta de anzuelo', en: 'Hookbait paste', base: 75, q10: 2.1, min: 6, max: 28,
    note: 'Envolviendo el cebo o el plomo. Según el tipo, entre 30 min y más de 2 h; mucha atracción mientras dura.' },
  { id: 'masa', cat: 'pastes', name: 'Masa', en: 'Dough', base: 45, q10: 2.2, min: 6, max: 28,
    note: 'Masa blanda de harinas: se deshace pronto y deja una nube de atracción. Relanza con frecuencia.' }
];

/** Cebos de versiones anteriores y su equivalente actual (null = ya no existe). */
window.BAIT_ALIASES = {
  // versión 1.6
  'boilie-krill': 'boilie-fondo', 'boilie-birdfood': 'boilie-fondo', 'boilie-frutos-secos': 'boilie-fondo', 'boilie-dulce': 'boilie-fondo',
  'boilie-picante': 'boilie-fondo', 'boilie-lavado': 'boilie-fondo', 'popup-fluor': 'popup', 'popup-food': 'popup',
  'pellet-halibut-anzuelo': 'pellet-anzuelo', 'pellet-duro': 'pellet-anzuelo', 'pellet-halibut-cebado': 'pellet-anzuelo',
  'pellet-trucha': 'pellet-anzuelo', 'pan-flotante': 'pan', 'mixer': 'pan', 'pasta-dura': 'pasta-anzuelo',
  // versión 1.7
  'boilie': 'boilie-fondo', 'boilie-pescado': 'boilie-fondo', 'boilie-shelf': 'boilie-fondo', 'boilie-duro': 'hard-hookbait',
  'dumbbell-wafter': 'wafter', 'cebo-dipeado': 'popup', 'zig-foam': 'popup', 'pellet-cebado': 'pellet-anzuelo',
  'micro-pellet': 'pellet-anzuelo', 'pellet-expander': 'expander', 'maiz-fermentado': 'maiz-dulce', 'garbanzo': 'altramuz',
  'canamo': 'semillas-artificiales', 'flotante': 'pan', 'pasta': 'pasta-anzuelo', 'engodo': 'masa',
  'method': null, 'pva-bolsa': null, 'pva-malla': null, 'pva-solida': null, 'pva-liquido': null
};
