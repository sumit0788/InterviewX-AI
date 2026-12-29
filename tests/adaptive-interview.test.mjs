import test from "node:test";
import assert from "node:assert/strict";
import { ANSWER_AREAS, DESIGN_AREAS, levelAfter, nextStep, openThreads, readAnswer, recordAnswerTool, startingLevel } from "../src/lib/interview-engine/adaptive.ts";
import { DURATION_BLUEPRINTS } from "../src/lib/planning/duration-templates.ts";

const note = (score, over = {}) => ({ area: "Technical knowledge", skill: "SQL", score, evidence: "x", gap: "", level: 2, round: 0, atSeconds: 0, ...over });
const stages = [{ name: "Introduction", duration: 2 }, { name: "Technical knowledge", duration: 8 }, { name: "Your questions and feedback", duration: 2 }];

test("every interview length runs through all stages in the order of a real interview", () => {
  for (const [minutes, plan] of Object.entries(DURATION_BLUEPRINTS)) {
    const names = plan.rounds.map((round) => round.name);
    assert.equal(plan.rounds.reduce((sum, round) => sum + round.durationMinutes, 0), Number(minutes));
    assert.equal(names[0], "Introduction");
    assert.equal(names.at(-1), "Your questions and feedback");
    for (const name of ["Experience and projects", "Technical knowledge", "Problem solving", "Behavioural"]) assert.ok(names.includes(name), `${minutes}: ${name}`);
    assert.equal(names.includes("Practical scenario"), Number(minutes) >= 40);
  }
});

test("good answers raise the level and weak ones lower it", () => {
  assert.equal(levelAfter(2, []), 2);
  assert.equal(levelAfter(2, [5]), 3);
  assert.equal(levelAfter(2, [4]), 2);
  assert.equal(levelAfter(2, [4, 4]), 3);
  assert.equal(levelAfter(3, [1]), 2);
  assert.equal(levelAfter(3, [2, 2]), 2);
  assert.equal(levelAfter(3, [4, 2, 4, 2]), 3);
  assert.equal(levelAfter(3, [3, 3, 3]), 3);
});

test("the level stays between 1 and 5", () => {
  assert.equal(levelAfter(5, [5, 5, 5]), 5);
  assert.equal(levelAfter(1, [1, 1, 1]), 1);
  assert.equal(levelAfter(5, [5, 5, 1]), 4);
});

test("experience, package and difficulty set the first level", () => {
  assert.ok(startingLevel({ years: 1 }) < startingLevel({ years: 8 }));
  assert.ok(startingLevel({ years: 3, difficulty: "Extreme" }) > startingLevel({ years: 3 }));
  for (const years of [0, 3, 20]) for (const difficulty of ["", "Principal"]) { const level = startingLevel({ years, difficulty, salaryBand: "40-50" }); assert.ok(level >= 1 && level <= 5); }
});

test("only real answers with a valid score are graded", () => {
  assert.equal(readAnswer({ kind: "question", score: 3 }), null);
  assert.equal(readAnswer({ kind: "answer", score: 9 }), null);
  assert.equal(readAnswer("5"), null);
  const answer = readAnswer({ kind: "answer", area: "Behavioural", skill: " team  conflict ", score: 4, evidence: "Named the case", gap: "None" });
  assert.deepEqual(answer, { area: "Behavioural", skill: "team conflict", score: 4, evidence: "Named the case", gap: "" });
});

test("the next step follows the clock, helps after weak answers and closes in time", () => {
  const at = (elapsedSeconds, stageNow, notes) => nextStep({ stages, start: 2, notes, elapsedSeconds, stageNow });
  const weak = at(200, 1, [note(2)]);
  assert.match(weak.advice, /hint|simpler/);
  assert.equal(at(200, 1, [note(5)]).level_change, "raised");
  assert.equal(at(200, 1, [note(1)]).level_change, "lowered");
  const moved = at(150, 0, [note(3)]);
  assert.equal(moved.stage, "Technical knowledge");
  assert.match(moved.advice, /Move to the stage/);
  assert.match(at(700, 2, [note(4)]).advice, /say goodbye/);
  assert.deepEqual(at(200, 1, [note(3)]).not_covered_yet, ANSWER_AREAS.filter((area) => area !== "Technical knowledge"));
});

test("the next question comes from the answer only when the answer allows it, and the reason is kept", () => {
  const at = (notes, over = {}) => nextStep({ stages, start: 2, notes, elapsedSeconds: 200, stageNow: 1, ...over });
  const deeper = at([note(4, { canFollowUp: true, thread: "we cached sessions in Redis", why: "They did not say how it expires." })]);
  assert.equal(deeper.next_move, "follow_up");
  assert.match(deeper.advice, /we cached sessions in Redis/);
  assert.match(deeper.because, /did not say how it expires/);
  const finished = at([note(4, { canFollowUp: false, why: "They covered every case." })]);
  assert.equal(finished.next_move, "new_topic");
  assert.match(finished.because, /They covered every case/);
  assert.equal(at([note(2, { canFollowUp: true, thread: "x" })]).next_move, "easier_version");
  assert.equal(at([note(1), note(2)]).next_move, "new_topic");
  assert.equal(at([note(4), note(4), note(4, { canFollowUp: true, thread: "x" })]).next_move, "new_topic");
  assert.equal(at([note(4)], { answered: false }).advice.includes("same question"), true);
});

test("things the candidate mentioned but was not asked about stay open for later", () => {
  const notes = [
    note(4, { skill: "Caching", canFollowUp: true, thread: "Redis for sessions", otherThreads: ["a Kafka queue", "sharding by user"], move: "follow_up" }),
    note(4, { skill: "sharding by user", canFollowUp: true, thread: "hot partitions", move: "next_stage" }),
  ];
  assert.deepEqual(openThreads(notes), ["hot partitions", "a Kafka queue"]);
  assert.deepEqual(nextStep({ stages, start: 2, notes: [...notes, note(4, { skill: "Indexes", canFollowUp: false })], elapsedSeconds: 200, stageNow: 1 }).open_threads, ["hot partitions", "a Kafka queue"]);
});

test("the last stage of a system design interview is examined, not closed", async () => {
  const { generateSystemDesignPlan } = await import("../src/lib/planning/system-design-plan.ts");
  const { rounds } = generateSystemDesignPlan({ candidateResume: { candidateName: "A" }, durationMinutes: 30, interviewMode: "system-design" });
  const at = (elapsedSeconds) => nextStep({ stages: rounds, start: 3, notes: [note(4, { area: "Reliability", canFollowUp: true, thread: "a standby region" })], elapsedSeconds, stageNow: 4, mode: "system-design" });
  assert.equal(at(25 * 60).stage, "Reliability and trade-offs");
  assert.equal(at(25 * 60).next_move, "follow_up");
  assert.equal(at(29 * 60).next_move, "close");
  assert.deepEqual(at(25 * 60).not_covered_yet, DESIGN_AREAS.filter((area) => area !== "Reliability"));
  const closing = [{ name: "Work", duration: 5 }, { name: "Your questions and feedback", duration: 5, questionCategories: ["Closing"] }];
  assert.equal(nextStep({ stages: closing, start: 2, notes: [note(4)], elapsedSeconds: 400, stageNow: 1 }).next_move, "candidate_questions");
});

test("each kind of interview grades its own areas, and the reasoning survives the trip to the server", () => {
  assert.deepEqual(recordAnswerTool("system-design").parameters.properties.area.enum, [...DESIGN_AREAS]);
  assert.deepEqual(recordAnswerTool("technical").parameters.properties.area.enum, [...ANSWER_AREAS]);
  assert.equal(readAnswer({ kind: "answer", area: "Trade-offs", score: 3 }, "system-design").area, "Trade-offs");
  const made = readAnswer({ kind: "answer", area: "Problem solving", skill: "Queues", score: 4, evidence: "e", can_follow_up: true, why: "New claim.", thread: "exactly once", other_threads: ["retries", "", "dead letters", "more"] });
  assert.deepEqual([made.canFollowUp, made.why, made.thread, made.otherThreads], [true, "New claim.", "exactly once", ["retries", "dead letters"]]);
  assert.deepEqual(readAnswer({ ...made, move: "follow_up" }), { ...made, move: "follow_up" });
  assert.equal(readAnswer({ ...made, move: "invented" }).move, undefined);
});
