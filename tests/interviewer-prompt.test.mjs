import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildInterviewerInstruction } from "../src/lib/interview-engine/interviewer-prompt.ts";

const session = (overrides = {}) => ({
  interviewType: "role", totalDurationMinutes: 30, currentRoundIndex: 0, currentQuestionIndex: 0, askedQuestionTexts: [], transcript: [],
  activePlan: {
    planMetadata: { candidateName: "Asha", roleName: "Backend", experienceLevel: "entry-mid", salaryBand: "10-15 LPA", difficulty: "Standard", interviewMode: "technical" },
    rounds: [{ name: "Introduction", duration: 30, questions: [{ questionText: "Tell me about yourself", category: "Intro" }] }],
  },
  ...overrides,
});

test("a new interview opens with a question of its own and a resumed one does not greet again", () => {
  assert.match(buildInterviewerInstruction(session(), 180), /ask one question of your own that opens the first stage/);
  assert.match(buildInterviewerInstruction(session({ transcript: [{ role: "ai", text: "Hi" }] }), 180), /Do not greet again/);
});

test("resume facts reach the interviewer only for resume interviews", () => {
  const resume = session({ interviewType: "resume" });
  resume.activePlan.planMetadata.candidateContext = { projects: [{ name: "PayFlow" }] };
  assert.match(buildInterviewerInstruction(resume, 180), /PayFlow/);
  assert.match(buildInterviewerInstruction(session(), 180), /Resume: None provided/);
});

test("starting an interview never waits on AI planning", () => {
  for (const route of ["session/route.ts", "resume/start/route.ts"]) {
    assert.doesNotMatch(readFileSync(new URL(`../src/app/api/interview/${route}`, import.meta.url), "utf8"), /generateInterviewPlanWithGemini/);
  }
});

test("the interviewer is told to speak only English", () => {
  assert.match(buildInterviewerInstruction(session(), 180), /Speak only English/);
});

test("a resume interview opens on the candidate's own work, using the full resume text", () => {
  const resume = session({ interviewType: "resume" });
  resume.activePlan.planMetadata.candidateContext = { yearsExperience: 0, resumeText: "Built CampusCart" };
  const prompt = buildInterviewerInstruction(resume, 180);
  assert.match(prompt, /most substantial project or job in their resume/);
  assert.match(prompt, /Resume: "Built CampusCart"/);
  assert.doesNotMatch(prompt, /yearsExperience/);
});

test("no prepared question sentence reaches the interviewer, only topics and what strong answers show", async () => {
  const { INTERVIEW_QUESTION_BANK } = await import("../src/lib/planning/question-bank.ts");
  const planned = INTERVIEW_QUESTION_BANK.filter((item) => item.category === "DSA");
  const made = session();
  made.activePlan.rounds = [{ name: "Problem solving", duration: 30, goal: "One problem", questions: planned.map((item) => ({ questionText: item.prompt, technology: item.technology, expectedKeyPoints: item.expectedAnswerPoints, followUpQuestions: item.followUps, category: "DSA" })) }];
  const prompt = buildInterviewerInstruction(made, 180);
  for (const item of planned) for (const sentence of [item.prompt, ...item.followUps]) assert.ok(!prompt.includes(sentence), sentence);
  assert.ok(prompt.includes(planned[0].technology) && prompt.includes(planned[0].expectedAnswerPoints[0]));
});

test("a system design interview keeps its problem, has no behavioural part and does not close early", async () => {
  const { generateSystemDesignPlan } = await import("../src/lib/planning/system-design-plan.ts");
  const activePlan = generateSystemDesignPlan({ candidateResume: { candidateName: "Asha" }, jobRoleId: "full-stack", experienceLevelId: "senior", salaryBandId: "10-15 LPA", durationMinutes: 30, interviewMode: "system-design", systemDesignScenarioId: "design-uber" });
  const start = buildInterviewerInstruction(session({ activePlan }), 180);
  const later = buildInterviewerInstruction(session({ activePlan, currentRoundIndex: 3, transcript: [{ role: "ai", text: "Hi" }] }), 180);
  for (const prompt of [start, later]) {
    assert.match(prompt, /Problem to design: "Design a ride dispatch platform like Uber/);
    assert.doesNotMatch(prompt, /behavioural/i);
    assert.doesNotMatch(prompt, /Continue designing/);
  }
  assert.ok(activePlan.rounds.every((round) => round.goal));
});
