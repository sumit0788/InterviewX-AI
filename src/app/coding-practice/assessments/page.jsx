import { Suspense } from "react";
import TimedTests from "@/components/coding-practice/TimedTests";

export const metadata = { title: "Timed coding test | InterviewX AI" };
export default function Page({ searchParams }) {
  return <Suspense fallback={<p className="p-10 text-slate-600">Loading your tests.</p>}><Content searchParams={searchParams} /></Suspense>;
}
async function Content({ searchParams }) {
  const { id } = await searchParams;
  return <TimedTests id={typeof id === "string" ? id : undefined} />;
}
