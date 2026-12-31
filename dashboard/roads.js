// The offline drawing needs no map service. Street tiles and matching are opt-in.
function roadView() {
  const hours = dataset.timed ? unique(rows.map((r) => r.hour)) : [];
  let hour = hours.length === 1 ? hours[0] : "",
    selected = null,
    perLane = false,
    congestion = false,
    listLimit = 100;
  const W = 760,
    H = 480;
  const angles = {
    N: 0,
    NE: 45,
    E: 90,
    SE: 135,
    S: 180,
    SW: 225,
    W: 270,
    NW: 315,
  };
  const hasLanes = dataset.layouts[0].lanes !== null;
  const canAssess =
    (day || !rows[0].date) &&
    (dataset.rate ||
      (dataset.timed && rows.every((r) => r.interval != null))) &&
    ["speed", "free", "capacity"].every((k) => Object.hasOwn(rows[0], k));
  const conditionColors = {
    "Severe slowdown": "#fa6571",
    Slow: "#ff9955",
    "High demand": "#f6d16b",
    "At capacity": "#d59bff",
    Flowing: "#42dec4",
  };
  const geolocated = rows.every(
    (r) => dataset.layouts[r.link].points || dataset.layouts[r.link].mapPoints,
  );
  let street = null,
    streetItems = [];
  const groups = new Map();
  for (const r of rows) {
    if (!groups.has(r.link))
      groups.set(r.link, {
        ...dataset.layouts[r.link],
        points:
          dataset.layouts[r.link].mapPoints ?? dataset.layouts[r.link].points,
        id: r.link,
        name: locationName(r),
        j: r.j,
        s: r.s,
      });
  }
  const items = [...groups.values()];
  const cardinal = items.every(
    (x) => Object.hasOwn(angles, x.s) || x.bearing !== null,
  );
  const sites = new Set(items.map((x) => x.j));
  const grid =
    !geolocated &&
    sites.size === 4 &&
    items.every(
      (x) =>
        ["1N", "1W", "2N", "2E", "3S", "3W", "4S", "4E"].includes(x.j + x.s) &&
        x.bearing === null,
    ) &&
    !rows[0].road &&
    !rows[0].segment;
  const distinctAngles =
    new Set(items.map((x) => (x.bearing ?? angles[x.s]) % 360)).size ===
    items.length;
  const radial =
    !geolocated &&
    cardinal &&
    distinctAngles &&
    sites.size === 1 &&
    (dataset.hasJ || (!rows[0].road && !rows[0].segment)) &&
    items.length <= 12;
  const layout = geolocated
    ? "Coordinate map"
    : grid
      ? "Grid schematic"
      : radial
        ? "Junction schematic"
        : "Segment schematic";
  const note = geolocated
    ? dataset.osm
      ? dataset.survey
        ? "Survey rates on OpenStreetMap surface approaches. Flyover traffic is not shown."
        : "OpenStreetMap road geometry. Traffic values are illustrative."
      : "CSV coordinates. Check the path against nearby streets before using it."
    : grid
      ? "Assumes the simulator grid. Gray connectors have no reported volume."
      : radial
        ? "Drawn from approach bearings. Distances and widths are illustrative."
        : "Independent road sections. Positions do not imply connections.";
  $("view").innerHTML = `<div class="split road-layout">
 <section class="card"><div class="chart-head"><h2>${layout}</h2><div class="actions">
 ${hasLanes || canAssess ? `<select id="scale" aria-label="Map metric"><option value="total">Total volume</option>${hasLanes ? '<option value="lane">Per lane</option>' : ""}${canAssess ? '<option value="conditions">Congestion</option>' : ""}</select>` : ""}
 <button id="saveMap" title="Save road map" aria-label="Save road map">${icon("down", 16)} SVG</button></div></div>
 <div class="sub">${note}</div>
 ${
   geolocated
     ? `<div class="basemap"><button id="streetToggle">${icon("pin", 16)} OpenStreetMap</button><small>Online tiles reveal the viewed area to OpenStreetMap. The SVG stays offline.</small></div>
 <div id="street" hidden></div><div id="alignment" hidden></div>
 <small id="osmCredit" ${dataset.osm ? "" : "hidden"}>Geometry © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL 1.0</a></small>`
     : ""
 }
 <div id="plan"></div>
 <div id="volumeLegend"><div class="row road-scale"><span>Lower</span><div></div><span>Higher</span><span id="extent"></span></div>
 <p class="sub">Colors compare reported volume within this view. Gray means no record. Volume alone cannot establish congestion.</p></div>
 <div id="conditionLegend" hidden><div class="actions">${Object.entries(
   conditionColors,
 )
   .map(
     ([key, color]) =>
       `<span class="key"><span class="dot" style="background:${color}"></span>${key}</span>`,
   )
   .join(
     "",
   )}</div><p class="sub">Labels show ${current.sample && !dataset.survey ? "simulated" : "reported"} speed in km/h. Gray means no speed assessment.</p></div>
 ${hours.length > 1 ? `<div class="time-control"><button id="backHour" aria-label="Previous hour">‹</button><input type="range" min="0" max="${hours.length}" value="0" id="timeRange" aria-label="Reported hour"><button id="nextHour" aria-label="Next hour">›</button><strong id="timeLabel">All hours</strong></div>` : ""}
 </section>
 <section class="card"><div class="row"><h2>Road sections</h2><span class="badge">${fmt(items.length)}</span></div><p class="sub">Select a section to inspect its traffic.</p><div id="sectionList"></div><div id="sectionInfo"></div></section></div>`;
  function draw() {
    mapHour = hour;
    const selectedRows = rows.filter((r) => hour === "" || r.hour === hour);
    const volume = new Map(totals(selectedRows, (r) => r.link));
    const values = items.map((x) => ({
      ...x,
      points: dataset.layouts[x.id].aligned ?? x.points,
      n: volume.get(x.id),
      value: volume.has(x.id)
        ? volume.get(x.id) / (perLane ? x.lanes : 1)
        : null,
    }));
    const visible = values.filter((x) => x.value !== null);
    const peak = visible.reduce((m, x) => Math.max(m, x.value), 0);
    const suffix = congestion ? "km/h" : unit() + (perLane ? " / lane" : "");
    $("extent").textContent = "Max " + fmt(peak) + " " + suffix;
    const colors = ["#68c7ff", "#42dec4", "#f6d16b", "#ff9955", "#fa6571"];
    for (const x of values)
      x.color =
        x.value === null
          ? "#8191a5"
          : colors[Math.floor((4 * x.value) / (peak || 1))];
    $("conditionLegend").hidden = !congestion;
    $("volumeLegend").hidden = congestion;
    if (congestion) {
      const conditions = new Map(
        sectionConditions(selectedRows, dataset.rate).map((v) => [v.r.link, v]),
      );
      for (const x of values) {
        x.condition = conditions.get(x.id);
        x.color = conditionColors[x.condition?.state] || "#8191a5";
        x.value = x.condition?.speed ?? null;
      }
    }
    const sorted = [...values].sort(
      congestion
        ? (a, b) =>
            (a.condition?.ratio ?? Infinity) - (b.condition?.ratio ?? Infinity)
        : (a, b) => (b.value ?? -1) - (a.value ?? -1),
    );
    const focus =
      selected === null ? sorted[0] : values.find((x) => x.id === selected);
    const cap = geolocated ? 250 : grid || radial ? 12 : 8;
    let shown = values.length > cap ? sorted.slice(0, cap) : values;
    if (!shown.includes(focus)) shown[shown.length - 1] = focus;
    if (geolocated) {
      $("osmCredit").hidden =
        !dataset.osm && !items.some((x) => dataset.layouts[x.id].aligned);
      $("alignment").hidden = !street || current.sample;
      if (street && !current.sample)
        alignmentPanel(focus, dataset.layouts[focus.id], street, draw);
    }
    streetItems = shown;
    if (street) street.update(shown, selected);
    let extra = "";
    let canvasHeight = H;
    let instructions = "";
    if (geolocated) {
      project(shown, W, H);
    } else if (grid || radial) {
      if (grid)
        extra =
          '<path d="M215 145H545V335H215Z" fill="none" stroke="#415774" stroke-width="24"/><path d="M215 145H545V335H215Z" fill="none" stroke="#9eb0cb" stroke-dasharray="9 9"/>';
      for (const x of shown) {
        const center = grid
          ? [x.j % 2 ? 215 : 545, x.j <= 2 ? 145 : 335]
          : [380, 240];
        const rad = ((x.bearing ?? angles[x.s]) * Math.PI) / 180;
        const len = grid
          ? x.s === "N" || x.s === "S"
            ? 106
            : 164
          : Math.min(
              320 / Math.abs(Math.sin(rad)),
              192 / Math.abs(Math.cos(rad)),
            );
        x.xy = [
          [center[0] + Math.sin(rad) * len, center[1] - Math.cos(rad) * len],
          center,
        ];
      }
    } else {
      canvasHeight = Math.max(230, shown.length * 72 + 40);
      shown.forEach((x, i) => {
        const y = canvasHeight / 2 + (i - (shown.length - 1) / 2) * 72;
        x.xy = [
          [70, y],
          [685, y],
        ];
      });
    }
    let pavement = "",
      paint = "",
      tags = "";
    const labels = [];
    // Draw the selected road last so even identical centerlines can be inspected.
    if (selected !== null) shown = [...shown.filter((x) => x !== focus), focus];
    if (selected !== null)
      labels.push(midpoint(focus.xy, grid || radial ? 0.24 : 0.5));
    for (const x of shown) {
      const points = x.xy.map((p) => p.join(",")).join(" ");
      const width = geolocated ? 12 + Math.min(x.lanes || 1, 6) * 3 : 28;
      const stroke = (color, size, attr = "") =>
        `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="${size}" stroke-linejoin="round" stroke-linecap="round" ${attr}/>`;
      pavement +=
        stroke("#0d172c", width + 6) +
        stroke("#6a829e", width + 2) +
        stroke("#334763", width);
      const opacity = selected === null || x.id === selected ? 1 : 0.48;
      paint += `<g opacity="${opacity}">${stroke(x.color, width - 6, 'stroke-opacity=".35"')}${stroke(x.color, 4)}${stroke("#fff", 1.7, 'stroke-dasharray="6 10" stroke-opacity=".9"')}</g>`;
      const [mx, my] = midpoint(x.xy, grid || radial ? 0.24 : 0.5);
      const active = x.id === selected;
      const showLabel =
        active ||
        !labels.some(
          ([a, b]) => Math.abs(a - mx) < 80 && Math.abs(b - my) < 35,
        );
      if (showLabel && !active) labels.push([mx, my]);
      tags += `<g class="road-link" data-link="${x.id}"><title>${esc(x.name)} · ${x.value === null ? "No reading" : fmt(x.value) + " " + suffix}</title>
   ${stroke("transparent", width + 4)}`;
      if (showLabel)
        tags += `<g transform="translate(${mx} ${my})"><rect x="-37" y="-15" width="74" height="30" rx="9" fill="${active ? "#fff" : "#13233d"}" stroke="${x.color}" stroke-width="2"/>
   <text text-anchor="middle" y="5" font-size="14" font-weight="600" fill="${active ? "#152740" : "#fff"}">${x.value === null ? "—" : compact(x.value)}</text></g>`;
      tags += "</g>";
      if (!geolocated && !radial && !grid)
        tags += `<text x="76" y="${my - 22}" fill="#e5eefc" font-size="14">${esc(x.name.slice(0, 60))}</text>`;
    }
    if (grid || radial)
      for (const j of sites) {
        const [x, y] = grid
          ? [j % 2 ? 215 : 545, j <= 2 ? 145 : 335]
          : [380, 240];
        tags += `<g transform="translate(${x} ${y})"><rect x="-24" y="-24" width="48" height="48" rx="13" stroke="#93a5c1" stroke-width="2" fill="#314665"/><text y="6" text-anchor="middle" font-weight="600" fill="white" font-size="16">${/^\d{1,3}$/.test(j) && dataset.hasJ ? "J" + j : "+"}</text></g>`;
      }
    if (values.length > cap)
      instructions = `<p class="sub">Showing ${cap} sections including your selection. Filter to narrow the view.</p>`;
    $("plan").innerHTML =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${canvasHeight}" role="img" aria-label="${layout}" font-family="Segoe UI, sans-serif">
  <defs><pattern id="dots" width="19" height="19" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#30435d"/></pattern></defs>
  <rect width="100%" height="100%" fill="#14233b"/><rect width="100%" height="100%" fill="url(#dots)"/>
  ${extra + pavement + paint + tags}
  ${geolocated || radial || grid ? '<g transform="translate(724 40)" fill="#b7cbea" text-anchor="middle" font-size="14"><text>N</text><path d="M0 6L-7 25 0 21 7 25Z"/></g>' : ""}
  <text x="18" y="${canvasHeight - 13}" font-size="13" fill="#b1c6e7">${layout} · ${suffix} ${hour !== "" ? hh(hour) : ""}</text>
  ${geolocated && !$("osmCredit").hidden ? '<text x="742" text-anchor="end" y="467" font-size="12" fill="#b1c6e7">© OpenStreetMap contributors · openstreetmap.org/copyright</text>' : ""}
  </svg>${instructions}`;
    const top = sorted.slice(0, listLimit);
    $("sectionList").innerHTML =
      top
        .map(
          (x) =>
            `<button data-link="${x.id}" class="${focus === x ? "focused" : ""}" aria-pressed="${selected === x.id}"><span class="dot" style="background:${x.color}"></span><span>${esc(x.name)}</span><b>${x.value === null ? "—" : fmt(x.value)}</b></button>`,
        )
        .join("") +
      (sorted.length > listLimit
        ? '<button id="moreSections">Show more sections</button>'
        : "");
    if ($("moreSections"))
      $("moreSections").onclick = () => {
        listLimit += 100;
        draw();
      };
    const total = selectedRows.reduce((n, r) => n + r.n, 0);
    const trend = totals(
      selectedRows.filter((r) => r.link === focus.id),
      (r) => r.hour,
    );
    $("sectionInfo").innerHTML =
      `<h3>${esc(focus.name)}</h3><div class="value">${focus.n === undefined ? "No reading" : fmt(focus.n) + " " + unit()}</div><p class="sub">${focus.n === undefined ? "Missing in this hour" : pct(focus.n, total) + " of selected traffic"}</p>
  ${focus.condition ? `<div class="row"><span>Condition</span><b>${focus.condition.state}</b></div><div class="row"><span>Speed</span><b>${focus.value == null ? "—" : fmt(focus.value) + " km/h"}</b></div><div class="row"><span>Capacity used</span><b>${focus.condition.load == null ? "—" : fmt(focus.condition.load * 100) + "%"}</b></div>` : ""}
  ${focus.lanes ? `<div class="row"><span>Lanes</span><b>${focus.lanes}</b></div><div class="row"><span>Average per lane</span><b>${focus.n === undefined ? "—" : fmt(focus.n / focus.lanes)}</b></div>` : ""}
  ${focus.bearing !== null ? `<div class="row"><span>Bearing</span><b>${focus.bearing}°</b></div>` : ""}
  ${hours.length > 1 && hour === "" && focus.n ? `<div class="row"><span>Peak clock hour</span><b>${hh(trend[0][0])}</b></div>` : ""}
  <button id="inspectRoad" class="text-btn" ${focus.n === undefined ? "disabled" : ""}>Explore rows ${icon("arrow", 15)}</button>`;
    $("inspectRoad").onclick = () => {
      const target = rows.find((r) => r.link === focus.id);
      if (dataset.hasJ) junction = target.j;
      road = target.road;
      segment = target.segment;
      side = target.s;
      inspectionHour = hour === "" ? "" : hh(hour);
      go("data");
    };
    document.querySelectorAll("[data-link]").forEach(
      (el) =>
        (el.onclick = () => {
          const id = +el.dataset.link;
          selected = selected === id ? null : id;
          const scroll = $("sectionList").scrollTop;
          draw();
          $("sectionList").scrollTop = scroll;
        }),
    );
  }
  if (geolocated)
    $("streetToggle").onclick = () => {
      if (street) {
        street.destroy();
        street = null;
        $("street").hidden = true;
        $("alignment").hidden = true;
        $("plan").hidden = false;
        $("streetToggle").textContent = "OpenStreetMap";
        return;
      }
      $("street").hidden = false;
      $("plan").hidden = true;
      $("streetToggle").textContent = "Offline drawing";
      street = streetView($("street"), streetItems, (id) => {
        selected = selected === id ? null : id;
        draw();
      });
      draw();
    };
  if ($("scale"))
    $("scale").onchange = (e) => {
      perLane = e.target.value === "lane";
      congestion = e.target.value === "conditions";
      if ($("timeRange")) {
        const slider = $("timeRange");
        slider.min = congestion ? 1 : 0;
        if (congestion && hour === "") {
          const peak = totals(rows, (r) => r.hour)[0][0];
          slider.value = hours.indexOf(peak) + 1;
          slider.oninput();
          return;
        }
      }
      draw();
    };
  if ($("timeRange")) {
    const range = $("timeRange");
    range.oninput = () => {
      hour = +range.value ? hours[range.value - 1] : "";
      $("timeLabel").textContent = hour === "" ? "All hours" : hh(hour);
      draw();
    };
    $("backHour").onclick = () => {
      range.stepDown();
      range.oninput();
    };
    $("nextHour").onclick = () => {
      range.stepUp();
      range.oninput();
    };
  }
  $("saveMap").onclick = () => {
    const content = new XMLSerializer().serializeToString(
      $("plan").querySelector("svg"),
    );
    const a = document.createElement("a");
    a.download = "flux-road-view.svg";
    a.href = URL.createObjectURL(
      new Blob([content], { type: "image/svg+xml" }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  draw();
}
function compact(value) {
  return value >= 100000
    ? Intl.NumberFormat("en", { notation: "compact" }).format(value)
    : fmt(value);
}
function midpoint(points, fraction) {
  const lengths = points
    .slice(1)
    .map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]));
  let d = lengths.reduce((x, y) => x + y, 0) * fraction;
  for (let i = 0; i < lengths.length; i++) {
    if (lengths[i] && d <= lengths[i])
      return points[i].map(
        (v, k) => v + ((points[i + 1][k] - v) * d) / lengths[i],
      );
    d -= lengths[i];
  }
  return points[0];
}
function project(items, w, h) {
  // Local equirectangular projection around the first vertex. Unwrap at the antimeridian.
  const [lon, lat] = items[0].points[0];
  const cos = Math.max(0.00001, Math.cos((lat * Math.PI) / 180));
  let left = Infinity,
    right = -Infinity,
    top = -Infinity,
    bottom = Infinity;
  for (const item of items) {
    item.xy = item.points.map(([lng, y]) => {
      const x = (((lng - lon + 540) % 360) - 180) * cos;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.max(top, y);
      bottom = Math.min(bottom, y);
      return [x, y];
    });
  }
  const scale = Math.min(
    (w - 160) / Math.max(1e-10, right - left),
    (h - 110) / Math.max(1e-10, top - bottom),
  );
  for (const item of items)
    item.xy = item.xy.map(([x, y]) => [
      w / 2 + (x - (left + right) / 2) * scale,
      h / 2 + ((top + bottom) / 2 - y) * scale,
    ]);
}

if (typeof module !== "undefined") module.exports = { midpoint, project };
