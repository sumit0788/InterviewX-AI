import "./support/app-modules.mjs";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { database, resetDatabase } from "./support/fake-supabase.mjs";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SECRET_KEY = "test-key";
const { GeminiService } = await import("../src/lib/gemini/index.ts");
const { generateDeterministicPlan } = await import("../src/lib/planning/planner-engine.ts");
const { InterviewSessionManager: manager } = await import("../src/lib/interview-engine/session-manager.ts");
const { INTERVIEW_QUESTION_BANK } = await import("../src/lib/planning/question-bank.ts");

/** Stands in for Gemini: answers each prompt in turn and keeps the prompts. */
let prompts = [], replies = [];
GeminiService.generateStructured = async (prompt) => { prompts.push(prompt); const value = replies.shift(); if (value instanceof Error || !value) throw value || new Error("no reply"); return { value }; };
const begin = async () => {
  const plan = generateDeterministicPlan({ candidateResume: { candidateName: "Asha", currentRole: "Engineer", yearsExperience: 2, topSkills: [], summary: "" }, jobRoleId: "backend", experienceLevelId: "entry-mid", salaryBandId: "10-15 LPA", durationMinutes: 30 });
  const { session, sessionToken } = await manager.startSession({ plan, candidateName: "Asha", roleTitle: "Backend", experienceLevel: "entry-mid" });
  await manager.beginSession(session.sessionId, sessionToken);
  return [session.sessionId, sessionToken];
};
const reply = (analysis, over = {}) => ({ acknowledgment: "Okay.", difficulty: "Standard", evidenceScores: [], analysis: { kind: "answer", area: "Technical knowledge", skill: "Caching", score: 4, evidence: "e", gap: "", can_follow_up: true, why: "w", ...analysis }, followUpQuestion: "How do those Redis sessions expire?", newTopicQuestion: "Which part of the billing service did you own?", ...over });
beforeEach(() => { resetDatabase(); prompts = []; replies = []; });

test("a follow-up is asked when the answer allows it, otherwise the topic changes", async () => {
  const [id, token] = await begin();
  replies = [reply({ thread: "Redis sessions" }), reply({ can_follow_up: false, why: "Fully covered." })];
  const first = await manager.processCandidateTurn(id, token, "We kept sessions in Redis.");
  assert.equal(first.isFollowUp, true);
  assert.match(first.aiResponseText, /How do those Redis sessions expire\?/);
  const second = await manager.processCandidateTurn(id, token, "They expire after thirty minutes.");
  assert.equal(second.isFollowUp, false);
  assert.match(second.aiResponseText, /billing service/);
  const { answerNotes } = await manager.getAuthorizedInterviewerContext(id, token);
  assert.deepEqual(answerNotes.map((note) => [note.move, note.why]), [["follow_up", "w"], ["new_topic", "Fully covered."]]);
  assert.equal(JSON.stringify(second.session).includes("Fully covered."), false, "the reasoning stays private during the interview");
});

test("a repeated question is replaced by one written from the conversation", async () => {
  const [id, token] = await begin();
  replies = [reply({}), reply({ can_follow_up: false }, { newTopicQuestion: "How do those Redis sessions expire?" }), { question: "You mentioned billing. What happened when a payment arrived twice?" }];
  await manager.processCandidateTurn(id, token, "We kept sessions in Redis.");
  const next = await manager.processCandidateTurn(id, token, "Billing used a queue.");
  assert.match(next.aiResponseText, /payment arrived twice/);
  assert.match(prompts[2], /Billing used a queue/);
});

test("prepared questions are used only when Gemini cannot write one", async () => {
  const [id, token] = await begin();
  // Ten minutes in, the interview is in its technical stage, which has several prepared questions.
  const row = database.tables.interview_engine_sessions.get(id);
  row.session_state.startedAt -= 10 * 60_000;
  row.updated_at = new Date(Date.parse(row.updated_at) + 1).toISOString();
  const isPrepared = (text) => INTERVIEW_QUESTION_BANK.some((item) => text.includes(item.prompt)) || /Explain .* in your own words|Describe how you would handle/.test(text);
  replies = [{ question: "What did you build most recently?" }];
  assert.equal(isPrepared((await manager.nextQuestion(id, token)).questionText), false);
  replies = [new Error("down")];
  assert.equal(isPrepared((await manager.nextQuestion(id, token)).questionText), true);
});
