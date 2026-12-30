import { after, NextResponse } from "next/server";
import { InterviewSessionError, InterviewSessionManager } from "@/lib/interview-engine/session-manager";
import { ApiTiming } from "@/lib/observability/api-timing";

/** Leaves room for the scoring that starts after the response. */
export const maxDuration = 60;

export async function POST(request) {
  const timing = new ApiTiming("POST /api/interview/end");
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
    const authorization = request.headers.get("authorization") || "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    const session = await timing.measure("session_finalize_and_persist", () => InterviewSessionManager.endSession(sessionId, token));
    // The user does not wait for this. With luck the scores are there before the report is opened.
    after(() => InterviewSessionManager.evaluateCompletedSession(sessionId, token).catch((error) => {
      console.error("[interview] Scoring after the interview did not finish", { name: error?.name || "UnknownError" });
    }));
    return timing.finish(NextResponse.json({ success: true, session }, { headers: { "Cache-Control": "no-store" } }));
  } catch (error) {
    if (error instanceof InterviewSessionError) return timing.finish(NextResponse.json({ error: error.message }, { status: error.statusCode }));
    return timing.finish(NextResponse.json({ error: "Could not end the interview." }, { status: 503 }));
  }
}
