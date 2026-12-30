import { Suspense } from "react";
import AssessmentPage from "@/components/aptitude/AssessmentPage";
import { topicById } from "@/lib/aptitude/topics";

export const metadata = { title: "Timed aptitude test | InterviewX AI" };
export default function Page({ searchParams }) {
  return <Suspense fallback={<div className="min-h-[70vh]" />}><Content searchParams={searchParams} /></Suspense>;
}

async function Content({ searchParams }) {
  const { topics, id } = await searchParams;
  const testId = typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id) ? id : undefined;
  return <AssessmentPage key={testId || "new"} id={testId} topics={typeof topics === "string" ? topics.split(",").filter((topic) => topicById(topic)) : []} />;
}
