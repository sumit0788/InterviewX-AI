import "./support/app-modules.mjs";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { database, resetDatabase } from "./support/fake-supabase.mjs";
const { generateSystemDesignPlan } = await import("../src/lib/planning/system-design-plan.js");
const { GeminiService } = await import("../src/lib/gemini/gemini-service.js");

const useDatabase = (on) => {
  if (on) { process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co"; process.env.SUPABASE_SECRET_KEY = "test-key"; }
  else for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) delete process.env[name];
};
let count = 0;
/** Session code and report route with their own memory, like a separate server. */
async function server() {
  for (const key of Object.keys(globalThis)) if (key.startsWith("__interviewX")) delete globalThis[key];
  return (await import(`../src/lib/interview-engine/session-manager.js?speed=${++count}`)).InterviewSessionManager;
}
const ANSWER = "I would put a cache in front of the database";
async function finished(manager, answer = ANSWER) {
  const plan = generateSystemDesignPlan({ candidateResume: { candidateName: "Asha", currentRole: "Engineer", yearsExperience: 2, topSkills: [], summary: "" }, jobRoleId: "full-stack", experienceLevelId: "entry-mid", salaryBandId: "10-15 LPA", durationMinutes: 30, interviewMode: "system-design" });
  const { session, sessionToken } = await manager.startSession({ plan, candidateName: "Asha", roleTitle: "Engineer", experienceLevel: "entry-mid" });
  await manager.beginSession(session.sessionId, sessionToken);
  await manager.appendLiveTranscript(session.sessionId, sessionToken, "ai", "How would you handle more reads?");
  if (answer) await manager.appendLiveTranscript(session.sessionId, sessionToken, "candidate", answer);
  await manager.endSession(session.sessionId, sessionToken);
  return [session.sessionId, sessionToken];
}
/** Stands in for the model. Every call waits until the test answers it. */
function fakeScoring() {
  const calls = [];
  GeminiService.generateStructured = () => new Promise((resolve, reject) => calls.push({ fail: () => reject(new Error("503")), answer: (score = 70, evidence = ANSWER) => resolve({ value: { categories: [{ category: "Scalability", score, evidence }], sections: [], findings: [] } }) }));
  return calls;
}
const until = async (ready) => { for (let i = 0; !ready(); i++) { assert.ok(i < 500, "it never happened"); await new Promise((resolve) => setTimeout(resolve, 2)); } };
const errors = console.error;
beforeEach(() => { resetDatabase(); useDatabase(true); console.error = () => {}; });
test.after(() => { console.error = errors; });

test("a report opens without waiting for its scores", async () => {
  useDatabase(false);
  const calls = fakeScoring();
  const { InterviewSessionManager: manager } = await import("../src/lib/interview-engine/session-manager.js");
  const { GET } = await import("../src/app/api/reports/[id]/route.js");
  const [id, token] = await finished(manager);
  const open = async (query = "") => (await GET(new Request(`http://localhost/api/reports/${id}${query}`, { headers: { Authorization: `Bearer ${token}` } }), { params: Promise.resolve({ id }) })).json();
  const scoring = manager.evaluateCompletedSession(id, token);
  await until(() => calls.length === 1);
  const first = await open();
  assert.equal(first.scoring, "pending");
  assert.equal(first.report.overallScore, null);
  assert.equal(first.report.turns.at(-1).text, ANSWER);
  const waiting = open("?scores=wait");
  calls[0].answer();
  assert.equal(await scoring, "done");
  const second = await waiting;
  assert.equal(second.scoring, "done");
  assert.equal(second.report.overallScore, 70);
  assert.equal(calls.length, 1);
  assert.equal((await open()).scoring, "done");
});

test("two servers score one interview only once", async () => {
  const calls = fakeScoring();
  const a = await server(), [id, token] = await finished(a), b = await server();
  const first = a.evaluateCompletedSession(id, token);
  await until(() => calls.length === 1);
  assert.equal(await b.evaluateCompletedSession(id, token), "pending");
  calls[0].answer();
  assert.equal(await first, "done");
  assert.equal(await b.evaluateCompletedSession(id, token), "done");
  assert.equal(calls.length, 1);
});

test("scoring that fails can be repeated, and after three failures only on request", async () => {
  const calls = fakeScoring(), manager = await server(), [id, token] = await finished(manager);
  for (let attempt = 1; attempt <= 3; attempt++) {
    const run = manager.evaluateCompletedSession(id, token);
    await until(() => calls.length === attempt);
    calls.at(-1).fail();
    assert.equal(await run, "failed");
  }
  assert.equal(await manager.evaluateCompletedSession(id, token), "failed");
  assert.equal(calls.length, 3);
  const again = manager.evaluateCompletedSession(id, token, { again: true });
  await until(() => calls.length === 4);
  calls[3].answer();
  assert.equal(await again, "done");
  assert.equal(database.tables.interview_engine_sessions.get(id).session_state.evaluationAttempted, true);
});

test("scores that could not be saved are worked out again", async () => {
  const calls = fakeScoring(), manager = await server(), [id, token] = await finished(manager);
  const run = manager.evaluateCompletedSession(id, token);
  await until(() => calls.length === 1);
  database.fail = (action, table) => action === "update" && table === "interview_engine_sessions" ? { code: "500", message: "down" } : null;
  calls[0].answer();
  await assert.rejects(run);
  database.fail = null;
  database.tables.interview_engine_sessions.get(id).locked_until = null;
  const second = manager.evaluateCompletedSession(id, token);
  await until(() => calls.length === 2);
  calls[1].answer();
  assert.equal(await second, "done");
});

test("scores written as text count, and scores without a real quote are a failure to retry", async () => {
  const calls = fakeScoring(), manager = await server(), [id, token] = await finished(manager);
  const saved = () => database.tables.interview_engine_sessions.get(id).session_state;
  const invented = manager.evaluateCompletedSession(id, token);
  await until(() => calls.length === 1);
  calls[0].answer(90, "I never said this");
  assert.equal(await invented, "failed");
  assert.equal(saved().evaluationEvidence.length, 0);
  const text = manager.evaluateCompletedSession(id, token);
  await until(() => calls.length === 2);
  calls[1].answer("40");
  assert.equal(await text, "done");
  assert.equal(saved().evaluationEvidence[0].score, 40);
});

test("only the owner can have an interview scored without its token", async () => {
  const calls = fakeScoring(), a = await server(), [id] = await finished(a);
  database.tables.interview_engine_sessions.get(id).user_id = "owner";
  const manager = await server();
  await assert.rejects(manager.evaluateOwnedSession(id, "someone else"), { statusCode: 404 });
  await assert.rejects(manager.evaluateOwnedSession(id, undefined), { statusCode: 404 });
  const run = manager.evaluateOwnedSession(id, "owner");
  await until(() => calls.length === 1);
  calls[0].answer();
  assert.equal(await run, "done");
});

test("an interview without answers is finished without asking a model", async () => {
  const calls = fakeScoring(), manager = await server(), [id, token] = await finished(manager, "");
  assert.equal(await manager.evaluateCompletedSession(id, token), "done");
  assert.equal(calls.length, 0);
});

const race = (replies, isFatal) => {
  const asked = [];
  const result = GeminiService.raceModels(Object.keys(replies), (model) => { asked.push(model); return replies[model](); }, 20, isFatal);
  return { asked, result };
};
const never = () => new Promise(() => {});
const failing = (status) => () => Promise.reject(Object.assign(new Error(String(status)), { status }));

test("silent models do not hold up the ones behind them", async () => {
  const { asked, result } = race({ a: never, b: never, c: async () => "c" });
  assert.equal(await result, "c");
  assert.deepEqual(asked, ["a", "b", "c"]);
});
test("a quick first model is the only one asked, and a failure moves on at once", async () => {
  const quick = race({ a: async () => "a", b: never });
  assert.equal(await quick.result, "a");
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.deepEqual(quick.asked, ["a"]);
  assert.equal(await race({ a: failing(503), b: async () => "b" }).result, "b");
});
test("a wrong key stops everything, and if all models fail the first reason is given", async () => {
  const wrongKey = race({ a: failing(401), b: async () => "b" }, (error) => error.status === 401);
  await assert.rejects(wrongKey.result, { status: 401 });
  assert.deepEqual(wrongKey.asked, ["a"]);
  await assert.rejects(race({ a: failing(503), b: failing(429) }).result, { status: 503 });
});
