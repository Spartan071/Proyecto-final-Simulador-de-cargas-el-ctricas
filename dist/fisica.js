(function publicarFisica(root, createPhysics) {
  "use strict";

  const physics = createPhysics();
  if (typeof module === "object" && module.exports) {
    module.exports = physics;
  } else {
    root.Fisica = physics;
  }
})(globalThis, function crearFisica() {
  "use strict";

  const K = 8.99e9;
  const UNITS = Object.freeze({
    nC: Object.freeze({ label: "nC", factor: 1e-9 }),
    uC: Object.freeze({ label: "µC", factor: 1e-6 }),
    mC: Object.freeze({ label: "mC", factor: 1e-3 }),
    C: Object.freeze({ label: "C", factor: 1 }),
  });

  const PRESETS = Object.freeze({
    dipolo: preset(2, [[3, -2, 0], [-3, 2, 0]], [[0, 1.6], [0, -1.6], [3.5, 1]]),
    caso1: preset(1, [[2, -1, 0], [-3, 1, 0]], [[-2, 0], [0, 0], [2, 0]]),
    caso2: preset(2, [[2, 0, 0], [3, 2, 0], [-4, 0, 2]], [[1, 1], [-1, 1], [1, -1]]),
    caso3: preset(2, [[2, -1, 0], [-2, 1, 0], [1, 0, -2]], [[0, 0], [0, 1], [0, 2]]),
  });

  function preset(mode, chargeRows, pointRows) {
    const charges = chargeRows.map(([q, x, y], index) => Object.freeze({
      id: `q${index + 1}`, q, x, y,
    }));
    const points = pointRows.map(([x, y], index) => Object.freeze({
      id: `p${index + 1}`, x, y,
    }));
    return Object.freeze({
      mode,
      unit: "uC",
      charges: Object.freeze(charges),
      points: Object.freeze(points),
      selectedId: "q1",
    });
  }

  function makePreset(key) {
    const state = Object.hasOwn(PRESETS, key) ? PRESETS[key] : PRESETS.dipolo;
    return {
      ...state,
      charges: state.charges.map((charge) => ({ ...charge })),
      points: state.points.map((point) => ({ ...point })),
    };
  }

  function parseNumber(value) {
    if (typeof value === "number") {
      return Number.isFinite(value) ? value : NaN;
    }
    if (typeof value !== "string") {
      return NaN;
    }

    const standard = value.trim().replace(/−/g, "-").replace(",", ".");
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(standard)) {
      return NaN;
    }
    const number = Number(standard);
    // Evita aceptar un número tan pequeño que se convertiría involuntariamente en cero.
    const underflows = number === 0 && /[1-9]/.test(standard.split(/e/i)[0]);
    return Number.isFinite(number) && !underflows ? number : NaN;
  }

  function prepareSystem(charges, mode, unit) {
    if (mode !== 1 && mode !== 2) {
      return { error: "Elige 1D o 2D." };
    }
    if (!Object.hasOwn(UNITS, unit) || !Array.isArray(charges)) {
      return { error: "Revisa la unidad y los datos de las cargas." };
    }

    const sources = [];
    const positions = new Set();
    const identifiers = new Set();
    for (const charge of charges) {
      if (charge == null || charge.id == null || identifiers.has(charge.id)) {
        return { error: "Cada carga necesita un identificador distinto." };
      }
      const label = String(charge.id).replace(/^q(\d+)$/, "Q$1");
      const x = parseNumber(charge.x);
      const y = mode === 1 ? 0 : parseNumber(charge.y);
      const value = parseNumber(charge.q);
      const q = value * UNITS[unit].factor;
      if (![x, y, q].every(Number.isFinite)) {
        return { error: `Introduce valores numéricos finitos para ${label}.` };
      }
      if ((q === 0 && value !== 0) || !Number.isFinite(K * q)) {
        return { error: `La magnitud de ${label} excede el rango de cálculo.` };
      }
      const position = `${x},${y}`;
      if (positions.has(position)) {
        return { error: "Dos cargas ocupan la misma posición." };
      }

      identifiers.add(charge.id);
      positions.add(position);
      sources.push({ id: charge.id, x, y, q, weightedCharge: K * q });
    }
    return { sources, positions };
  }

  function validateSystem(charges, mode, unit) {
    return prepareSystem(charges, mode, unit).error ?? null;
  }

  function vector(x, y, mode) {
    // Normaliza el cero con signo antes de calcular la dirección.
    x = x === 0 ? 0 : x;
    y = y === 0 ? 0 : y;
    const magnitude = Math.hypot(x, y);
    const degrees = Math.atan2(y, x) * 180 / Math.PI;
    const angle = magnitude === 0 ? null : (degrees + 360) % 360;
    const sense = magnitude === 0 ? "nulo" : mode === 1 ? (x > 0 ? "+x" : "-x") : null;
    return { x, y, magnitude, angle, sense };
  }

  function forceOn(charges, selectedId, mode, unit) {
    const { sources, error } = prepareSystem(charges, mode, unit);
    if (error) {
      return { ok: false, error };
    }
    const target = sources.find((source) => source.id === selectedId);
    if (!target) {
      return { ok: false, error: "Selecciona una carga para calcular su fuerza." };
    }

    const components = [];
    let totalX = 0;
    let totalY = 0;
    for (const source of sources) {
      if (source.id === target.id) continue;

      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const distance = Math.hypot(dx, dy);
      const neutralPair = target.q === 0 || source.q === 0;
      const strength = neutralPair ? 0 :
        (source.weightedCharge / distance) * (target.q / distance);
      const force = vector(strength * (dx / distance), strength * (dy / distance), mode);
      if (!Number.isFinite(distance) || !Number.isFinite(force.magnitude)) {
        return { ok: false, error: "La distancia o la fuerza excede el rango de cálculo." };
      }

      const type = neutralPair ? "nula" :
        Math.sign(source.q) === Math.sign(target.q) ? "repulsión" : "atracción";
      components.push({ id: source.id, distance, ...force, type });
      totalX += force.x;
      totalY += force.y;
    }
    const net = vector(totalX, totalY, mode);
    if (!Number.isFinite(net.magnitude)) {
      return { ok: false, error: "La fuerza neta excede el rango de cálculo." };
    }
    return { ok: true, components, net };
  }

  function sampleField(sources, x, y) {
    let totalX = 0;
    let totalY = 0;
    let potential = 0;
    for (const source of sources) {
      const dx = x - source.x;
      const dy = y - source.y;
      const distance = Math.hypot(dx, dy);
      if (distance === 0 || !Number.isFinite(distance)) return null;

      const sourcePotential = source.weightedCharge / distance;
      const strength = sourcePotential / distance;
      totalX += strength * (dx / distance);
      totalY += strength * (dy / distance);
      potential += sourcePotential;
    }
    const magnitude = Math.hypot(totalX, totalY);
    if (!Number.isFinite(magnitude) || !Number.isFinite(potential)) return null;
    return { x: totalX, y: totalY, magnitude, potential };
  }

  function makeFieldSampler(charges, mode, unit) {
    const { sources, error } = prepareSystem(charges, mode, unit);
    if (error) {
      return () => null;
    }
    return (x, y) => {
      if (!Number.isFinite(x) || (mode === 2 && !Number.isFinite(y))) return null;
      return sampleField(sources, x, mode === 1 ? 0 : y);
    };
  }

  function fieldAt(charges, point, mode, unit) {
    const { sources, positions, error } = prepareSystem(charges, mode, unit);
    if (error) {
      return { ok: false, error };
    }
    const x = parseNumber(point?.x);
    const y = mode === 1 ? 0 : parseNumber(point?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { ok: false, error: "Introduce coordenadas numéricas finitas para el punto." };
    }
    if (positions.has(`${x},${y}`)) {
      return { ok: false, error: "El punto coincide con una carga. Mueve el punto para calcular el campo." };
    }
    const sample = sampleField(sources, x, y);
    if (!sample) {
      return { ok: false, error: "El campo o el potencial excede el rango de cálculo." };
    }
    return { ok: true, ...vector(sample.x, sample.y, mode), potential: sample.potential };
  }

  return Object.freeze({
    K, UNITS, PRESETS, makePreset, parseNumber, validateSystem, forceOn, fieldAt, makeFieldSampler,
  });
});
