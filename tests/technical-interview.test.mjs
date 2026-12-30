import "./support/app-modules.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { gradeLiveAnswer, levelOf, nextPoint, openMistakes, readAnswer, recordAnswerTool } from "../src/lib/interview-engine/adaptive.js";
import { buildInterviewerInstruction } from "../src/lib/interview-engine/interviewer-prompt.js";
import { reasoningStart, spokenOnly } from "../src/lib/gemini/english-transcript.js";
const { createLiveInterviewPlan } = await import("../src/lib/planning/planner-engine.js");
const { generateSystemDesignPlan } = await import("../src/lib/planning/system-design-plan.js");

const plan = (over = {}) => createLiveInterviewPlan({ candidateResume: { candidateName: "Asha", currentRole: "Engineer", yearsExperience: 2, topSkills: [], summary: "", projects: [] }, jobRoleId: "backend", experienceLevelId: "entry-mid", salaryBandId: "10-15 LPA", durationMinutes: 30, interviewType: "role", ...over });
const TECHNICAL = 2, SOLVING = 3;
/** A live interview in the middle of a stage. */
const interview = (stageNow = TECHNICAL, over = {}) => {
  const stages = over.stages || plan().rounds, session = { stages, start: 2, mode: "technical", notes: [], stageNow, elapsedSeconds: stages.slice(0, stageNow).reduce((sum, stage) => sum + stage.duration * 60, 0) + 10 };
  return { session, topics: stages[stageNow].coverage?.points, answer: (args = {}, flags) => {
    const graded = gradeLiveAnswer(session, { kind: "answer", area: "Technical knowledge", skill: `skill ${session.notes.length}`, topic: "Other", result: "correct", score: 4, evidence: "e", gap: "", can_follow_up: true, why: "w", thread: "t", ...args }, flags);
    session.stageNow = graded.stage;
    return graded.step;
  } };
};

test("a vague answer is pressed, a false one is tested and a missing one gets a hint", () => {
  const vague = interview().answer({ result: "vague", score: 2 });
  assert.equal(vague.next_move, "be_specific");
  assert.match(vague.advice, /Do not help/);
  assert.doesNotMatch(vague.advice, /hint/);
  const wrong = interview().answer({ result: "wrong", score: 1, gap: "HashMap is thread safe." });
  assert.equal(wrong.next_move, "challenge");
  assert.match(wrong.advice, /do not correct it yet/);
  assert.match(interview().answer({ result: "no_idea", score: 1 }).advice, /hint/);
});

test("a second weak answer ends the subject, with a correction when it was false", () => {
  const vague = interview(); vague.answer({ result: "vague", score: 2 });
  assert.equal(vague.answer({ result: "vague", score: 2 }).next_move, "new_topic");
  const wrong = interview(); wrong.answer({ result: "wrong", score: 1, gap: "HashMap is thread safe." });
  const after = wrong.answer({ result: "wrong", score: 1, gap: "HashMap never loses writes." });
  assert.equal(after.next_move, "new_topic");
  assert.match(after.advice, /Correct it in one plain sentence/);
  assert.deepEqual(openMistakes(wrong.session.notes), []);
  const mixed = interview(); mixed.answer({ result: "vague", score: 2 });
  assert.equal(mixed.answer({ result: "wrong", score: 2, gap: "An index locks the row." }).next_move, "challenge");
});

test("one subject never takes more than its share, even when every answer names a new skill", () => {
  const { answer, session, topics } = interview();
  const moves = [];
  for (let i = 0; i < 9; i++) moves.push(answer({ result: "partly_correct", score: 3, gap: "more detail" }).next_move);
  assert.deepEqual(moves, ["follow_up", "follow_up", "new_topic", "follow_up", "follow_up", "new_topic", "follow_up", "follow_up", "new_topic"]);
  const named = session.notes.map((note) => note.nextTopic).filter(Boolean);
  assert.equal(new Set(named).size, 3);
  assert.ok(named.every((topic) => topics.includes(topic)));
});

test("a good answer is taken deeper in a different way each time", () => {
  const { answer } = interview();
  const [first, second] = [answer(), answer()];
  assert.deepEqual([first.next_move, second.next_move], ["go_deeper", "go_deeper"]);
  assert.match(first.advice, /underneath/);
  assert.match(second.advice, /breaks/);
});

test("a false claim nobody tested is brought up again, once", () => {
  const { answer, session } = interview();
  answer({ result: "wrong", score: 1, gap: "HashMap is thread safe.", other_mistakes: ["Strings are compared by content with =="] });
  answer({ can_follow_up: true });
  const back = answer({ can_follow_up: false });
  assert.equal(back.next_move, "challenge");
  assert.match(back.advice, /Strings are compared by content/);
  assert.equal(answer({ can_follow_up: false }).next_move, "new_topic");
  assert.deepEqual(openMistakes(session.notes), []);
});

test("problem solving stays with one problem and walks through its steps", () => {
  const { answer } = interview(SOLVING);
  const seen = [];
  for (const topic of ["Understanding the problem", "First approach", "Better approach", "Edge cases"]) { const step = answer({ topic, area: "Problem solving" }); assert.equal(step.next_move, "next_step"); seen.push(step.next_topic); }
  assert.deepEqual(seen, ["First approach", "Better approach", "Edge cases", "Time and space cost"]);
  assert.match(answer({ topic: "Time and space cost" }).advice, /change one constraint/);
  assert.equal(interview(SOLVING).answer({ topic: "First approach" }).next_topic, "Better approach");
  assert.match(interview(SOLVING).answer({ kind: "question" }).advice, /answer it in one short sentence/);
});

test("a good story is followed when the stage has no other subject left", () => {
  const { answer } = interview(0);
  answer({ topic: "Background and motivation", score: 3 });
  const step = answer({ thread: "customers were charged twice" });
  assert.equal(step.next_move, "go_deeper");
  assert.match(step.advice, /charged twice/);
});

test("a new stage opens with its own subject", () => {
  const { session, answer, topics } = interview(TECHNICAL);
  session.elapsedSeconds = 16 * 60 + 5;
  const solving = answer();
  assert.equal(solving.next_move, "next_stage");
  assert.match(solving.advice, /State one small coding problem/);
  const early = interview(1, { stages: session.stages });
  early.session.elapsedSeconds = 8 * 60 + 5;
  assert.equal(early.answer().next_topic, topics[0]);
});

test("a long answer does not make a short stage disappear", () => {
  const { session, answer } = interview(TECHNICAL, { stages: plan({ durationMinutes: 20 }).rounds });
  session.elapsedSeconds = 15 * 60 + 20;
  assert.equal(answer().stage, "Problem solving");
  assert.equal(answer().stage, "Behavioural");
  session.elapsedSeconds = 19 * 60 + 10;
  assert.equal(answer().next_move, "close");
});

test("the same answer graded twice counts once, and a grade of the interviewer's own question does not count", () => {
  const { session, answer } = interview();
  answer({ score: 3, result: "partly_correct", gap: "g" });
  answer({ score: 4 }, { interviewerSpoke: false });
  assert.deepEqual(session.notes.map((note) => note.score), [4]);
  assert.equal(answer({ score: 1, result: "vague" }, { alreadyAsked: true }).next_move, "wait");
  assert.equal(session.notes.length, 1);
  const missed = interview();
  missed.answer({ result: "wrong", score: 1, gap: "a" });
  missed.answer({}, { alreadyAsked: true, graded: false });
  assert.equal(missed.answer({ result: "wrong", score: 1, gap: "b" }).next_move, "challenge");
});

test("fluent but false or empty answers cannot score well, and only technical answers move the level", () => {
  const { rounds } = plan();
  for (const result of ["wrong", "vague", "no_idea"]) assert.equal(readAnswer({ kind: "answer", score: 5, result }, "technical", rounds).score, 2);
  const note = (area) => ({ area, score: 5 });
  assert.equal(levelOf(2, [note("Behavioural"), note("Communication")], "technical"), 2);
  assert.equal(levelOf(2, [note("Technical knowledge")], "technical"), 3);
});

test("topics come from the role and the resume, and what the browser saves is read back", () => {
  const resume = plan({ interviewType: "resume", candidateResume: { candidateName: "Asha", currentRole: "Dev", yearsExperience: 1, topSkills: ["Kafka", "Redis"], summary: "", projects: [], resumeText: "x" } });
  assert.deepEqual(new Set(resume.rounds[TECHNICAL].coverage.points.slice(0, 2)), new Set(["Kafka", "Redis"]));
  const { session, answer } = interview();
  answer({ result: "wrong", score: 1, gap: "g", other_mistakes: ["m"] });
  const { level, round, atSeconds, ...saved } = session.notes[0];
  assert.deepEqual(readAnswer(session.notes[0], "technical", session.stages), saved);
  assert.ok(level && round === TECHNICAL && atSeconds);
  assert.ok(nextPoint(session.stages[TECHNICAL], session.notes));
});

test("system design interviews keep their own tool and rules", () => {
  const { rounds } = generateSystemDesignPlan({ candidateResume: { candidateName: "A" }, durationMinutes: 30, interviewMode: "system-design" });
  assert.deepEqual(recordAnswerTool("system-design", rounds), recordAnswerTool("system-design"));
  const activePlan = plan(), session = { interviewType: "role", totalDurationMinutes: 30, currentRoundIndex: 0, askedQuestionTexts: [], transcript: [], activePlan };
  assert.match(buildInterviewerInstruction(session, 60), /be_specific: they stayed general/);
  const design = generateSystemDesignPlan({ candidateResume: { candidateName: "A" }, durationMinutes: 30, interviewMode: "system-design" });
  assert.doesNotMatch(buildInterviewerInstruction({ ...session, activePlan: design }, 60), /be_specific|next_step/);
});

test("leaked markers and spoken reasoning are recognised, normal questions are not", () => {
  assert.equal(spokenOnly('What fails first? <no speech detected>post="true"}'), "What fails first?");
  assert.equal(spokenOnly("<!-- No speech output required -->"), "");
  assert.equal(spokenOnly("Is a < b here, and b > c?"), "Is a < b here, and b > c?");
  assert.equal(reasoningStart("Thinking Process: 1. **Analyze the Answer**: The candidate"), 0);
  const mixed = 'How would you store the input? * "Right, it does re-render" * Ask the next question';
  assert.equal(mixed.slice(0, reasoningStart(mixed)), "How would you store the input?");
  for (const line of ["What is your thought process here?", "Walk me through one request.", "Let me think about that. What is 2 ** 3?", "If n is 4, what is n * 2 here?"]) assert.equal(reasoningStart(line), -1, line);
});
