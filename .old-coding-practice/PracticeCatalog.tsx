"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, RotateCcw, Search } from "lucide-react";
import type { PublicPracticeProblem, PracticePackage } from "@/lib/coding-practice/types";
import { usePersistentError } from "@/components/coding-practice/usePersistentError";
import { readPracticeApiResponse } from "@/lib/coding-practice/api-response";

const packages: Array<[PracticePackage, string]> = [["0-10", "0–10 LPA"], ["10-20", "10–20 LPA"], ["20-30", "20–30 LPA"], ["30-40", "30–40 LPA"], ["40-50", "40–50 LPA"]];
const diff: Record<string, string> = { Easy: "text-emerald-300", Medium: "text-amber-300", Hard: "text-rose-300", Advanced: "text-fuchsia-300" };
type ActivityRow = { submission_id: string; problem_slug: string; submission_status: string; created_at: string; language?: string; runtime_ms?: number | null; memory_kb?: number | null; public_tests_passed?: number; public_tests_total?: number };
type ProgressPayload = { totalSolved: number; totalSubmissions: number; acceptanceRate: number; currentStreak: number; longestStreak: number; totalActiveDays: number; todayAcceptedCount: number; dailyGoal: number; activity: Array<{ date: string; count: number }>; weeklyActivity: number; monthlyActivity: number; nextMilestone: number; attempted: number; recent: ActivityRow[] };
type SubmissionPayload = { submissions: ActivityRow[] };

export function ProblemsCatalog() {
  const [pkg, setPkg] = useState<PracticePackage | "all">("all");
  const [items, setItems] = useState<PublicPracticeProblem[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = usePersistentError(`ix:practice:catalog:${pkg}`);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/coding-practice/problems${pkg === "all" ? "" : `?package=${pkg}`}`, { cache: "no-store", signal: controller.signal })
      .then(readPracticeApiResponse)
      .then((payload: unknown) => {
        if (!payload || typeof payload !== "object" || !Array.isArray((payload as { problems?: unknown }).problems)) throw new Error("The problem list response was invalid. Retry loading the catalog.");
        const problems = (payload as { problems: unknown[] }).problems;
        setItems(problems.filter((item): item is PublicPracticeProblem => Boolean(item && typeof item === "object" && "slug" in item && typeof item.slug === "string" && "title" in item && typeof item.title === "string")));
        setError("");
      })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load the problem list."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [pkg, retry, setError]);

  const filtered = useMemo(() => items.filter((problem) => `${problem.title} ${(Array.isArray(problem.topics) ? problem.topics : []).join(" ")}`.toLowerCase().includes(query.toLowerCase())), [items, query]);
  return <main className="mx-auto max-w-[1500px] px-4 py-8 sm:px-6 lg:px-8">
    <h1 className="text-3xl font-bold">Problem set</h1><p className="mt-2 text-slate-400">Practice curated challenges with original statements and private test coverage.</p>
    <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><div className="flex gap-2 overflow-x-auto">{([ ["all", "All packages"], ...packages ] as Array<[string, string]>).map(([value, label]) => <button key={value} onClick={() => { setLoading(true); setPkg(value as PracticePackage | "all"); }} className={`shrink-0 rounded-lg border px-3 py-2 text-sm ${pkg === value ? "border-lime-300/40 bg-lime-300/10 text-lime-100" : "border-slate-800 text-slate-400 hover:border-slate-600"}`}>{label}</button>)}</div><label className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#101821] px-3"><Search size={16} className="text-slate-500"/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title or topic" className="h-10 w-full bg-transparent text-sm outline-none sm:w-64"/></label></div>
    {error && <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-100"><span>{error}</span><button onClick={() => { setLoading(true); setRetry((value) => value + 1); }} className="inline-flex items-center gap-2 rounded-lg border border-rose-300/30 px-3 py-2"><RotateCcw size={14}/>Retry</button></div>}
    <div className="mt-5 overflow-hidden rounded-2xl border border-slate-800 bg-[#101821]">{loading ? <div role="status" className="p-8 text-center text-sm text-slate-400">Loading problems…</div> : !error && filtered.length === 0 ? <div className="p-8 text-center text-sm text-slate-400">{items.length ? "No problems match this search." : "No problems are available for this package yet."}</div> : <><div className="hidden grid-cols-[minmax(220px,1fr)_120px_minmax(200px,1fr)_130px] gap-4 border-b border-slate-800 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500 md:grid"><span>Problem</span><span>Difficulty</span><span>Topics</span><span>Practice</span></div>{filtered.map((problem, index) => <div key={problem.slug} className={`grid gap-3 px-5 py-4 md:grid-cols-[minmax(220px,1fr)_120px_minmax(200px,1fr)_130px] md:items-center ${index ? "border-t border-slate-800" : ""}`}><div><Link className="font-semibold hover:text-lime-200" href={`/coding-practice/${problem.slug}`}>{problem.title}</Link><p className="mt-1 text-xs text-slate-500 md:hidden">{(Array.isArray(problem.topics) ? problem.topics : []).join(" · ")}</p></div><span className={`text-sm ${diff[problem.difficulty] || "text-slate-400"}`}>{problem.difficulty || "Unrated"}</span><span className="hidden text-sm text-slate-500 md:block">{(Array.isArray(problem.topics) ? problem.topics : []).join(" · ")}</span><Link className="inline-flex w-fit items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:border-lime-300/40" href={`/coding-practice/${problem.slug}`}>Solve <ArrowUpRight size={15}/></Link></div>)}</>}</div>
  </main>;
}

export function RecordsPage({ mode }: { mode: "submissions" | "progress" }) {
  const [data, setData] = useState<ProgressPayload | SubmissionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = usePersistentError(`ix:practice:records:${mode}`);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const endpoint = mode === "progress" ? `/api/coding-practice/progress?timezone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}` : "/api/coding-practice/submissions";
    void fetch(endpoint, { cache: "no-store", signal: controller.signal }).then(readPracticeApiResponse).then((response: unknown) => {
      if (mode === "progress") {
        if (!response || typeof response !== "object" || !Array.isArray((response as ProgressPayload).recent)) throw new Error("The progress response was invalid. Retry loading your profile.");
        setData(response as ProgressPayload);
      } else {
        if (!response || typeof response !== "object" || !Array.isArray((response as SubmissionPayload).submissions)) throw new Error("The submission response was invalid. Retry loading your attempts.");
        setData(response as SubmissionPayload);
      }
      setError("");
    }).catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load Coding Practice records."); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [mode, retry, setError]);

  const retryPanel = error && <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100"><span>{error}</span><button onClick={() => { setLoading(true); setRetry((value) => value + 1); }} className="inline-flex items-center gap-2 rounded-lg border border-amber-300/30 px-3 py-2"><RotateCcw size={14}/>Retry</button></div>;
  if (mode === "progress") {
    const progress = data as ProgressPayload | null;
    const values: Array<[string, string | number]> = [["Solved", progress?.totalSolved ?? 0], ["Attempted", progress?.attempted ?? 0], ["Submissions", progress?.totalSubmissions ?? 0], ["Acceptance", progress ? `${progress.acceptanceRate}%` : 0], ["Current streak", progress ? `${progress.currentStreak} days` : 0], ["Longest streak", progress ? `${progress.longestStreak} days` : 0], ["Active days", progress?.totalActiveDays ?? 0]];
    return <main className="mx-auto max-w-[1500px] px-4 py-8 sm:px-6 lg:px-8"><h1 className="text-3xl font-bold">My progress</h1><p className="mt-2 text-slate-400">Your private Coding Practice profile, calculated from saved attempts. A streak day requires at least one accepted solution.</p>{retryPanel}{loading ? <p role="status" className="mt-6 text-sm text-slate-400">Loading your profile…</p> : !error && <><div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{values.map(([label, value]) => <div key={`metric:${label}`} className="rounded-2xl border border-slate-800 bg-[#101821] p-5"><p className="text-sm text-slate-400">{label}</p><p className="mt-3 text-3xl font-bold">{value}</p></div>)}</div><ActivityHeatmap progress={progress}/><div className="mt-6 rounded-2xl border border-slate-800 bg-[#101821] p-5"><h2 className="text-lg font-semibold">Recent activity</h2>{progress?.recent?.length ? <div className="mt-4 space-y-2">{progress.recent.map((row) => <Link href={`/coding-practice/${row.problem_slug}`} key={row.submission_id} className="flex justify-between rounded-lg bg-slate-900 p-3 text-sm"><span>{row.problem_slug.replaceAll("-", " ")}</span><span className={row.submission_status === "accepted" ? "text-emerald-300" : "text-slate-400"}>{row.submission_status} · {new Date(row.created_at).toLocaleDateString()}</span></Link>)}</div> : <p className="mt-4 text-sm text-slate-500">No coding attempts yet. Complete a problem to start your profile.</p>}</div></>}</main>;
  }

  const submissions = (data as SubmissionPayload | null)?.submissions || [];
  return <main className="mx-auto max-w-[1500px] px-4 py-8 sm:px-6 lg:px-8"><h1 className="text-3xl font-bold">Submissions</h1><p className="mt-2 text-slate-400">Your saved practice attempts and execution summaries.</p>{retryPanel}{loading ? <p role="status" className="mt-6 text-sm text-slate-400">Loading submissions…</p> : !error && <div className="mt-6 overflow-hidden rounded-2xl border border-slate-800 bg-[#101821]">{submissions.length ? <><div className="hidden grid-cols-[1fr_120px_130px_150px] gap-4 border-b border-slate-800 px-5 py-3 text-xs uppercase tracking-wider text-slate-500 sm:grid"><span>Problem</span><span>Language</span><span>Result</span><span>Submitted</span></div>{submissions.map((row) => <div key={row.submission_id} className="grid gap-2 border-b border-slate-800/70 px-5 py-4 text-sm sm:grid-cols-[1fr_120px_130px_150px]"><Link className="font-medium capitalize hover:text-lime-200" href={`/coding-practice/${row.problem_slug}`}>{row.problem_slug.replaceAll("-", " ")}</Link><span className="text-slate-400">{row.language || "—"}</span><span className={row.submission_status === "accepted" ? "text-emerald-300" : "text-amber-300"}>{row.submission_status}</span><span className="text-slate-500">{row.created_at ? new Date(row.created_at).toLocaleString() : "—"}</span></div>)}</> : <p className="p-8 text-center text-sm text-slate-400">No saved submissions yet. Run and submit a solution to see it here.</p>}</div>}</main>;
}

function ActivityHeatmap({ progress }: { progress: ProgressPayload | null }) {
  const activity = progress?.activity || [];
  const firstDate = activity[0]?.date;
  const firstWeekday = firstDate ? new Date(`${firstDate}T12:00:00Z`).getUTCDay() : 0;
  const weeks = Math.ceil((activity.length + firstWeekday) / 7);
  const counts = new Map(activity.map((day) => [day.date, day.count]));
  const cells = Array.from({ length: weeks * 7 }, (_, position) => {
    const dayOffset = position - firstWeekday;
    const date = firstDate && dayOffset >= 0 ? new Date(new Date(`${firstDate}T12:00:00Z`).getTime() + dayOffset * 86_400_000).toISOString().slice(0, 10) : "";
    return { key: `${position}:${date}`, date, count: date ? counts.get(date) || 0 : 0, row: position % 7, column: Math.floor(position / 7) + 1 };
  });
  return <section className="mt-6 rounded-2xl border border-slate-800 bg-[#101821] p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-lg font-semibold">Coding streak activity</h2><p className="mt-1 text-sm text-slate-400">Accepted submissions · last 365 days · {progress?.weeklyActivity || 0} this week · {progress?.monthlyActivity || 0} this month</p></div><div className="text-right"><p className="text-sm font-medium">Daily goal: {Math.min(progress?.todayAcceptedCount || 0, progress?.dailyGoal || 1)} / {progress?.dailyGoal || 1} accepted</p><p className="mt-1 text-xs text-lime-200">Next streak milestone: {progress?.nextMilestone || 3} days</p></div></div><div className="mt-5 overflow-x-auto pb-2"><div role="img" aria-label="Calendar heatmap of accepted coding submissions by local date" className="grid h-[92px] min-w-max grid-rows-7 gap-1" style={{ gridTemplateColumns: `repeat(${weeks}, 11px)` }}>{cells.map((cell) => <span key={cell.key} title={cell.date ? `${cell.date}: ${cell.count} accepted` : ""} className={`h-[9px] w-[9px] rounded-sm ${cell.count === 0 ? "bg-slate-800" : cell.count === 1 ? "bg-lime-900" : cell.count < 4 ? "bg-lime-600" : "bg-lime-300"}`} style={{ gridColumn: cell.column, gridRow: cell.row + 1 }} />)}</div></div><div className="mt-2 flex justify-end gap-2 text-xs text-slate-500"><span>Less</span><span className="h-3 w-3 rounded-sm bg-slate-800"/><span className="h-3 w-3 rounded-sm bg-lime-900"/><span className="h-3 w-3 rounded-sm bg-lime-600"/><span className="h-3 w-3 rounded-sm bg-lime-300"/><span>More</span></div></section>;
}
