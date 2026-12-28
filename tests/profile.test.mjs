// From the API's answers to the grade, with a made-up player: the way the profile takes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pickCurve, pickMetrics, toComparison } from "../src/lib/benchmarks.ts";
import { topLists } from "../src/lib/overview.ts";
import { currentSeason, toStrengthMatch } from "../src/lib/player.ts";
import { AXES, matchGrade, overallGrade, readMatch, strengths } from "../src/lib/strengths.ts";

const USUAL = { net_worth: 40000, net_worth_per_min: 1200, player_damage_per_min: 800, kills_plus_assists: 16, kills: 6, assists: 10, accuracy: 0.5, crit_shot_rate: 0.12, boss_damage_per_min: 200, last_hits: 120, neutral_damage_per_min: 800, denies: 3, deaths: 6 };
const spread = (mid) => ({ avg: mid, ...Object.fromEntries([1, 5, 10, 25, 50, 75, 90, 95, 99].map((p) => [`percentile${p}`, mid * (p <= 50 ? 0.2 + (0.8 * (p - 1)) / 49 : 1 + (p - 50) / 49)])) });
const metrics = pickMetrics([{ bucket: 25, unused: 1, ...Object.fromEntries(Object.entries(USUAL).map(([key, mid]) => [key, spread(mid)])) }]);
const curve = pickCurve([
  { game_time: 540, samples: 9000, net_worth_avg: 6600, net_worth_std: 1000, deaths_avg: 1.3, deaths_std: 1.1, player_damage_avg: 5000, boss_damage_avg: 900, more: 1 },
  { game_time: 2700, samples: 12, net_worth_avg: 1, net_worth_std: 1, deaths_avg: 1, deaths_std: 1, player_damage_avg: 1, boss_damage_avg: 1 },
]);
const usual = toComparison({ heroes: metrics, curve });

/** 35 minutes on hero 25, `skill` times as much of everything good as is usual. */
const answer = (i, skill = 1.2) => ({
  match_id: 100 - i, start_time: "2026-12-01 18:30:00", duration_s: 2100, winning_team: i % 2 ? "Team0" : "Team1",
  players: [
    { account_id: 2, hero_id: 3, team: "Team1", kills: 0, deaths: 0, assists: 0, net_worth: 0, last_hits: 0, denies: 0 },
    {
      account_id: 1, hero_id: 25, team: "Team0", kills: Math.round(6 * skill), deaths: Math.round(6 / skill), assists: Math.round(10 * skill), net_worth: 42000 * skill, last_hits: 120 * skill, denies: 3,
      stats_time_stamp_s: [540, 2100], stats_net_worth: [6600 * skill, 42000 * skill], stats_deaths: [1, 5], stats_player_damage: [5000 * skill, 28000 * skill], stats_boss_damage: [900, 7000 * skill], stats_neutral_damage: [1, 28000],
      stats_shots_hit: [1, 500], stats_shots_missed: [1, 500], stats_hero_bullets_hit: [1, 100], stats_hero_bullets_hit_crit: [1, 12],
    },
  ],
});

test("a match of the API becomes the numbers the grade reads", () => {
  const m = toStrengthMatch(answer(1, 1), 1);
  assert.equal(m.startTime, Date.UTC(2026, 11, 1, 18, 30) / 1000);
  assert.equal(m.won, true);
  assert.equal(m.laneSouls, 6600);
  assert.equal(m.heroDamage, 28000, "the last entry is the end of the match");
  assert.deepEqual(m.snapshots.get(540), { souls: 6600, damage: 5000, objectives: 900, deaths: 1 });
  assert.equal(toStrengthMatch({ ...answer(1), not_scored: true }, 1), null);
  assert.equal(toStrengthMatch(answer(1), 9), null);
});

test("times with too few matches are no comparison", () => {
  assert.deepEqual([...usual.snapshots.keys()], [540]);
  assert.deepEqual(usual.bench.lane, { souls: { avg: 6600, std: 1000 }, deaths: { avg: 1.3, std: 1.1 } });
});

// Worked out with the app's own src/lib/strengths.ts from the same numbers. If one changes, both have to.
test("grade and scores are the app's", () => {
  const read = (skill, n = 20) => Array.from({ length: n }, (_, i) => readMatch(toStrengthMatch(answer(i, skill), 1), usual.bench));
  const summary = (list) => [overallGrade(list).grade, overallGrade(list).score, AXES.map((a) => strengths(list)[a.id].score), matchGrade(list[0]).grade];
  assert.deepEqual(summary(read(1.2)), ["S", 95, [79, 50, 80, 71, 99, 83], "A-"]);
  assert.deepEqual(summary(read(1)), ["B", 53, [44, 50, 50, 46, 60, 59], "B"]);
  assert.deepEqual(summary(read(0.8)), ["D", 3, [9, 50, 14, 19, 1, 15], "C"]);
  assert.equal(overallGrade(read(1, 7)), null, "seven matches are too few");
});

test("the current season is the newest that has begun", () => {
  const season = (start, more = {}) => ({ ranked_type: "normal", base_win_loss_point_grant: 300, intervals: [{ start_timestamp: start }], ...more });
  assert.equal(currentSeason([season(100), season(200), season(900)], 500).start, 200);
  assert.equal(currentSeason([season(100), season(200, { ranked_type: "event" })], 500).start, 100);
  assert.equal(currentSeason([], 500), null);
});

test("the overview's lists: strongest by the tier list, most played by share of matches", () => {
  const heroes = Array.from({ length: 7 }, (_, i) => ({ id: i, name: `Hero ${i}`, slug: `hero-${i}`, icon: "" }));
  const rows = heroes.map(({ id }) => ({ id, matches: 1200 * (id + 1), wins: 1200 * (id + 1) * (0.56 - id / 100), sold: null, boughtAt: null }));
  const { strong, played } = topLists("heroes", heroes, rows);
  assert.deepEqual(strong.map((l) => l.name), ["Hero 0", "Hero 1", "Hero 2", "Hero 3", "Hero 4"]);
  assert.deepEqual(played.map((l) => l.name), ["Hero 6", "Hero 5", "Hero 4", "Hero 3", "Hero 2"]);
  assert.equal(strong[0].href, "/stats/heroes#hero-0");
  assert.equal(strong[0].value, "56.0%");
});
