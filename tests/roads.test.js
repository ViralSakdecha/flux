const { test } = require("node:test");
const assert = require("node:assert/strict");
const { project, midpoint } = require("../dashboard/roads.js");

test("road vertices land on the canvas with north up and shared endpoints", () => {
  const sections = [
    {
      points: [
        [72, 23],
        [72.02, 23.015],
        [72.04, 23.03],
      ],
    },
    {
      points: [
        [72.04, 23.03],
        [72.04, 23.02],
      ],
    },
  ];
  project(sections, 760, 480);
  for (const item of sections)
    for (const [x, y] of item.xy) {
      assert.ok(Number.isFinite(x) && x >= 0 && x <= 760);
      assert.ok(Number.isFinite(y) && y >= 0 && y <= 480);
    }
  assert.deepEqual(sections[0].xy[2], sections[1].xy[0]);
  assert.ok(sections[0].xy[0][1] > sections[0].xy[2][1]);
});

test("straight roads and antimeridian crossings stay in view", () => {
  for (const points of [
    [
      [0, 1],
      [0, 2],
    ],
    [
      [-120, 0],
      [-119, 0],
    ],
    [
      [179.99, 1],
      [-179.99, 1],
    ],
  ]) {
    const road = { points };
    project([road], 760, 480);
    const [x, y] = midpoint(road.xy, 0.5);
    assert.ok(Math.abs(x - 380) < 0.001 && Math.abs(y - 240) < 0.001);
    if (points[0][0] !== points[1][0]) assert.ok(road.xy[1][0] > road.xy[0][0]);
  }
});

test("labels follow distance along a curved polyline with repeated vertices", () => {
  assert.deepEqual(
    midpoint(
      [
        [0, 0],
        [0, 0],
        [0, 2],
        [6, 2],
      ],
      0.5,
    ),
    [2, 2],
  );
});
