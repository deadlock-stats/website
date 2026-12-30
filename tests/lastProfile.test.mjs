import assert from "node:assert/strict";
import { test } from "node:test";
import { lastProfile } from "../src/lib/lastProfile.ts";

const a = { id: 1, tab: "deaths" };
const b = { id: 2, tab: "overview" };
const none = { id: null, tab: "overview" };
const of = (...entries) => entries.map((profile) => profile && { profile });

test("the profile seen last before this page, past pages without one", () => {
  assert.equal(lastProfile(of(undefined, b, a, undefined, undefined), 4), a);
  assert.equal(lastProfile(of(undefined, undefined), 1), null);
});

test("a profile left for the empty page does not come back", () => {
  assert.equal(lastProfile(of(a, none, undefined), 2), none);
});

test("the browser comes back to a profile: it is the one", () => {
  assert.equal(lastProfile(of(b, a, undefined), 1), a);
});

test("after going back, the profile left that way was seen later", () => {
  assert.equal(lastProfile(of(a, undefined, b), 1), b);
});
