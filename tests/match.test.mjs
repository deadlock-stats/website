import assert from "node:assert/strict";
import { test } from "node:test";
import { averageBadge, matchHref, parseMatchAddress, toMatch } from "../src/lib/match.ts";

test("the address names the match, and whose it is", () => {
  assert.deepEqual(parseMatchAddress(new URL(matchHref(123, 456), "https://x.invalid").hash), { match: 123, account: 456 });
  assert.deepEqual(parseMatchAddress("#123"), { match: 123, account: null });
  for (const bad of ["", "#", "#0", "#12a", "#12-", "#12-0", "#1234567890123", "#1-2-3"]) assert.equal(parseMatchAddress(bad), null, bad);
});

test("the average rank counts six subranks to a rank", () => {
  assert.equal(averageBadge([31, 31, null]), 31);
  // Between 3.6 and 4.1 there is one step, not five.
  assert.equal(averageBadge([36, 42]), 41);
  assert.equal(averageBadge([null, null]), null);
});

test("of the answer only what the page shows is kept, and what is missing is empty", () => {
  const player = { account_id: 5, hero_id: 1, team: 0, player_slot: 1, kills: 1, deaths: 2, assists: 3, net_worth: 9, pings: [1], stats: [{ time_stamp_s: 180, net_worth: 900, gold_player: 4 }], player_rank_data: { initial_display_rank: 0 } };
  const match = toMatch({ match_info: { match_id: 1, start_time: 2, duration_s: 3, winning_team: 0, game_mode: 1, match_mode: 4, players: [player] } }, 100);
  assert.deepEqual([match.replay, match.damage_matrix, match.objectives, match.mid_boss], [null, null, [], []]);
  assert.equal(match.players[0].badge, null);
  assert.ok(!("pings" in match.players[0]) && !("gold_player" in match.players[0].stats[0]));
});
