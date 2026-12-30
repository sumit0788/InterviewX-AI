import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
export async function loadCodingQuestion(sessionId, userId, questionIndex) {
  if (questionIndex !== 0 && questionIndex !== 1) throw new Error("A valid coding question index is required.");
  const { data, error } = await createAdminClient().from("coding_problems")
    .select("problem_id,problem")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("[coding-problem-db] read failed", { table: "coding_problems", code: error.code || "unknown", message: error.message });
    throw new Error("Could not load the coding problem.");
  }
  if (!data?.problem) throw new Error("The coding assessment has not been prepared yet.");
  const record = data.problem;
  const assessment = "questions" in record ? record : { assessmentId: data.problem_id, version: 1, totalDurationMinutes: 30, questions: [record, record] };
  const question = assessment.questions[questionIndex];
  if (!question) throw new Error("The requested coding question does not exist.");
  return { problemId: data.problem_id, assessment, question };
}

export function selectLanguage(languages, key) {
  if (typeof key !== "string") return null;
  return languages.find((language) => language.key === key) || null;
}
