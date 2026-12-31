// Suggest a single nearby drivable OSM way. Require a visual check before use.
function matchBounds(points) {
  const lons = points.map((p) => p[0]),
    lats = points.map((p) => p[1]);
  const south = Math.min(...lats),
    north = Math.max(...lats);
  const west = Math.min(...lons),
    east = Math.max(...lons);
  if (
    north - south > 0.02 ||
    east - west > 0.025 ||
    south < -85 ||
    north > 85 ||
    west < -179.99 ||
    east > 179.99
  )
    throw Error(
      "Choose a shorter local section for matching. Keep longer routes as a detailed LINESTRING.",
    );
  // Round the query area outwards. Do not send names, counts or individual vertices.
  return [
    Math.floor(south * 1000 - 1),
    Math.floor(west * 1000 - 1),
    Math.ceil(north * 1000 + 1),
    Math.ceil(east * 1000 + 1),
  ]
    .map((x) => x / 1000)
    .join(",");
}
function nearbyWays(points, ways) {
  const [lon, lat] = points[0];
  const k = 111320 * Math.cos((lat * Math.PI) / 180);
  const xy = ([x, y]) => [(x - lon) * k, (y - lat) * 111320];
  const input = points.map(xy);
  function foot([x, y], line) {
    let best = { d: Infinity };
    for (let i = 1; i < line.length; i++) {
      const [a, b] = line[i - 1],
        dx = line[i][0] - a,
        dy = line[i][1] - b;
      const t = Math.max(
        0,
        Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1)),
      );
      const u = a + dx * t,
        v = b + dy * t,
        d = Math.hypot(u - x, v - y);
      if (d < best.d)
        best = { d, s: i - 1 + t, p: [u / k + lon, v / 111320 + lat] };
    }
    return best;
  }
  const candidates = [];
  for (const way of ways) {
    if (
      !Array.isArray(way.geometry) ||
      way.geometry.length < 2 ||
      way.geometry.length > 1500 ||
      !Number.isSafeInteger(way.id)
    )
      continue;
    const path = way.geometry.map((p) => [p.lon, p.lat]);
    if (
      path.some(
        ([x, y]) =>
          !Number.isFinite(x) ||
          !Number.isFinite(y) ||
          Math.abs(x) > 180 ||
          Math.abs(y) > 90,
      )
    )
      continue;
    const line = path.map(xy);
    let start = foot(input[0], line),
      end = foot(input.at(-1), line);
    if (Math.max(start.d, end.d) > 35 || Math.abs(start.s - end.s) < 1e-8)
      continue;
    const reverse = start.s > end.s;
    if (reverse) [start, end] = [end, start];
    const shape = [
      start.p,
      ...path.slice(Math.floor(start.s) + 1, Math.ceil(end.s)),
      end.p,
    ];
    if (reverse) shape.reverse();
    if (shape.length > 500) continue;
    const adjusted = shape.map(xy);
    let worst = 0;
    for (const p of input) worst = Math.max(worst, foot(p, adjusted).d);
    for (const p of adjusted) worst = Math.max(worst, foot(p, input).d);
    if (worst > 55) continue;
    candidates.push({
      points: shape,
      id: way.id,
      name: way.tags?.name || "Unnamed road",
      worst,
      score: worst + start.d + end.d,
    });
  }
  return candidates.sort((a, b) => a.score - b.score).slice(0, 5);
}
const wayCache = new Map();
async function findStreet(points) {
  const box = matchBounds(points);
  if (!wayCache.has(box)) {
    const query =
      '[out:json][timeout:15];way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|service|road|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"](' +
      box +
      ");out geom 1000;";
    const request = fetch(
      "https://overpass-api.de/api/interpreter?data=" +
        encodeURIComponent(query),
      { signal: AbortSignal.timeout(20000), credentials: "omit" },
    )
      .then(async (response) => {
        if (!response.ok) throw Error();
        const body = await response.json();
        if (!Array.isArray(body.elements) || body.remark) throw Error();
        return body.elements;
      })
      .catch(() => {
        wayCache.delete(box);
        throw Error(
          "Street lookup unavailable. Your original path is unchanged.",
        );
      });
    if (wayCache.size >= 6) wayCache.delete(wayCache.keys().next().value);
    wayCache.set(box, request);
  }
  return nearbyWays(points, await wayCache.get(box));
}
function alignmentPanel(focus, layout, map, redraw) {
  const panel = $("alignment");
  panel.innerHTML = `<p class="sub">${esc(focus.name)} · ${layout.aligned ? "Aligned for this session. CSV export keeps the source geometry." : "Preview a match to one street. Lookup shares the surrounding area with the Overpass API."}</p>
    <button class="text-btn" id="align">${layout.aligned ? "Restore original" : "Find nearby street"}</button><div id="suggestions"></div>`;
  const button = $("align"),
    result = $("suggestions");
  button.onclick = async () => {
    if (layout.aligned) {
      delete layout.aligned;
      redraw();
      return;
    }
    button.disabled = true;
    button.textContent = "Looking up streets…";
    try {
      const matches = await findStreet(layout.points);
      if (!button.isConnected || panel.hidden) return;
      if (!matches.length)
        throw Error(
          "No close single-street match. Check the coordinates or split the route into shorter sections.",
        );
      button.hidden = true;
      result.innerHTML = `<p class="sub">Review the dashed purple preview before applying it. Check the correct side of divided roads.</p>
      <select id="way" aria-label="Nearby street">${matches.map((m, i) => `<option value="${i}">${esc(m.name)} · way ${m.id} · ~${Math.round(m.worst)} m</option>`).join("")}</select>
      <div class="actions"><button id="applyMatch">Use path</button><button id="cancelMatch">Cancel</button></div>`;
      const pick = () => matches[+$("way").value].points;
      $("way").onchange = () => map.preview(pick());
      map.preview(pick());
      $("applyMatch").onclick = () => {
        layout.aligned = pick();
        redraw();
      };
      $("cancelMatch").onclick = redraw;
    } catch (err) {
      result.textContent = err.message;
      button.textContent = "Try again";
      button.disabled = false;
    }
  };
}
if (typeof module !== "undefined") module.exports = { nearbyWays, matchBounds };
