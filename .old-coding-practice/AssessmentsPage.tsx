"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Clock3, RotateCcw, X } from "lucide-react";
import { usePersistentError } from "@/components/coding-practice/usePersistentError";
import { readPracticeApiResponse } from "@/lib/coding-practice/api-response";

type Assessment = { assessment_id: string; duration_minutes: number; deadline_at: string; status: string; problem_slugs: string[] };
function remaining(deadline: string) { const timestamp = Date.parse(deadline); return Number.isFinite(timestamp) ? Math.max(0, Math.ceil((timestamp - Date.now()) / 1000)) : 0; }
function format(seconds: number) { return `${String(Math.floor(seconds / 3600)).padStart(2, "0")}:${String(Math.floor(seconds % 3600 / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`; }
function isAssessment(value: unknown): value is Assessment {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Assessment>;
  return typeof item.assessment_id === "string" && typeof item.deadline_at === "string" && Number.isFinite(Date.parse(item.deadline_at)) && typeof item.status === "string" && Array.isArray(item.problem_slugs) && item.problem_slugs.every((slug) => typeof slug === "string");
}

export default function AssessmentsPage() {
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [duration, setDuration] = useState(90);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = usePersistentError("ix:practice:assessment-page");
  const [refreshKey, setRefreshKey] = useState(0);
  const expirySent = useRef(false);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const data = await readPracticeApiResponse(await fetch("/api/coding-practice/assessment", { cache: "no-store", signal }));
    if (!data || typeof data !== "object" || !("assessment" in data)) throw new Error("The assessment response was invalid. Retry loading assessments.");
    const restored = (data as { assessment: unknown }).assessment;
    if (restored !== null && !isAssessment(restored)) throw new Error("The saved assessment record is incomplete. Retry restoration.");
    setAssessment(restored as Assessment | null);
    setSeconds(restored?.status === "in_progress" ? remaining(restored.deadline_at) : 0);
    expirySent.current = false;
    setError("");
  }, [setError]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void refresh(controller.signal).catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not restore the assessment."); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [refresh, refreshKey, setError]);

  const finishAtDeadline = useCallback(async (current: Assessment) => {
    setBusy(true);
    try {
      const data = await readPracticeApiResponse(await fetch("/api/coding-practice/assessment", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assessmentId: current.assessment_id }) }));
      if (!data || typeof data !== "object" || !isAssessment((data as { assessment?: unknown }).assessment)) throw new Error("The server did not confirm the assessment end. Retry the request.");
      setAssessment((data as { assessment: Assessment }).assessment);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not end the assessment.");
    } finally { setBusy(false); }
  }, [setError]);

  useEffect(() => {
    if (!assessment || assessment.status !== "in_progress") return;
    const id = window.setInterval(() => {
      const left = remaining(assessment.deadline_at);
      setSeconds(left);
      if (left === 0 && !expirySent.current) {
        expirySent.current = true;
        void finishAtDeadline(assessment);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [assessment, finishAtDeadline]);

  async function start() {
    setBusy(true);
    try {
      const data = await readPracticeApiResponse(await fetch("/api/coding-practice/assessment", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ durationMinutes: duration }) }));
      if (!data || typeof data !== "object" || !isAssessment((data as { assessment?: unknown }).assessment)) throw new Error("The server did not return a valid assessment. Retry starting it.");
      const started = (data as { assessment: Assessment }).assessment;
      setAssessment(started);
      setSeconds(started.status === "in_progress" ? remaining(started.deadline_at) : 0);
      expirySent.current = false;
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Assessment could not start."); }
    finally { setBusy(false); }
  }

  async function finish() {
    if (!assessment) return;
    setBusy(true);
    try {
      const data = await readPracticeApiResponse(await fetch("/api/coding-practice/assessment", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assessmentId: assessment.assessment_id }) }));
      if (!data || typeof data !== "object" || !isAssessment((data as { assessment?: unknown }).assessment)) throw new Error("The server did not confirm the assessment status. Retry ending it.");
      setAssessment((data as { assessment: Assessment }).assessment);
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not finish assessment."); }
    finally { setBusy(false); }
  }

  const active = assessment?.status === "in_progress";
  return <main className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8">
    <h1 className="text-3xl font-bold">Timed assessments</h1><p className="mt-2 max-w-2xl text-slate-400">Solve one Easy, one Medium and one Hard problem against a server-enforced deadline. Your timer survives refreshes.</p>
    {error && <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100"><span>{error}</span><div className="flex gap-2"><button onClick={() => { setLoading(true); setRefreshKey((value) => value + 1); }} className="inline-flex items-center gap-2 rounded-lg border border-amber-300/30 px-3 py-2"><RotateCcw size={14}/>Retry restore</button><button aria-label="Dismiss error" onClick={() => setError("")} className="rounded-lg border border-amber-300/30 p-2"><X size={15}/></button></div></div>}
    <section className="mt-7 rounded-2xl border border-slate-800 bg-[#101821] p-6 sm:p-8"><div className="flex flex-wrap items-start justify-between gap-4"><div><span className="text-xs font-semibold uppercase tracking-[.16em] text-lime-200">Three question challenge</span><h2 className="mt-2 text-2xl font-semibold">{assessment ? `${assessment.duration_minutes}-minute assessment` : "Timed assessment"}</h2><p className="mt-2 text-sm text-slate-400">Easy → Medium → Hard · Public and hidden tests · Saved submissions</p></div>{active && <div className="rounded-xl border border-lime-300/25 bg-lime-300/5 px-4 py-3 text-right"><p className="text-xs text-slate-400">Time remaining</p><p className="mt-1 font-mono text-2xl font-bold text-lime-200">{format(seconds)}</p></div>}</div>
      <div className="mt-6 flex flex-wrap items-center gap-3">{loading ? <p role="status" className="text-sm text-slate-400">Restoring your assessment…</p> : active ? <><Link href={`/coding-practice/${assessment.problem_slugs[0]}?assessmentId=${assessment.assessment_id}`} className="inline-flex items-center gap-2 rounded-xl bg-lime-300 px-4 py-3 font-semibold text-slate-950 hover:bg-lime-200">Continue assessment <ArrowRight size={16}/></Link><button disabled={busy} onClick={finish} className="rounded-xl border border-slate-700 px-4 py-3 text-sm text-slate-300 disabled:opacity-50">{busy ? "Saving…" : "Finish assessment"}</button></> : <><label className="flex items-center gap-3 rounded-xl border border-slate-700 px-3 py-2 text-sm">Duration<select value={duration} onChange={(event) => setDuration(Number(event.target.value))} className="bg-transparent text-slate-100 outline-none" disabled={busy || loading}>{[60, 75, 90, 120].map((minutes) => <option className="bg-slate-900" key={minutes} value={minutes}>{minutes} minutes</option>)}</select></label><button disabled={busy || loading} onClick={() => void start()} className="rounded-xl bg-lime-300 px-5 py-3 font-semibold text-slate-950 disabled:opacity-50">{busy ? "Starting…" : assessment ? "Start new assessment" : "Start assessment"}</button></>}</div>
    </section>
    {assessment && !loading && <section className="mt-5 rounded-2xl border border-slate-800 bg-[#101821] p-6"><div className="flex items-center gap-2"><Clock3 size={18} className="text-lime-200"/><h2 className="font-semibold">{assessment.status.replaceAll("_", " ")} assessment</h2></div><p className="mt-1 text-sm text-slate-500">Deadline {new Date(assessment.deadline_at).toLocaleString()}</p><div className="mt-4 grid gap-3 sm:grid-cols-3">{assessment.problem_slugs.map((slug, index) => <Link key={`${assessment.assessment_id}:${slug}`} href={`/coding-practice/${slug}?assessmentId=${assessment.assessment_id}`} className="rounded-xl border border-slate-800 bg-slate-900 p-4 hover:border-lime-300/40"><p className="text-xs uppercase tracking-wider text-slate-500">Question {index + 1}</p><p className="mt-2 font-semibold capitalize">{slug.replaceAll("-", " ")}</p><p className="mt-1 text-sm text-slate-500">{["Easy", "Medium", "Hard"][index] || "Practice"}</p></Link>)}</div></section>}
    {!loading && !assessment && !error && <div className="mt-5 rounded-2xl border border-slate-800 bg-[#101821] p-6 text-sm text-slate-400">You have no saved assessment. Choose a duration and start one when you are ready.</div>}
    <p className="mt-5 flex items-center gap-2 text-xs text-slate-600"><RotateCcw size={13}/>Starting an assessment stores its deadline on the server; refreshing cannot reset it.</p>
  </main>;
}
