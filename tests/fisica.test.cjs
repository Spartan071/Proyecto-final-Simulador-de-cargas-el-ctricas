const test = require("node:test");
const assert = require("node:assert/strict");
const {
  fieldAt, forceOn, makeFieldSampler, makePreset, parseNumber, validateSystem,
} = require("../dist/fisica.js");

function close(actual, expected, tolerance = 1e-10) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `Se esperaba ${expected} y se obtuvo ${actual}`,
  );
}

function presetForce(key) {
  const { charges, mode, selectedId, unit } = makePreset(key);
  return forceOn(charges, selectedId, mode, unit);
}

test("caso 1: atracción a la derecha y ausencia de autofuerza", () => {
  const force = presetForce("caso1");
  assert.equal(force.ok, true);
  assert.equal(force.components.length, 1);
  const contribution = force.components[0];
  assert.equal(contribution.id, "q2");
  assert.equal(contribution.distance, 2);
  assert.equal(contribution.type, "atracción");
  close(contribution.x, 0.013485);
  close(contribution.y, 0);
  close(force.net.magnitude, 0.013485);
  assert.equal(force.net.sense, "+x");
});

test("caso 2: repulsión y atracción perpendiculares con fuerza neta en el segundo cuadrante", () => {
  const force = presetForce("caso2");
  assert.equal(force.ok, true);
  assert.equal(force.components.length, 2);
  const [repulsion, attraction] = force.components;
  assert.equal(repulsion.type, "repulsión");
  assert.equal(attraction.type, "atracción");
  close(repulsion.x, -0.013485);
  close(repulsion.y, 0);
  close(attraction.x, 0);
  close(attraction.y, 0.01798);
  close(force.net.x, -0.013485);
  close(force.net.y, 0.01798);
  close(force.net.magnitude, 0.022475);
  close(force.net.angle, 126.86989764584402);
});

test("caso 3: suma vectorial y potencial escalar en los tres puntos", () => {
  const { charges, points, mode, unit } = makePreset("caso3");
  const expected = [
    [35960, 2247.5, 36030.1659203784, 4495],
    [12713.7799257341, 998.8888888889, 12752.9596177650, 2996.6666666667],
    [3216.3601788357, 561.875, 3265.0691134530, 2247.5],
  ];
  points.forEach((point, index) => {
    const field = fieldAt(charges, point, mode, unit);
    assert.equal(field.ok, true);
    const [x, y, magnitude, potential] = expected[index];
    close(field.x, x);
    close(field.y, y);
    close(field.magnitude, magnitude);
    close(field.potential, potential);
  });
});

test("cambiar cuál es la carga elegida invierte las fuerzas del par", () => {
  const { charges, mode, unit } = makePreset("caso1");
  const force = forceOn(charges, "q2", mode, unit);
  assert.equal(force.ok, true);
  assert.equal(force.components[0].id, "q1");
  assert.equal(force.net.sense, "-x");
  close(force.net.x, -0.013485);
  close(force.net.angle, 180);
});

test("las cuatro escalas de carga representan el mismo sistema físico", () => {
  const scenario = makePreset("caso1");
  const { charges, mode, selectedId } = scenario;
  const scales = { nC: 1000, uC: 1, mC: 0.001, C: 0.000001 };
  Object.entries(scales).forEach(([unit, scale]) => {
    const scaled = charges.map((charge) => ({ ...charge, q: charge.q * scale }));
    const force = forceOn(scaled, selectedId, mode, unit);
    const field = fieldAt(scaled, scenario.points[1], mode, unit);
    assert.equal(force.ok, true);
    assert.equal(field.ok, true);
    close(force.net.x, 0.013485);
    close(field.x, 44950);
    close(field.potential, -8990);
  });
});

test("sentido del campo en 1D y dependencia inversa con el cuadrado de la distancia", () => {
  const source = [{ id: "q1", q: -1, x: 0, y: 0 }];
  const near = fieldAt(source, { x: 1 }, 1, "uC");
  const far = fieldAt(source, { x: 2 }, 1, "uC");
  assert.equal(near.sense, "-x");
  close(near.x, -8990);
  close(near.magnitude / far.magnitude, 4);
  close(near.potential / far.potential, 2);
});

test("un sistema simétrico puede tener fuerza y campo nulos sin dirección", () => {
  const sources = [{ id: "q1", q: 1, x: -1 }, { id: "q2", q: 1, x: 1 }];
  const field = fieldAt(sources, { x: 0 }, 1, "uC");
  assert.equal(field.ok, true);
  assert.equal(field.magnitude, 0);
  assert.equal(field.potential, 17980);
  assert.equal(field.angle, null);
  assert.equal(field.sense, "nulo");
  const target = { id: "q3", q: -2, x: 0 };
  const force = forceOn([...sources, target], "q3", 1, "uC");
  assert.equal(force.ok, true);
  assert.equal(force.net.magnitude, 0);
  assert.equal(force.net.angle, null);
});

test("la ley F = qE se cumple para una carga negativa con fuentes en 2D", () => {
  const { charges, mode, unit } = makePreset("caso3");
  const target = charges[1];
  const force = forceOn(charges, target.id, mode, unit);
  const field = fieldAt(charges.filter((charge) => charge.id !== target.id), target, mode, unit);
  assert.equal(force.ok, true);
  assert.equal(field.ok, true);
  close(force.net.x, target.q * 1e-6 * field.x);
  close(force.net.y, target.q * 1e-6 * field.y);
});

test("entradas numéricas con coma y notación científica, y rechazo de valores inválidos", () => {
  assert.equal(parseNumber(" −1,25e−3 "), -0.00125);
  assert.equal(parseNumber("+0.5"), 0.5);
  assert.equal(parseNumber("5E+2"), 500);
  assert.equal(parseNumber("0e-999"), 0);
  for (const invalid of ["", "12N", "1,2.3", "0xFF", true, null, Infinity, "1e400", "1e-999"]) {
    assert.ok(Number.isNaN(parseNumber(invalid)));
  }
  const invalid = [{ id: "q1", q: "", x: 0, y: 0 }];
  assert.match(validateSystem(invalid, 2, "uC"), /numéricos/);
  assert.equal(forceOn(invalid, "q1", 2, "uC").ok, false);
});

test("se rechazan posiciones de carga repetidas en la dimensión activa", () => {
  const charges = [{ id: "q1", q: 2, x: 0, y: 0 }, { id: "q2", q: -2, x: 0, y: 2 }];
  assert.equal(validateSystem(charges, 2, "uC"), null);
  assert.match(validateSystem(charges, 1, "uC"), /misma posición/);
  assert.equal(forceOn(charges, "q1", 1, "uC").ok, false);
  assert.equal(fieldAt(charges, { x: 1 }, 1, "uC").ok, false);
});

test("se detectan puntos coincidentes y el muestreo del gráfico conserva el modelo", () => {
  const { charges, mode, unit } = makePreset("caso3");
  const singular = fieldAt(charges, { x: "-1,0", y: 0 }, mode, unit);
  assert.equal(singular.ok, false);
  assert.match(singular.error, /coincide/);
  const sampler = makeFieldSampler(charges, mode, unit);
  assert.equal(sampler(-1, 0), null);
  assert.equal(sampler(NaN, 0), null);
  const point = { x: -1 + 1e-6, y: 0 };
  const direct = fieldAt(charges, point, mode, unit);
  assert.equal(direct.ok, true);
  assert.deepEqual(sampler(point.x, point.y), {
    x: direct.x, y: direct.y, magnitude: direct.magnitude, potential: direct.potential,
  });
});

test("editar un caso cargado preserva el caso original para volverlo a abrir", () => {
  const modified = makePreset("caso1");
  modified.charges[0].q = 7;
  modified.points[0].x = 0;
  const restored = makePreset("caso1");
  assert.equal(restored.charges[0].q, 2);
  assert.equal(restored.points[0].x, -2);
});
