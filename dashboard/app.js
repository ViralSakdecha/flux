const $ = (id) => document.getElementById(id);
const paths = {
  menu: "M3 6h18M3 12h18M3 18h18",
  compare: "M3 7h17l-4-4m5 14H4l4 4",
  turn: "M12 21V3m-4 4 4-4 4 4M12 18c0-6 2-7 9-7l-3-3m3 3-3 3M12 18c0-6-2-7-9-7l3-3m-3 3 3 3",
  external: "M5 19 19 5H7m12 0v12",
  home: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  table: "M3 4h18v16H3zM3 10h18M3 15h18M9 10v10",
  sliders: "M3 7h5m4 0h9M3 17h10m4 0h4M8 4h4v6H8zM13 14h4v6h-4z",
  plus: "M5 12h14M12 5v14",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3l-1 1v1M12 17h.01",
  file: "M5 2h9l5 5v15H5zM14 2v6h5M8 12h8m-8 4h8",
  down: "M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5",
  upload: "M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5",
  car: "M3 11l3-6h12l3 6v7H3zM3 11h18M6 14h2m8 0h2M5 18v2m14-2v2",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2",
  trend: "M2 18 9 11l4 4 9-10m-7 0h7v7",
  road: "M8 3 3 21M16 3l5 18M12 3v3m0 5v3m0 5v2",
  calendar: "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  chart: "M4 4v16h16M8 15l4-5 3 2 6-7",
  pin: "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
};
function icon(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const fmt = (x) => x.toLocaleString("en-US", { maximumFractionDigits: 1 });
const pct = (n, sum) => (sum ? fmt((n / sum) * 100) + "%" : "—");
const hh = (h) => String(h).padStart(2, "0") + ":00";
const palette = [
  "#3867f7",
  "#12baa1",
  "#ffab42",
  "#9167ee",
  "#ee677c",
  "#5ab5ef",
];
const names = { N: "North", E: "East", S: "South", W: "West" };
const samples = [
  "iskcon.csv",
  "jashoda.csv",
  "cameras.csv",
  "sample.csv",
  "history.csv",
  "roads.csv",
  "counts.csv",
  "nehrunagar.csv",
];
const files = samples.map((name) => ({ name, sample: true }));
const examples = {
  "iskcon.csv": "Ahmedabad · junction",
  "jashoda.csv": "Ahmedabad · 72 hours",
  "cameras.csv": "Ahmedabad · site speeds",
  "sample.csv": "One day · vehicle mix",
  "history.csv": "Four weeks · all features",
  "roads.csv": "Curved roads · two hours",
  "counts.csv": "Grid · hourly rates",
  "nehrunagar.csv": "Single junction · PCU rates",
};
const surveys = {
  "iskcon.csv": {
    title: "ISKCON junction",
    credit: "Alpana Jha (2015), Tables 1–2, CC BY",
    detail:
      "Surveyed from 09:00 to 11:00, published in 2015. Rates, turns and lane counts come from the study. The map uses current streets. Queues are simulated.",
    url: "https://www.ijsr.net/archive/v4i12/NOV152508.pdf",
    action: "roads",
    label: "View roads",
  },
  "jashoda.csv": {
    title: "Jashoda Nagar Road",
    credit:
      "Ahmedabad Municipal Corporation (2024), Annexure 2, hourly sums across both directions",
    detail:
      "Both directions combined, noon Sep 21 to noon Sep 24, 2024. The first and last dates are partial. Three observations per hour support a baseline forecast only.",
    url: "https://www.scribd.com/document/890895423/2-Jashodanagar-Bridge-3-Day",
    action: "forecast",
    label: "View forecast",
  },
  "cameras.csv": {
    title: "Ahmedabad camera study",
    credit:
      "Tsuboi and Yoshikawa (2019), Table 1, CC BY 4.0 https://creativecommons.org/licenses/by/4.0/",
    detail:
      "Study averages published in 2019. Flows in passenger car units and speeds were measured. The authors estimated free speed and critical flow. Sites are separate, with no verified coordinates.",
    url: "https://doi.org/10.17632/2dg8xgw622.1",
    action: "congestion",
    label: "Check speeds",
  },
};
const dialog = document.querySelector("dialog");
let current,
  dataset,
  page = "overview",
  day = "",
  rateHour = "",
  junction = "",
  road = "",
  segment = "",
  inspectionHour = "",
  mapHour = "",
  side = "",
  rows = [],
  offset = 0,
  query = "",
  chartType = "line",
  request = 0;
const unique = (arr) =>
  [...new Set(arr)].sort((a, b) =>
    String(a).localeCompare(String(b), "en", { numeric: true }),
  );
function totals(items, fn) {
  const map = new Map();
  for (const r of items) {
    const k = fn(r);
    map.set(k, (map.get(k) || 0) + r.n);
  }
  return [...map].sort((a, b) => b[1] - a[1]);
}
const locationName = (r) =>
  [
    dataset.hasJ ? (/^\d+$/.test(r.j) ? "Junction " + r.j : r.j) : "",
    r.road,
    r.segment,
    names[r.s] || r.s,
  ]
    .filter(Boolean)
    .join(" · ") || "All traffic";
const unit = () =>
  dataset.pcu ? "PCU/h" : dataset.rate ? "veh/h" : "vehicles";
const labelDate = (d) =>
  /^\d{4}-/.test(d)
    ? new Date(d + "T00:00:00").toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : d;
function modal(title, body) {
  $("dialogTitle").textContent = title;
  $("dialogBody").innerHTML = body;
  if (!dialog.open) dialog.showModal();
}
$("close").onclick = () => dialog.close();
$("guide").onclick = () =>
  modal(
    "CSV guide",
    `
<p>Use UTF-8 with comma, tab or semicolon separators. Drop a file anywhere or select Import CSV. Files stay on this device for this tab session.</p>
<h3>Counts by hour or interval</h3><p><code>timestamp,junction,side,cars,bikes,buses,trucks<br>2026-05-18 08:00,1,N,120,55,6,9</code></p>
<p>Use <code>count</code> instead of class columns for totals. With just <code>vehicle_type</code>, each row counts as one vehicle. Counts are summed within each clock hour. Include zero-count rows to mark quiet hours.</p>
<h3>Hourly demand</h3><p><code>junction,side,vehicles_per_hour<br>1,N,450</code></p><p>Headerless three-column files use this format. Use N, E, S or W for simulation. Only use rates from the same observation period together. For a four-way intersection add left_vph, through_vph and right_vph. Their sum must equal the approach rate.</p>
<h3>Roads</h3><p>Add road, segment_id, direction and lanes. For curves use a quoted WKT LINESTRING in longitude latitude order. For straight sections use start_lat, start_lon, end_lat and end_lon. Without coordinates use bearing in degrees clockwise from north.</p>
<h3>Ahmedabad surveys</h3><p>Use Jashoda Nagar for forecasts, ISKCON for maps and simulation, and site averages for congestion.</p>
<a class="button" href="/jashoda.csv" download>Hourly counts</a><a class="button" href="/iskcon.csv" download>ISKCON</a><a class="button" href="/cameras.csv" download>Site averages</a>
<h3>Forecast and congestion</h3><p>Use dated, hourly observations from multiple days. Add speed_kmh, free_flow_kmh and capacity_vph for each section. For passenger car units use pcu_hr with capacity_pcu_hr. Capacity covers all lanes in that direction.</p><a class="button" href="/history.csv" download>Synthetic history</a>
<a class="button" href="/sample.csv" download>Counts</a><a class="button" href="/counts.csv" download>Rates</a><a class="button" href="/roads.csv" download>Roads</a>`,
  );
function importFile() {
  modal(
    "Import traffic data",
    `<div class="zone">${icon("upload", 32)}<h3>Drop a CSV here</h3><small>UTF-8 · up to 10 MB or 100,000 rows</small><button class="primary" id="browse">Choose file</button></div><p>Processing stays on this computer. Imported data clears on refresh.</p><button id="template" class="text-btn">See formats and download templates ${icon("arrow", 15)}</button>`,
  );
  $("browse").onclick = () => $("file").click();
  $("template").onclick = () => $("guide").click();
}
document
  .querySelectorAll("[data-import]")
  .forEach((b) => (b.onclick = importFile));
$("file").onchange = (e) => {
  upload(e.target.files);
  e.target.value = "";
};
window.ondragover = (e) => {
  e.preventDefault();
  if (!dialog.open) $("drop").hidden = false;
};
window.ondragleave = (e) => {
  if (!e.relatedTarget) $("drop").hidden = true;
};
window.ondrop = (e) => {
  e.preventDefault();
  $("drop").hidden = true;
  upload(e.dataTransfer.files);
};
function upload(list) {
  const file = list[0];
  if (
    list.length !== 1 ||
    !file.name.toLowerCase().endsWith(".csv") ||
    !file.size ||
    file.size > 10485760
  ) {
    modal(
      "Check your file",
      "<p>Choose one non-empty .csv file up to 10 MB.</p>",
    );
    return;
  }
  load({ name: file.name, file });
}
async function post(path, body) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "X-Flux": "1" },
    body,
  });
  if (!response.ok) throw Error(await response.text());
  return response.json();
}
async function load(item, target = "overview") {
  const id = ++request;
  try {
    const data = await post(
      "/analyze",
      item.file || (await (await fetch("/" + item.name)).blob()),
    );
    if (item.sample && item.name === "nehrunagar.csv") {
      const source = await (await fetch("/nehrunagar.json")).json();
      for (const r of data.rows) {
        if (r.j === "1" && source.approaches[r.s])
          data.layouts[r.link].mapPoints = source.approaches[r.s].points;
      }
    }
    data.osm =
      item.sample &&
      ["iskcon.csv", "history.csv", "roads.csv", "nehrunagar.csv"].includes(
        item.name,
      );
    data.survey = item.sample && surveys[item.name];
    if (id !== request) return;
    dialog.close();
    if (!files.includes(item)) files.unshift(item);
    current = item;
    dataset = data;
    day = rateHour = junction = road = segment = side = query = "";
    inspectionHour = "";
    offset = 0;
    if (data.rate || data.rows.some((r) => r.date))
      day = unique(data.rows.map((r) => r.date))[0];
    // The count starts at noon. Start the overview on the first full calendar day.
    if (data.survey && item.name === "jashoda.csv") day = "2024-09-22";
    page = target;
    resetWorkspace();
    render();
  } catch (e) {
    if (id === request)
      modal(
        "Could not load CSV",
        `<div class="warn">${esc(e.message)}</div><p>Fix the file and try again. The previous dataset is unchanged.</p><button class="primary" id="retry">Try again</button>`,
      );
    if ($("retry")) $("retry").onclick = importFile;
  }
}
function go(next) {
  if (!dataset) return;
  toggleDrawer(false);
  page = next;
  if (next !== "data") inspectionHour = "";
  query = "";
  offset = 0;
  render();
  window.scrollTo(0, 0);
}
document
  .querySelectorAll("nav button")
  .forEach((b) => (b.onclick = () => go(b.dataset.page)));
function filter(id, ico, options, value, all, format = (x) => x) {
  if (!options[0]) return "";
  return `<label>${icon(ico, 16)}<select id="${id}" aria-label="${id}">${all ? `<option value="">${all}</option>` : ""}${options.map((x) => `<option value="${esc(x)}" ${value === x ? "selected" : ""}>${esc(format(x))}</option>`).join("")}</select></label>`;
}
function render() {
  window.onresize = null;
  flowObserver.disconnect();
  document
    .querySelectorAll("nav button")
    .forEach((b) => b.classList.toggle("active", b.dataset.page === page));
  $("files").innerHTML = files
    .map(
      (f, i) =>
        `${f.sample && f.name === "sample.csv" ? '<div class="label demo-label">Examples</div>' : ""}<button class="${current === f ? "chosen" : ""}" data-file="${i}">${icon("file", 16)}<span><span>${esc(f.name)}</span>${f.sample ? `<small>${examples[f.name]}</small>` : ""}</span></button>`,
    )
    .join("");
  $("files")
    .querySelectorAll("button")
    .forEach((b) => (b.onclick = () => load(files[b.dataset.file])));
  $("title").textContent = {
    overview: dataset.survey?.title || "Traffic overview",
    compare: "Compare days",
    roads: "Road view",
    forecast: "Traffic forecast",
    congestion: "Congestion",
    data: "Data explorer",
    sim: "Signal simulation",
  }[page];
  const d = dataset;
  const source = d.survey;
  const dates = unique(d.rows.map((r) => r.date));
  const history = page === "forecast" || page === "compare";
  const daily = d.rows.filter((r) => history || !day || r.date === day);
  const hours =
    !history && d.rate && d.timed ? unique(daily.map((r) => hh(r.hour))) : [];
  if (!hours.includes(rateHour)) rateHour = hours[0] || "";
  const byDay = daily.filter((r) => !rateHour || hh(r.hour) === rateHour);
  const sites = unique(byDay.map((r) => r.j));
  if (!sites.includes(junction)) junction = "";
  const bySite = byDay.filter((r) => !junction || r.j === junction);
  const roads = unique(bySite.map((r) => r.road));
  if (!roads.includes(road)) road = "";
  const byRoad = bySite.filter((r) => !road || r.road === road);
  const segments = unique(byRoad.map((r) => r.segment));
  if (!segments.includes(segment)) segment = "";
  const bySegment = byRoad.filter((r) => !segment || r.segment === segment);
  const arms = unique(bySegment.map((r) => r.s));
  if (!arms.includes(side)) side = "";
  const bySide = bySegment.filter((r) => !side || side === r.s);
  const inspectionHours =
    page === "data" && d.timed && !d.rate
      ? unique(bySide.map((r) => hh(r.hour)))
      : [];
  if (!inspectionHours.includes(inspectionHour)) inspectionHour = "";
  rows = bySide.filter((r) => !inspectionHour || hh(r.hour) === inspectionHour);
  workspaceHeader(source);
  $("filters").innerHTML =
    filter(
      "Date",
      "calendar",
      history ? [] : dates,
      day,
      dates.length > 1 && !d.rate ? "All dates" : "",
      labelDate,
    ) +
    filter("Hour", "clock", hours, rateHour, "") +
    (d.hasJ
      ? filter("Junction", "pin", sites, junction, "All junctions", (v) =>
          /^\d+$/.test(v) ? "Junction " + v : v,
        )
      : "") +
    filter("Road", "road", roads, road, "All roads") +
    filter("Segment", "road", segments, segment, "All segments") +
    filter("Reading", "clock", inspectionHours, inspectionHour, "All hours") +
    filter(
      "Approach",
      "road",
      arms,
      side,
      "All approaches",
      (s) => names[s] || s,
    ) +
    '<span class="pill">CSV validated</span>';
  $("filters").hidden = page === "overview" && isAtlas();
  if ($("Date"))
    $("Date").onchange = (e) => {
      day = e.target.value;
      offset = 0;
      render();
    };
  if ($("Hour"))
    $("Hour").onchange = (e) => {
      rateHour = e.target.value;
      offset = 0;
      render();
    };
  if ($("Junction"))
    $("Junction").onchange = (e) => {
      junction = e.target.value;
      offset = 0;
      render();
    };
  if ($("Road"))
    $("Road").onchange = (e) => {
      road = e.target.value;
      segment = "";
      offset = 0;
      render();
    };
  if ($("Segment"))
    $("Segment").onchange = (e) => {
      segment = e.target.value;
      offset = 0;
      render();
    };
  if ($("Reading"))
    $("Reading").onchange = (e) => {
      inspectionHour = e.target.value;
      offset = 0;
      render();
    };
  if ($("Approach"))
    $("Approach").onchange = (e) => {
      side = e.target.value;
      offset = 0;
      render();
    };
  const warnings = [];
  if (!d.rate && d.timed && rows[0].interval != null) {
    const partial = grouped(
      rows,
      (r) => r.date + "/" + r.hour + "/" + r.link,
    ).filter((group) => !coversHour(group)).length;
    if (partial)
      warnings.push(
        `Incomplete section-hours · ${partial}. Counts remain visible. Only complete hours feed forecasts, congestion estimates and simulation demand.`,
      );
  }
  if (d.pcu && !d.survey)
    warnings.push(
      "PCU inputs. The simulator approximates one passenger car unit as one vehicle. Verify the source and timing assumptions.",
    );
  if (d.repeats)
    warnings.push(
      `Repeated count rows in file · ${fmt(d.repeats)}. They are included in the totals. Check the source for duplicates.`,
    );
  if (!history && d.timed && !d.rate && (day || !rows[0].date)) {
    const hours = new Set(rows.map((r) => r.hour));
    const missing = Math.max(...hours) - Math.min(...hours) + 1 - hours.size;
    const coverage = new Set(rows.map((r) => r.link + ":" + r.hour));
    const links = new Set(rows.map((r) => r.link));
    if (missing)
      warnings.push(
        `Missing hours between the first and last reading · ${missing}. Averages exclude missing hours.`,
      );
    if (coverage.size < links.size * hours.size)
      warnings.push(
        "Some sections have no readings for one or more reported hours. Compare totals with care.",
      );
  }
  if (
    (rows[0].road || rows[0].segment) &&
    new Set(rows.map((r) => r.link)).size > 1
  )
    warnings.push(
      "Counts measure passages. A vehicle can appear on several sections.",
    );
  $("notice").textContent = warnings.join("\n");
  if (page === "overview") overview();
  if (page === "roads") roadView();
  if (page === "compare") compareView();
  if (page === "forecast") forecastView();
  if (page === "congestion") congestionView();
  if (page === "data") explorer();
  if (page === "sim") simulation();
}
function path(points) {
  return points
    .map(([x, y], i) => {
      if (!i) return "M" + x + " " + y;
      const [px, py] = points[i - 1],
        mid = (px + x) / 2;
      return "C" + mid + " " + py + " " + mid + " " + y + " " + x + " " + y;
    })
    .join(" ");
}
function metric(title, value, caption, ico, color, values) {
  const max = Math.max(...values, 1);
  const curve = path(
    values.map((v, i) => [
      (i * 98) / (values.length - 1 || 1),
      32 - (v * 29) / max,
    ]),
  );
  return `<div class="card metric" style="--accent:${color};--tint:${color}13"><div class="k-label"><i>${icon(ico)}</i>${title}</div><div class="value">${esc(value)}</div><div class="caption">${esc(caption)}</div>
 ${values.length > 3 ? `<svg class="spark" viewBox="0 0 100 38" aria-hidden="true"><defs><linearGradient id="${ico}" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".22"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><path d="${curve} L98 38H0Z" fill="url(#${ico})"/><path d="${curve}" stroke="${color}" stroke-width="2" fill="none"/></svg>` : ""}</div>`;
}
function mixChart(mix, sum, hasMix) {
  let cursor = 0;
  const arcs = mix.map(([label, n], i) => {
    const len = sum ? (n / sum) * 100 : 0;
    const arc = `<circle cx="90" cy="90" r="72" stroke="${palette[i]}" pathLength="100" stroke-dasharray="${Math.max(0, len - (mix.length > 1 ? Math.min(0.55, len / 4) : 0))} 100" stroke-dashoffset="-${cursor}"><title>${esc(label)} · ${fmt(n)}</title></circle>`;
    cursor += len;
    return arc;
  });
  return `<section class="card"><h2>${hasMix ? "Vehicle mix" : "Traffic share"}</h2><div class="sub">${hasMix ? "Distribution by vehicle type" : dataset.hasSide ? "Distribution by approach" : "Distribution by location"}</div>
 <div class="ring"><svg width="176" height="176" viewBox="0 0 180 180"><g transform="rotate(-90 90 90)" fill="none" stroke-width="25"><circle cx="90" cy="90" r="72" stroke="#f2f5fa"/>${arcs.join("")}</g></svg><div><strong>${fmt(sum)}</strong><small>${unit()}</small></div></div>
 <div class="legend">${mix.map(([k, n], i) => `<div class="key" title="${fmt(n)} ${unit()}"><span class="dot" style="background:${palette[i]}"></span>${esc(k)}<b>${pct(n, sum)}</b></div>`).join("")}</div></section>`;
}
function insight(ico, title, desc) {
  return `<div class="insight"><i>${icon(ico)}</i><div><h3>${esc(title)}</h3><p>${esc(desc)}</p></div></div>`;
}
function overview() {
  if (hasJunctionFlows()) return junctionOverview();
  const d = dataset;
  const oneSite =
    d.hasSide &&
    !rows[0].road &&
    !rows[0].segment &&
    rows.every((r) => r.j === rows[0].j);
  const siteLabel = oneSite ? (r) => names[r.s] || r.s : locationName;
  const sites = totals(rows, siteLabel);
  const timed = d.timed && !d.rate,
    byDate = !day && rows[0].date;
  const hourly = totals(rows, (r) =>
    byDate ? r.date : timed ? hh(r.hour) : siteLabel(r),
  );
  const peak = hourly[0];
  const series =
    timed || byDate
      ? [...hourly].sort(([a], [b]) => a.localeCompare(b))
      : sites;
  const sum = rows.reduce((n, r) => n + r.n, 0);
  const mixMap = new Map();
  for (const r of rows)
    for (const [k, n] of Object.entries(r.mix))
      mixMap.set(k, (mixMap.get(k) || 0) + n);
  const hasMix = mixMap.size > 0;
  const mix = hasMix ? [...mixMap].sort((a, b) => b[1] - a[1]) : [...sites];
  if (mix.length > 6)
    mix.splice(5, Infinity, [
      "Remaining",
      mix.slice(5).reduce((v, r) => v + r[1], 0),
    ]);
  const section = d.hasSide ? "Approach" : "Location";
  const period = byDate ? "day" : timed ? "hour" : section.toLowerCase();
  const vals = timed || byDate ? series.slice(0, 48).map((x) => x[1]) : [];
  const high = vals.map((n, i) => Math.max(...vals.slice(0, i + 1)));
  const avg = vals.map(
    (n, i) => vals.slice(0, i + 1).reduce((a, b) => a + b, 0) / (i + 1),
  );
  const chartRows = series.slice(0, 60);
  const cards = [
    metric(
      d.rate
        ? "Total demand"
        : rows[0].road || rows[0].segment
          ? "Recorded volume"
          : "Total vehicles",
      fmt(sum),
      d.rate ? unit() : "Across selection",
      "car",
      palette[0],
      vals,
    ),
    metric(
      "Peak " + period,
      sum ? peak[0] : "—",
      fmt(peak[1]) + " " + unit(),
      "clock",
      palette[3],
      high,
    ),
    metric(
      "Average / " + period,
      fmt(sum / series.length),
      unit() + " per " + period,
      "trend",
      palette[1],
      avg,
    ),
    metric(
      d.hasSide ? "Approaches" : "Locations",
      fmt(sites.length),
      d.hasJ
        ? new Set(rows.map((r) => r.j)).size === 1
          ? "1 junction"
          : new Set(rows.map((r) => r.j)).size + " junctions"
        : "Reported locations",
      "road",
      "#f39a28",
      [],
    ),
  ];
  $("view").innerHTML = `<div class="cards">${cards.join("")}</div>
 <div class="split"><section class="card"><div class="chart-head"><div><h2>Traffic volume</h2><div class="sub">${timed || byDate ? "Reported " + unit() + " by " + period : "Demand by " + period + " · " + unit()}${series.length > 60 ? " · first 60" : ""}</div></div>
 <div class="select">${icon("chart", 15)}<select aria-label="Chart type" id="chartType"><option value="line">Line chart</option><option value="bar">Bar chart</option></select></div></div><div class="chart" id="chart"></div></section>
 ${mixChart(mix, sum, hasMix)}</div>
 <div class="split"><section class="card"><div class="row"><h2>${section} breakdown</h2><button class="text-btn" id="details">View data ${icon("arrow", 15)}</button></div>
 <div class="table"><table><thead><tr><th>${section}</th><th>${d.rate ? unit() : "Vehicles"}</th><th>Share</th></tr></thead><tbody>${sites
   .slice(0, 8)
   .map(
     ([k, n]) =>
       `<tr><td>${esc(k)}</td><td>${fmt(n)}</td><td><span class="bar"><span style="width:${sum ? (n / sum) * 100 : 0}%"></span></span>${pct(n, sum)}</td></tr>`,
   )
   .join("")}</tbody></table></div></section>
 <section class="card"><h2>Key insights</h2>
 ${sum ? insight("clock", "Busiest " + period, peak[0] + " accounted for " + pct(peak[1], sum) + " of the selected volume.") + insight("pin", "Highest demand", sites[0][0] + " led with " + fmt(sites[0][1]) + " " + unit() + ".") : insight("car", "Zero volume", "No traffic reported in this selection.")}
 ${insight("table", "Coverage", timed && !byDate ? series.length + " reported hours. Missing hours are excluded." : "Based on " + fmt(rows.length) + " rows in the current selection.")}
 <div class="row"><button id="map" class="text-btn">Road view ${icon("arrow", 15)}</button><button id="compare" class="text-btn">Compare signals ${icon("arrow", 15)}</button></div></section></div>`;
  $("map").onclick = () => go("roads");
  $("details").onclick = () => go("data");
  $("compare").onclick = () => go("sim");
  $("chartType").value = timed || byDate ? chartType : "bar";
  $("chartType").onchange = (e) => {
    chartType = e.target.value;
    draw();
  };
  function draw() {
    chart(chartRows, $("chartType").value === "bar", timed && !byDate);
  }
  draw();
  window.onresize = () => {
    if ($("chart")) draw();
  };
}
function chart(series, bar, timed) {
  const el = $("chart"),
    w = el.clientWidth || 550,
    h = 252,
    left = 48,
    right = w - 20,
    bottom = h - 28;
  const high = Math.max(1, ...series.map((x) => x[1]));
  const base = 10 ** Math.floor(Math.log10(high / 4));
  const step = Math.max(1, Math.ceil(high / 4 / base) * base);
  const dx = (right - left) / Math.max(1, series.length - (bar ? 0 : 1));
  const points = series.map(([, n], i) => [
    left + dx * (i + (bar || series.length === 1 ? 0.5 : 0)),
    bottom - (n / (4 * step)) * (bottom - 15),
  ]);
  let svg =
    '<defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="#3867f7" stop-opacity=".24"/><stop offset="1" stop-color="#3867f7" stop-opacity=".015"/></linearGradient></defs>';
  for (let i = 0; i <= 4; i++) {
    const y = bottom - ((bottom - 15) * i) / 4;
    svg += `<path d="M${left} ${y}H${right}" stroke="#e3e8f2" stroke-dasharray="4 4"/><text x="${left - 10}" y="${y + 4}" text-anchor="end">${fmt(i * step)}</text>`;
  }
  const skip = Math.max(1, Math.ceil((series.length * 55) / (right - left)));
  points.forEach(([x, y], i) => {
    const label = series[i][0].replace("Junction ", "J").replace(" · ", " ");
    if (i % skip === 0)
      svg += `<text x="${x}" y="${h - 4}" text-anchor="middle">${esc(label.length > 9 ? label.slice(0, 7) + "…" : label)}</text>`;
    if (bar)
      svg += `<rect x="${x - Math.min(24, dx * 0.32)}" y="${y}" width="${Math.min(48, dx * 0.64)}" height="${bottom - y}" rx="3" fill="#416ef6"/>`;
  });
  if (!bar) {
    let start = 0;
    for (let i = 1; i <= points.length; i++) {
      if (
        i < points.length &&
        (!timed || parseInt(series[i][0]) === parseInt(series[i - 1][0]) + 1)
      )
        continue;
      const group = points.slice(start, i),
        curve = path(group);
      svg += `<path d="${curve} L${group.at(-1)[0]} ${bottom}H${group[0][0]}Z" fill="url(#area)"/><path d="${curve}" stroke="#3867f7" stroke-width="3" fill="none"/>`;
      if (group.length === 1)
        svg += `<circle cx="${group[0][0]}" cy="${group[0][1]}" r="4" fill="#3867f7"/>`;
      start = i;
    }
  }
  el.innerHTML = `<svg height="${h}" role="img" aria-label="Traffic volume chart">${svg}<g id="marker"></g></svg><div class="tip" hidden></div>`;
  function highlight(i, hover) {
    const [x, y] = points[i],
      tip = el.querySelector(".tip");
    $("marker").innerHTML =
      `<path d="M${x} ${y}V${bottom}" stroke="#6389fc" stroke-dasharray="4 3"/><circle cx="${x}" cy="${y}" r="5" fill="#3867f7" stroke="white" stroke-width="2"/>`;
    tip.hidden = !hover;
    tip.textContent = series[i][0] + " · " + fmt(series[i][1]) + " " + unit();
    tip.style.left =
      Math.max(0, Math.min(w - tip.offsetWidth, x - tip.offsetWidth / 2)) +
      "px";
    tip.style.top = Math.max(0, y - 47) + "px";
  }
  el.onpointermove = (e) => {
    const x = e.clientX - el.getBoundingClientRect().left;
    highlight(
      Math.max(
        0,
        Math.min(points.length - 1, Math.round((x - points[0][0]) / dx)),
      ),
      true,
    );
  };
  el.onpointerleave = () =>
    highlight(
      series.findIndex((x) => x[1] === Math.max(...series.map((s) => s[1]))),
      false,
    );
  el.onpointerleave();
}
function readingTime(r) {
  if (r.hour == null) return "";
  const time =
    r.seconds == null
      ? hh(r.hour)
      : [r.hour, Math.floor(r.seconds / 60), r.seconds % 60]
          .map((x) => String(x).padStart(2, "0"))
          .join(":");
  return [r.date, time].filter(Boolean).join(" ");
}
function recordColumns() {
  const first = rows[0];
  const columns = [["Line", (r) => r.row]];
  if (dataset.timed) columns.push(["Date / time", readingTime]);
  if (first.interval != null) columns.push(["Minutes", (r) => r.interval]);
  columns.push(["Approach", locationName], [unit(), (r) => r.n]);
  if (dataset.layouts[first.link].lanes != null)
    columns.push(["Lanes", (r) => dataset.layouts[r.link].lanes]);
  if (first.turns)
    movements.forEach((label, i) => columns.push([label, (r) => r.turns[i]]));
  if (first.speed != null) columns.push(["Speed (km/h)", (r) => r.speed]);
  if (first.free != null) columns.push(["Free flow (km/h)", (r) => r.free]);
  if (first.capacity != null)
    columns.push([
      "Capacity (" + (dataset.pcu ? "PCU/h" : "veh/h") + ")",
      (r) => r.capacity,
    ]);
  if (rows.some((r) => Object.keys(r.mix).length))
    columns.push([
      "Classes",
      (r) =>
        Object.entries(r.mix)
          .map(([k, v]) => k + " " + fmt(v))
          .join(" · "),
    ]);
  return columns;
}
function matching(columns = recordColumns()) {
  const needle = query.trim().toLowerCase();
  const found = needle
    ? rows.filter((r) =>
        [locationName(r), readingTime(r), r.s, ...Object.keys(r.mix)]
          .join(" ")
          .toLowerCase()
          .includes(needle),
      )
    : rows;
  const sort = columns.find(([label]) => label === sortKey);
  if (!sort) return found;
  const key = sort[1],
    order = descending ? -1 : 1;
  const collator = new Intl.Collator("en", { numeric: true });
  return found
    .map((r) => [r, key(r)])
    .sort(
      ([, a], [, b]) =>
        order * (typeof a === "number" ? a - b : collator.compare(a, b)),
    )
    .map(([r]) => r);
}
function explorer() {
  $("view").innerHTML =
    `<section class="card explorer"><div class="row"><h2>Source rows</h2><input type="search" placeholder="Search location, time or class" aria-label="Search rows" id="search"></div><div id="records"></div></section>`;
  $("search").value = query;
  $("search").oninput = (e) => {
    offset = 0;
    query = e.target.value;
    records();
  };
  records();
}
function records() {
  const columns = recordColumns();
  const found = matching(columns);
  const body = found
    .slice(offset, offset + 15)
    .map(
      (r) =>
        `<tr>${columns
          .map(([, get]) => {
            const value = get(r);
            return `<td>${typeof value === "number" ? fmt(value) : esc(value || "—")}</td>`;
          })
          .join("")}</tr>`,
    )
    .join("");
  const head = columns
    .map(([label], i) => {
      const active = label === sortKey;
      return `<th aria-sort="${active ? (descending ? "descending" : "ascending") : "none"}"><button data-sort="${i}">${esc(label)} ${active ? (descending ? "↓" : "↑") : "↕"}</button></th>`;
    })
    .join("");
  $("records").innerHTML =
    `<div class="table"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
    ${found.length ? "" : '<p class="no-results">No rows match this search. Try another location, time or vehicle class.</p>'}
    <div class="row pages"><small>${found.length ? offset + 1 : 0}–${Math.min(offset + 15, found.length)} of ${fmt(found.length)}</small><div class="actions"><button id="prev" ${!offset ? "disabled" : ""}>Previous</button><button id="next" ${offset + 15 >= found.length ? "disabled" : ""}>Next</button></div></div>`;
  document.querySelectorAll("[data-sort]").forEach(
    (b) =>
      (b.onclick = () => {
        const key = columns[b.dataset.sort][0];
        descending = sortKey === key && !descending;
        sortKey = key;
        offset = 0;
        records();
        document.querySelector(`[data-sort="${b.dataset.sort}"]`).focus();
      }),
  );
  $("prev").onclick = () => {
    offset -= 15;
    records();
  };
  $("next").onclick = () => {
    offset += 15;
    records();
  };
}

const resultFields = [
  "Controller",
  "Trips",
  "Avg wait (s)",
  "Max wait (s)",
  "Ambulance (s)",
  "Refused",
];
let scenario = null;
function simulation(classic = false) {
  scenario = null;
  const d = dataset;
  if (d.survey && current.name !== "iskcon.csv") {
    dataHelp(
      "Choose junction demand",
      "This study does not identify incoming vehicle flows for a junction. Use the four ISKCON approaches to compare layouts.",
    );
    return;
  }
  if (!day && rows[0].date) {
    $("view").innerHTML =
      '<section class="card">Select a single date above to compare signals.</section>';
    return;
  }
  const custom = rows.some(
    (r) =>
      r.turns ||
      r.road ||
      r.segment ||
      d.layouts[r.link].points ||
      d.layouts[r.link].bearing !== null ||
      d.layouts[r.link].lanes !== null ||
      !Object.hasOwn(names, r.s),
  );
  if (custom && !classic) {
    junctionEditor(
      Boolean(d.survey) ||
        (Boolean(rows[0].turns) &&
          rows.every((r) => Object.hasOwn(names, r.s))),
    );
    return;
  }
  const peak = totals(rows, (r) => r.hour)[0][0];
  const single = d.config.single || unique(rows.map((r) => r.j)).length === 1;
  $("view").innerHTML =
    `<div class="report-head"><h2>Classic controllers</h2><button id="customJunction">${icon("sliders")} Custom junction & roundabout</button></div>
    <form class="card" id="setup"><div class="row"><h2>Demand scenario</h2><span class="badge">Simulation only</span></div>
 <p class="sub">Check each input before running. ${d.rate ? "Hourly rates from the CSV." : d.timed ? "The busiest clock hour is selected first. Use only complete hours or edit the rates." : "Counts have no time coverage. Enter hourly rates manually."} No missing rates are filled automatically.</p>
 <div class="actions"><select id="layout" aria-label="Network layout"><option value="single">Single junction</option><option value="grid">2 × 2 grid</option></select>
 ${
   d.timed
     ? `<select id="hour" aria-label="Hour">${unique(rows.map((r) => r.hour))
         .map(
           (h) =>
             `<option value="${h}" ${h === peak ? "selected" : ""}>${hh(h)}</option>`,
         )
         .join("")}</select>`
     : ""
 }</div>
 <div id="rates"></div><h3>Signal settings · seconds</h3><div class="fields">
 ${["N/S through", "N/S right", "E/W through", "E/W right", "Headway"].map((name, i) => `<label>${name}<input required type="number" min="${i === 4 ? 1 : 5}" max="${i === 4 ? 10 : 180}" name="t${i}" value="${i === 4 ? d.config.headway : d.config.fixed[i]}"></label>`).join("")}</div>
 <p class="sub">10 seeded runs × 3,000 seconds per controller. Vehicle mix, turns and arrivals are synthetic. Comparisons are for exploration only.</p>
 <button class="primary" id="run">Run comparison ${icon("arrow")}</button></form><div id="result"></div>`;
  $("customJunction").onclick = () => junctionEditor(true);
  $("layout").value = single ? "single" : "grid";
  function clear() {
    scenario = null;
    $("result").innerHTML = "";
  }
  function rates() {
    clear();
    const one = $("layout").value === "single";
    const keys = one
      ? ["1N", "1E", "1S", "1W"]
      : ["1N", "1W", "2N", "2E", "3S", "3W", "4S", "4E"];
    const values = {};
    let ignored = 0;
    const subset = rows.filter((r) => !d.timed || r.hour === +$("hour").value);
    const partial = incompleteLinks(subset, d.rate);
    for (const r of subset) {
      const k = (one ? "1" : r.j) + r.s;
      if (
        !keys.includes(k) ||
        partial.has(r.link) ||
        (!d.rate && !d.timed) ||
        (one && uniqueSites > 1)
      ) {
        ignored++;
        continue;
      }
      values[k] = (values[k] || 0) + r.n;
    }
    $("rates").innerHTML =
      `<p class="sub">Vehicles per hour · 0–3,600 per external approach</p>${ignored ? `<div class="warn">${ignored} rows could not be mapped. Select one junction, check directions or supply rates manually.</div>` : ""}<div class="fields">${keys.map((k) => `<label>${one ? "" : "J" + k[0] + " · "}${names[k[1]]}<input type="number" min="0" max="3600" required name="${k}" placeholder="Required" value="${values[k] ?? ""}"></label>`).join("")}</div>`;
  }
  const uniqueSites = unique(rows.map((r) => r.j)).length;
  $("layout").onchange = rates;
  if ($("hour")) $("hour").onchange = rates;
  rates();
  const form = $("setup");
  let revision = 0;
  form.oninput = () => {
    revision++;
    clear();
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const rev = revision,
      button = $("run");
    const input = Object.fromEntries(new FormData(form));
    const body = {
      single: $("layout").value === "single",
      rates: Object.fromEntries(
        Object.entries(input).filter(([k]) => !k.startsWith("t")),
      ),
      fixed: [input.t0, input.t1, input.t2, input.t3],
      headway: input.t4,
    };
    button.disabled = true;
    button.textContent = "Running…";
    try {
      const result = await post("/compare", JSON.stringify(body));
      if (!form.isConnected || revision !== rev) return;
      scenario = { body, result };
      $("result").innerHTML =
        `<section class="card"><h2>Simulated outcomes</h2><p class="sub">Trips and refusals are averages per run. Wait is per completed trip. Maximum is the worst recorded wait across seeds. Ambulance wait is per junction.</p><div class="table"><table><thead><tr>${resultFields.map((h) => "<th>" + h + "</th>").join("")}</tr></thead><tbody>${result.map((row) => "<tr>" + row.map((x, i) => "<td>" + (i ? fmt(x) : esc(x)) + "</td>").join("") + "</tr>").join("")}</tbody></table></div></section>`;
      $("result").scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (err) {
      if (form.isConnected && revision === rev)
        $("result").innerHTML =
          '<div class="warn">' + esc(err.message) + "</div>";
    } finally {
      button.disabled = false;
      button.textContent = "Run comparison";
    }
  };
}
function download(name, records) {
  const csv = records
    .map((row) =>
      row
        .map((x) => {
          let s = String(x ?? "");
          if (typeof x !== "number" && /^[=+@\-\t\r]/.test(s)) s = "'" + s;
          return '"' + s.replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$("export").onclick = () => {
  if (!dataset) return;
  const data =
    page === "data"
      ? matching()
      : page === "roads" && mapHour !== ""
        ? rows.filter((r) => r.hour === mapHour)
        : rows;
  modal(
    "Export results",
    `<p>Export ${fmt(data.length)} source rows${page === "roads" && mapHour !== "" ? " for " + hh(mapHour) : ""} across the filtered sections, or print the current view as a PDF.</p>
 <div class="actions"><button id="csv" class="primary" ${data.length ? "" : "disabled"}>Export CSV</button><button id="print">Print / PDF</button></div>
 ${page === "sim" && scenario ? '<p><button id="outcomes">Export comparison</button></p>' : ""}`,
  );
  $("print").onclick = () => {
    dialog.close();
    window.print();
  };
  $("csv").onclick = () => {
    const records = [
      [
        "junction",
        "side",
        "date",
        rows[0].interval != null ? "time" : "hour",
        dataset.pcu ? "pcu_hr" : dataset.rate ? "vehicles_per_hour" : "count",
        "vehicle_type",
        "source_line",
        "road",
        "segment_id",
        "lanes",
        "bearing",
        "geometry",
        "speed_kmh",
        "free_flow_kmh",
        dataset.pcu ? "capacity_pcu_hr" : "capacity_vph",
        "interval_minutes",
        "left_vph",
        "through_vph",
        "right_vph",
      ],
    ];
    for (const r of data) {
      const entries = Object.entries(r.mix);
      const layout = dataset.layouts[r.link];
      for (const [kind, n] of entries.length
        ? entries
        : [["Unclassified", r.n]])
        records.push([
          r.j,
          r.s,
          r.date.replace(/^Day /, ""),
          r.seconds == null
            ? r.hour
            : [r.hour, Math.floor(r.seconds / 60), r.seconds % 60]
                .map((x) => String(x).padStart(2, "0"))
                .join(":"),
          n,
          kind,
          r.row,
          r.road,
          r.segment,
          layout.lanes,
          layout.bearing,
          layout.points
            ? "LINESTRING (" +
              layout.points.map((p) => p.join(" ")).join(", ") +
              ")"
            : "",
          r.speed,
          r.free,
          r.capacity,
          r.interval,
          ...(r.turns || []),
        ]);
    }
    const keep = records[0].map(
      (_, i) =>
        ![
          !dataset.hasJ ? 0 : -1,
          !dataset.hasSide ? 1 : -1,
          !rows[0].date ? 2 : -1,
          !dataset.timed ? 3 : -1,
          !rows[0].road ? 7 : -1,
          !rows[0].segment ? 8 : -1,
          dataset.layouts[0].lanes === null ? 9 : -1,
          dataset.layouts[0].bearing === null ? 10 : -1,
          !dataset.layouts[0].points ? 11 : -1,
          !Object.hasOwn(rows[0], "speed") ? 12 : -1,
          !Object.hasOwn(rows[0], "free") ? 13 : -1,
          !Object.hasOwn(rows[0], "capacity") ? 14 : -1,
          !Object.hasOwn(rows[0], "interval") ? 15 : -1,
          ...(rows[0].turns ? [] : [16, 17, 18]),
        ].includes(i),
    );
    const output = records.map((r) => r.filter((_, i) => keep[i]));
    if (dataset.survey)
      output.unshift([
        "# Adapted traffic data · " +
          dataset.survey.title +
          " · " +
          dataset.survey.credit +
          " · " +
          dataset.survey.url,
      ]);
    if (dataset.osm && dataset.layouts[0].points)
      output.unshift([
        "# Geometry © OpenStreetMap contributors, https://www.openstreetmap.org/copyright · ODbL 1.0 https://opendatacommons.org/licenses/odbl/1-0/",
      ]);
    download("flux-traffic.csv", output);
    dialog.close();
  };
  if ($("outcomes"))
    $("outcomes").onclick = () => {
      const { body, result } = scenario;
      download("flux-simulation.csv", [
        resultFields,
        ...result,
        [],
        ["Approach", "Vehicles per hour"],
        ...Object.entries(body.rates),
        ["Headway", body.headway],
        ["Fixed green seconds", ...body.fixed],
      ]);
      dialog.close();
    };
};
