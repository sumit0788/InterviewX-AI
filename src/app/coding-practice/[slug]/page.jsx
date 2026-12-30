import { Suspense } from "react";
import { notFound } from "next/navigation";
import Workspace from "@/components/coding-practice/Workspace";
import { getProblem, publicProblem } from "@/lib/coding-practice/bank";
import { catalogItem } from "@/lib/coding-practice/catalog";

export async function generateMetadata({ params }) {
  return { title: `${catalogItem((await params).slug)?.title || "Problem not found"} | InterviewX AI` };
}
export default function Page(props) {
  return <Suspense fallback={<p className="p-10 text-slate-600">Opening the problem.</p>}><Content {...props} /></Suspense>;
}
async function Content({ params, searchParams }) {
  const [{ slug }, { assessmentId }] = await Promise.all([params, searchParams]);
  const problem = await getProblem(slug);
  if (!problem) notFound();
  const test = typeof assessmentId === "string" ? assessmentId : undefined;
  return <Workspace key={`${slug}:${test || ""}`} problem={publicProblem(problem, !test)} assessmentId={test} />;
}
