const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  trafficForecast,
  sectionConditions,
} = require("../dashboard/analysis.js");
const { simulateJunction } = require("../dashboard/junction.js");
const { mercator } = require("../dashboard/street.js");

function sample(date, n, link = 0, hour = 8) {
  return { date, n, link, hour };
}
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
