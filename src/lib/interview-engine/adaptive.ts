/**
 * How the interview adapts. The live interviewer grades each answer through a tool call and says whether the
 * next question can come out of it, and why. The reply tells it what to do next, at which level and stage. The browser answers the call so that the
 * conversation does not wait, and the server keeps the same notes for the report.
 */
import { normalizeTargetPackage } from "../planning/package-bands.ts";
import { scheduledRoundIndex } from "../planning/section-schedule.ts";

export const LEVELS = [
  { name: "Foundation", ask: "one basic idea in plain words, or a very small example" },
  { name: "Core", ask: "how a concept works and when to use it, in a small practical case" },
  { name: "Applied", ask: "a realistic task or bug: the approach, the edge cases, and why this option over another" },
  { name: "Deep", ask: "internals, failure modes, performance and trade-offs, with numbers" },
  { name: "Expert", ask: "an ambiguous problem at scale with conflicting constraints, and a challenge to their decision" },
] as const;

export const ANSWER_AREAS = ["Technical knowledge", "Problem solving", "Projects and ownership", "Behavioural", "Communication", "Confidence"] as const;
/** A system design interview is about one design, so it has its own areas and no behavioural part. */
export const DESIGN_AREAS = ["Requirements", "Estimation", "Architecture", "Data and scaling", "Reliability", "Trade-offs", "Communication"] as const;
export type AnswerArea = (typeof ANSWER_AREAS)[number] | (typeof DESIGN_AREAS)[number];
export type InterviewMode = "technical" | "system-design";
export const areasFor = (mode?: string): readonly AnswerArea[] => mode === "system-design" ? DESIGN_AREAS : ANSWER_AREAS;

/** Where the next question comes from. */
export const MOVES = ["follow_up", "easier_version", "new_topic", "next_stage", "candidate_questions", "close"] as const;
export type Move = (typeof MOVES)[number];

export interface AnswerNote {
  area: AnswerArea;
  skill: string;
  /** 1 no idea, 2 weak, 3 acceptable, 4 good, 5 excellent. */
  score: number;
  evidence: string;
  gap: string;
  /** Level from 1 to 5 at which the question was asked. */
  level: number;
  round: number;
  atSeconds: number;
  /** Whether the next question could be asked from this answer, and the reason. Missing in older interviews. */
  canFollowUp?: boolean;
  why?: string;
  /** What they said that is worth asking about next. */
  thread?: string;
  /** Other things they mentioned that can be picked up later. */
  otherThreads?: string[];
  /** What the interview did next. */
  move?: Move;
}

export const RECORD_ANSWER = "record_answer";
export const recordAnswerTool = (mode?: string) => ({
  name: RECORD_ANSWER,
  description: "Must be called first in every one of your turns after the candidate speaks, before any speech. It privately grades what they said, records whether your next question can come out of it, and returns the move, level and stage for that question.",
  parameters: {
    type: "OBJECT",
    properties: {
      kind: { type: "STRING", enum: ["answer", "question", "unclear"], description: "answer: they answered, including a weak answer or I don't know. question: they asked you something or asked you to repeat. unclear: you could not make it out." },
      area: { type: "STRING", enum: [...areasFor(mode)], description: "What the answer showed most." },
      skill: { type: "STRING", description: "The specific skill or topic, in one to four words, such as SQL indexes or handling conflict." },
      score: { type: "INTEGER", description: "For the current level: 1 no idea, 2 weak or vague, 3 acceptable, 4 good, 5 excellent. Use 3 if kind is not answer." },
      evidence: { type: "STRING", description: "What they said that earned this score, in one short sentence." },
      gap: { type: "STRING", description: "What was missing or wrong, in one short sentence. Empty if nothing." },
      can_follow_up: { type: "BOOLEAN", description: "Can a useful next question be asked from this answer? True if it holds a claim, decision, number, technology, assumption, gap or contradiction that you have not explored. False if it is empty, off topic, fully explored, or would only repeat a question." },
      why: { type: "STRING", description: "Why it can or cannot, in one short sentence about this answer." },
      thread: { type: "STRING", description: "The one thing they said that is most worth asking about next, in their own words. Empty if can_follow_up is false." },
      other_threads: { type: "ARRAY", items: { type: "STRING" }, description: "Up to two other things they mentioned that you could come back to later." },
    },
    required: ["kind", "area", "skill", "score", "evidence", "can_follow_up", "why"],
  },
});

const clamp = (value: number) => Math.min(LEVELS.length, Math.max(1, value));

/** The level of the first questions, from experience, target package and the chosen difficulty. */
export function startingLevel(input: { experienceLevel?: string; years?: number; salaryBand?: string; difficulty?: string }): number {
  const text = (input.experienceLevel || "").toLowerCase();
  const byYears = typeof input.years === "number" ? (input.years < 2 ? 2 : input.years < 6 ? 3 : 4) : null;
  const base = byYears ?? (/staff|principal|exec|director|lead/.test(text) ? 4 : /senior/.test(text) ? 3 : 2);
  const byPackage = { "0-10": -1, "10-20": 0, "20-30": 0, "30-40": 1, "40-50": 1 }[normalizeTargetPackage(input.salaryBand || "10-15")];
  const byDifficulty = ({ Advanced: 1, Extreme: 2, Principal: 2 } as Record<string, number>)[input.difficulty || ""] || 0;
  return clamp(base + byPackage + byDifficulty);
}

const CHANGE: Record<number, number> = { 1: -1, 2: -0.5, 3: 0, 4: 0.5, 5: 1 };

/** One excellent answer or two good ones raise the level. One failed or two weak ones lower it. */
export function levelAfter(start: number, scores: readonly number[]): number {
  let exact = clamp(start), level = Math.round(exact);
  for (const score of scores) {
    exact = clamp(exact + (CHANGE[score] ?? 0));
    if (exact >= level + 1) level = Math.floor(exact);
    else if (exact <= level - 1) level = Math.ceil(exact);
  }
  return level;
}

/** Checks a tool call from the model. Returns null when there is no answer to grade. */
export type GradedAnswer = Omit<AnswerNote, "level" | "round" | "atSeconds">;
export function readAnswer(value: unknown, mode?: string): GradedAnswer | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (input.kind === "question" || input.kind === "unclear") return null;
  const score = Math.round(Number(input.score));
  if (!Number.isFinite(score) || score < 1 || score > 5) return null;
  const line = (item: unknown, max: number) => typeof item === "string" ? item.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const gap = line(input.gap, 240);
  const thread = line(input.thread, 200), why = line(input.why, 240);
  const otherThreads = (Array.isArray(input.other_threads) ? input.other_threads : Array.isArray(input.otherThreads) ? input.otherThreads : []).map((item) => line(item, 160)).filter(Boolean).slice(0, 2);
  // The browser sends back the note it made, so both spellings are read.
  const canFollowUp = typeof input.can_follow_up === "boolean" ? input.can_follow_up : typeof input.canFollowUp === "boolean" ? input.canFollowUp : undefined;
  const move = MOVES.find((item) => item === input.move);
  const areas = areasFor(mode);
  return {
    area: areas.find((area) => area === input.area) || (mode === "system-design" ? "Architecture" : "Technical knowledge"),
    skill: line(input.skill, 60) || "General",
    score,
    evidence: line(input.evidence, 240),
    gap: /^(none|n\/a|nothing|no gap)\b/i.test(gap) ? "" : gap,
    ...(canFollowUp === undefined ? {} : { canFollowUp }),
    ...(why ? { why } : {}),
    ...(thread && canFollowUp !== false ? { thread } : {}),
    ...(otherThreads.length ? { otherThreads } : {}),
    ...(move ? { move } : {}),
  };
}

type Stage = { name: string; duration: number; goal?: string; questionCategories?: readonly string[] };

const sameText = (a: string, b: string) => a.toLowerCase().trim() === b.toLowerCase().trim();

/** Things the candidate mentioned that no question has picked up yet, newest first. */
export function openThreads(notes: readonly AnswerNote[]): string[] {
  const followed = notes.flatMap((note) => note.move === "follow_up" && note.thread ? [note.thread] : []);
  const covered = [...followed, ...notes.map((note) => note.skill)];
  const found: string[] = [];
  for (const note of [...notes].reverse()) {
    // A thread that was not followed at the time is still open.
    for (const thread of [note.move && note.move !== "follow_up" ? note.thread : undefined, ...(note.otherThreads || [])]) {
      if (thread && !covered.some((item) => sameText(item, thread)) && !found.some((item) => sameText(item, thread))) found.push(thread);
    }
  }
  return found.slice(0, 4);
}

/** The reply to a graded answer: where the next question comes from, and why. */
export function nextStep(input: { stages: readonly Stage[]; start: number; notes: readonly AnswerNote[]; elapsedSeconds: number; /** Stage the interviewer is in now. */ stageNow: number; mode?: string; /** False if they asked something instead of answering, so there is no new grade. */ answered?: boolean }) {
  const { stages, start, notes, mode, answered = true } = input;
  const scores = notes.map((note) => note.score);
  const before = levelAfter(start, answered ? scores.slice(0, -1) : scores), level = levelAfter(start, scores);
  const total = stages.reduce((sum, stage) => sum + stage.duration, 0) * 60;
  const elapsed = Math.min(total, Math.max(0, input.elapsedSeconds));
  const index = scheduledRoundIndex(stages, elapsed);
  const stage = stages[index], isLast = index === stages.length - 1;
  // Only a stage made for closing is one. The last stage of a system design interview is still about the design.
  const isClosing = Boolean(stage.questionCategories?.includes("Closing"));
  const stageEnds = stages.slice(0, index + 1).reduce((sum, item) => sum + item.duration, 0) * 60;
  const last = answered ? notes.at(-1) : undefined;
  const moved = input.stageNow !== index;
  let sameSkill = 0;
  for (let i = notes.length - 1; last && i >= 0 && sameText(notes[i].skill, last.skill); i--) sameSkill++;
  const left = total - elapsed;
  const threads = openThreads(notes);
  const why = last?.why ? ` ${last.why}` : "";
  const feedback = "give two specific strengths and two specific improvements from their answers";
  const elsewhere = threads.length ? "Pick up one of open_threads if it fits this stage, otherwise open a topic of this stage that is not covered yet." : "Open a topic of this stage that is not covered yet, and link it to something they told you.";

  const decide = (): { move: Move; because: string; advice: string } => {
    if (isLast && left < (isClosing ? 75 : 120)) return { move: "close", because: "Time is almost over.", advice: `Time is almost over. Thank the candidate, ${feedback}, and say goodbye. Do not ask another question.` };
    if (moved) return { move: "next_stage", because: `The time for the last stage is over.`, advice: `Move to the stage "${stage.name}" now, with one short sentence that links to what they said. Your question must serve the goal of the new stage.` };
    if (isClosing) return { move: "candidate_questions", because: "This stage belongs to the candidate.", advice: `Answer the candidate's question briefly, or invite one. Then ${feedback}.` };
    if (!last) return { move: "follow_up", because: "They did not answer yet.", advice: "Reply briefly or repeat the question in simpler words, and let them answer the same question." };
    if (last.score <= 2 && sameSkill >= 2) return { move: "new_topic", because: "Two weak answers in a row on this topic, so more questions on it would show nothing new.", advice: `They are stuck on this. Explain it in one sentence, then change to an easier topic. ${elsewhere}` };
    if (last.score <= 2) return { move: "easier_version", because: `The answer was weak, so first find out what they do know.${why}`, advice: "Give one small hint or ask a simpler version of the same idea, starting from any part they got right." };
    if (sameSkill >= 3) return { move: "new_topic", because: "Three answers on this topic already give enough evidence.", advice: `This topic is covered. Change to a different one in the same stage. ${elsewhere}` };
    if (last.canFollowUp === false) return { move: "new_topic", because: `The answer leaves nothing useful to ask about.${why}`, advice: `Do not force a follow-up. ${elsewhere}` };
    if (last.gap) return { move: "follow_up", because: `There is a gap in the answer.${why}`, advice: `Probe the gap you noted, without giving the answer${last.thread ? `, starting from what they said: "${last.thread}"` : ""}.` };
    if (last.thread) return { move: "follow_up", because: `The answer opens a deeper question.${why}`, advice: `Ask about "${last.thread}": why they chose it, how it works, what breaks, or what changes under a new constraint.` };
    return { move: "follow_up", because: "The answer was sound.", advice: "Go one step further on what they said, or open a new topic in this stage." };
  };
  const { move, because, advice } = decide();
  return {
    next_move: move,
    because,
    advice,
    level: `${level} of ${LEVELS.length}, ${LEVELS[level - 1].name}`,
    level_change: level > before ? "raised" : level < before ? "lowered" : "same",
    ask_for: LEVELS[level - 1].ask,
    stage: stage.name,
    stage_goal: stage.goal || "",
    open_threads: threads,
    seconds_left_in_stage: Math.max(0, Math.round(stageEnds - elapsed)),
    seconds_left_in_interview: Math.round(left),
    not_covered_yet: areasFor(mode).filter((area) => !notes.some((note) => note.area === area)),
  };
}
