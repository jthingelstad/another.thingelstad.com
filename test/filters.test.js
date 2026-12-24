import assert from "node:assert/strict";
import test from "node:test";
import { friendlyDuration, readableDate } from "../eleventy.config.js";

// The two filters that write what a reader sees beside an episode: its running
// time and its date (eleventy.config.js).

test("friendlyDuration rounds to whole minutes before taking the hours", () => {
  assert.equal(friendlyDuration(635.352), "11 min"); // episode 1
  assert.equal(friendlyDuration(0), "0 min");
  assert.equal(friendlyDuration(29), "0 min");
  assert.equal(friendlyDuration(30), "1 min");
  assert.equal(friendlyDuration(3569), "59 min");
  assert.equal(friendlyDuration(3570), "1 hr", "59.5 minutes is an hour, not 60 min");
  assert.equal(friendlyDuration(3600), "1 hr");
  assert.equal(friendlyDuration(4500), "1 hr 15 min");
  assert.equal(friendlyDuration(7169), "1 hr 59 min");
  assert.equal(friendlyDuration(7170.4), "2 hr", "not 1 hr 60 min");
  assert.equal(friendlyDuration("600.5"), "10 min", "front matter hands it a string");
  for (const empty of [undefined, null, "", "abc", -5]) assert.equal(friendlyDuration(empty), "0 min");
  for (let seconds = 0; seconds < 4 * 3600; seconds += 7.3) assert.doesNotMatch(friendlyDuration(seconds), /\b60 min/);
});

test("readableDate shows the date in US Central, whatever zone the build runs in", () => {
  // Episode 1: the same day in both zones.
  assert.equal(readableDate(new Date("2025-10-05T18:48:44-05:00")), "October 5, 2025");
  // An evening episode is the next day already in UTC.
  const evening = new Date("2026-12-20T20:30:00-06:00");
  assert.equal(evening.toISOString(), "2026-12-21T02:30:00.000Z");
  assert.equal(readableDate(evening), "December 20, 2026");
  assert.equal(readableDate(evening, "LLL d, yyyy"), "Dec 20, 2026");
  // Daylight time: 11:30pm CDT is 04:30 UTC the next day.
  assert.equal(readableDate(new Date("2026-07-04T23:30:00-05:00")), "July 4, 2026");
  // A string and a millisecond count read the same as the Date.
  assert.equal(readableDate("2026-12-20T20:30:00-06:00"), "December 20, 2026");
  assert.equal(readableDate(evening.getTime()), "December 20, 2026");
});
