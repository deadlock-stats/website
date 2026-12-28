import assert from "node:assert/strict";
import { test } from "node:test";
import { groupsFor, heroGroups } from "../src/lib/benchmarks.ts";
import { matchupsOf, phaseItems, pickSkillOrder } from "../src/lib/heroDetails.ts";

const row = (item, matches, rate) => ({ item, matches, wins: Math.round(matches * rate), boughtAt: 300 });

test("items are compared with those of the same price, core before situational", () => {
  const costs = new Map([[1, 800], [2, 800], [3, 3200], [4, 3200], [5, 800]]);
  const { core, situational } = phaseItems([row(1, 5000, 0.52), row(2, 5000, 0.48), row(3, 3000, 0.62), row(4, 3000, 0.66), row(5, 300, 0.7), row(9, 9000, 0.9)], costs, 10_000);
  assert.deepEqual(core.map((r) => r.item), [4, 1, 3, 2], "an expensive item needs to beat other expensive ones");
  assert.ok(Math.abs(core[0].delta - 0.02) < 1e-9);
  assert.equal(core[0].share, 0.3);
  assert.deepEqual(situational.map((r) => r.item), [5]);
});

test("the skill order follows the most picked point, or one that clearly wins more", () => {
  const node = (abilities, matches, rate = 0.5) => ({ abilities, matches, wins: matches * rate });
  const order = pickSkillOrder([node([1], 9000), node([2], 4000, 0.55), node([2, 1], 100, 0.9), node([2, 2], 3000), node([2, 9], 9999)], [1, 2, 3, 4]);
  assert.deepEqual(order.steps.slice(0, 2).map((s) => [s.skill, s.level]), [[2, 0], [2, 1]]);
  assert.equal(order.matches, 3000);
  assert.equal(order.steps.length, 16, "finished where the data ran out");
  assert.equal(order.steps[2].share, null);
  assert.deepEqual(order.maxOrder[0], 2);
  assert.deepEqual([1, 2, 3, 4].map((id) => order.steps.filter((s) => s.skill === id).length), [4, 4, 4, 4]);
  assert.equal(pickSkillOrder([], [1, 2, 3, 4]), null);
});

test("matchups list the worst enemies and the best partners first", () => {
  const { against, beside } = matchupsOf(1, [[1, 2, 60, 100], [1, 3, 40, 100], [2, 1, 40, 100]], [[1, 4, 50, 100], [5, 1, 70, 100], [4, 5, 1, 100]]);
  assert.deepEqual(against.map((m) => m.hero), [3, 2]);
  assert.deepEqual(beside.map((m) => m.hero), [5, 4]);
});

test("heroes are asked for in the same groups of eight whoever played them", () => {
  const all = Array.from({ length: 20 }, (_, i) => 20 - i);
  assert.deepEqual(heroGroups(all).map((g) => g.length), [8, 8, 4]);
  assert.deepEqual(groupsFor([3], all), [[1, 2, 3, 4, 5, 6, 7, 8]]);
  assert.deepEqual(groupsFor([5, 18, 99], all), [[1, 2, 3, 4, 5, 6, 7, 8], [17, 18, 19, 20], [99]]);
});
