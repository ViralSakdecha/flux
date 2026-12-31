// Web Mercator in normalized world units. Keep nearby points together at ±180°.
function mercator([lon, lat], origin) {
  const x = (lon + 180) / 360;
  const phi =
    (Math.max(-85.05112878, Math.min(85.05112878, lat)) * Math.PI) / 180;
  return [
    x + Math.round(origin - x),
    (1 - Math.asinh(Math.tan(phi)) / Math.PI) / 2,
  ];
}

function streetView(host, initial, onSelect) {
  const origin = (initial[0].points[0][0] + 180) / 360;
  let items = initial,
    preview = null,
    selected = null,
    center = [0, 0],
    zoom = 1;
  host.innerHTML = `<div class="viewport" tabindex="0" role="region" aria-label="Street map. Use arrow keys to pan and plus or minus to zoom.">
  <div class="world"><div class="tiles"></div><svg class="overlay"></svg></div></div>
  <div class="map-buttons"><button aria-label="Zoom in">+</button><button aria-label="Zoom out">−</button><button>Fit</button></div>
  <a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>
  <span class="tile-error" hidden>Street tiles unavailable. The road overlay is still visible.</span>`;
  const viewport = host.querySelector(".viewport"),
    world = host.querySelector(".world"),
    tiles = host.querySelector(".tiles"),
    overlay = host.querySelector(".overlay"),
    warning = host.querySelector(".tile-error");
  const buttons = host.querySelectorAll("button");
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  const state = new Map();
  function shape(x) {
    return x.points.map((p) => mercator(p, origin));
  }
  function fit() {
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const item of items)
      for (const [x, y] of shape(item)) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    center = [(x0 + x1) / 2, (y0 + y1) / 2];
    zoom = clamp(
      Math.floor(
        Math.log2(
          Math.min(
            (viewport.clientWidth - 50) / (x1 - x0),
            (viewport.clientHeight - 70) / (y1 - y0),
          ) / 256,
        ),
      ),
      1,
      19,
    );
  }
  function showError() {
    warning.hidden = ![...state.values()].some((tile) => tile.dataset.failed);
  }
  function paint() {
    const w = viewport.clientWidth,
      h = viewport.clientHeight,
      N = 2 ** zoom,
      size = 256 * N;
    center[1] = clamp(center[1], 0, 1);
    const left = Math.round(center[0] * size - w / 2),
      top = Math.round(center[1] * size - h / 2);
    const required = new Set();
    for (let x = Math.floor(left / 256); x < Math.ceil((left + w) / 256); x++)
      for (
        let y = Math.max(0, Math.floor(top / 256));
        y < Math.min(N, Math.ceil((top + h) / 256));
        y++
      ) {
        const k = zoom + "/" + x + "/" + y;
        required.add(k);
        let img = state.get(k);
        if (!img) {
          img = new Image(256, 256);
          img.alt = "";
          img.onerror = () => {
            img.dataset.failed = "1";
            showError();
          };
          img.src =
            "https://tile.openstreetmap.org/" +
            zoom +
            "/" +
            (((x % N) + N) % N) +
            "/" +
            y +
            ".png";
          tiles.append(img);
          state.set(k, img);
        }
        img.style.transform =
          "translate(" +
          Math.round(x * 256 - left) +
          "px," +
          Math.round(y * 256 - top) +
          "px)";
      }
    for (const [k, img] of state)
      if (!required.has(k)) {
        img.remove();
        state.delete(k);
      }
    showError();
    const ordered = items
      .slice()
      .sort((a, b) => Number(a.id === selected) - Number(b.id === selected));
    const labels = [];
    overlay.innerHTML = ordered
      .map((x) => {
        const screen = shape(x).map(([u, v]) => [
          u * size - left,
          v * size - top,
        ]);
        const path = screen.join(" ");
        const active = x.id === selected;
        const width = clamp(zoom - 12, 2, 7) + (active ? 1 : 0);
        const [px, py] = midpoint(screen, 0.5);
        if (px > 34 && px < w - 34 && py > 20 && py < h - 32) {
          const label = { x: px, y: py, color: x.color, value: x.value };
          // Paint the selected road last, but reserve its label first.
          if (active) labels.unshift(label);
          else labels.push(label);
        }
        return `<g data-section="${x.id}" opacity="${selected === null || active ? 1 : 0.5}" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <title>${esc(x.name)} · ${x.value === null ? "No reading" : fmt(x.value)}</title>
      <polyline points="${path}" stroke="#172744" stroke-opacity=".72" stroke-width="${width + 2}"/>
      <polyline points="${path}" stroke="${x.color}" stroke-width="${width}"/>
      <polyline points="${path}" stroke="transparent" stroke-width="18"/></g>`;
      })
      .join("");
    const placed = [];
    if (preview) {
      const line = shape(preview)
        .map(([x, y]) => [x * size - left, y * size - top])
        .join(" ");
      overlay.innerHTML += `<polyline points="${line}" fill="none" stroke="#612ad6" stroke-width="5" stroke-dasharray="9 4" pointer-events="none"/>`;
    } else
      for (const label of labels) {
        if (
          placed.some(
            (l) => Math.abs(l.x - label.x) < 63 && Math.abs(l.y - label.y) < 28,
          )
        )
          continue;
        placed.push(label);
        const rect = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "rect",
        );
        const txt = document.createElementNS(rect.namespaceURI, "text");
        for (const [k, v] of Object.entries({
          x: label.x - 27,
          y: label.y - 11,
          width: 54,
          height: 22,
          rx: 7,
          fill: "#14233b",
          stroke: label.color,
          "stroke-width": 2,
          "pointer-events": "none",
        }))
          rect.setAttribute(k, v);
        for (const [k, v] of Object.entries({
          x: label.x,
          y: label.y + 4,
          "font-size": 12,
          "font-weight": 600,
          fill: "white",
          "text-anchor": "middle",
          "pointer-events": "none",
        }))
          txt.setAttribute(k, v);
        txt.textContent = label.value === null ? "—" : compact(label.value);
        overlay.append(rect, txt);
      }
    buttons[0].disabled = zoom >= 19;
    buttons[1].disabled = zoom <= 1;
  }
  function changeZoom(delta) {
    zoom = clamp(zoom + delta, 1, 19);
    paint();
  }
  buttons[0].onclick = () => changeZoom(1);
  buttons[1].onclick = () => changeZoom(-1);
  buttons[2].onclick = () => {
    fit();
    paint();
  };
  function pan(dx, dy) {
    const worldSize = 256 * 2 ** zoom;
    center = [center[0] - dx / worldSize, center[1] - dy / worldSize];
    paint();
  }
  let drag = null;
  viewport.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    drag = {
      x: e.clientX,
      y: e.clientY,
      section: e.target.closest("[data-section]")?.dataset.section,
    };
    viewport.setPointerCapture(e.pointerId);
  };
  viewport.onpointermove = (e) => {
    if (!drag || !e.isPrimary) return;
    world.style.transform = `translate(${e.clientX - drag.x}px,${e.clientY - drag.y}px)`;
  };
  viewport.onpointerup = (e) => {
    if (!drag || !e.isPrimary) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    world.style.transform = "";
    if (Math.hypot(dx, dy) > 3) pan(dx, dy);
    else if (drag.section !== undefined) onSelect(+drag.section);
    drag = null;
  };
  viewport.onpointercancel = () => {
    drag = null;
    world.style.transform = "";
  };
  viewport.onkeydown = (e) => {
    const move = {
      ArrowUp: [0, 70],
      ArrowDown: [0, -70],
      ArrowLeft: [70, 0],
      ArrowRight: [-70, 0],
    }[e.key];
    if (move) {
      e.preventDefault();
      pan(...move);
    }
    if (e.key === "+" || e.key === "=") changeZoom(1);
    if (e.key === "-") changeZoom(-1);
  };
  const observer = new ResizeObserver(() => {
    if (host.isConnected && host.clientWidth) paint();
    else observer.disconnect();
  });
  observer.observe(viewport);
  fit();
  return {
    update(data, id) {
      items = data;
      selected = id;
      preview = null;
      paint();
    },
    preview(points) {
      preview = points ? { points } : null;
      paint();
    },
    destroy() {
      observer.disconnect();
      state.clear();
      host.replaceChildren();
    },
  };
}
if (typeof module !== "undefined") module.exports = { mercator };
