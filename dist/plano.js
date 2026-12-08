(function () {
  "use strict";

  const palette = {
    top: "#111d30",
    bottom: "#0a1220",
    axis: "#4b637d",
    ticks: "#8ea6be",
    minor: "#17283d",
    major: "#21334a",
    field: "#4fa3da",
    positive: "#54d8ff",
    negative: "#ff788e",
    neutral: "#afc2d6",
    individual: "#c6adff",
    net: "#ffcc7f",
    probe: "#d9ebff"
  };

  const typeface = 'ui-monospace, "SFMono-Regular", Consolas, monospace';
  const number = new Intl.NumberFormat("es-MX", {
    maximumFractionDigits: 4,
    useGrouping: false
  });
  const subscript = "₀₁₂₃₄₅₆₇₈₉";
  const restrict = (value, low, high) => Math.max(low, Math.min(high, value));

  function coordinate(value) {
    const absolute = Math.abs(value);
    if (absolute && (absolute < 0.0001 || absolute >= 10000)) {
      return value.toExponential(1).replace("e+", "e");
    }
    return number.format(value === 0 ? 0 : value);
  }

  function itemLabel(item, prefix) {
    if (item.label) return item.label;
    const index = String(item.id).match(/\d+$/);
    return index ? prefix + index[0].replace(/\d/g, digit => subscript[Number(digit)]) : String(item.id);
  }

  function tickStep(desired) {
    const order = 10 ** Math.floor(Math.log10(desired));
    const multiple = desired / order;
    const preferred = [1, 2, 2.5, 5, 10];
    return order * preferred.find(step => step >= multiple * 0.76);
  }

  function arrowhead(ctx, x, y, angle, size) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - size * Math.cos(angle - 0.5), y - size * Math.sin(angle - 0.5));
    ctx.lineTo(x - size * Math.cos(angle + 0.5), y - size * Math.sin(angle + 0.5));
    ctx.closePath();
    ctx.fill();
  }

  function arrow(ctx, startX, startY, endX, endY, size) {
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    arrowhead(ctx, endX, endY, Math.atan2(endY - startY, endX - startX), size);
  }

  function label(ctx, text, x, y, color, size = 11) {
    ctx.font = "600 " + size + "px " + typeface;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const width = ctx.measureText(text).width + 12;
    const height = size + 9;
    ctx.beginPath();
    ctx.roundRect(x - width / 2, y - height / 2, width, height, 5);
    ctx.fillStyle = "#0d1727";
    ctx.fill();
    ctx.strokeStyle = color + "38";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillText(text, x, y + 0.3);
  }

  class Plano {
    constructor(canvas, readState, callbacks = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.readState = readState;
      this.callbacks = callbacks;
      this.view = { x: 0, y: 0, zoom: 1 };
      this.width = 0;
      this.height = 0;
      this.pointer = null;
      this.frame = null;
      this.heatmap = document.createElement("canvas");
      this.heatmapContext = this.heatmap.getContext("2d");
      this.observer = new ResizeObserver(() => this.render());
      this.observer.observe(canvas);
      canvas.style.touchAction = "none";
      canvas.addEventListener("pointerdown", event => this.startPointer(event));
      canvas.addEventListener("pointermove", event => this.movePointer(event));
      canvas.addEventListener("pointerup", () => this.endPointer());
      canvas.addEventListener("lostpointercapture", () => this.endPointer());
      canvas.addEventListener("pointercancel", () => this.endPointer());
      canvas.addEventListener("keydown", event => this.keyDown(event));
      canvas.addEventListener("wheel", event => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        this.zoomBy(Math.exp(-event.deltaY * 0.0018), this.pointerPosition(event));
      }, { passive: false });
      this.render();
    }

    getZoom() {
      return Math.round(this.view.zoom * 100);
    }

    resetView() {
      this.view = { x: 0, y: 0, zoom: 1 };
      this.changedView();
    }

    fit() {
      const state = this.readState();
      const items = [...state.charges, ...state.probes];
      if (!items.length || !this.width) {
        this.resetView();
        return;
      }

      // Keep the origin in frame so that coordinates remain easy to interpret.
      const xs = [0, ...items.map(item => item.x)];
      const ys = state.dimension === 1 ? [0] : [0, ...items.map(item => item.y)];
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const preferredScale = this.homeScale();
      const xMargin = Math.min(64, this.width * 0.2);
      const yMargin = Math.min(62, this.height * 0.2);
      const extentX = Math.max(Math.abs(minX), Math.abs(maxX));
      const extentY = Math.max(Math.abs(minY), Math.abs(maxY));
      if (extentX * preferredScale < this.width / 2 - xMargin &&
          extentY * preferredScale < this.height / 2 - yMargin) {
        this.resetView();
        return;
      }

      const fitScale = Math.min(
        preferredScale,
        (this.width / 2 - xMargin) / Math.max(1e-6, maxX / 2 - minX / 2),
        (this.height / 2 - yMargin) / Math.max(1e-6, maxY / 2 - minY / 2)
      );
      this.view = {
        x: minX / 2 + maxX / 2,
        y: minY / 2 + maxY / 2,
        zoom: fitScale / preferredScale
      };
      this.changedView();
    }

    zoomBy(factor, origin) {
      const oldZoom = this.view.zoom;
      const nextZoom = restrict(oldZoom * factor, Math.min(0.12, oldZoom), 12);
      if (oldZoom === nextZoom) return;
      if (origin && this.width) {
        const before = this.toWorld(origin.x, origin.y);
        this.view.zoom = nextZoom;
        const after = this.toWorld(origin.x, origin.y);
        this.view.x += before.x - after.x;
        if (this.readState().dimension !== 1) this.view.y += before.y - after.y;
      } else {
        this.view.zoom = nextZoom;
      }
      this.changedView();
    }

    changedView() {
      this.callbacks.onViewChange?.(this.getZoom());
      this.render();
    }

    render() {
      if (this.frame !== null) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = null;
        this.draw();
      });
    }

    homeScale() {
      return Math.min(this.width / 10.2, this.height / 6.4);
    }

    scale() {
      return this.view.zoom * this.homeScale();
    }

    toScreen(x, y) {
      const scale = this.scale();
      return {
        x: this.width / 2 + (x - this.view.x) * scale,
        y: this.height / 2 - (y - this.view.y) * scale
      };
    }

    toWorld(x, y) {
      const scale = this.scale();
      return {
        x: this.view.x + (x - this.width / 2) / scale,
        y: this.view.y + (this.height / 2 - y) / scale
      };
    }

    pointerPosition(event) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: (event.clientX - rect.left) * this.width / rect.width,
        y: (event.clientY - rect.top) * this.height / rect.height
      };
    }

    hitTest(position, state) {
      let best = null;
      for (const [kind, items, radius] of [
        ["charge", state.charges, 25],
        ["probe", state.layers.probes === false ? [] : state.probes, 16]
      ]) {
        for (const item of items) {
          const point = this.toScreen(item.x, state.dimension === 1 ? 0 : item.y);
          const distance = Math.hypot(point.x - position.x, point.y - position.y);
          if (distance > radius || (best && best.distance <= distance)) continue;
          best = { kind, item, point, distance };
        }
      }
      return best;
    }

    startPointer(event) {
      if (event.button !== 0 || this.pointer || !this.width) return;
      const state = this.readState();
      const position = this.pointerPosition(event);
      if (state.placement) {
        const world = this.toWorld(position.x, position.y);
        this.callbacks.onPlace?.(this.roundPosition(world.x), state.dimension === 1 ? 0 : this.roundPosition(world.y));
        this.render();
        return;
      }

      const hit = this.hitTest(position, state);
      if (hit?.kind === "charge") this.callbacks.onSelectCharge?.(hit.item.id);
      if (hit?.kind === "probe") this.callbacks.onSelectProbe?.(hit.item.id);
      this.pointer = { id: event.pointerId, position, hit, x: this.view.x, y: this.view.y };
      this.canvas.setPointerCapture(event.pointerId);
      this.canvas.style.cursor = "grabbing";
    }

    roundPosition(value) {
      return Math.abs(value) < 1e13 ? Math.round(value * 100) / 100 : value;
    }

    movePointer(event) {
      if (!this.width) return;
      const state = this.readState();
      const position = this.pointerPosition(event);
      if (!this.pointer) {
        this.updateCursor(position, state);
        return;
      }
      if (this.pointer.id !== event.pointerId) return;

      const dx = position.x - this.pointer.position.x;
      const dy = position.y - this.pointer.position.y;
      if (!this.pointer.moved && Math.hypot(dx, dy) < 3) return;
      this.pointer.moved = true;
      const hit = this.pointer.hit;
      if (hit) {
        const world = this.toWorld(hit.point.x + dx, hit.point.y + dy);
        this.callbacks.onMove?.(hit.kind, hit.item.id, this.roundPosition(world.x),
          state.dimension === 1 ? 0 : this.roundPosition(world.y));
      } else {
        this.view.x = this.pointer.x - dx / this.scale();
        if (state.dimension === 2) this.view.y = this.pointer.y + dy / this.scale();
      }
      this.render();
    }

    endPointer() {
      if (!this.pointer) return;
      this.pointer = null;
      this.canvas.style.cursor = this.readState().placement ? "crosshair" : "grab";
    }

    updateCursor(position, state) {
      this.canvas.style.cursor = state.placement ? "crosshair" :
        (this.hitTest(position, state) ? "move" : "grab");
    }

    keyDown(event) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const pan = 38 / this.scale();
      const oneDimension = this.readState().dimension === 1;
      const commands = {
        "+": () => this.zoomBy(1.2),
        "=": () => this.zoomBy(1.2),
        "-": () => this.zoomBy(1 / 1.2),
        "0": () => this.resetView(),
        Home: () => this.fit(),
        ArrowLeft: () => { this.view.x -= pan; },
        ArrowRight: () => { this.view.x += pan; },
        ArrowUp: () => { if (!oneDimension) this.view.y += pan; },
        ArrowDown: () => { if (!oneDimension) this.view.y -= pan; }
      };
      if (Object.hasOwn(commands, event.key)) {
        event.preventDefault();
        commands[event.key]();
        this.render();
      }
    }

    draw() {
      const rect = this.canvas.getBoundingClientRect();
      this.width = Math.round(rect.width);
      this.height = Math.round(rect.height);
      if (!this.width || !this.height) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 3);
      const backingWidth = Math.round(this.width * ratio);
      const backingHeight = Math.round(this.height * ratio);
      if (this.canvas.width !== backingWidth || this.canvas.height !== backingHeight) {
        this.canvas.width = backingWidth;
        this.canvas.height = backingHeight;
      }

      const state = this.readState();
      const ctx = this.ctx;
      ctx.setTransform(backingWidth / this.width, 0, 0, backingHeight / this.height, 0, 0);
      if (state.dimension === 1) this.view.y = 0;
      if (!this.pointer) this.canvas.style.cursor = state.placement ? "crosshair" : "grab";

      const background = ctx.createLinearGradient(0, 0, this.width * 0.8, this.height);
      background.addColorStop(0, palette.top);
      background.addColorStop(1, palette.bottom);
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, this.width, this.height);

      const charges = state.dimension === 1 ? state.charges.map(charge => ({ ...charge, y: 0 })) : state.charges;
      const sources = charges.filter(charge => charge.q !== 0);
      const reference = sources.reduce((max, charge) => Math.max(max, Math.abs(charge.q)), 0) * Fisica.K;
      const sampleField = Fisica.makeFieldSampler(charges, state.dimension, "C");
      if (state.layers.intensity && reference) this.drawIntensity(sampleField, reference, state.dimension);
      this.drawGrid(state.dimension);
      if (reference) {
        if (state.dimension === 2) {
          if (state.layers.lines) this.drawFieldLines(sources, sampleField, reference);
          if (state.layers.vectors) this.drawFieldVectors(sampleField, reference);
        } else if (state.layers.lines || state.layers.vectors) {
          this.drawAxisField(sampleField, reference);
        }
      }

      const selected = charges.find(charge => charge.id === state.selectedChargeId);
      if (selected && state.layers.forces && state.forces?.ok) this.drawForces(selected, state.forces, charges);
      for (const probe of state.layers.probes === false ? [] : state.probes) {
        const active = probe.id === state.selectedProbeId;
        this.drawProbe(probe, active, state.dimension, active ? sampleField(probe.x, probe.y) : null, reference);
      }
      for (const charge of charges) this.drawCharge(charge, charge.id === state.selectedChargeId);
    }

    drawIntensity(sampleField, reference, dimension) {
      const pixelWidth = Math.ceil(this.width / 7);
      const pixelHeight = dimension === 1 ? 1 : Math.ceil(this.height / 7);
      const map = this.heatmap;
      if (map.width !== pixelWidth || map.height !== pixelHeight) {
        map.width = pixelWidth;
        map.height = pixelHeight;
      }
      const pixels = this.heatmapContext.createImageData(pixelWidth, pixelHeight);
      const stops = [
        [16, 56, 108, 24],
        [31, 109, 174, 110],
        [47, 175, 189, 174],
        [229, 158, 123, 209],
        [255, 227, 169, 228]
      ];
      const pixel = pixels.data;
      for (let row = 0; row < pixelHeight; row++) {
        for (let column = 0; column < pixelWidth; column++) {
          const position = this.toWorld(
            (column + 0.5) * this.width / pixelWidth,
            (row + 0.5) * this.height / pixelHeight
          );
          const field = sampleField(position.x, dimension === 1 ? 0 : position.y);
          let intensity = 1;
          if (field) intensity = restrict((Math.log10(field.magnitude / reference) + 3) / 4.5, 0, 1);
          const ramp = intensity * (stops.length - 1);
          const index = Math.min(stops.length - 2, Math.floor(ramp));
          const alpha = ramp - index;
          const offset = 4 * (row * pixelWidth + column);
          for (let channel = 0; channel < 4; channel++) {
            pixel[offset + channel] = stops[index][channel] * (1 - alpha) + stops[index + 1][channel] * alpha;
          }
        }
      }

      this.heatmapContext.putImageData(pixels, 0, 0);
      const top = dimension === 1 ? this.height / 2 - 27 : 0;
      const height = dimension === 1 ? 54 : this.height;
      this.ctx.drawImage(map, 0, top, this.width, height);
    }

    drawGrid(dimension) {
      const ctx = this.ctx;
      const start = this.toWorld(0, this.height);
      const end = this.toWorld(this.width, 0);
      const axis = this.toScreen(0, 0);
      const step = tickStep(54 / this.scale());
      if (!(step > 0) || !Number.isFinite(step)) return;
      const halfStep = step / 2;
      const axisX = restrict(axis.x, 25, this.width - 25);
      const axisY = restrict(axis.y, 18, this.height - 24);
      const tickX = Math.ceil(start.x / halfStep);
      const tickY = Math.ceil(start.y / halfStep);
      const lastX = Math.floor(end.x / halfStep);
      const lastY = Math.floor(end.y / halfStep);
      const horizontalTicks = [];
      const verticalTicks = [];

      ctx.lineWidth = 1;
      for (let parity = 0; parity <= 1; parity++) {
        ctx.strokeStyle = parity === 1 ? palette.minor : palette.major;
        ctx.beginPath();
        for (let i = 0; i < 200 && tickX + i <= lastX; i++) {
          const tick = tickX + i;
          if (Math.abs(tick % 2) !== parity || tick === 0) continue;
          const { x } = this.toScreen(tick * halfStep, 0);
          ctx.moveTo(Math.round(x) + 0.5, 0);
          ctx.lineTo(Math.round(x) + 0.5, this.height);
          if (parity === 0) horizontalTicks.push([x, tick * halfStep]);
        }
        for (let i = 0; i < 200 && tickY + i <= lastY; i++) {
          const tick = tickY + i;
          if (Math.abs(tick % 2) !== parity || tick === 0) continue;
          const { y } = this.toScreen(0, tick * halfStep);
          ctx.moveTo(0, Math.round(y) + 0.5);
          ctx.lineTo(this.width, Math.round(y) + 0.5);
          if (parity === 0 && dimension === 2) verticalTicks.push([y, tick * halfStep]);
        }
        ctx.stroke();
      }

      ctx.strokeStyle = palette.axis;
      ctx.fillStyle = palette.axis;
      const showX = axis.y >= 0 && axis.y < this.height;
      const showY = dimension === 2 && axis.x >= 0 && axis.x < this.width;
      if (showX) arrow(ctx, 0, axis.y, this.width - 6, axis.y, 6);
      if (showY) arrow(ctx, axis.x, this.height, axis.x, 6, 6);

      ctx.font = "10px " + typeface;
      ctx.fillStyle = palette.ticks;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (const [x, value] of horizontalTicks) {
        if (x < 20 || x > this.width - 20) continue;
        ctx.fillText(coordinate(value), x, axisY + 7);
      }
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (const [y, value] of verticalTicks) {
        if (y < 26 || y > this.height - 16) continue;
        ctx.fillText(coordinate(value), axisX - 8, y);
      }
      if (showX && axis.x > 13 && axis.x < this.width - 12) {
        ctx.fillText("0", axis.x - 8, axisY + 11);
      }

      if (this.width > 250) {
        label(ctx, "x (m)", this.width - 29, restrict(axis.y - 15, 13, this.height - 13), palette.ticks, 10);
        if (dimension === 2) label(ctx, "y (m)", restrict(axis.x - 28, 30, this.width - 30), 17, palette.ticks, 10);
      }
    }

    drawFieldLines(sources, sampleField, reference) {
      const ctx = this.ctx;
      const active = sources.map(charge => ({
        charge,
        ...this.toScreen(charge.x, charge.y)
      }));
      const positive = active.filter(source => source.charge.q > 0);
      const negative = active.filter(source => source.charge.q < 0);
      const pairs = new Set();
      const max = reference / Fisica.K;
      const density = Math.max(0.36, Math.min(1, 3.5 / active.length));
      const signGroups = [[positive, 1], [negative, -1]];
      const centeredDipole = positive.length === 1 && negative.length === 1 &&
        Math.abs(positive[0].charge.q) === Math.abs(negative[0].charge.q) &&
        this.nearScreen(positive[0], 16);
      let visiblePaths = 0;
      ctx.lineWidth = 1.15;
      ctx.lineJoin = "round";
      for (const [group, direction] of signGroups) {
        for (const source of group) {
          if (centeredDipole && direction === -1) continue;
          const count = Math.max(3, Math.round(17 * density * Math.sqrt(Math.abs(source.charge.q) / max)));
          for (let line = 0; line < count; line++) {
            const angle = (line + 0.5) / count * Math.PI * 2;
            const x = source.x + 15 * Math.cos(angle);
            const y = source.y + 15 * Math.sin(angle);
            const trace = this.traceField(sampleField, active, x, y, direction, reference);
            if (trace.points.length < 5) continue;
            if (trace.destination) {
              const pair = [source.charge.id, trace.destination.charge.id].sort().join(" ");
              if (direction < 0 && pairs.has(pair)) continue;
              pairs.add(pair);
            }
            this.strokeTrace(trace.points, direction);
            visiblePaths++;
          }
        }
      }
      if (!visiblePaths) this.drawBoundaryFieldLines(sampleField, active, reference);
    }

    drawBoundaryFieldLines(sampleField, active, reference) {
      // Tras desplazar el plano pueden quedar todas las fuentes fuera de la vista.
      // Si ocurre, integra las líneas que cruzan hacia dentro desde el borde.
      const spacing = 77;
      const seeds = [];
      for (let x = spacing / 2; x < this.width; x += spacing) {
        seeds.push({ x, y: 1, inwardX: 0, inwardY: 1 });
        seeds.push({ x, y: this.height - 1, inwardX: 0, inwardY: -1 });
      }
      for (let y = spacing / 2; y < this.height; y += spacing) {
        seeds.push({ x: 1, y, inwardX: 1, inwardY: 0 });
        seeds.push({ x: this.width - 1, y, inwardX: -1, inwardY: 0 });
      }
      for (const seed of seeds) {
        const world = this.toWorld(seed.x, seed.y);
        const field = sampleField(world.x, world.y);
        if (!field || field.x * seed.inwardX - field.y * seed.inwardY <= 0.15 * field.magnitude) continue;
        const trace = this.traceField(sampleField, active, seed.x, seed.y, 1, reference);
        if (trace.points.length >= 10) this.strokeTrace(trace.points, 1);
      }
    }

    traceField(sampleField, active, x, y, direction, reference) {
      const stride = 3.6;
      const points = [[x, y]];
      const margin = 20;
      let destination = null;
      const screenVector = (screenX, screenY) => {
        const world = this.toWorld(screenX, screenY);
        const field = sampleField(world.x, world.y);
        if (!field || field.magnitude <= reference * 1e-9) return null;
        const factor = direction / field.magnitude;
        return { x: field.x * factor, y: -field.y * factor };
      };
      for (let step = 0; step < 420; step++) {
        const near = active.find(charge =>
          Math.abs(x - charge.x) < 12 && Math.abs(y - charge.y) < 12 &&
          Math.hypot(x - charge.x, y - charge.y) < 12
        );
        if (near) {
          destination = near;
          break;
        }
        if (x < -margin || x > this.width + margin || y < -margin || y > this.height + margin) break;

        // Midpoint integration of the normalized field gives direction without a speed bias.
        const vector = screenVector(x, y);
        if (!vector) break;
        const midpoint = screenVector(x + vector.x * stride / 2, y + vector.y * stride / 2);
        if (!midpoint) break;
        x += midpoint.x * stride;
        y += midpoint.y * stride;
        const prior = points[points.length - 4];
        if (prior && Math.hypot(x - prior[0], y - prior[1]) < stride) break;
        points.push([x, y]);
      }
      return { points, destination };
    }

    strokeTrace(points, direction) {
      const ctx = this.ctx;
      ctx.strokeStyle = palette.field + "a8";
      ctx.beginPath();
      points.forEach(([x, y], index) => {
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      ctx.fillStyle = "#6bb7e9ba";
      const first = points.length > 35 ? 23 : Math.round(points.length / 2);
      for (let i = Math.max(3, first); i < points.length - 3; i += 43) {
        const point = points[i];
        const previous = points[i - 2 * direction];
        if (!previous) continue;
        arrowhead(ctx, point[0], point[1], Math.atan2(point[1] - previous[1], point[0] - previous[0]), 5.5);
      }
    }

    drawFieldVectors(sampleField, reference) {
      const spacing = this.width < 460 ? 35 : 42;
      for (let y = spacing / 2; y < this.height - 12; y += spacing) {
        for (let x = spacing / 2; x < this.width - 12; x += spacing) {
          const point = this.toWorld(x, y);
          this.drawSampleArrow(x, y, sampleField(point.x, point.y), reference);
        }
      }
    }

    drawAxisField(sampleField, reference) {
      const ctx = this.ctx;
      const y = this.height / 2 - Math.min(74, this.height * 0.18);
      for (let x = 29; x < this.width - 15; x += 41) {
        const position = this.toWorld(x, y);
        this.drawSampleArrow(x, y, sampleField(position.x, 0), reference);
      }
      label(ctx, "Campo en el eje x", Math.min(this.width / 2, 94), y - 23, palette.field, 10);
    }

    drawSampleArrow(x, y, field, reference) {
      if (!field || field.magnitude <= reference * 1e-8) return;
      const ctx = this.ctx;
      const strength = restrict((Math.log10(field.magnitude / reference) + 3) / 4, 0, 1);
      const halfLength = 4 + strength * 11;
      const dx = halfLength * field.x / field.magnitude;
      const dy = -halfLength * field.y / field.magnitude;
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#69c6f5";
      ctx.fillStyle = "#69c6f5";
      ctx.globalAlpha = 0.43 + strength * 0.48;
      arrow(ctx, x - dx, y - dy, x + dx, y + dy, 4.5);
      ctx.globalAlpha = 1;
    }

    drawForces(charge, forces, charges) {
      const max = Math.max(forces.net.magnitude, ...forces.components.map(vector => vector.magnitude));
      if (!(max > 0)) return;
      const point = this.toScreen(charge.x, charge.y);
      if (!this.nearScreen(point, 120)) return;
      const labels = new Map(charges.map(item => [item.id, itemLabel(item, "q")]));
      const length = restrict(this.width * 0.16, 58, 110);
      const distributions = [
        ...forces.components.map(vector => ({ vector, text: "F" + (labels.get(vector.id) || "").slice(1), net: false })),
        { vector: forces.net, text: "F neta", net: true }
      ];
      for (const { vector, text, net } of distributions) {
        if (!vector.magnitude) continue;
        const dx = vector.x / vector.magnitude;
        const dy = -vector.y / vector.magnitude;
        const bias = net ? 9 : -9;
        const startX = point.x - bias * dy;
        const startY = point.y + bias * dx;
        const magnitude = 27 + (length - 27) * Math.sqrt(vector.magnitude / max);
        const endX = startX + dx * magnitude;
        const endY = startY + dy * magnitude;
        const color = net ? palette.net : palette.individual;
        const ctx = this.ctx;
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = net ? 2.6 : 1.8;
        arrow(ctx, startX, startY, endX, endY, net ? 10 : 8);
        if (net || forces.components.length <= 4) {
          const textX = endX + dx * (net ? 25 : 13);
          const textY = endY + dy * 12 + (net ? 7 : -7);
          label(ctx, text, textX, textY, color, net ? 11 : 10);
        }
      }
    }

    drawProbe(probe, active, dimension, field, reference) {
      const point = this.toScreen(probe.x, dimension === 1 ? 0 : probe.y);
      if (!this.nearScreen(point, 50)) return;
      const ctx = this.ctx;
      if (active && field && reference) {
        const magnitude = field.magnitude;
        if (magnitude > reference * 1e-8) {
          const length = 23 + 25 * restrict((Math.log10(magnitude / reference) + 3) / 4, 0, 1);
          ctx.strokeStyle = "#a7ddfd";
          ctx.fillStyle = "#a7ddfd";
          ctx.lineWidth = 1.7;
          arrow(ctx, point.x, point.y, point.x + field.x / magnitude * length,
            point.y - field.y / magnitude * length, 6);
        }
      }

      const color = active ? "#f1f7ff" : palette.probe;
      ctx.beginPath();
      ctx.arc(point.x, point.y, active ? 9.5 : 7.5, 0, Math.PI * 2);
      ctx.fillStyle = "#101f33";
      ctx.fill();
      ctx.strokeStyle = active ? "#d9eefff0" : "#cbe6ffa6";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(point.x, point.y - 3);
      ctx.lineTo(point.x + 3, point.y);
      ctx.lineTo(point.x, point.y + 3);
      ctx.lineTo(point.x - 3, point.y);
      ctx.closePath();
      ctx.fill();

      const name = itemLabel(probe, "P");
      const location = dimension === 1 ? coordinate(probe.x) : coordinate(probe.x) + ", " + coordinate(probe.y);
      const caption = active ? name + " (" + location + ")" : name;
      const placeBelow = point.y <= 35;
      label(ctx, caption, point.x, point.y + (placeBelow ? 21 : -19), color, 10);
    }

    drawCharge(charge, active) {
      const ctx = this.ctx;
      const point = this.toScreen(charge.x, charge.y);
      if (!this.nearScreen(point, 50)) return;
      const x = point.x;
      const y = point.y;
      const positive = charge.q > 0;
      const negative = charge.q < 0;
      const color = positive ? palette.positive : negative ? palette.negative : palette.neutral;
      const inner = positive ? "#14394c" : negative ? "#482338" : "#2a3448";
      const luminous = ctx.createRadialGradient(x, y, 10, x, y, active ? 39 : 34);
      luminous.addColorStop(0, color + (active ? "6b" : "51"));
      luminous.addColorStop(1, color + "00");
      ctx.fillStyle = luminous;
      ctx.fillRect(x - 40, y - 40, 80, 80);

      if (active) {
        ctx.beginPath();
        ctx.arc(x, y, 22, 0, Math.PI * 2);
        ctx.strokeStyle = color + "89";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(x, y, 15.5, 0, Math.PI * 2);
      ctx.fillStyle = inner;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.beginPath();
      ctx.lineWidth = 1.8;
      ctx.lineCap = "round";
      if (positive || negative) {
        ctx.moveTo(x - 4.5, y);
        ctx.lineTo(x + 4.5, y);
        if (positive) {
          ctx.moveTo(x, y - 4.5);
          ctx.lineTo(x, y + 4.5);
        }
      } else {
        ctx.arc(x, y, 3, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.lineCap = "butt";

      label(ctx, itemLabel(charge, "q"), x, y + (y > this.height - 42 ? -31 : 32), color);
    }

    nearScreen(point, margin) {
      return point.x >= -margin && point.x <= this.width + margin &&
        point.y >= -margin && point.y <= this.height + margin;
    }
  }

  window.Plano = Plano;
}());
