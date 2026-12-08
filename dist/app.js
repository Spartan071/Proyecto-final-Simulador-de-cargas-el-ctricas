(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const buttons = (selector) => [...document.querySelectorAll(selector)];
  const icons = {
    brand: '<circle cx="12" cy="12" r="2"/><path d="M5 7a9 9 0 0 1 13-2m1 3a9 9 0 0 1-1 10M6 19a9 9 0 0 1-2-9"/><path d="M17 5h2v-2M19 16v3h-3M8 19H5v2"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-2.9 2.25-2.9 4m0 3h.01"/>',
    reset: '<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>',
    dipole: '<circle cx="7" cy="12" r="5"/><circle cx="17" cy="12" r="5"/><path d="M5 12h4m-2-2v4m8-2h4"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    trash: '<path d="M4 7h16m-14 0 1 13h10l1-13M9 7V4h6v3m-5 3v7m4-7v7"/>',
    grid: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 12h16M12 4v16"/>',
    fit: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/><rect x="9" y="9" width="6" height="6" rx="1"/>',
    wave: '<path d="M2 14c3 0 3-6 6-6s3 8 6 8 3-6 8-6"/>',
    vector: '<path d="M3 8h6m6 0h6m-3-3 3 3-3 3M3 16h6m6 0h6m-15-3 3 3-3 3"/>',
    intensity: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 12h.01"/>',
    force: '<path d="M4 17 19 6m-7 0h7v7M4 17h7"/>',
    probe: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
    drag: '<path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3"/>',
    chart: '<path d="M4 4v16h16M8 15v-3m4 3V8m4 7v-5m4 5V5"/>',
    download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
  };
  for (const element of buttons("[data-icon]")) {
    const shape = icons[element.dataset.icon];
    element.setAttribute("aria-hidden", "true");
    element.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" focusable="false">${shape}</svg>`;
  }

  const decimal = new Intl.NumberFormat("es-MX", { maximumSignificantDigits: 6, useGrouping: false });
  const angle = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2, useGrouping: false });
  const superscripts = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
  const initialLayers = () => ({ lines: true, vectors: false, intensity: false, forces: true, probes: true });
  let state = Fisica.makePreset("dipolo");
  let presetKey = "dipolo";
  let layers = initialLayers();
  let tab = "forces";
  let pointId = state.points[0].id;
  let placing = false;
  let chargeSequence = state.charges.length;
  let pointSequence = state.points.length;
  let force;
  let measurements;
  let toastTimeout;

  function format(value) {
    if (!Number.isFinite(value)) return "—";
    if ((Math.abs(value) >= 1e6 || (value !== 0 && Math.abs(value) < 1e-4))) {
      const [base, exponent] = value.toExponential(4).split("e");
      const exponentText = [...String(Number(exponent))].map((character) => superscripts[character]).join("");
      return `${decimal.format(Number(base))} × 10${exponentText}`.replace("-", "−");
    }
    return decimal.format(value === 0 ? 0 : value).replace("-", "−");
  }

  function label(id) {
    return id.replace(/[0-9]/g, (digit) => "₀₁₂₃₄₅₆₇₈₉"[digit]).replace(/^p/, "P");
  }

  function coordinates(item) {
    return state.mode === 1 ? `x = ${format(item.x)} m` : `(${format(item.x)}, ${format(item.y)}) m`;
  }

  function direction(result) {
    if (!result.magnitude) return "Vector nulo";
    if (state.mode === 1) return result.sense === "+x" ? "+x · derecha" : "−x · izquierda";
    return `${angle.format(result.angle)}° desde +x`;
  }

  function getCharge() {
    return state.charges.find(({ id }) => id === state.selectedId);
  }

  function getPoint() {
    return state.points.find(({ id }) => id === pointId);
  }

  function setError(id, message = "") {
    const element = $(id);
    element.textContent = message;
    element.hidden = !message;
  }

  function notify(message) {
    clearTimeout(toastTimeout);
    $("toast").textContent = message;
    $("toast").hidden = false;
    toastTimeout = setTimeout(() => { $("toast").hidden = true; }, 2800);
  }

  function readPlotState() {
    const factor = Fisica.UNITS[state.unit].factor;
    return {
      dimension: state.mode,
      charges: state.charges.map((charge) => ({ ...charge, q: charge.q * factor, label: label(charge.id) })),
      probes: layers.probes ? state.points.map((point) => ({ ...point, label: label(point.id) })) : [],
      selectedChargeId: state.selectedId,
      selectedProbeId: tab === "field" ? pointId : null,
      layers: { ...layers, lines: state.mode === 2 && layers.lines },
      forces: force,
      placement: placing,
    };
  }

  const plot = new Plano($("plot"), readPlotState, {
    onSelectCharge: (id) => { selectCharge(id); },
    onSelectProbe: (id) => { selectPoint(id); setTab("field"); },
    onMove: moveItem,
    onPlace: placePoint,
    onViewChange: (percent) => { $("zoom-label").value = `${percent}%`; },
  });

  function recalculate() {
    force = Fisica.forceOn(state.charges, state.selectedId, state.mode, state.unit);
    measurements = new Map(state.points.map((point) => [point.id, Fisica.fieldAt(state.charges, point, state.mode, state.unit)]));
  }

  function renderChargeList() {
    $("charge-count").textContent = state.charges.length;
    const unit = Fisica.UNITS[state.unit].label;
    $("charge-list").innerHTML = state.charges.map((charge) => {
      const sign = charge.q > 0 ? "positive" : charge.q < 0 ? "negative" : "neutral";
      const icon = { positive: "+", negative: "−", neutral: "0" }[sign];
      const value = `${charge.q > 0 ? "+" : ""}${format(charge.q)} ${unit}`;
      return `<button type="button" class="charge-item" data-charge-id="${charge.id}" aria-pressed="${charge.id === state.selectedId}"><span class="selected-indicator" aria-hidden="true"></span><span class="charge-sign ${sign}" aria-hidden="true">${icon}</span><span class="charge-text"><span class="charge-name">${label(charge.id)}</span><span class="charge-pos">${coordinates(charge)}</span></span><span class="charge-value ${sign}">${value}</span></button>`;
    }).join("");
  }

  function renderEditors() {
    const charge = getCharge();
    $("edit-title").textContent = `Editar ${label(charge.id)}`;
    $("charge-q").value = charge.q;
    $("charge-x").value = charge.x;
    $("charge-y").value = charge.y;
    $("edit-unit").textContent = Fisica.UNITS[state.unit].label;
    $("remove-charge").disabled = state.charges.length === 1;
    $("charge-y-wrap").hidden = state.mode === 1;
    renderPointEditor();
  }

  function renderPointEditor() {
    const point = getPoint();
    $("point-title").textContent = `Editar ${label(point.id)}`;
    $("point-x").value = point.x;
    $("point-y").value = point.y;
    $("point-y-wrap").hidden = state.mode === 1;
    $("remove-point").disabled = state.points.length <= 3;
  }

  function renderForce() {
    if (!force.ok) {
      $("force-result").innerHTML = '<p class="error"></p>';
      $("force-result").firstElementChild.textContent = force.error;
      return;
    }
    const { net, components } = force;
    const forceComponent = (name, value) => `<div><dt>${name}</dt><dd>${format(value)} N</dd></div>`;
    $("force-result").innerHTML = `
      <div class="result-hero">
        <div class="result-eyebrow"><span>Fuerza neta</span><b>sobre ${label(state.selectedId)}</b></div>
        <div class="magnitude" id="net-magnitude">${format(net.magnitude)} <span class="metric-unit">N</span></div>
        <dl class="metric-components">${forceComponent("Fₓ", net.x)}${state.mode === 2 ? forceComponent("Fᵧ", net.y) : ""}</dl>
        <p class="direction">${state.mode === 1 ? "Sentido" : "Dirección"} <strong>${direction(net)}</strong></p>
      </div>
      <div class="contrib-heading"><h3>Fuerzas individuales</h3><span>${components.length} ${components.length === 1 ? "aporte" : "aportes"}</span></div>
      ${components.length ? components.map((item) => `
        <div class="contrib-card">
          <div class="contrib-top"><span class="contrib-name"><i class="contrib-swatch"></i>${label(item.id)} → ${label(state.selectedId)}</span><span class="contrib-type">${item.type}</span></div>
          <div class="contrib-data"><span>r <b>${format(item.distance)} m</b></span><span>|F| <b>${format(item.magnitude)} N</b></span></div>
          <div class="contrib-data"><span>Fₓ <b>${format(item.x)} N</b></span>${state.mode === 2 ? `<span>Fᵧ <b>${format(item.y)} N</b></span>` : `<span><b>${direction(item)}</b></span>`}</div>
        </div>`).join("") : '<p class="placeholder">Añade otra carga para ver su contribución.</p>'}
      <p class="formula-help">La fuerza neta es la suma vectorial de los aportes sobre ${label(state.selectedId)}.</p>`;
  }

  function renderField() {
    $("field-results").innerHTML = state.points.map((point) => {
      const field = measurements.get(point.id);
      const values = field.ok
        ? `<span class="point-values"><span>|E| <b>${format(field.magnitude)} N/C</b></span><span>V <b>${format(field.potential)} V</b></span></span>
           <span class="point-values"><span>Eₓ <b>${format(field.x)}</b></span>${state.mode === 2 ? `<span>Eᵧ <b>${format(field.y)}</b></span>` : ""}<span>N/C</span><span>· ${direction(field)}</span></span>`
        : `<span class="field-error">${field.error}</span>`;
      return `<button type="button" class="point-card" data-point-id="${point.id}" aria-pressed="${point.id === pointId}"><span class="point-top"><span class="point-name">${label(point.id)}</span><span class="point-pos">${coordinates(point)}</span></span>${values}</button>`;
    }).join("");
  }

  function renderControls() {
    document.body.dataset.mode = state.mode;
    $("charge-unit").value = state.unit;
    for (const button of buttons("button[data-mode]")) button.setAttribute("aria-pressed", Number(button.dataset.mode) === state.mode);
    for (const button of buttons("[data-preset]")) button.setAttribute("aria-pressed", button.dataset.preset === presetKey);
    for (const button of buttons("[data-layer]")) {
      const layer = button.dataset.layer;
      const isLine = layer === "lines" && state.mode === 1;
      button.disabled = isLine;
      button.setAttribute("aria-pressed", !isLine && layers[layer]);
      button.title = isLine ? "Las líneas de campo se dibujan en 2D" : "";
    }
    $("heat-legend").hidden = !layers.intensity;
    $("plot-message").hidden = !placing;
    $("plot").style.cursor = placing ? "crosshair" : "grab";
  }

  function render() {
    recalculate();
    renderControls();
    renderChargeList();
    renderEditors();
    renderForce();
    renderField();
    plot.render();
  }

  function selectCharge(id) {
    if (id === state.selectedId) return;
    state.selectedId = id;
    setError("charge-error");
    render();
  }

  function selectPoint(id) {
    if (id === pointId) return;
    pointId = id;
    placing = false;
    setError("point-error");
    renderControls();
    renderField();
    renderPointEditor();
    plot.render();
  }

  function setTab(target, focus = false) {
    tab = target;
    if (tab === "forces") placing = false;
    for (const key of ["forces", "field"]) {
      const active = key === tab;
      $(`${key}-tab`).setAttribute("aria-selected", active);
      $(`${key}-tab`).tabIndex = active ? 0 : -1;
      $(`${key}-pane`).hidden = !active;
    }
    if (focus) $(`${tab}-tab`).focus();
    $("results-heading").closest(".panel").querySelector(".results-content").scrollTop = 0;
    renderControls();
    plot.render();
  }

  function loadPreset(key) {
    state = Fisica.makePreset(key);
    presetKey = key;
    layers = initialLayers();
    if (key === "caso1" || key === "caso3") layers.vectors = true;
    if (key === "caso3") layers.forces = false;
    pointId = state.points[0].id;
    chargeSequence = state.charges.length;
    pointSequence = state.points.length;
    placing = false;
    setError("charge-error");
    setError("point-error");
    render();
    setTab(key === "caso3" ? "field" : "forces");
    plot.resetView();
    $("charge-list").closest(".panel-scroll").scrollTop = 0;
  }

  function changeMode(mode) {
    if (mode === state.mode) return;
    const charges = state.charges.map((charge) => ({ ...charge, y: mode === 1 ? 0 : charge.y }));
    const error = Fisica.validateSystem(charges, mode, state.unit);
    if (error) {
      notify("Hay cargas con la misma posición en x. Sepáralas antes de cambiar a 1D.");
      return;
    }
    state.charges = charges;
    state.points = state.points.map((point) => ({ ...point, y: mode === 1 ? 0 : point.y }));
    state.mode = mode;
    presetKey = null;
    if (mode === 1) layers.vectors = true;
    placing = false;
    setError("charge-error");
    setError("point-error");
    render();
    plot.resetView();
  }

  function findFreePosition(items) {
    const taken = (x, y) => items.some((item) => item.x === x && item.y === y);
    if (state.mode === 1) {
      for (let n = 0; n <= items.length; n++) {
        const x = n === 0 ? 0 : Math.ceil(n / 2) * (n % 2 === 0 ? -1 : 1);
        if (!taken(x, 0)) return { x, y: 0 };
      }
    }
    for (let i = 0; i <= items.length; i++) {
      const x = i % 5 - 2;
      const y = Math.floor(i / 5) - 2;
      if (!taken(x, y)) return { x, y };
    }
  }

  function updateCharge(id, next) {
    const charges = state.charges.map((charge) => charge.id === id ? { ...charge, ...next } : charge);
    const error = Fisica.validateSystem(charges, state.mode, state.unit);
    if (error) return error;
    state.charges = charges;
    presetKey = null;
    setError("charge-error");
    render();
    return null;
  }

  function updatePoint(id, x, y) {
    const next = state.points.map((point) => point.id === id ? { ...point, x, y } : point);
    const result = Fisica.fieldAt(state.charges, { x, y }, state.mode, state.unit);
    if (!result.ok) return result.error;
    state.points = next;
    presetKey = null;
    setError("point-error");
    render();
    return null;
  }

  function placePoint(x, y) {
    const problem = updatePoint(pointId, x, y);
    if (problem) {
      setError("point-error", problem);
      notify(problem);
      return;
    }
    placing = false;
    renderControls();
    plot.render();
  }

  function moveItem(kind, id, x, y) {
    const item = (kind === "charge" ? state.charges : state.points).find((entry) => id === entry.id);
    if (item.x === x && item.y === y) return;
    if (kind === "charge") {
      const error = updateCharge(id, { x, y });
      if (error) setError("charge-error", error);
    } else {
      const error = updatePoint(id, x, y);
      if (error) setError("point-error", error);
    }
  }

  function exportCsv() {
    const columns = ["tipo", "dimensión", "id", "sobre", "q_C", "x_m", "y_m", "distancia_m", "componente_x", "componente_y", "magnitud", "unidad_vector", "ángulo_grados", "sentido", "interacción", "potencial_V", "estado"];
    const rows = state.charges.map((charge) => ({
      tipo: "carga", id: charge.id, q_C: charge.q * Fisica.UNITS[state.unit].factor, x_m: charge.x, y_m: charge.y,
    }));
    const vectorRow = (result, units) => ({
      componente_x: result.x, componente_y: state.mode === 2 ? result.y : "", magnitud: result.magnitude,
      unidad_vector: units, ángulo_grados: result.angle, sentido: result.sense,
    });
    if (force.ok) {
      rows.push(...force.components.map((entry) => ({
        tipo: "fuerza_individual", id: entry.id, sobre: state.selectedId, distancia_m: entry.distance,
        interacción: entry.type, ...vectorRow(entry, "N"),
      })));
      rows.push({ tipo: "fuerza_neta", sobre: state.selectedId, ...vectorRow(force.net, "N") });
    } else {
      rows.push({ tipo: "fuerza_neta", sobre: state.selectedId, estado: force.error });
    }
    for (const point of state.points) {
      const field = measurements.get(point.id);
      rows.push({
        tipo: "campo", id: point.id, x_m: point.x, y_m: point.y,
        ...(field.ok ? { ...vectorRow(field, "N/C"), potencial_V: field.potential } : { estado: field.error }),
      });
    }
    const escapeCell = (value) => {
      const cell = String(value ?? "");
      return /[",\r\n]/.test(cell) ? '"' + cell.replaceAll('"', '""') + '"' : cell;
    };
    const csv = [columns.join(","), ...rows.map((row) => (
      columns.map((key) => escapeCell(key === "dimensión" ? `${state.mode}D` : row[key])).join(",")
    ))].join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv, "\r\n"], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `campo-lab-${presetKey ?? "experimento"}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify("Se descargaron las entradas y los resultados del sistema.");
  }

  for (const button of buttons("button[data-mode]")) button.onclick = () => changeMode(Number(button.dataset.mode));
  for (const button of buttons("[data-preset]")) button.onclick = () => loadPreset(button.dataset.preset);
  for (const button of buttons("[data-layer]")) button.onclick = () => {
    const layer = button.dataset.layer;
    layers[layer] = !layers[layer];
    renderControls();
    plot.render();
  };
  $("reset").onclick = () => loadPreset("dipolo");
  $("open-guide").onclick = () => $("guide").showModal();
  $("zoom-out").onclick = () => plot.zoomBy(1 / 1.25);
  $("zoom-in").onclick = () => plot.zoomBy(1.25);
  $("fit").onclick = () => plot.fit();
  $("charge-unit").onchange = (event) => {
    const unit = event.target.value;
    const ratio = Fisica.UNITS[state.unit].factor / Fisica.UNITS[unit].factor;
    const charges = state.charges.map((charge) => ({ ...charge, q: Number((charge.q * ratio).toPrecision(15)) }));
    const error = Fisica.validateSystem(charges, state.mode, unit);
    if (error || charges.some((charge, index) => charge.q === 0 && state.charges[index].q !== 0)) {
      $("charge-unit").value = state.unit;
      setError("charge-error", error ?? "La conversión excede el rango numérico.");
      return;
    }
    state.unit = unit;
    state.charges = charges;
    setError("charge-error");
    render();
  };
  $("charge-list").onclick = (event) => {
    const selected = event.target.closest("[data-charge-id]");
    if (!selected) return;
    const { chargeId } = selected.dataset;
    selectCharge(chargeId);
    document.querySelector(`[data-charge-id="${chargeId}"]`).focus({ preventScroll: true });
  };
  $("charge-editor").onsubmit = (event) => {
    event.preventDefault();
    const q = Fisica.parseNumber($("charge-q").value);
    const x = Fisica.parseNumber($("charge-x").value);
    const y = state.mode === 1 ? 0 : Fisica.parseNumber($("charge-y").value);
    const error = updateCharge(state.selectedId, { q, x, y });
    if (error) setError("charge-error", error);
  };
  $("add-charge").onclick = () => {
    const id = `q${++chargeSequence}`;
    const q = 1e-6 / Fisica.UNITS[state.unit].factor;
    const position = findFreePosition([...state.charges, ...state.points]);
    state.charges.push({ id, q, ...position });
    state.selectedId = id;
    presetKey = null;
    setError("charge-error");
    render();
    $("charge-q").focus();
    $("charge-q").select();
    plot.fit();
  };
  $("remove-charge").onclick = () => {
    if (state.charges.length <= 1) return;
    const index = state.charges.indexOf(getCharge());
    state.charges.splice(index, 1);
    state.selectedId = state.charges[Math.min(index, state.charges.length - 1)].id;
    presetKey = null;
    setError("charge-error");
    render();
  };
  $("forces-tab").onclick = () => setTab("forces");
  $("field-tab").onclick = () => setTab("field");
  $("forces-tab").parentElement.onkeydown = (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? "forces" : event.key === "End" ? "field" : tab === "forces" ? "field" : "forces";
    setTab(next, true);
  };
  $("field-results").onclick = (event) => {
    const selected = event.target.closest("[data-point-id]");
    if (!selected) return;
    selectPoint(selected.dataset.pointId);
    document.querySelector(`[data-point-id="${selected.dataset.pointId}"]`).focus({ preventScroll: true });
  };
  $("point-editor").onsubmit = (event) => {
    event.preventDefault();
    const x = Fisica.parseNumber($("point-x").value);
    const y = state.mode === 1 ? 0 : Fisica.parseNumber($("point-y").value);
    const error = updatePoint(pointId, x, y);
    if (error) setError("point-error", error);
  };
  $("add-point").onclick = () => {
    const id = `p${++pointSequence}`;
    const position = findFreePosition([...state.charges, ...state.points]);
    state.points.push({ id, ...position });
    pointId = id;
    layers.probes = true;
    presetKey = null;
    setError("point-error");
    render();
    $("point-x").focus();
    $("point-x").select();
    plot.fit();
  };
  $("remove-point").onclick = () => {
    if (state.points.length <= 3) return;
    const index = state.points.indexOf(getPoint());
    state.points.splice(index, 1);
    pointId = state.points[Math.min(index, state.points.length - 1)].id;
    presetKey = null;
    setError("point-error");
    render();
  };
  $("place-point").onclick = () => {
    placing = !placing;
    if (placing) layers.probes = true;
    renderControls();
    plot.render();
  };
  $("cancel-placement").onclick = () => {
    placing = false;
    renderControls();
    $("place-point").focus();
  };
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !placing) return;
    $("cancel-placement").click();
  });
  $("export").onclick = exportCsv;
  $("plot").tabIndex = 0;
  render();
})();
