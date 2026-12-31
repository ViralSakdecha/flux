function toggleDrawer(open) {
  $("sidebar").classList.toggle("open", open);
  $("menu").setAttribute("aria-expanded", String(open));
  $("menu").setAttribute(
    "aria-label",
    open ? "Close navigation" : "Open navigation",
  );
}
$("menu").onclick = () =>
  toggleDrawer(!$("sidebar").classList.contains("open"));
document.addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    !dialog.open &&
    $("sidebar").classList.contains("open")
  ) {
    toggleDrawer(false);
    $("menu").focus();
  }
});
let compareFrom, compareTo, sortKey, descending;
function resetWorkspace() {
  toggleDrawer(false);
  compareFrom = compareTo = sortKey = "";
  descending = false;
  window.scrollTo(0, 0);
}
function isAtlas() {
  return (
    dataset.survey &&
    current.name === "iskcon.csv" &&
    !side &&
    hasJunctionFlows()
  );
}
function hasJunctionFlows() {
  return (
    dataset.rate &&
    !dataset.pcu &&
    rows.length === 4 &&
    new Set(rows.map((r) => r.s)).size === 4 &&
    rows.every(
      (r) =>
        Object.hasOwn(names, r.s) &&
        r.j === rows[0].j &&
        r.turns &&
        dataset.layouts[r.link].lanes,
    )
  );
}
function workspaceHeader(source) {
  const nav = document.querySelector("nav .active");
  for (const item of document.querySelectorAll("nav button"))
    item.removeAttribute("aria-current");
  nav.setAttribute("aria-current", "page");
  $("context").textContent =
    nav.textContent.trim() +
    (source
      ? "   /   Ahmedabad, India"
      : "   /   " + (current.sample ? "Example data" : "Local file"));
  const label = source
    ? {
        "iskcon.csv": "2015 · 09:00–11:00",
        "jashoda.csv": "21–24 Sep 2024",
        "cameras.csv": "2019",
      }[current.name]
    : current.sample
      ? current.name === "nehrunagar.csv"
        ? "Unverified"
        : "Synthetic"
      : "Imported";
  $("meta").innerHTML =
    `<span class="origin">${source ? (page === "overview" ? "Historical survey" : source.title) : esc(current.name)}</span> ${label} <button class="data-info" id="dataInfo">${icon("file", 14)}Data details</button>
  ${source && page === "overview" && !isAtlas() ? `<button class="data-info" id="surveyAction">${source.label} ${icon("arrow", 14)}</button>` : ""}`;
  if ($("meta").querySelector("#surveyAction"))
    $("surveyAction").onclick = () => go(source.action);
  $("dataInfo").onclick = () => {
    const links = new Set(dataset.rows.map((r) => r.link));
    modal(
      "Data details",
      `<h3>${esc(current.name)}</h3>
    <p>${fmt(rows.length)} of ${fmt(dataset.rows.length)} rows in view · ${fmt(links.size)} sections in file · ${unit()}</p>
    ${source ? `<p>${source.detail}</p><p><a href="${source.url}" target="_blank" rel="noreferrer">${source.credit}</a></p>` : `<p>${current.sample ? "Example data for exploring Flux." : "Your file is processed locally and clears when you refresh the page."}</p>`}
    ${$("notice").textContent ? `<p class="warn">${esc($("notice").textContent)}</p>` : ""}
    <div class="actions"><button id="inspectFile" class="primary">Explore rows</button>${current.sample ? `<a class="button" href="/${current.name}" download>Download CSV</a>` : ""}</div>`,
    );
    $("inspectFile").onclick = () => {
      dialog.close();
      go("data");
    };
  };
}

const flowObserver = new ResizeObserver((entries) => {
  for (const entry of entries)
    if (entry.target.isConnected) drawAtlas(entry.target);
});
const armColors = { N: "#46efd1", E: "#64b5ff", S: "#c2a0ff", W: "#ffbc61" };
const movements = ["Left", "Through", "Right"];
const turnColors = ["#15b89d", "#4469ef", "#ffab46"];
const sumField = (items, fn) => items.reduce((total, r) => total + fn(r), 0);
function indicator(label, value, caption, glyph, style) {
  return `<section class="card indicator ${style}"><div><i>${icon(glyph, 17)}</i>${label}</div><strong>${value}</strong><small>${caption}</small></section>`;
}
// Same local projection and reference point as the offline street drawing.
function drawAtlas(el) {
  const w = el.clientWidth,
    h = el.clientHeight;
  if (!w || !h) return;
  const atlas = isAtlas();
  const scale = Math.min((h - 62) / 590, (w - 104) / 490);
  const dx = Math.min(185, w / 2 - 55),
    dy = h / 2 - 32;
  const arms = {
    N: [
      [0, -dy],
      [0, -13],
    ],
    S: [
      [0, dy],
      [0, 13],
    ],
    W: [
      [-dx, 0],
      [-13, 0],
    ],
    E: [
      [dx, 0],
      [13, 0],
    ],
  };
  const x = (lon) => w / 2 + (lon - 72.507395) * 102300 * scale;
  const y = (lat) => h / 2 + (23.027252 - lat) * 111200 * scale;
  const size = Math.min(1, w / 500);
  let paths = "",
    labels = "";
  for (const r of rows) {
    const pts = atlas
      ? dataset.layouts[r.link].points.map(([lon, lat]) => [x(lon), y(lat)])
      : arms[r.s].map(([u, v]) => [u + w / 2, v + h / 2]);
    const [a, b] = pts[0],
      [c, d] = pts[1];
    const color = armColors[r.s];
    const points = pts.map((p) => p.join(",")).join(" ");
    const angle = (Math.atan2(d - b, c - a) * 180) / Math.PI;
    const [u, v] = pts.at(-1);
    paths += `<g data-arm="${r.s}"><polyline points="${points}" stroke="#0c1829" stroke-width="10"/><polyline points="${points}" stroke="${color}" stroke-width="6"/>
      <circle cx="${u}" cy="${v}" r="3.5" fill="${color}" />
      <path d="M-4 -5 1 0 -4 5" transform="translate(${a + (c - a) * 0.78} ${b + (d - b) * 0.78}) rotate(${angle}) scale(${size})" stroke="#142236" stroke-width="2.6"/></g>`;
    const left = Math.max(
      48,
      Math.min(
        w - 48,
        a + (atlas ? (r.s === "W" ? -32 : r.s === "E" ? 24 : 0) : 0),
      ),
    );
    labels += `<button class="arm-label" data-arm="${r.s}" style="left:${left}px;top:${b}px;--arm:${color}" aria-label="${names[r.s]} · ${fmt(r.n)} vehicles per hour"><b>${r.s}</b><span class="sr">${names[r.s]}</span>${fmt(r.n)}</button>`;
  }
  const streetNames =
    atlas && w > 455
      ? `<g class="street-labels"><text transform="translate(${w / 2 - 44},${h / 2 - 65}) rotate(-72)">S. G. Highway</text><text x="${w / 2 - 145}" y="${h / 2 + 24}">Ambli Bopal Road</text><text x="${w / 2 + 135}" y="${h / 2 + 41}">Satellite Road</text></g>`
      : "";
  const background = atlas
    ? `<image href="/iskcon-map.svg" x="${w / 2 - 1000 * scale}" y="${h / 2 - 580 * scale}" width="${2000 * scale}" height="${1160 * scale}"/>`
    : `<path d="M0 ${h / 2}h${w}M${w / 2} 0v${h}" stroke="#38515e" stroke-width="39"/><path d="M0 ${h / 2}h${w}M${w / 2} 0v${h}" stroke="#1a2a3a" stroke-width="35"/>`;
  el.innerHTML = `<svg width="100%" height="100%" aria-hidden="true">${background}${streetNames}<g fill="none" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>${labels}
    <div class="compass">N<svg width="16" height="17" viewBox="0 0 16 17"><path fill="white" d="M8 0 15 17 8 13 1 17Z"/></svg></div>
    ${atlas ? `<a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>` : ""}`;
  highlightFlow();
}
function highlightFlow() {
  const chosen = $("focusArm").value;
  document.querySelectorAll("[data-arm]").forEach((el) => {
    const match = el.dataset.arm === chosen;
    el.classList.toggle("muted-arm", Boolean(chosen) && !match);
    if (el.matches("button")) el.setAttribute("aria-pressed", String(match));
  });
}
function showMovements() {
  const chosen = $("focusArm").value;
  const focus = rows.filter((r) => !chosen || chosen === r.s);
  const sum = sumField(focus, (r) => r.n);
  const values = movements.map((_, i) => sumField(focus, (r) => r.turns[i]));
  let start = 0;
  const arcs = values
    .map((v, i) => {
      const length = sum ? (v * 100) / sum : 0;
      const arc = `<circle cx="90" cy="90" r="76" pathLength="100" stroke="${turnColors[i]}" stroke-dasharray="${Math.max(0, length - 0.55)} 100" stroke-dashoffset="-${start}"/>`;
      start += length;
      return arc;
    })
    .join("");
  $("turnMix").innerHTML =
    `<div class="ring"><svg viewBox="0 0 180 180" aria-hidden="true"><g fill="none" stroke-width="21" transform="rotate(-90 90 90)">${arcs}</g></svg><div><b>${fmt(sum)}</b><small>veh/h</small></div></div>
  <div class="mix-list">${[1, 0, 2].map((i) => `<div><span style="--dot:${turnColors[i]}">${movements[i]}</span><strong>${fmt(values[i])}</strong><small>${pct(values[i], sum)}</small></div>`).join("")}</div>`;
  highlightFlow();
}
function junctionOverview() {
  const ranked = rows
    .map((r) => ({ ...r, lanes: dataset.layouts[r.link].lanes }))
    .sort((a, b) => b.n - a.n);
  const sum = sumField(rows, (r) => r.n);
  const top = ranked[0];
  const busiest = ranked.reduce((a, b) =>
    a.n / a.lanes > b.n / b.lanes ? a : b,
  );
  const perLane = busiest.n / busiest.lanes;
  const leaders = ranked.filter((r) => r.n === top.n);
  const busiestName = leaders.length > 1 ? "Tie" : names[top.s];
  const high = ranked.filter((r) => r.n / r.lanes === perLane);
  const laneLabel =
    high.length === 1
      ? names[busiest.s] + " · " + busiest.lanes + " lanes"
      : high.length + " approaches tied";
  const note =
    perLane > top.n / top.lanes && leaders.length === 1
      ? `${names[top.s]} carries the most traffic, but ${names[busiest.s]} averages <b>${pct(perLane - top.n / top.lanes, top.n / top.lanes)} more</b> vehicles per lane.`
      : `The busiest approach by lane averages ${fmt(perLane)} vehicles per hour per lane.`;
  $("view").innerHTML = `<div class="cards">
  ${indicator("Total inflow", fmt(sum) + " <em>veh/h</em>", "Across 4 approaches", "car", "mint")}
  ${indicator("Busiest approach", busiestName, fmt(top.n) + " veh/h · " + pct(top.n, sum) + " of total", "pin", "sky")}
  ${indicator("Highest per lane", fmt(perLane) + " <em>veh/h</em>", laneLabel, "road", "amber")}
  ${indicator(
    "Through traffic",
    pct(
      sumField(rows, (r) => r.turns[1]),
      sum,
    ),
    fmt(sumField(rows, (r) => r.turns[1])) + " veh/h straight ahead",
    "turn",
    "violet",
  )}</div>
  <div class="flow-grid">
    <section class="card flow-card"><div class="flow-head"><h2>Junction flow</h2><button class="data-info" id="map"><span id="surveyAction">Road view</span>${icon("external", 16)}</button></div>
    <div id="chart" class="atlas"></div><div class="map-caption"><span>Inbound flow · veh/h</span><span>${isAtlas() ? "Current street layout" : "Schematic · see Road view for geometry"}</span></div></section>
    <section class="card mix-card"><div class="flow-head"><h2>Turning movements</h2><select id="focusArm" aria-label="Focus approach"><option value="">All approaches</option>${rows.map((r) => `<option value="${r.s}">${names[r.s]}</option>`).join("")}</select></div><div id="turnMix" aria-live="polite"></div></section>
    <section class="card demand"><div class="flow-head"><h2>Approach demand</h2><button class="data-info" id="details">Source rows ${icon("arrow", 15)}</button></div>
    <div class="demand-row labels"><span>Approach</span><span>Flow (veh/h)</span><span>Lanes</span><span>Per lane</span><span>Turn mix</span></div>
    ${ranked.map((r) => `<button class="demand-row" data-arm="${r.s}"><span><b style="--arm:${armColors[r.s]}">${r.s}</b>${names[r.s]}</span><span>${fmt(r.n)}</span><span>${r.lanes}</span><span>${fmt(r.n / r.lanes)}</span><span class="stack">${r.turns.map((v, i) => `<i title="${movements[i]} · ${fmt(v)}" style="width:${r.n ? (100 * v) / r.n : 0}%;background:${turnColors[i]}"></i>`).join("")}</span></button>`).join("")}</section>
    <section class="card takeaway"><h2>${icon("chart", 19)} Planning insight</h2><h3>${high.length === 1 ? names[busiest.s] + " has the highest flow per lane" : "Several approaches share the top rate"}</h3>
    <p>${note} The estimate assumes equal flow across lanes. Actual lane use and capacity may differ.</p>
    <button id="compare">Simulate signals ${icon("arrow", 16)}</button></section>
  </div>`;
  $("focusArm").onchange = showMovements;
  const choose = (e) => {
    const arm = e.target.closest("[data-arm]")?.dataset.arm;
    if (!arm) return;
    $("focusArm").value = $("focusArm").value === arm ? "" : arm;
    showMovements();
  };
  $("chart").onclick = choose;
  document.querySelector(".demand").onclick = choose;
  $("map").onclick = () => go("roads");
  $("details").onclick = () => go("data");
  $("compare").onclick = () => go("sim");
  showMovements();
  drawAtlas($("chart"));
  flowObserver.observe($("chart"));
}

const signedChange = (n) => (n > 0 ? "+" : "") + fmt(n);
function compareView() {
  const dates = unique(rows.map((r) => r.date)).filter(Boolean);
  if (dataset.rate || !dataset.timed || dates.length < 2) {
    dataHelp(
      "Compare two days of counts",
      "Use hourly or interval counts for the same sections on two or more dates. The Jashoda Nagar survey includes two complete days.",
    );
    return;
  }
  if (!dates.includes(compareFrom) || !dates.includes(compareTo)) {
    const full = grouped(rows, (r) => r.date)
      .filter((group) => new Set(group.map((r) => r.hour)).size === 24)
      .map((group) => group[0].date);
    [compareFrom, compareTo] = (full.length >= 2 ? unique(full) : dates).slice(
      -2,
    );
  }
  const datePicker = (id, value) =>
    `<select id="${id}" aria-label="${id === "fromDate" ? "Baseline date" : "Comparison date"}">${dates.map((d) => `<option value="${esc(d)}" ${value === d ? "selected" : ""}>${esc(labelDate(d))}</option>`).join("")}</select>`;
  $("view").innerHTML =
    `<section class="card report-head dates"><div class="actions">${datePicker("fromDate", compareFrom)}<button id="swap" aria-label="Swap dates">${icon("compare")}</button>${datePicker("toDate", compareTo)}</div><button id="daysCSV">${icon("down")} Comparison CSV</button></section><div id="dayResults"></div>`;
  const update = () => {
    $("fromDate").value = compareFrom;
    $("toDate").value = compareTo;
    const result = compareDays(rows, compareFrom, compareTo);
    const { before, after, matched, hours, sections, percent } = result;
    $("daysCSV").disabled = !matched.length;
    if (!matched.length) {
      $("dayResults").innerHTML =
        `<div class="card">${compareFrom === compareTo ? "Choose two different dates." : "No complete hours in common. Check section filters, dates and intervals."}</div>`;
      return;
    }
    const first = esc(labelDate(compareFrom)),
      last = esc(labelDate(compareTo));
    const largest = matched.reduce((a, b) =>
      Math.abs(a.delta) >= Math.abs(b.delta) ? a : b,
    );
    const peak = Math.max(1, ...matched.flatMap((r) => [r.before, r.after]));
    const step = Math.pow(10, Math.floor(Math.log10(peak))) / 2;
    const ceiling = Math.ceil(peak / step) * step;
    const delta = after - before;
    $("dayResults").innerHTML = `
    ${result.assumed ? '<p class="warn">No interval lengths provided. Each reported section-hour is assumed complete. Verify coverage before using these totals.</p>' : ""}
    <div class="cards">
    ${indicator(first, fmt(before), "Baseline passages", "calendar", "sky")}
    ${indicator(last, fmt(after), "Comparison passages", "calendar", "mint")}
    ${indicator("Net change", signedChange(delta), percent === null ? "Zero baseline · no ratio" : signedChange(percent) + "% vs baseline", "compare", "violet")}
    ${indicator("Matched hours", matched.length + " <em>/ 24</em>", sections + " section" + (sections === 1 ? "" : "s") + " per hour", "clock", "amber")}
    </div>
    <section class="card pair-chart">
    <div class="row"><h2>Hourly passages</h2><div class="pair-key"><span>${first}</span><span>${last}</span></div></div>
    <p class="sub">Totals use only hours with coverage on both dates across every selected section. Stripes mark excluded hours.</p>
    <div class="pair-plot"><div class="axis">${[1, 0.75, 0.5, 0.25, 0].map((n) => `<span>${fmt(n * ceiling)}</span>`).join("")}</div>
    <div class="pairs">${hours.map((r) => `<button data-slot="${r.hour}" class="${r.delta === null ? "gap" : ""}" aria-label="${hh(r.hour)} · ${r.delta === null ? "Excluded" : fmt(r.before) + " vs " + fmt(r.after)}"><span>${hh(r.hour).slice(0, 2)}</span>${r.delta === null ? "" : `<i style="height:${(100 * r.before) / ceiling}%"></i><i style="height:${(100 * r.after) / ceiling}%"></i>`}</button>`).join("")}</div></div>
    <div id="slice"></div></section>
    <section class="card day-table"><div class="row"><h2>Hourly breakdown</h2><small>Largest absolute change · ${hh(largest.hour)} (${signedChange(largest.delta)})</small></div>
    ${reportTable(
      [
        "Hour",
        labelDate(compareFrom),
        labelDate(compareTo),
        "Change",
        "Change %",
      ],
      hours.map((r) => [
        hh(r.hour),
        r.before == null ? "—" : fmt(r.before),
        r.after == null ? "—" : fmt(r.after),
        r.delta == null ? "Excluded" : signedChange(r.delta),
        r.before && r.delta != null
          ? signedChange((100 * r.delta) / r.before) + "%"
          : "—",
      ]),
    )}</section>`;
    const inspect = (hour) => {
      const r = hours[hour];
      document
        .querySelectorAll(".pairs button")
        .forEach((b) =>
          b.setAttribute(
            "aria-pressed",
            String(Number(b.dataset.slot) === hour),
          ),
        );
      $("slice").innerHTML =
        `<strong>${hh(hour)}</strong> ${r.delta === null ? "Excluded · missing or incomplete section coverage" : `<span>${fmt(r.before)} → ${fmt(r.after)} passages (${signedChange(r.delta)})</span><button class="data-info">Explore ${last} ${icon("arrow", 14)}</button>`}`;
      const drill = $("slice").querySelector("button");
      if (drill)
        drill.onclick = () => {
          day = compareTo;
          inspectionHour = hh(hour);
          go("data");
        };
    };
    document
      .querySelectorAll(".pairs button")
      .forEach(
        (b) => (b.onclick = b.onfocus = () => inspect(Number(b.dataset.slot))),
      );
    inspect(largest.hour);
    $("daysCSV").onclick = () =>
      download("flux-days.csv", [
        [
          "baseline_date",
          "comparison_date",
          "hour",
          "baseline_passages",
          "comparison_passages",
          "change",
          "change_percent",
          "sections",
          "included",
          "intervals_assumed",
        ],
        ...hours.map((r) => [
          compareFrom,
          compareTo,
          hh(r.hour),
          r.before,
          r.after,
          r.delta,
          r.before && r.delta !== null ? (100 * r.delta) / r.before : null,
          sections,
          r.delta !== null,
          result.assumed,
        ]),
      ]);
  };
  $("fromDate").onchange = (e) => {
    compareFrom = e.target.value;
    update();
  };
  $("toDate").onchange = (e) => {
    compareTo = e.target.value;
    update();
  };
  $("swap").onclick = () => {
    [compareFrom, compareTo] = [compareTo, compareFrom];
    update();
  };
  update();
}

load(files[0]);
