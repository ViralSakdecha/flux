// All calculations use the selected source sections. Empty hours remain missing.
function grouped(records, key) {
  const result = new Map();
  for (const r of records) {
    const k = key(r);
    if (!result.has(k)) result.set(k, []);
    result.get(k).push(r);
  }
  return [...result.values()];
}
const dateShift = (date, days) =>
  new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
const weekday = (date) => new Date(date).getUTCDay();
// Multiple class rows may describe the same interval. Count that time only once.
function coversHour(records) {
  const spans = new Map();
  for (const r of records) {
    if (r.interval == null) continue;
    const start = r.seconds ?? 0;
    const end = start + r.interval * 60;
    if (spans.has(start) && spans.get(start) !== end) return false;
    spans.set(start, end);
  }
  if (!spans.size) return true;
  let cursor = 0;
  for (const [start, end] of [...spans].sort((a, b) => a[0] - b[0])) {
    if (start !== cursor) return false;
    cursor = end;
  }
  return cursor === 3600;
}

function incompleteLinks(records, rate) {
  if (rate || !records.length || records[0].interval == null) return new Set();
  return new Set(
    grouped(records, (r) => r.link)
      .filter((link) => !coversHour(link))
      .map((link) => link[0].link),
  );
}
function quantile(sorted, q) {
  const index = (sorted.length - 1) * q;
  const lo = Math.floor(index);
  return sorted[lo] + (index - lo) * (sorted[Math.ceil(index)] - sorted[lo]);
}

// A separate benchmark for short surveys. Keep the last 24 clock hours out
// of both training windows, even when the survey starts at midday.
function compareRecentHours(slots, end, lastHour) {
  const last = Date.parse(end) + lastHour * 3600000;
  const window = new Map();
  for (const [hour, slot] of slots.entries()) {
    for (const { date, value } of slot) {
      const age = (last - Date.parse(date)) / 3600000 - hour;
      if (age >= 0 && age < 72) window.set(age, value);
    }
  }
  if (window.size !== 72) return null;
  const rows = [];
  let previousError = 0,
    averageError = 0;
  for (let age = 23; age >= 0; age--) {
    const time = new Date(last - age * 3600000);
    const actual = window.get(age);
    const previous = window.get(age + 24);
    const average = (previous + window.get(age + 48)) / 2;
    previousError += Math.abs(actual - previous);
    averageError += Math.abs(actual - average);
    rows.push({
      date: time.toISOString().slice(0, 10),
      hour: time.getUTCHours(),
      actual,
      previous,
      average,
    });
  }
  return {
    rows,
    previousMAE: previousError / 24,
    averageMAE: averageError / 24,
  };
}

function trafficForecast(records, days = 7, rate = false) {
  if (
    !records.length ||
    records.some((r) => !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || r.hour === null)
  )
    return null;
  const count = new Set(records.map((r) => r.link)).size;
  const dates = [...new Set(records.map((r) => r.date))].sort();
  const end = dates.at(-1);
  if (dates.length < 3 || end > "9999-12-24") return null;
  const slots = Array.from({ length: 24 }, () => []);
  let omitted = 0;
  for (const hour of grouped(records, (r) => r.date + "T" + r.hour)) {
    if (
      new Set(hour.map((r) => r.link)).size !== count ||
      incompleteLinks(hour, rate).size
    ) {
      omitted++;
      continue;
    }
    const r = hour[0];
    slots[r.hour].push({
      date: r.date,
      day: weekday(r.date),
      records: hour,
      value: hour.reduce((n, r) => n + r.n, 0),
    });
  }
  function estimate(target, history) {
    const same = history.filter((r) => r.day === weekday(target));
    const pool = same.length >= 3 ? same : history;
    if (pool.length < 3) return null;
    const values = pool.map((x) => x.value).sort((a, b) => a - b);
    return {
      estimate: Math.round(quantile(values, 0.5)),
      low: Math.floor(quantile(values, 0.1)),
      high: Math.ceil(quantile(values, 0.9)),
      support: pool.length,
      method: pool === same ? "Same weekday" : "All days",
    };
  }
  let error = 0,
    tested = 0;
  for (const slot of slots) {
    const actual = slot.find((x) => x.date === end);
    const prediction = estimate(
      end,
      slot.filter((x) => x.date < end),
    );
    if (actual && prediction) {
      error += Math.abs(actual.value - prediction.estimate);
      tested++;
    }
  }
  const forecasts = Array.from({ length: days }, (_, i) => {
    const date = dateShift(end, i + 1);
    const values = [];
    slots.forEach((slot, hour) => {
      const prediction = estimate(date, slot);
      if (prediction) values.push({ hour, ...prediction });
    });
    return { date, values };
  });
  return {
    start: dates[0],
    end,
    recent: compareRecentHours(
      slots,
      end,
      records.reduce((h, r) => (r.date === end ? Math.max(h, r.hour) : h), 0),
    ),
    days: dates.length,
    mae: tested ? error / tested : null,
    tested,
    omitted,
    forecasts,
    demand(date, forecast) {
      const pool = slots[forecast.hour].filter(
        (s) => forecast.method !== "Same weekday" || s.day === weekday(date),
      );
      return distributeDemand(
        pool.flatMap((s) => s.records),
        forecast.estimate,
        date,
      );
    },
  };
}

function recentReport(recent) {
  if (!recent) return "";
  const time = (r) => labelDate(r.date) + " " + hh(r.hour);
  return `<section class="card" id="recentCheck">
    <div class="report-head"><h2>Last 24 hours · baseline comparison</h2><button id="recentCSV">${icon("down")} Comparison CSV</button></div>
    <p class="sub">Tested ${time(recent.rows[0])} through ${time(recent.rows.at(-1))}. Each estimate uses the same clock hour on earlier days. This checks two simple alternatives separately from the seven-day forecast.</p>
    <div class="baseline-stats">
      <div>Previous day<strong>${fmt(recent.previousMAE)} ${unit()}</strong>mean absolute error per hour</div>
      <div>Average of previous two days<strong>${fmt(recent.averageMAE)} ${unit()}</strong>mean absolute error per hour</div>
    </div>
    <details><summary>Compare all 24 hours</summary>
    ${reportTable(
      ["Date", "Hour", "Observed", "Previous day", "Two-day average"],
      recent.rows.map((r) => [
        r.date,
        hh(r.hour),
        fmt(r.actual),
        fmt(r.previous),
        fmt(r.average),
      ]),
    )}
    </details>
    </section>`;
}

// Keep the integer forecast total when allocating it by historical flow share.
function distributeDemand(records, total, date) {
  const volume = records.reduce((sum, r) => sum + r.n, 0);
  const links = grouped(records, (r) => r.link).map((group) => {
    const value = volume
      ? (group.reduce((sum, r) => sum + r.n, 0) / volume) * total
      : 0;
    const { j, s, link, road, segment, hour } = group[0];
    // Average movement rates over the same historical hours as the forecast.
    const dates = group[0].turns && new Set(group.map((r) => r.date)).size;
    const turns =
      dates &&
      [0, 1, 2].map((i) => group.reduce((n, r) => n + r.turns[i], 0) / dates);
    return {
      j,
      s,
      link,
      road,
      segment,
      hour,
      date,
      n: Math.floor(value),
      fraction: value % 1,
      turns,
    };
  });
  const remaining = total - links.reduce((sum, r) => sum + r.n, 0);
  for (const r of [...links]
    .sort((a, b) => b.fraction - a.fraction)
    .slice(0, remaining))
    r.n++;
  return links;
}

function sectionConditions(records, rate, confirmHour = false) {
  return grouped(records, (r) => r.date + "/" + r.hour + "/" + r.link).map(
    (group) => {
      const r = group[0],
        n = group.reduce((s, x) => s + x.n, 0);
      const base = { r, n };
      if (
        group.some(
          (x) => x.speed == null || x.free == null || x.capacity == null,
        )
      )
        return { ...base, state: "Missing inputs" };
      if (group.some((x) => x.capacity !== r.capacity || x.free !== r.free))
        return { ...base, state: "Conflicting inputs" };
      if (!rate && !coversHour(group))
        return { ...base, state: "Incomplete hour" };
      if (!rate && !confirmHour && group.some((x) => x.interval == null))
        return { ...base, state: "Check interval" };
      const speed = n ? group.reduce((s, x) => s + x.n * x.speed, 0) / n : null;
      const ratio = speed === null ? null : speed / r.free;
      const load = n / r.capacity;
      // Screening thresholds are heuristics, not traffic engineering standards.
      const state =
        n === 0
          ? "No volume"
          : ratio < 0.5
            ? "Severe slowdown"
            : ratio < 0.8
              ? "Slow"
              : load >= 1
                ? "At capacity"
                : load >= 0.85
                  ? "High demand"
                  : "Flowing";
      return { ...base, speed, ratio, load, state };
    },
  );
}

// Require the same set of sections in each clock hour, even if an entire
// section is absent on one date. Preserve observed zero separately from gaps.
function compareDays(records, from, to) {
  const selected =
    from === to ? [] : records.filter((r) => r.date === from || r.date === to);
  const sections = new Set(selected.map((r) => r.link)).size;
  const totals = new Map();
  for (const group of grouped(selected, (r) => r.date + "/" + r.hour)) {
    const links = grouped(group, (r) => r.link);
    if (links.length !== sections || !links.every(coversHour)) continue;
    totals.set(
      group[0].date + "/" + group[0].hour,
      group.reduce((sum, r) => sum + r.n, 0),
    );
  }
  const hours = Array.from({ length: 24 }, (_, hour) => {
    const before = totals.get(from + "/" + hour) ?? null;
    const after = totals.get(to + "/" + hour) ?? null;
    return {
      hour,
      before,
      after,
      delta: before == null || after == null ? null : after - before,
    };
  });
  const matched = hours.filter((h) => h.delta != null);
  const before = matched.reduce((n, h) => n + h.before, 0);
  const after = matched.reduce((n, h) => n + h.after, 0);
  return {
    hours,
    matched,
    before,
    after,
    sections,
    percent: before ? ((after - before) * 100) / before : null,
    assumed: selected.some((r) => r.interval == null),
  };
}

function dataHelp(title, copy) {
  const real = {
    compare: "jashoda.csv",
    forecast: "jashoda.csv",
    congestion: "cameras.csv",
    sim: "iskcon.csv",
  }[page];
  $("view").innerHTML =
    `<section class="card missing-data"><i>${icon("chart", 30)}</i><h2>${title}</h2><p>${copy}</p><div class="actions"><button class="primary" id="useSurvey">Open ${surveys[real].title}</button><button id="useHistory">Synthetic demo</button><button id="formatGuide">CSV guide</button></div></section>`;
  $("useSurvey").onclick = () =>
    load(
      files.find((f) => f.sample && f.name === real),
      page,
    );
  $("useHistory").onclick = () =>
    load(
      files.find((f) => f.sample && f.name === "history.csv"),
      page,
    );
  $("formatGuide").onclick = () => $("guide").click();
}
function statsCard(label, value, note) {
  return `<section class="card metric"><div class="k-label">${esc(label)}</div><div class="value">${esc(value)}</div><div class="caption">${esc(note)}</div></section>`;
}
function reportTable(headers, records) {
  return `<div class="table"><table><thead><tr>${headers.map((h) => "<th>" + esc(h) + "</th>").join("")}</tr></thead><tbody>${records.map((row) => "<tr>" + row.map((v) => "<td>" + esc(v) + "</td>").join("") + "</tr>").join("")}</tbody></table></div>`;
}
function forecastView() {
  const data = trafficForecast(rows, 7, dataset.rate);
  if (!data || !data.forecasts[0].values.length) {
    dataHelp(
      "Add dated traffic history",
      "Use ISO dates and at least three days with readings for the same clock hour on every selected section. The Jashoda Nagar survey covers 72 consecutive hours.",
    );
    return;
  }
  const headers = [
    "Date",
    "Hour",
    "Estimate",
    "Historical P10",
    "Historical P90",
    "Days used",
    "Source",
    "Unit",
  ];
  const output = data.forecasts.flatMap((f) =>
    f.values.map((v) => [
      f.date,
      hh(v.hour),
      v.estimate,
      v.low,
      v.high,
      v.support,
      v.method,
      unit(),
    ]),
  );
  $("view").innerHTML =
    `<section class="card report-head"><div><h2>Next seven days</h2><p class="sub">${data.days} observed dates · ${labelDate(data.start)} – ${labelDate(data.end)} · Uses all dates for the selected sections</p></div><div class="actions"><select id="targetDate" aria-label="Forecast date">${data.forecasts.map((f, i) => `<option value="${i}">${labelDate(f.date)}</option>`).join("")}</select><button id="forecastCSV">${icon("down")} Forecast CSV</button></div></section><div id="prediction"></div>`;
  $("forecastCSV").onclick = () =>
    download("flux-forecast.csv", [headers, ...output]);
  function show() {
    const f = data.forecasts[+$("targetDate").value];
    const peak = f.values.reduce((a, b) => (a.estimate >= b.estimate ? a : b));
    const total = f.values.reduce((n, v) => n + v.estimate, 0);
    const links = new Set(rows.map((r) => r.link)).size;
    const eligible =
      !dataset.pcu &&
      links >= 2 &&
      links <= 16 &&
      new Set(rows.map((r) => r.j)).size === 1;
    $("prediction").innerHTML = `<div class="cards">
    ${statsCard(dataset.rate ? "Mean predicted rate" : "Expected volume", fmt(dataset.rate ? total / f.values.length : total), unit() + " · reported hours only")}
    ${statsCard("Peak estimate", hh(peak.hour), fmt(peak.estimate) + " " + unit())}
    ${statsCard("Forecast coverage", f.values.length + " / 24", "hours with enough history")}
    ${statsCard("Mean absolute error", data.mae === null ? "—" : fmt(data.mae), data.tested ? unit() + " · " + data.tested + " held-out hours" : "Additional history needed")}</div>
    <div class="split"><section class="card"><h2>Hourly prediction</h2><p class="sub">${labelDate(f.date)} · ${unit()}</p><div class="chart" id="chart"></div></section>
    <section class="card"><h2>How to read this</h2>${insight("calendar", "Historical median", "At least three matching weekdays are used when available. Otherwise the model uses all supported dates at this hour.")}${insight("chart", "Observed range", "P10–P90 shows variation in the historical observations. Actual traffic may fall outside it.")}${insight("clock", "Accuracy check", data.tested ? "The model held out " + labelDate(data.end) + " and used only earlier dates to estimate that day. Missing sections are excluded from training hours." : "No hour on the last date has three earlier complete observations. More history is needed to measure forecast error.")}</section></div>
    ${data.omitted ? `<p class="warn">Excluded ${fmt(data.omitted)} incomplete time slots across the selected history.</p>` : ""}
    ${recentReport(data.recent)}
    ${eligible ? `<section class="card report-head"><div><h2>Simulate forecast demand</h2><p class="sub">Use the forecast total and historical shares for each approach.</p></div><div class="actions"><select id="modelHour" aria-label="Forecast hour">${f.values.map((v) => `<option value="${v.hour}" ${v === peak ? "selected" : ""}>${hh(v.hour)} · ${fmt(v.estimate)}</option>`).join("")}</select><button class="primary" id="modelDemand">Review junction</button></div></section><div id="forecastExperiment"></div>` : ""}
    <section class="card"><h2>Hourly estimates</h2>${reportTable(
      headers.slice(1, -1),
      output.filter((x) => x[0] === f.date).map((x) => x.slice(1, -1)),
    )}</section>`;
    if (data.recent)
      $("recentCSV").onclick = () =>
        download("flux-baseline-check.csv", [
          [
            "Date",
            "Hour",
            "Observed",
            "Previous day",
            "Two-day average",
            "Absolute error (previous day)",
            "Absolute error (two-day average)",
            "Unit",
          ],
          ...data.recent.rows.map((r) => [
            r.date,
            hh(r.hour),
            r.actual,
            r.previous,
            r.average,
            Math.abs(r.actual - r.previous),
            Math.abs(r.actual - r.average),
            unit(),
          ]),
        ]);
    if (eligible) {
      $("modelHour").onchange = () => {
        $("forecastExperiment").replaceChildren();
      };
      $("modelDemand").onclick = () => {
        const prediction = f.values.find(
          (x) => x.hour === +$("modelHour").value,
        );
        junctionEditor(false, data.demand(f.date, prediction));
        $("forecastExperiment").scrollIntoView({ behavior: "smooth" });
      };
    }
    const draw = () =>
      chart(
        f.values.map((v) => [hh(v.hour), v.estimate]),
        true,
        true,
      );
    draw();
    window.onresize = () => {
      if (page === "forecast" && $("chart")) draw();
    };
  }
  $("targetDate").onchange = show;
  show();
}
function congestionView() {
  if (
    !["speed", "free", "capacity"].every((k) => Object.hasOwn(rows[0], k)) ||
    (!dataset.timed && !dataset.rate)
  ) {
    dataHelp(
      "Add speed and capacity readings",
      "Include speed_kmh and free_flow_kmh for each section. Use capacity_vph with hourly vehicle counts or rates, or capacity_pcu_hr with pcu_hr. Keep both rates in the same unit.",
    );
    return;
  }
  const confirm = !dataset.rate && rows.some((r) => r.interval == null);
  $("view").innerHTML =
    `<section class="card report-head"><div><h2>Section conditions</h2><p class="sub">Compare measured speeds with free flow and hourly demand with section capacity.</p></div><button id="conditionCSV">${icon("down")} Conditions CSV</button></section>
  ${confirm ? '<label class="warn confirm"><input type="checkbox" id="confirmHour"> I verified that each section and hour has a full 60 minutes of counts, including any subintervals.</label>' : ""}
  <div id="conditions"></div>`;
  function draw() {
    const all = sectionConditions(
      rows,
      dataset.rate,
      $("confirmHour")?.checked,
    );
    const valid = all.filter((x) => x.load !== undefined);
    const slow = valid.filter((x) => x.ratio !== null && x.ratio < 0.8);
    const saturated = valid.filter((x) => x.load >= 1);
    const sorted = all.sort(
      (a, b) =>
        (a.ratio ?? Infinity) - (b.ratio ?? Infinity) ||
        (b.load ?? 0) - (a.load ?? 0),
    );
    const headers = [
      "Section",
      ...(rows[0].date ? ["Date"] : []),
      ...(dataset.timed ? ["Hour"] : []),
      dataset.pcu ? "PCU/h" : "Vehicles/h",
      "Speed km/h",
      "Free km/h",
      dataset.pcu ? "Capacity PCU/h" : "Capacity/h",
      "V/C",
      "Status",
    ];
    const results = sorted.map((x) => [
      locationName(x.r),
      ...(rows[0].date ? [x.r.date] : []),
      ...(dataset.timed ? [hh(x.r.hour)] : []),
      x.load === undefined ? "" : x.n,
      x.speed == null ? "" : +x.speed.toFixed(1),
      x.r.free ?? "",
      x.r.capacity ?? "",
      x.load === undefined ? "" : +x.load.toFixed(3),
      x.state,
    ]);
    $("conditions").innerHTML =
      `<div class="cards">${statsCard("Evaluated", fmt(valid.length) + " / " + fmt(all.length), dataset.timed ? "section and hour pairs" : "site readings")}${statsCard("Slow readings", fmt(slow.length), "below 80% of free flow")}${statsCard("Severe slowdowns", fmt(slow.filter((x) => x.ratio < 0.5).length), "below 50% of free flow")}${statsCard("At or over capacity", fmt(saturated.length), "volume / capacity ≥ 1")}</div>
    <section class="card"><div class="row"><h2>${dataset.timed ? "Hourly conditions" : "Site conditions"}</h2><select id="conditionFilter" aria-label="Filter conditions"><option value="">All readings</option>${unique(
      all.map((x) => x.state),
    )
      .map((s) => `<option>${s}</option>`)
      .join("")}</select></div>
    <p class="sub">Screening estimates. Low speeds can have several causes. At normal speeds, 85% of capacity flags high demand and 100% flags capacity pressure. Zero volume has no speed assessment.</p>
    <div id="readings"></div></section>`;
    let index = 0;
    function list() {
      const state = $("conditionFilter").value,
        output = state ? results.filter((v) => v.at(-1) === state) : results;
      $("conditionCSV").onclick = () =>
        download("flux-conditions.csv", [headers, ...output]);
      $("readings").innerHTML =
        reportTable(headers, output.slice(index, index + 20)) +
        `<div class="row pages"><small>${index + 1}–${Math.min(output.length, index + 20)} of ${output.length}</small><div class="actions"><button id="earlier" ${!index ? "disabled" : ""}>Previous</button><button id="later" ${index + 20 >= output.length ? "disabled" : ""}>Next</button></div></div>`;
      $("earlier").onclick = () => {
        index -= 20;
        list();
      };
      $("later").onclick = () => {
        index += 20;
        list();
      };
    }
    $("conditionFilter").onchange = () => {
      index = 0;
      list();
    };
    list();
  }
  if (confirm) $("confirmHour").onchange = draw;
  draw();
}
if (typeof module !== "undefined")
  module.exports = {
    trafficForecast,
    sectionConditions,
    coversHour,
    compareDays,
  };
