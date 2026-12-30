import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { aptitudeDatabaseError } from "./database-errors";
import { minutesBetween, packQuestionIds, STORED_DURATION, storedCount, unpackQuestionIds } from "./assessment-storage";
import { evaluateAptitudeAnswers, loadQuestions, locateQuestion, pickAssessment, publicQuestion } from "./runtime";
const TABLE = "aptitude_assessments";
/** Answers sent when the timer reaches zero may arrive a moment late. */
const GRACE_MS = 5_000;

const failure = (operation, error) => ({ errorResponse: aptitudeDatabaseError(TABLE, operation, error) });
const problem = (status, error) => ({ status, error });
const isOver = (row, grace = 0) => Date.now() >= Date.parse(row.deadline_at) + grace;

function readAnswers(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([id, option]) => locateQuestion(id) && Number.isInteger(option) && option >= 0 && option <= 3));
}

export async function serializeAssessment(row) {
  const ids = unpackQuestionIds(row.question_ids);
  const answers = readAnswers(row.answers);
  const base = {
    assessmentId: row.assessment_id, status: row.status, minutes: minutesBetween(row.starts_at, row.deadline_at),
    startsAt: row.starts_at, deadlineAt: row.deadline_at, completedAt: row.completed_at, serverNow: Date.now(),
    answers, marked: row.marked_question_ids || [], questions: (await loadQuestions(ids)).map(publicQuestion),
  };
  return row.status === "in_progress" ? base : { ...base, results: await evaluateAptitudeAnswers(ids, answers) };
}

/** A short line for the history list. Counts are recomputed because long tests do not store them. */
export function summarizeAssessment(row) {
  const ids = unpackQuestionIds(row.question_ids);
  return {
    assessmentId: row.assessment_id, status: row.status, score: row.score, total: ids.length, createdAt: row.created_at,
    minutes: minutesBetween(row.starts_at, row.deadline_at), topicIds: [...new Set(ids.flatMap((id) => locateQuestion(id)?.topic.id || []))],
  };
}

const activeRow = (userId) => createAdminClient().from(TABLE).select("*").eq("user_id", userId).eq("status", "in_progress").order("created_at", { ascending: false }).limit(1).maybeSingle();

async function finish(row, status) {
  const ids = unpackQuestionIds(row.question_ids);
  const results = await evaluateAptitudeAnswers(ids, readAnswers(row.answers));
  const { data, error } = await createAdminClient().from(TABLE).update({
    status, score: results.score,
    correct_count: storedCount(results.correctCount, results.total), incorrect_count: storedCount(results.incorrectCount, results.total), unanswered_count: storedCount(results.unansweredCount, results.total),
    section_scores: results.sectionScores, completed_at: new Date().toISOString(),
  }).eq("assessment_id", row.assessment_id).eq("status", "in_progress").select("*").maybeSingle();
  if (error) return failure("submit the timed assessment", error);
  if (data) return { assessment: await serializeAssessment(data) };
  return getAssessment(row.user_id, row.assessment_id);
}

/** The test in progress, if there is one. A test whose time has run out is graded first. */
export async function getActiveAssessment(userId) {
  const { data, error } = await activeRow(userId);
  if (error) return failure("restore the active assessment", error);
  if (!data) return { assessment: null };
  return isOver(data, GRACE_MS) ? finish(data, "expired") : { assessment: await serializeAssessment(data) };
}

async function ownRow(userId, assessmentId) {
  const { data, error } = await createAdminClient().from(TABLE).select("*").eq("assessment_id", assessmentId).eq("user_id", userId).maybeSingle();
  if (error) return failure("load the assessment", error);
  return data ? { row: data } : problem(404, "Assessment not found.");
}

export async function getAssessment(userId, assessmentId) {
  const found = await ownRow(userId, assessmentId);
  if (!("row" in found)) return found;
  return found.row.status === "in_progress" && isOver(found.row, GRACE_MS) ? finish(found.row, "expired") : { assessment: await serializeAssessment(found.row) };
}

export async function startAssessment(userId, config, replaceActive) {
  const admin = createAdminClient();
  const { data: active, error: activeError } = await activeRow(userId);
  if (activeError) return failure("check for an active assessment", activeError);
  if (active) {
    if (!replaceActive && !isOver(active)) return { assessment: await serializeAssessment(active), restored: true };
    const closed = await finish(active, isOver(active) ? "expired" : "completed");
    if ("errorResponse" in closed) return closed;
  }
  const { data: recent, error: recentError } = await admin.from(TABLE).select("question_ids").eq("user_id", userId).order("created_at", { ascending: false }).limit(10);
  if (recentError) return failure("read earlier assessments", recentError);
  const now = Date.now();
  const ids = pickAssessment({ ...config, seed: (now ^ Math.floor(Math.random() * 2 ** 31)) >>> 0, avoid: new Set((recent || []).flatMap((row) => unpackQuestionIds(row.question_ids))) });
  if (!ids.length) return problem(400, "Choose at least one topic.");
  const { data, error } = await admin.from(TABLE).insert({
    user_id: userId, question_ids: packQuestionIds(ids), answers: {}, duration_minutes: STORED_DURATION, status: "in_progress",
    starts_at: new Date(now).toISOString(), deadline_at: new Date(now + config.minutes * 60_000).toISOString(),
  }).select("*").single();
  // Two clicks can race; the database allows one active test, so return the one that won.
  if (error?.code === "23505") return getActiveAssessment(userId);
  if (error) return failure("start a timed assessment", error);
  return { assessment: await serializeAssessment(data), restored: false };
}

/** Saves the full answer sheet, so a retry after a lost request can never drop an answer. */
export async function saveAssessmentProgress(userId, assessmentId, answers, marked) {
  const found = await ownRow(userId, assessmentId);
  if (!("row" in found)) return found;
  const { row } = found;
  if (row.status !== "in_progress") return problem(409, "This assessment is already finished.");
  if (isOver(row, GRACE_MS)) return problem(409, "Time is up. Submit to see your results.");
  const ids = new Set(unpackQuestionIds(row.question_ids));
  const sheet = Object.fromEntries(Object.entries(readAnswers(answers)).filter(([id]) => ids.has(id)));
  const marks = Array.isArray(marked) ? [...new Set(marked.filter((id) => typeof id === "string" && ids.has(id)))] : row.marked_question_ids || [];
  const { data, error } = await createAdminClient().from(TABLE).update({ answers: sheet, marked_question_ids: marks }).eq("assessment_id", assessmentId).eq("status", "in_progress").select("*").maybeSingle();
  if (error) return failure("save your answers", error);
  return data ? { row: data, saved: true } : problem(409, "This assessment is already finished.");
}

export async function submitAssessment(userId, assessmentId, answers, marked) {
  if (answers !== undefined) {
    const saved = await saveAssessmentProgress(userId, assessmentId, answers, marked);
    if ("errorResponse" in saved || ("status" in saved && saved.status === 404)) return saved;
  }
  const found = await ownRow(userId, assessmentId);
  if (!("row" in found)) return found;
  if (found.row.status !== "in_progress") return { assessment: await serializeAssessment(found.row) };
  return finish(found.row, isOver(found.row, GRACE_MS) ? "expired" : "completed");
}
