// A single-junction queue experiment. No hardware or control interfaces.
// Bearings point outward. A vehicle approaching from north turns left to east.
function turnExits(arms) {
  if (arms.length !== 4) return null;
  const exits = arms.map((a) =>
    [90, 180, 270].map((angle) =>
      arms.findIndex((b) => b.bearing === (a.bearing + angle) % 360),
    ),
  );
  return exits.flat().includes(-1) ? null : exits;
}

function turnIndex(weights, draw) {
  const [left, through, right] = weights;
  const value = draw * (left + through + right);
  return value < left ? 0 : value < left + through ? 1 : 2;
}

function simulateJunction(arms, options) {
  const { duration, clearance, headway, gap, clockwise, lap } = options;
  function check(n, min, max) {
    return Number.isInteger(n) && n >= min && n <= max;
  }
  if (
    !check(arms.length, 2, 16) ||
    !check(duration, 60, 3600) ||
    !check(clearance, 1, 15) ||
    !check(headway, 1, 10) ||
    !check(gap, 1, 10) ||
    !check(lap, 12, 120)
  )
    throw Error("Check the approach count and timing limits.");
  if (
    arms.some(
      (a) =>
        !check(a.rate, 0, 12000) ||
        !check(a.bearing, 0, 359) ||
        !check(a.lanes, 1, 12) ||
        !check(a.green, 5, 180),
    )
  )
    throw Error(
      "Check each approach. Enter integer rates, lanes, bearings and greens.",
    );
  if (new Set(arms.map((a) => a.bearing)).size !== arms.length)
    throw Error("Give every approach a distinct bearing.");
  const useTurns = arms.some((a) => a.turns);
  const exits = useTurns && turnExits(arms);
  if (
    useTurns &&
    (!exits ||
      arms.some(
        (a) =>
          !Array.isArray(a.turns) ||
          a.turns.length !== 3 ||
          a.turns.some((n) => !Number.isFinite(n) || n < 0) ||
          (a.rate && !a.turns.some((n) => n > 0)),
      ))
  )
    throw Error(
      "Turn rates require four perpendicular approaches and valid weights for each incoming flow.",
    );
  // Generate one arrival stream per arm and reuse it for all three alternatives.
  let seed = 42;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed + 0.5) / 4294967296;
  };
  const arrivals = arms.map((arm, i) => {
    const queue = [];
    if (!arm.rate) return queue;
    for (let time = 0; ; ) {
      time -= (Math.log(random()) * 3600) / arm.rate;
      if (time >= duration) break;
      const exit = exits
        ? exits[i][turnIndex(arm.turns, random())]
        : (i + 1 + Math.floor(random() * (arms.length - 1))) % arms.length;
      queue.push({ at: Math.floor(time), exit });
    }
    return queue;
  });
  const count = arms.length;
  function run(mode) {
    const stats = arms.map((a, i) => ({
      name: a.name,
      arrivals: arrivals[i].length,
      entered: 0,
      waiting: 0,
      peak: 0,
      seconds: 0,
    }));
    const next = arms.map(() => 0);
    let active = 0,
      greenStart = 0;
    const circulation = [];
    const direction = clockwise ? 1 : -1;
    for (let t = 0; t < duration; t++) {
      for (let i = 0; i < count; i++) {
        const s = stats[i],
          list = arrivals[i];
        while (list[s.entered + s.waiting]?.at === t) s.waiting++;
        s.peak = Math.max(s.peak, s.waiting);
      }
      if (mode === "Roundabout") {
        // Positions measured in seconds of travel around one circulating lane.
        for (let k = circulation.length - 1; k >= 0; k--) {
          const v = circulation[k];
          v.position = (v.position + 1) % lap;
          if (--v.remaining <= 0) circulation.splice(k, 1);
        }
        for (let k = 0; k < count; k++) {
          const i = (t + k) % count,
            s = stats[i];
          if (!s.waiting || t < next[i]) continue;
          const position =
            (((direction * arms[i].bearing) / 360 + 1) % 1) * lap;
          const blocked = circulation.some((v) => {
            const upstream = (position - v.position + lap) % lap;
            return upstream < gap || lap - upstream < 1;
          });
          if (blocked) continue;
          const exit = arrivals[i][s.entered].exit;
          const distance =
            ((arms[exit].bearing - arms[i].bearing) * direction + 360) % 360;
          circulation.push({
            position,
            remaining: Math.max(1, Math.ceil((distance * lap) / 360)),
          });
          s.entered++;
          s.waiting--;
          next[i] = t + headway;
        }
      } else {
        // Exclusive approach greens in table order. Actuated control skips idle arms.
        if (t >= greenStart) {
          const elapsed = t - greenStart;
          if (
            elapsed >= arms[active].green ||
            (mode === "Actuated" && elapsed >= 5 && !stats[active].waiting)
          ) {
            let nextArm = (active + 1) % count;
            if (mode === "Actuated") {
              for (let k = 0; k < count && !stats[nextArm].waiting; k++)
                nextArm = (nextArm + 1) % count;
            }
            if (nextArm !== active) {
              active = nextArm;
              greenStart = t + clearance;
            }
          }
          if (t >= greenStart && t >= next[active] && stats[active].waiting) {
            const served = Math.min(stats[active].waiting, arms[active].lanes);
            stats[active].entered += served;
            stats[active].waiting -= served;
            next[active] = t + headway;
          }
        }
      }
      for (const s of stats) s.seconds += s.waiting;
    }
    const sum = (key) => stats.reduce((n, x) => n + x[key], 0);
    for (const s of stats) s.delay = s.arrivals ? s.seconds / s.arrivals : 0;
    return {
      mode,
      arrivals: sum("arrivals"),
      entered: sum("entered"),
      waiting: sum("waiting"),
      peak: Math.max(...stats.map((x) => x.peak)),
      delay: sum("seconds") / (sum("arrivals") || 1),
      stats,
    };
  }
  return ["Fixed", "Actuated", "Roundabout"].map(run);
}

function junctionEditor(classic, projected = null) {
  scenario = null;
  const demandRows = projected || rows;
  const sites = unique(demandRows.map((r) => r.j));
  const destination = projected ? $("forecastExperiment") : $("view");
  destination.innerHTML = `<section class="card">
    <div class="report-head"><div><h2>Custom junction</h2><div class="sub">Compare two signal plans with a single-lane roundabout.</div></div>
    <div class="actions">${classic ? '<button id="classic">Classic controllers</button>' : ""}<button id="openRoads">Road view</button></div></div>
    <div class="actions design-tools"><select id="sitePick" aria-label="Simulation site">${sites.map((v) => `<option value="${esc(v)}">${dataset.hasJ ? "Site " + esc(v) : "CSV selection"}</option>`).join("")}</select><select aria-label="Demand hour" id="demandHour"></select>
    <button id="fromData">Reset from CSV</button><select id="preset" aria-label="Example layout"><option value="">Example layouts</option><option value="3">T-junction</option><option value="4">Crossroad</option><option value="5">Five approaches</option></select></div>
    <p class="sub" id="junctionNote"></p>
    <form id="experiment">
    <div class="junction-split"><div><div class="arm-list"><div class="approach form-head"><b>Approach</b><b>Angle °</b><b>Lanes</b><b>Veh/h</b><b>Green s</b></div><div id="arms"></div></div><button class="text-btn" id="addArm" type="button">+ Add approach</button></div>
    <div><div class="actions sketch-tools"><button type="button" id="diagramSignal">Signals</button><button type="button" id="diagramRing">Roundabout</button></div><div id="diagram"></div></div></div>
    <div class="fields">
    ${[
      ["minutes", "Run minutes", 30, 1, 60],
      ["clearance", "Clearance s", 3, 1, 15],
      ["headway", "Headway s", 2, 1, 10],
      ["gap", "Entry gap s", 3, 1, 10],
      ["lap", "Ring lap s", 30, 12, 120],
    ]
      .map(
        ([id, label, value, min, max]) =>
          `<label>${label}<input id="${id}" required type="number" min="${min}" max="${max}" value="${value}"></label>`,
      )
      .join("")}
    <label>Circulation<select id="circulation"><option value="cw">Clockwise</option><option value="ccw">Counterclockwise</option></select></label></div>
    <div id="turnPanel" hidden>
      <label class="confirm"><input type="checkbox" id="useTurns" checked> Use CSV turn shares for roundabout exits</label>
      <details id="turnDetails"><summary>${projected ? "View average historical turn rates" : "View turn rates"}</summary><div id="turnTable"></div></details>
    </div>
    <p class="sub" id="exitNote"></p>
    <p class="sub">One green approach at a time in row order. Actuated greens can end early after five seconds. The roundabout uses one entry stream per approach. Results are illustrative and exclude downstream queues.</p>
    <button class="primary">Compare layouts ${icon("arrow")}</button></form></section><div id="result"></div>`;
  if (classic) $("classic").onclick = () => simulation(true);
  $("openRoads").onclick = () => go("roads");
  let ring = false;
  const source = () => demandRows.filter((r) => r.j === $("sitePick").value);
  if (projected) {
    $("fromData").textContent = "Reset forecast";
    $("preset").hidden = true;
  }
  function updateHours() {
    const demand = totals(source(), (r) => r.hour);
    $("demandHour").hidden = !dataset.timed;
    $("demandHour").innerHTML = unique(source().map((r) => r.hour))
      .map(
        (h) =>
          `<option value="${h}" ${h === demand[0][0] ? "selected" : ""}>${hh(h)}</option>`,
      )
      .join("");
    fromData();
  }
  function fromData() {
    const links = grouped(source(), (r) => r.link);
    if (links.length > 16) {
      $("junctionNote").textContent =
        "More than 16 sections. Filter to one intersection, or choose an example layout.";
      build([]);
      return;
    }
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
    const arms = links.map((link, i) => {
      const r = link[0],
        info = dataset.layouts[r.link];
      const hour = link.filter(
        (x) => !dataset.timed || x.hour === +$("demandHour").value,
      );
      return {
        name:
          [r.road, r.segment, names[r.s] || r.s].filter(Boolean).join(" ") ||
          "Approach " + (i + 1),
        bearing:
          Math.round(info.bearing ?? angles[r.s] ?? (360 * i) / links.length) %
          360,
        lanes: info.lanes ?? 1,
        turns:
          hour[0]?.turns &&
          [0, 1, 2].map((i) => hour.reduce((n, row) => n + row.turns[i], 0)),
        rate:
          hour.length &&
          (dataset.rate || (dataset.timed && coversHour(hour))) &&
          !dataset.pcu
            ? hour.reduce((s, x) => s + x.n, 0)
            : "",
        green: 20,
      };
    });
    $("junctionNote").textContent = projected
      ? "Forecast for " +
        labelDate(projected[0].date) +
        " at " +
        hh(projected[0].hour) +
        ". Review estimated approach rates and assumed geometry before comparing layouts."
      : "Verify these sections feed one junction. Each row represents an incoming approach. Check full-hour demand and edit assumed angles, one-lane defaults and 20 s greens. Missing rates and PCU values need manual input.";
    build(arms);
  }
  function build(arms) {
    $("arms").innerHTML = "";
    $("useTurns").checked = true;
    $("turnDetails").open = false;
    arms.forEach(add);
    changed();
  }
  function add(a) {
    const div = document.createElement("div");
    div.className = "approach";
    if (a.turns) div.dataset.turns = JSON.stringify(a.turns);
    div.innerHTML = `<input aria-label="Approach name" required maxlength="300" value="${esc(a.name)}">
      ${[
        ["Bearing", a.bearing, 0, 359],
        ["Lanes", a.lanes, 1, 12],
        ["Demand", a.rate, 0, 12000],
        ["Green", a.green, 5, 180],
      ]
        .map(
          ([key, val, min, max]) =>
            `<input type="number" aria-label="${key}" min="${min}" max="${max}" required value="${val}">`,
        )
        .join("")}
      <button type="button" aria-label="Remove approach">×</button>`;
    div.querySelector("button").onclick = () => {
      div.remove();
      changed();
    };
    $("arms").append(div);
  }
  function read() {
    return [...$("arms").children].map((el) => {
      const [name, bearing, lanes, rate, green] = el.querySelectorAll("input");
      return {
        name: name.value.trim(),
        turns: el.dataset.turns ? JSON.parse(el.dataset.turns) : undefined,
        bearing: +bearing.value,
        lanes: +lanes.value,
        rate: +rate.value,
        green: +green.value,
      };
    });
  }
  function diagram() {
    const arms = read();
    $("diagramRing").classList.toggle("chosen", ring);
    $("diagramSignal").classList.toggle("chosen", !ring);
    $("diagram").innerHTML =
      `<svg viewBox="-158 -145 316 290" role="img" aria-label="Illustrative junction layout">
    ${arms.map((a) => `<g transform="rotate(${a.bearing})"><path d="M0 -104V-18" stroke="#526782" stroke-width="${Math.min(a.lanes * 6 + 11, 36)}"/><path d="M0 -104V-24" stroke="#a8b8ce" stroke-dasharray="4 4"/><path d="M-4 -74L0 -67L4 -74" stroke="white" fill="none"/></g>`).join("")}
    ${ring ? `<circle r="43" fill="#19645a" stroke="#617592" stroke-width="24"/><circle r="43" stroke="#c3cede" stroke-dasharray="6 6" fill="none"/><text y="8" fill="white" text-anchor="middle" font-size="25">${$("circulation").value === "cw" ? "↻" : "↺"}</text>` : '<circle r="29" fill="#526782"/>'}
    ${arms.map((a, i) => `<g transform="rotate(${a.bearing})">${ring ? "" : '<rect x="-8" y="-40" width="16" height="3" fill="white"/>'}<g transform="translate(0 -122) rotate(${-a.bearing})"><circle r="14" fill="#365fed" stroke="white"/><text fill="white" text-anchor="middle" y="4" font-size="12">${i + 1}</text><title>${esc(a.name)}</title></g></g>`).join("")}</svg>`;
  }
  function changed() {
    $("result").innerHTML = "";
    $("addArm").disabled = $("arms").children.length >= 16;
    const arms = read();
    const hasTurns = arms.some((a) => a.turns);
    const usable =
      hasTurns &&
      turnExits(arms) &&
      arms.every((a) => a.turns && (!a.rate || a.turns.some((n) => n > 0)));
    $("turnPanel").hidden = !usable;
    if (usable)
      $("turnTable").innerHTML = reportTable(
        ["Approach", "Left veh/h", "Through veh/h", "Right veh/h"],
        arms.map((a) => [a.name, ...a.turns.map(fmt)]),
      );
    $("exitNote").textContent =
      usable && $("useTurns").checked
        ? "Exit probabilities follow the source proportions even when you edit demand. Signals pool lanes on each approach."
        : (hasTurns && !usable
            ? "Turn data requires four perpendicular arms with rates for each active approach. "
            : "") + "All other exits are equally likely.";
    diagram();
  }
  $("sitePick").onchange = updateHours;
  $("demandHour").onchange = fromData;
  $("fromData").onclick = fromData;
  $("preset").onchange = (e) => {
    const n = +e.target.value;
    if (!n) return;
    $("junctionNote").textContent =
      "Illustrative rates and geometry. Edit each approach for your scenario.";
    build(
      Array.from({ length: n }, (_, i) => ({
        name: "Arm " + (i + 1),
        bearing: n === 3 ? [0, 90, 270][i] : Math.round((360 * i) / n),
        lanes: 1,
        rate: 180 + i * 18,
        green: 20,
      })),
    );
    e.target.value = "";
  };
  $("experiment").oninput = changed;
  $("diagramRing").onclick = () => {
    ring = true;
    diagram();
  };
  $("diagramSignal").onclick = () => {
    ring = false;
    diagram();
  };
  $("addArm").onclick = () => {
    const arms = read();
    let angle = 0;
    while (arms.some((a) => a.bearing === angle)) angle = (angle + 15) % 360;
    add({
      name: "Arm " + (arms.length + 1),
      bearing: angle,
      lanes: 1,
      rate: "",
      green: 20,
    });
    changed();
  };
  $("experiment").onsubmit = (e) => {
    e.preventDefault();
    const input = read();
    const useTurns = !$("turnPanel").hidden && $("useTurns").checked;
    if (!useTurns) for (const arm of input) delete arm.turns;
    const options = {
      duration: +$("minutes").value * 60,
      clearance: +$("clearance").value,
      headway: +$("headway").value,
      gap: +$("gap").value,
      lap: +$("lap").value,
      clockwise: $("circulation").value === "cw",
    };
    try {
      if (input.some((a) => !a.name)) throw Error("Name every approach.");
      const result = simulateJunction(input, options);
      const headers = [
        "Plan",
        "Arrivals",
        "Entered",
        "Waiting at end",
        "Peak queue",
        "Mean delay (s)",
      ];
      const stats = (x) => [
        x.arrivals,
        x.entered,
        x.waiting,
        x.peak,
        +x.delay.toFixed(1),
      ];
      const summary = result.map((x) => [x.mode, ...stats(x)]);
      const details = result.flatMap((x) =>
        x.stats.map((s, i) => [x.mode, i + 1, s.name, ...stats(s)]),
      );
      const columns = ["Plan", "Arm", "Name", ...headers.slice(1)];
      $("result").innerHTML =
        `<section class="card"><div class="row"><h2>Simulated entry queues</h2><button id="customCSV">${icon("down")} Results CSV</button></div><p class="sub">Matched arrivals · seed 42 · ${options.duration / 60} min. Delay includes time accrued by vehicles still waiting. Peak is the largest queue on any one approach. Entry counts exclude circulating travel time.</p>${reportTable(headers, summary)}</section>
      <section class="card"><h2>Approach results</h2>${reportTable(columns, details)}</section>`;
      $("customCSV").onclick = () =>
        download("flux-junction.csv", [
          headers,
          ...summary,
          [],
          columns,
          ...details,
          [],
          ["Name", "Bearing", "Lanes", "Veh/h", "Green s"],
          ...input.map((a) => [a.name, a.bearing, a.lanes, a.rate, a.green]),
          [],
          ...(projected
            ? [["Forecast base", projected[0].date, hh(projected[0].hour)]]
            : []),
          ["Roundabout exits", useTurns ? "CSV proportions" : "Uniform"],
          ...(useTurns
            ? [
                [
                  "Source approach",
                  "Left veh/h",
                  "Through veh/h",
                  "Right veh/h",
                ],
                ...input.map((a) => [a.name, ...a.turns]),
              ]
            : []),
          ["Seed", 42],
          ...Object.entries(options),
        ]);
    } catch (err) {
      $("result").innerHTML = `<div class="warn">${esc(err.message)}</div>`;
    }
    $("result").scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  updateHours();
}
if (typeof module !== "undefined")
  module.exports = { simulateJunction, turnIndex, turnExits };
