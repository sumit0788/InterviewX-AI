import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, isServerSupabaseConfigured } from "@/lib/supabase/server";
import { InterviewSessionManager, isInterviewPersistenceConfigured } from "@/lib/interview-engine/session-manager";
import { toInterviewReport } from "@/lib/reports/report-data";

export const maxDuration = 60;

/**
 * Answers at once with what is saved. `?scores=wait` waits until the interview is scored, and `?scores=again`
 * also tries again after scoring has given up. `scoring` is "done", "pending" or "failed".
 */
export async function GET(request, context) {
  try {
    const scores = new URL(request.url).searchParams.get("scores");
    const again = scores === "again";
    const score = async (run) => {
      try { return await run(); }
      catch (error) {
        console.error("[api/reports/:id] Scoring failed", { name: error?.name || "UnknownError" });
        return "failed";
      }
    };
    const { id } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Interview report was not found." }, { status: 404 });
    if (!isInterviewPersistenceConfigured()) {
      const authorization = request.headers.get("authorization") || "";
      const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      let session = await InterviewSessionManager.getAuthorizedInterviewerContext(id, token);
      if (session.status !== "completed") return NextResponse.json({ error: "Finish the interview before viewing its report." }, { status: 409 });
      let scoring;
      if (scores) {
        scoring = await score(() => InterviewSessionManager.evaluateCompletedSession(id, token, { again }));
        session = await InterviewSessionManager.getAuthorizedInterviewerContext(id, token);
      }
      const report = toInterviewReport({
        session_id: session.sessionId,
        interview_type: session.interviewType,
        source_label: session.sourceLabel,
        status: session.status,
        started_at: new Date(session.startedAt).toISOString(),
        session_state: session,
      });
      return NextResponse.json({ success: true, report, scoring: scoring || report.scoring }, { headers: { "Cache-Control": "no-store" } });
    }
    if (!isServerSupabaseConfigured()) return NextResponse.json({ error: "Interview reports require a configured account and database." }, { status: 503 });
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in to view this interview report." }, { status: 401 });
    // Checks that the interview belongs to this user before it scores anything.
    const scoring = scores ? await score(() => InterviewSessionManager.evaluateOwnedSession(id, user.id, { again })) : null;
    const admin = createAdminClient();
    const [{ data, error }, { data: codingRows, error: codingError }, { data: monitoringRows, error: monitoringError }] = await Promise.all([
      admin.from("interview_engine_sessions")
        .select("session_id,user_id,interview_type,source_label,status,started_at,updated_at,session_state")
        .eq("session_id", id)
        .eq("user_id", user.id)
        .eq("status", "completed")
        .maybeSingle(),
      admin
      .from("coding_submissions")
      .select("submission_id,problem_id,question_index,language,submitted_code,public_tests_passed,public_tests_total,hidden_tests_passed,hidden_tests_total,runtime_ms,memory_kb,submission_status,coding_score,qualitative_feedback,public_test_results,hidden_test_results,created_at")
      .eq("session_id", id)
      .eq("user_id", user.id)
      .order("question_index", { ascending: true }),
      admin.from("interview_monitoring_events")
        .select("event_id,event_type,elapsed_seconds,confidence,candidate_note,created_at")
        .eq("session_id", id).eq("user_id", user.id).order("created_at", { ascending: true }).limit(500),
    ]);
    if (error || !data) return NextResponse.json({ error: "Interview report was not found." }, { status: 404 });
    if (codingError) console.error("[api/reports/:id] coding report lookup failed", { table: "coding_submissions", code: codingError.code || "unknown", message: codingError.message });
    if (monitoringError) console.error("[api/reports/:id] monitoring report lookup failed", { table: "interview_monitoring_events", code: monitoringError.code || "unknown", message: monitoringError.message });
    let coding = null;
    if (codingRows?.length) {
      const { data: problemData } = await admin.from("coding_problems")
        .select("problem")
        .eq("problem_id", codingRows[0].problem_id)
        .eq("user_id", user.id)
        .maybeSingle();
      const stored = problemData?.problem;
      const questions = [0, 1].map((questionIndex) => {
        const row = codingRows.find((item) => Number(item.question_index || 0) === questionIndex) || null;
        const question = stored?.questions?.[questionIndex] || (questionIndex === 0 ? stored : undefined);
        return { question_index: questionIndex, problemTitle: question?.title || `Coding question ${questionIndex + 1}`, problemDifficulty: question?.difficulty || (questionIndex === 0 ? "Easy" : "Medium"), submission: row };
      });
      const scored = questions.map((item) => item.submission?.coding_score == null ? null : Number(item.submission.coding_score)).filter((score) => score !== null);
      coding = { questions, overallCodingScore: scored.length === 2 ? Math.round(scored.reduce((sum, score) => sum + score, 0) / scored.length) : null };
    }
    const report = toInterviewReport(data);
    return NextResponse.json({ success: true, report, scoring: scoring || report.scoring, coding, monitoring: monitoringError ? null : monitoringRows || [] }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not load this interview report." }, { status: 503 });
  }
}
