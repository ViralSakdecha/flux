const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  trafficForecast,
  sectionConditions,
  coversHour,
} = require("../dashboard/analysis.js");
const { nearbyWays, matchBounds } = require("../dashboard/match.js");
const {
  simulateJunction,
  turnExits,
  turnIndex,
} = require("../dashboard/junction.js");
const { mercator } = require("../dashboard/street.js");

function sample(date, n, link = 0, hour = 8) {
  return { date, n, link, hour };
}
test("street matching clips curves in travel order and rejects distant roads", () => {
  const input = [
    [72, 23],
    [72.001, 23],
  ];
  const way = {
    id: 1,
    geometry: [
      { lon: 72.002, lat: 23 },
      { lon: 72.0005, lat: 23.0001 },
      { lon: 71.999, lat: 23 },
    ],
  };
  const [match] = nearbyWays(input, [way]);
  assert.equal(match.points.length, 3);
  assert.deepEqual(match.points[1], [72.0005, 23.0001]);
  assert.ok(match.points[0][0] < match.points[2][0]);
  assert.deepEqual(
    nearbyWays(
      [
        [72, 24],
        [72.001, 24],
      ],
      [way],
    ),
    [],
  );
  assert.throws(
    () =>
      matchBounds([
        [72, 23],
        [73, 24],
      ]),
    /shorter/,
  );
});
test("partial, overlapping and missing intervals cannot supply hourly demand", () => {
  const rows = [0, 900, 1800, 2700].map((seconds) => ({
    ...sample("2026-01-01", 10),
    interval: 15,
    seconds,
    speed: 30,
    free: 40,
    capacity: 50,
  }));
  assert.ok(coversHour([...rows, rows[0]]));
  assert.ok(!coversHour(rows.slice(1)));
  assert.ok(!coversHour([...rows, { ...rows[0], seconds: 100 }]));
  assert.equal(
    sectionConditions(rows.slice(1), false, true)[0].state,
    "Incomplete hour",
  );
  const partial = ["2026-01-01", "2026-01-02", "2026-01-03"].map((date) => ({
    ...rows[0],
    date,
  }));
  const result = trafficForecast(partial);
  assert.equal(result.omitted, 3);
  assert.deepEqual(result.forecasts[0].values, []);
});
test("forecast preserves total after allocating integer approach rates", () => {
  const rows = ["2026-01-01", "2026-01-02", "2026-01-03"].flatMap((date, i) => [
    sample(date, 1),
    sample(date, i === 2 ? 2 : 0, 1),
  ]);
  const result = trafficForecast(rows);
  const { date, values } = result.forecasts[0];
  const projected = result.demand(date, values[0]);
  assert.deepEqual(
    projected.map((r) => r.n),
    [1, 0],
  );
  assert.ok(projected.every((r) => r.date === date));
});
test("last 24 hours use only the preceding 48 clock hours, across midnight", () => {
  const rows = Array.from({ length: 72 }, (_, i) => {
    const stamp = new Date(Date.UTC(2024, 1, 28, 12 + i));
    return sample(
      stamp.toISOString().slice(0, 10),
      [8, 12, 100][Math.floor(i / 24)],
      0,
      stamp.getUTCHours(),
    );
  });
  const data = trafficForecast([...rows].reverse());
  assert.equal(data.mae, null);
  assert.equal(data.recent.rows.length, 24);
  assert.equal(data.recent.averageMAE, 90);
  assert.equal(data.recent.previousMAE, 88);
  assert.equal(data.recent.rows[0].hour, 12);
  assert.equal(data.recent.rows.at(-1).hour, 11);
  assert.equal(trafficForecast(rows.slice(1)).recent, null);
  rows[39].interval = 15;
  assert.equal(trafficForecast(rows).recent, null);
});
test("forecast routing uses the same weekdays as the volume model", () => {
  const rows = ["2025-12-01", "2025-12-08", "2025-12-15", "2025-12-21"].map(
    (date, i) => ({
      ...sample(date, 10),
      turns: i === 3 ? [10, 0, 0] : [0, i, 10 - i],
    }),
  );
  const data = trafficForecast(rows);
  const day = data.forecasts[0];
  assert.deepEqual(data.demand(day.date, day.values[0])[0].turns, [0, 1, 9]);
});
test("forecast holds out the last date without leaking the observed value", () => {
  const rows = [
    sample("2024-02-26", 10),
    sample("2024-02-27", 20),
    sample("2024-02-28", 30),
    sample("2024-02-29", 400),
  ];
  const result = trafficForecast(rows);
  assert.equal(result.mae, 380);
  assert.equal(result.forecasts.length, 7);
  assert.equal(result.forecasts[0].date, "2024-03-01");
  assert.equal(result.forecasts[0].values[0].estimate, 25);
  assert.equal(result.forecasts[0].values.length, 1);
  assert.equal(trafficForecast(rows.slice(0, 2)), null);
  assert.equal(trafficForecast([sample("Day 01", 1)]), null);
});
test("forecast uses matching weekdays, skips partial network samples and retains zeros", () => {
  const rows = ["2025-12-01", "2025-12-08", "2025-12-15", "2025-12-21"].flatMap(
    (d) => [sample(d, 0), sample(d, 10, 1)],
  );
  rows.push(sample("2025-12-19", 500));
  const next = trafficForecast(rows).forecasts;
  assert.equal(next[0].values[0].method, "Same weekday");
  assert.equal(next[0].values[0].support, 3);
  assert.equal(next[1].values[0].support, 4);
  assert.equal(next[1].values[0].estimate, 10);
});
test("congestion uses volume-weighted speeds and independent capacity pressure", () => {
  const r = {
    ...sample("2026-01-01", 80),
    speed: 10,
    capacity: 100,
    free: 40,
    interval: 60,
  };
  const [v] = sectionConditions([r, { ...r, speed: 30, n: 20 }], false);
  assert.equal(v.speed, 14);
  assert.equal(v.state, "Severe slowdown");
  assert.equal(v.load, 1);
  for (const [speed, n, state] of [
    [40, 88, "High demand"],
    [40, 100, "At capacity"],
    [40, 40, "Flowing"],
    [0, 0, "No volume"],
    [20, 10, "Slow"],
    [32, 10, "Flowing"],
    [0, 1, "Severe slowdown"],
  ]) {
    assert.equal(sectionConditions([{ ...r, speed, n }], true)[0].state, state);
  }
});
test("missing and inconsistent readings do not invent congestion", () => {
  const r = { ...sample("2026-01-01", 10), speed: 30, capacity: 70, free: 40 };
  assert.equal(sectionConditions([r], false)[0].state, "Check interval");
  assert.equal(sectionConditions([r], false, true)[0].state, "Slow");
  assert.equal(
    sectionConditions([{ ...r, speed: null }], true)[0].state,
    "Missing inputs",
  );
  assert.equal(
    sectionConditions([r, { ...r, capacity: 80 }], true)[0].state,
    "Conflicting inputs",
  );
});
const opts = {
  duration: 1200,
  clearance: 3,
  headway: 2,
  clockwise: true,
  gap: 3,
  lap: 30,
};
const intersection = (n, rate) =>
  Array.from({ length: n }, (_, i) => ({
    name: "Arm" + i,
    rate,
    lanes: 1,
    green: 12,
    bearing: Math.floor((360 * i) / n),
  }));
test("seeded plans match arrivals and conserve queues even under overload", () => {
  for (const n of [2, 3, 5, 16]) {
    const arms = intersection(n, 3600);
    const results = simulateJunction(arms, opts);
    assert.deepEqual(results, simulateJunction(arms, opts));
    for (const plan of results) {
      assert.equal(plan.arrivals, results[0].arrivals);
      assert.equal(plan.arrivals, plan.entered + plan.waiting);
      assert.ok(plan.delay > 0 && plan.delay <= opts.duration);
      assert.ok(plan.waiting > 0);
      for (const arm of plan.stats)
        assert.equal(arm.arrivals, arm.waiting + arm.entered);
    }
  }
});
test("lanes affect signal service and gap acceptance affects the circulating model", () => {
  const arms = intersection(4, 800);
  const first = simulateJunction(arms, opts);
  const second = simulateJunction(
    arms.map((a) => ({ ...a, lanes: 2 })),
    { ...opts, gap: 8 },
  );
  assert.ok(second[0].entered > first[0].entered);
  assert.ok(second[2].entered < first[2].entered);
  const reverse = simulateJunction(arms, { ...opts, clockwise: false });
  assert.deepEqual(first[1], reverse[1]);
  assert.notDeepEqual(first[2], reverse[2]);
});
test("turn weights follow bearings in any row order and preserve seeded arrivals", () => {
  const arms = intersection(4, 1350).reverse();
  const exits = turnExits(arms);
  assert.deepEqual(
    exits[3].map((i) => arms[i].bearing),
    [90, 180, 270],
  );
  assert.deepEqual(
    [0, 0.1, 0.7, 0.99].map((x) => turnIndex([1, 6, 3], x)),
    [0, 1, 2, 2],
  );
  const base = simulateJunction(arms, opts);
  const left = arms.map((a) => ({ ...a, turns: [1, 0, 0] }));
  const a = simulateJunction(left, opts);
  const b = simulateJunction(
    arms.map((x) => ({ ...x, turns: [0, 0, 1] })),
    opts,
  );
  assert.equal(a[2].arrivals, b[2].arrivals);
  assert.ok(a[2].entered > b[2].entered);
  assert.deepEqual(a.slice(0, 2), base.slice(0, 2));
  assert.throws(() => simulateJunction(left.slice(1), opts), /perpendicular/);
  assert.throws(() =>
    simulateJunction(
      left.map((a) => ({ ...a, turns: [0, 0, 0] })),
      opts,
    ),
  );
});
test("empty demand, duplicate bearings, and impossible configurations", () => {
  assert.ok(
    simulateJunction(intersection(3, 0), opts).every(
      (r) => !r.arrivals && !r.delay && !r.peak,
    ),
  );
  assert.throws(() => simulateJunction(intersection(1, 1), opts));
  assert.throws(() =>
    simulateJunction(
      intersection(3, 1).map((a) => ({ ...a, bearing: 0 })),
      opts,
    ),
  );
  assert.throws(() => simulateJunction(intersection(3, -1), opts));
  assert.throws(() =>
    simulateJunction(intersection(3, 1), { ...opts, lap: 0 }),
  );
});
test("OSM projection centers at the equator, wraps longitude, and clamps latitude", () => {
  assert.deepEqual(mercator([0, 0], 0.5), [0.5, 0.5]);
  assert.ok(mercator([-179, 0], 0.99)[0] > 1);
  assert.ok(Math.abs(mercator([10, 90], 0.5)[1]) < 1e-8);
  assert.ok(mercator([10, 45], 0.5)[1] < 0.5);
});
const { compareDays } = require("../dashboard/analysis.js");
const count = (date, hour, link, n, interval = 60, seconds = 0) => ({
  date,
  hour,
  link,
  n,
  interval,
  seconds,
});
test("comparison keeps true zeros and excludes missing or partial sections on either date", () => {
  const sample = [
    count("a", 0, 0, 0),
    count("b", 0, 0, 12),
    count("a", 0, 1, 0),
    count("b", 0, 1, 8),
    count("a", 1, 0, 10),
    count("a", 1, 1, 10),
    count("b", 1, 0, 19),
    count("a", 2, 0, 20, 15),
    count("a", 2, 1, 9),
    count("b", 2, 1, 11),
    count("b", 2, 0, 20),
    count("c", 2, 3, 1),
  ];
  const report = compareDays(sample, "a", "b");
  assert.deepEqual(
    report.matched.map((r) => r.hour),
    [0],
  );
  assert.equal(report.before, 0);
  assert.equal(report.after, 20);
  assert.equal(report.percent, null);
  assert.equal(report.hours[1].after, null);
  assert.equal(report.hours[2].before, null);
  assert.equal(report.hours.length, 24);
});
test("comparison sums subintervals and handles disjoint samples and duplicate dates", () => {
  const sample = [
    count("a", 7, 1, 25, 30),
    count("a", 7, 1, 15, 30, 1800),
    count("b", 7, 1, 30),
  ];
  const report = compareDays(sample, "a", "b");
  assert.equal(report.percent, -25);
  assert.equal(report.matched[0].delta, -10);
  assert.equal(compareDays(sample, "a", "a").matched.length, 0);
  assert.equal(
    compareDays([...sample, count("a", 7, 2, 1)], "a", "b").matched.length,
    0,
  );
});
