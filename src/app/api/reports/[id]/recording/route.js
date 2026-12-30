import { NextResponse } from "next/server";
import { isInterviewPersistenceConfigured } from "@/lib/interview-engine/session-manager";
import { deleteRecordingFiles, ownsInterview, readRecording, uploadLinks } from "@/lib/recording/cloud-storage";
import { createClient, isServerSupabaseConfigured } from "@/lib/supabase/server";

const answer = (body, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Runs `work` only for the signed-in owner of the interview. */
async function forOwner(context, work) {
  try {
    const { id } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return answer({ error: "Interview was not found." }, 404);
    if (!isServerSupabaseConfigured() || !isInterviewPersistenceConfigured()) return answer({ error: "This website has no account storage." }, 501);
    const { data: { user } } = await (await createClient()).auth.getUser();
    if (!user) return answer({ error: "Sign in to use your recordings." }, 401);
    if (!await ownsInterview(user.id, id)) return answer({ error: "Interview was not found." }, 404);
    return await work(user.id, id);
  } catch (error) {
    console.error("[api/reports/:id/recording] Storage request failed", { name: error?.name || "UnknownError", status: error?.status, code: error?.code });
    return answer({ error: "The recording storage did not answer. Please try again." }, 503);
  }
}

/** Where the video files of this interview can be downloaded for the next hour. */
export async function GET(_request, context) {
  return forOwner(context, async (userId, id) => answer({ parts: await readRecording(userId, id) }));
}

/** Links for uploading `{ names }`. The browser sends the video straight to the storage. */
export async function POST(request, context) {
  return forOwner(context, async (userId, id) => {
    const body = await request.json().catch(() => null);
    const links = await uploadLinks(userId, id, body?.names);
    return links ? answer({ links }) : answer({ error: "The file names are not valid." }, 400);
  });
}

export async function DELETE(_request, context) {
  return forOwner(context, async (userId, id) => { await deleteRecordingFiles(userId, id); return answer({ success: true }); });
}
