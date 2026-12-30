import test from "node:test";
import assert from "node:assert/strict";
import { clockToSeconds, locate, momentAt, reviewMoments, secondsToClock } from "../src/lib/recording/timeline.js";

test("clock times are read and written", () => {
  assert.equal(clockToSeconds("02:05"), 125);
  assert.equal(clockToSeconds("later"), null);
  assert.equal(secondsToClock(125.9), "2:05");
});

test("a moment is found in the right part of the recording", () => {
  const parts = [{ offsetSeconds: 2, seconds: 100 }, { offsetSeconds: 130, seconds: 60 }];
  assert.deepEqual(locate(parts, 0), { index: 0, time: 0 });
  assert.deepEqual(locate(parts, 52), { index: 0, time: 50 });
  assert.deepEqual(locate(parts, 115), { index: 1, time: 0 }, "nothing was recorded between the parts");
  assert.deepEqual(locate(parts, 150), { index: 1, time: 20 });
  assert.deepEqual(locate(parts, 900), { index: 1, time: 59 });
  assert.equal(locate([], 5), null);
});

test("each answer starts at its question, and weak ones are marked", () => {
  const question = Array(10).fill("word").join(" ");
  const moments = reviewMoments({
    turns: [{ role: "ai", text: question, timestamp: "00:10" }, { role: "candidate", text: "a", timestamp: "00:30" }, { role: "ai", text: question, timestamp: "00:40" }],
    answers: [{ skill: "SQL", score: 4, result: "correct", atSeconds: 30 }, { skill: "Indexes", score: 2, result: "wrong", gap: "g", atSeconds: 60 }],
  });
  assert.deepEqual(moments.map((item) => [item.start, item.needsWork]), [[6, false], [36, true]]);
  assert.equal(momentAt(moments, 20).skill, "SQL");
  assert.equal(momentAt(moments, 36).skill, "Indexes");
  assert.equal(momentAt(moments, 1), null);
});
