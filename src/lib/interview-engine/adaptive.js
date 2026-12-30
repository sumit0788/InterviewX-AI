/**
 * How the interview adapts. The live interviewer grades each answer through a tool call and says whether the
 * next question can come out of it, and why. The reply tells it what to do next, at which level and stage. The browser answers the call so that the
 * conversation does not wait, and the server keeps the same notes for the report.
 */
import { normalizeTargetPackage } from "../planning/package-bands.js";
import { scheduledRoundIndex } from "../planning/section-schedule.js";

export const LEVELS = [
  { name: "Foundation", ask: "one basic idea in plain words, or a very small example" },
  { name: "Core", ask: "how a concept works and when to use it, in a small practical case" },
  { name: "Applied", ask: "a realistic task or bug: the approach, the edge cases, and why this option over another" },
  { name: "Deep", ask: "internals, failure modes, performance and trade-offs, with numbers" },
  { name: "Expert", ask: "an ambiguous problem at scale with conflicting constraints, and a challenge to their decision" },
];

export const ANSWER_AREAS = ["Technical knowledge", "Problem solving", "Projects and ownership", "Behavioural", "Communication", "Confidence"];
/** A system design interview is about one design, so it has its own areas and no behavioural part. */
export const DESIGN_AREAS = ["Requirements", "Estimation", "Architecture", "Data and scaling", "Reliability", "Trade-offs", "Communication"];
export const areasFor = (mode) => mode === "system-design" ? DESIGN_AREAS : ANSWER_AREAS;

/** Moves that stay on the answer just given. */
export const STAYS_ON_ANSWER = ["follow_up", "easier_version", "be_specific", "challenge", "go_deeper"];
/** Where the next question comes from. */
export const MOVES = [...STAYS_ON_ANSWER, "new_topic", "next_step", "next_stage", "candidate_questions", "close"];
/** What kind of answer it was. A vague, a wrong and a missing answer each need a different next question. */
export const RESULTS = ["correct", "partly_correct", "vague", "wrong", "no_idea"];
const pointsOf = (stages) => [...new Set((stages || []).flatMap((stage) => stage.coverage?.points || []))];
export const RECORD_ANSWER = "record_answer";
export const recordAnswerTool = (mode, stages) => ({
  name: RECORD_ANSWER,
  description: "Must be called first in every one of your turns after the candidate speaks, before any speech. It privately grades what they said, records whether your next question can come out of it, and returns the move, level and stage for that question.",
  parameters: {
    type: "OBJECT",
    properties: {
      kind: { type: "STRING", enum: ["answer", "question", "unclear"], description: "answer: they answered, including a weak answer or I don't know. question: they asked you something or asked you to repeat. unclear: you could not make it out." },
      area: { type: "STRING", enum: [...areasFor(mode)], description: "What the answer showed most." },
      skill: { type: "STRING", description: "The specific skill or topic, in one to four words, such as SQL indexes or handling conflict." },
      ...(pointsOf(stages).length ? {
        topic: { type: "STRING", enum: [...pointsOf(stages), "Other"], description: "Which of these the answer was about. Other if none fits." },
        result: { type: "STRING", enum: [...RESULTS], description: "Check the facts first. correct: true and specific. partly_correct: true but incomplete. vague: general words or buzzwords without a mechanism, number, example or personal action. wrong: it states something technically false, however confident it sounds. no_idea: they do not know or guess." },
        other_mistakes: { type: "ARRAY", items: { type: "STRING" }, description: "Up to two further false technical claims in this answer, each as they claimed it, such as: HashMap is thread safe. Never the correction, and never the claim you already described in gap. Empty if none." },
      } : {}),
      score: { type: "INTEGER", description: "For the current level: 1 no idea, 2 weak or vague, 3 acceptable, 4 good, 5 excellent. A false or vague answer is never above 2. Use 3 if kind is not answer." },
      evidence: { type: "STRING", description: "What they said that earned this score, in one short sentence." },
      gap: { type: "STRING", description: "What was missing or wrong, in one short sentence. Empty if nothing." },
      can_follow_up: { type: "BOOLEAN", description: "Can a useful next question be asked from this answer? True if it holds a claim, decision, number, technology, assumption, gap or contradiction that you have not explored. False if it is empty, off topic, fully explored, or would only repeat a question." },
      why: { type: "STRING", description: "Why it can or cannot, in one short sentence about this answer." },
      thread: { type: "STRING", description: "The one thing they said that is most worth asking about next, in their own words. Empty if can_follow_up is false." },
      other_threads: { type: "ARRAY", items: { type: "STRING" }, description: "Up to two other things they mentioned that you could come back to later." },
    },
    required: ["kind", "area", "skill", ...(pointsOf(stages).length ? ["topic", "result"] : []), "score", "evidence", "can_follow_up", "why"],
  },
});

const clamp = (value) => Math.min(LEVELS.length, Math.max(1, value));

/** The level of the first questions, from experience, target package and the chosen difficulty. */
export function startingLevel(input) {
  const text = (input.experienceLevel || "").toLowerCase();
  const byYears = typeof input.years === "number" ? (input.years < 2 ? 2 : input.years < 6 ? 3 : 4) : null;
  const base = byYears ?? (/staff|principal|exec|director|lead/.test(text) ? 4 : /senior/.test(text) ? 3 : 2);
  const byPackage = { "0-10": -1, "10-20": 0, "20-30": 0, "30-40": 1, "40-50": 1 }[normalizeTargetPackage(input.salaryBand || "10-15")];
  const byDifficulty = ({ Advanced: 1, Extreme: 2, Principal: 2 })[input.difficulty || ""] || 0;
  return clamp(base + byPackage + byDifficulty);
}

const CHANGE = { 1: -1, 2: -0.5, 3: 0, 4: 0.5, 5: 1 };

/** One excellent answer or two good ones raise the level. One failed or two weak ones lower it. */
export function levelAfter(start, scores) {
  let exact = clamp(start), level = Math.round(exact);
  for (const score of scores) {
    exact = clamp(exact + (CHANGE[score] ?? 0));
    if (exact >= level + 1) level = Math.floor(exact);
    else if (exact <= level - 1) level = Math.ceil(exact);
  }
  return level;
}

/** Behavioural answers say nothing about technical level, so they do not make the technical questions harder or easier. */
const LEVEL_AREAS = ["Technical knowledge", "Problem solving", "Projects and ownership"];
export function levelOf(start, notes, mode) {
  return levelAfter(start, notes.filter((note) => mode === "system-design" || LEVEL_AREAS.includes(note.area)).map((note) => note.score));
}

export function readAnswer(value, mode, stages) {
  if (!value || typeof value !== "object") return null;
  const input = value;
  if (input.kind === "question" || input.kind === "unclear") return null;
  const given = Math.round(Number(input.score));
  if (!Number.isFinite(given) || given < 1 || given > 5) return null;
  const result = RESULTS.find((item) => item === input.result);
  // A fluent answer that is false, empty or missing must not count as a good one.
  const score = result === "wrong" || result === "vague" || result === "no_idea" ? Math.min(given, 2) : given;
  const line = (item, max) => typeof item === "string" ? item.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const gap = line(input.gap, 240);
  const thread = line(input.thread, 200), why = line(input.why, 240);
  const otherThreads = (Array.isArray(input.other_threads) ? input.other_threads : Array.isArray(input.otherThreads) ? input.otherThreads : []).map((item) => line(item, 160)).filter(Boolean).slice(0, 2);
  // The browser sends back the note it made, so both spellings are read.
  const canFollowUp = typeof input.can_follow_up === "boolean" ? input.can_follow_up : typeof input.canFollowUp === "boolean" ? input.canFollowUp : undefined;
  const move = MOVES.find((item) => item === input.move);
  const points = pointsOf(stages);
  const point = (item) => points.find((name) => name === item);
  const topic = point(input.topic), nextTopic = point(input.nextTopic), settled = line(input.settled, 240);
  const mistakes = (Array.isArray(input.other_mistakes) ? input.other_mistakes : Array.isArray(input.otherMistakes) ? input.otherMistakes : []).map((item) => line(item, 240)).filter((item) => item && !/^(none|n\/a|nothing)\b/i.test(item)).slice(0, 2);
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
    ...(result ? { result } : {}),
    ...(topic ? { topic } : {}),
    ...(mistakes.length ? { otherMistakes: mistakes } : {}),
    ...(move ? { move } : {}),
    ...(nextTopic ? { nextTopic } : {}),
    ...(settled ? { settled } : {}),
  };
}

const sameText = (a, b) => a.toLowerCase().trim() === b.toLowerCase().trim();
const keyWords = (text) => new Set((text.toLowerCase().match(/[a-z0-9+#]{3,}|==+/g) || []).map((word) => word.replace(/(?:ing|ed|s)$/, "")).filter((word) => !/^(the|and|that|for|with|not|are|was|this|from|when|they|incorrectly|stated|claim|claimed|incorrect|standard)$/.test(word)));
/** The same mistake is often worded in two ways. */
function sameClaim(a, b) {
  const one = keyWords(a), two = keyWords(b), smaller = Math.min(one.size, two.size);
  return smaller > 0 && [...one].filter((word) => two.has(word)).length / smaller >= 0.6;
}

/** Things the candidate mentioned that no question has picked up yet, newest first. */
export function openThreads(notes) {
  const stayed = (note) => STAYS_ON_ANSWER.includes(note.move);
  const followed = notes.flatMap((note) => stayed(note) && note.thread ? [note.thread] : []);
  const covered = [...followed, ...notes.map((note) => note.skill)];
  const found = [];
  for (const note of [...notes].reverse()) {
    // A thread that was not followed at the time is still open.
    for (const thread of [note.move && !stayed(note) ? note.thread : undefined, ...(note.otherThreads || [])]) {
      if (thread && !covered.some((item) => sameText(item, thread)) && !found.some((item) => sameText(item, thread))) found.push(thread);
    }
  }
  return found.slice(0, 4);
}

/** False claims that nobody has come back to yet, oldest first. */
export function openMistakes(notes) {
  // A mistake that was tested on the spot, or corrected later, is dealt with.
  const settled = notes.flatMap((note) => [note.settled, note.result === "wrong" && STAYS_ON_ANSWER.includes(note.move) ? note.gap : ""]).filter(Boolean);
  const claims = notes.flatMap((note) => [note.result === "wrong" && note.move && !STAYS_ON_ANSWER.includes(note.move) ? note.gap : "", ...(note.otherMistakes || [])]);
  const open = [];
  for (const claim of claims) if (claim && ![...settled, ...open].some((item) => sameClaim(item, claim))) open.push(claim);
  return open.slice(0, 4);
}

/** How many answers in a row, up to the last one, came out of the same opening question. */
function depthOf(notes) {
  let depth = 1;
  for (let i = notes.length - 1; i > 0 && STAYS_ON_ANSWER.includes(notes[i - 1].move) && !notes[i - 1].settled && !notes[i - 1].ends && notes[i - 1].round === notes[i].round; i--) depth++;
  return depth;
}

/** The first point of a stage that has not been asked about. */
export function nextPoint(stage, notes) {
  const used = new Set(notes.flatMap((note) => [note.topic, note.nextTopic]));
  const points = stage?.coverage?.points || [];
  // Somebody who starts with an approach has understood the problem, so steps before the first one taken are skipped.
  const from = stage?.coverage?.style === "steps" ? Math.max(0, points.findIndex((point) => used.has(point))) : 0;
  return points.slice(from).find((point) => !used.has(point)) || "";
}

const DEEPER = [
  "Ask how it works underneath, or why they chose it over the closest alternative.",
  "Ask what breaks: a failure, an edge case, or ten times the load.",
  "Challenge the decision: argue for the alternative in one sentence and let them defend theirs.",
];

/** The next move in a stage that has points to cover. Real interviewers press a vague answer, test a false one and help a missing one. */
function moveWithin(stage, notes, level) {
  const last = notes.at(-1), previous = notes.at(-2);
  const { style, returnsToMistakes } = stage.coverage;
  const depth = depthOf(notes), limit = stage.coverage.depth + (style === "topics" && level >= 4 ? 1 : 0);
  const again = depth > 1 && previous.score <= 2;
  const why = last.why ? ` ${last.why}` : "", gap = last.gap ? ` What is missing or wrong: ${last.gap}` : "";
  const from = last.thread ? ` Start from what they said: "${last.thread}".` : "";

  /** Leave this question. `first` is said before the next one, `settled` is a mistake that is now dealt with. */
  const moveOn = (because, first = "", settled = "") => {
    const lead = first ? `${first} ` : "";
    if (style === "steps") {
      const step = nextPoint(stage, notes);
      return step
        ? { move: "next_step", because, topic: step, settled, advice: `${lead}Stay with the same problem and move to "${step}". If they have already covered it, ask only for the part that is missing.` }
        : { move: "go_deeper", because: "Every step of the problem is covered.", settled, advice: `${lead}Stay with the same problem and change one constraint, such as the size of the input or a new requirement. Ask what they would change.` };
    }
    const [mistake] = returnsToMistakes ? openMistakes(settled ? [...notes.slice(0, -1), { ...last, settled }] : notes).filter((item) => item !== last.gap) : [];
    if (mistake && !first) return { move: "challenge", because: "They said something false earlier that nobody has tested yet.", settled: mistake, advice: `Go back to it: ${mistake} Do not say it is wrong. Remind them of their words and give a small concrete case where the claim breaks. Ask what would happen.` };
    const topic = nextPoint(stage, notes);
    // With nothing left on the plan, a good story is worth more than a change of subject.
    if (!topic && !first && last.thread && last.canFollowUp !== false && last.score >= 3 && depth < limit + 2) return { move: "go_deeper", because: `This is the most useful thing on the table.${why}`, advice: `${DEEPER[Math.min(depth, DEEPER.length) - 1]}${from}` };
    return { move: "new_topic", because, topic, settled, advice: `${lead}${topic ? `Leave this subject completely and open "${topic}". Link it to their work only if that is natural.` : "Leave this subject. Pick up one of open_threads, or another skill this stage needs."}` };
  };

  if (last.result === "no_idea") return again
    ? moveOn("They are stuck, so more questions here would show nothing new.", "Explain the idea in one plain sentence, without making them feel bad.")
    : { move: "easier_version", because: `They do not know this yet, so find out what they do know.${why}`, advice: `Give one small hint, or ask a simpler version of the same idea.${from}` };
  // Any false claim is tested once, also after a vague answer.
  if (last.result === "wrong") return depth > 1 && previous.move === "challenge"
    ? moveOn("They had a second chance and it is still wrong.", `Correct it in one plain sentence.${gap}`, last.gap)
    : { move: "challenge", because: `The answer contains a false claim.${why}`, advice: `Do not agree, and do not correct it yet.${gap} Give a small concrete case where their claim breaks and ask what would happen, so that they can find the mistake.` };
  if (last.result === "vague") return depth > 1 && previous.move === "be_specific"
    ? moveOn("They were asked for specifics and stayed vague. That is an answer too.")
    : { move: "be_specific", because: `General words, no evidence.${why}`, advice: `Do not help and do not make it easier.${from} Ask for exactly one concrete thing: the steps in order, a real number, an example, or what they personally did.` };
  if (last.score <= 2) return again
    ? moveOn("Two weak answers in a row on this.", "Explain it in one plain sentence.")
    : { move: "easier_version", because: `The answer was weak, so first find out what they do know.${why}`, advice: "Give one small hint or ask a simpler version of the same idea, starting from any part they got right." };
  if (style === "steps" && (last.score >= 4 || !last.gap)) return moveOn("This step is done.");
  if (depth >= limit) return moveOn(`${depth} answers on this give enough evidence.`);
  if (last.canFollowUp === false) return moveOn(`The answer leaves nothing useful to ask about.${why}`);
  if (last.score >= 4) return { move: "go_deeper", because: `A good answer, so find where their knowledge ends.${why}`, advice: `${DEEPER[Math.min(depth, DEEPER.length) - 1]}${from}` };
  if (last.gap) return { move: "follow_up", because: `There is a gap in the answer.${why}`, advice: `Probe the gap without giving the answer.${gap}${from}` };
  return { move: "follow_up", because: `The answer was sound.${why}`, advice: `Go one step further on what they said.${from}` };
}

/** The reply to a graded answer: where the next question comes from, and why. */
export function nextStep(input) {
  const { stages, start, notes, mode, answered = true } = input;
  const before = levelOf(start, answered ? notes.slice(0, -1) : notes, mode), level = levelOf(start, notes, mode);
  const total = stages.reduce((sum, stage) => sum + stage.duration, 0) * 60;
  const elapsed = Math.min(total, Math.max(0, input.elapsedSeconds));
  const scheduled = scheduledRoundIndex(stages, elapsed);
  // One long answer can outlast a short stage. That stage still gets its question, unless only the closing is left.
  const index = stages[scheduled].coverage && input.stageNow >= 0 ? Math.min(scheduled, input.stageNow + 1) : scheduled;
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

  const decide = () => {
    if (isLast && left < (isClosing ? 75 : 120)) return { move: "close", because: "Time is almost over.", advice: `Time is almost over. Thank the candidate, ${feedback}, and say goodbye. Do not ask another question.` };
    if (moved && stage.coverage) {
      const topic = nextPoint(stage, notes);
      const wrong = last?.result === "wrong" && last.gap && !stage.coverage.returnsToMistakes;
      return { move: "next_stage", because: "The time for the last stage is over.", topic, settled: wrong ? last.gap : "", advice: `${wrong ? `First correct this in one plain sentence: ${last.gap} Then move` : "Move"} to the stage "${stage.name}" with one short linking sentence, and leave the last subject behind. ${stage.coverage.open
        ? stage.coverage.open
        : topic ? `Open with "${topic}".` : "Your question must serve the goal of the new stage."}` };
    }
    if (moved) return { move: "next_stage", because: `The time for the last stage is over.`, advice: `Move to the stage "${stage.name}" now, with one short sentence that links to what they said. Your question must serve the goal of the new stage.` };
    if (isClosing) return { move: "candidate_questions", because: "This stage belongs to the candidate.", advice: `Answer the candidate's question briefly, or invite one. Then ${feedback}.` };
    if (!last && stage.coverage?.style === "steps") return { move: "follow_up", because: "Asking before solving is part of solving.", advice: "If they asked something about the problem, answer it in one short sentence and let them go on. If you could not hear them, ask them to repeat. Do not give away the approach." };
    if (!last) return { move: "follow_up", because: "They did not answer yet.", advice: "Reply briefly or repeat the question in simpler words, and let them answer the same question." };
    if (stage.coverage) return moveWithin(stage, notes, level);
    if (last.score <= 2 && sameSkill >= 2) return { move: "new_topic", because: "Two weak answers in a row on this topic, so more questions on it would show nothing new.", advice: `They are stuck on this. Explain it in one sentence, then change to an easier topic. ${elsewhere}` };
    if (last.score <= 2) return { move: "easier_version", because: `The answer was weak, so first find out what they do know.${why}`, advice: "Give one small hint or ask a simpler version of the same idea, starting from any part they got right." };
    if (sameSkill >= 3) return { move: "new_topic", because: "Three answers on this topic already give enough evidence.", advice: `This topic is covered. Change to a different one in the same stage. ${elsewhere}` };
    if (last.canFollowUp === false) return { move: "new_topic", because: `The answer leaves nothing useful to ask about.${why}`, advice: `Do not force a follow-up. ${elsewhere}` };
    if (last.gap) return { move: "follow_up", because: `There is a gap in the answer.${why}`, advice: `Probe the gap you noted, without giving the answer${last.thread ? `, starting from what they said: "${last.thread}"` : ""}.` };
    if (last.thread) return { move: "follow_up", because: `The answer opens a deeper question.${why}`, advice: `Ask about "${last.thread}": why they chose it, how it works, what breaks, or what changes under a new constraint.` };
    return { move: "follow_up", because: "The answer was sound.", advice: "Go one step further on what they said, or open a new topic in this stage." };
  };
  const { move, because, advice, topic, settled } = decide();
  return {
    next_move: move,
    ...(topic ? { next_topic: topic } : {}),
    ...(settled ? { settled } : {}),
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

/**
 * One grade from the live interviewer: keeps the note and returns the reply. `session` holds stages, start, mode,
 * notes, stageNow and elapsedSeconds. A second grade before the interviewer has said anything is about the same answer
 * (the candidate went on talking, or the model called twice), so it replaces the first one. A grade after the interviewer
 * has already asked the next question is about nothing the candidate said, so it is not kept.
 */
export function gradeLiveAnswer(session, args, { interviewerSpoke = true, alreadyAsked = false, graded = true } = {}) {
  const { stages, start, mode, notes, elapsedSeconds } = session;
  // Without a grade nobody knows how that answer went, so the next one does not count as a second try.
  if (alreadyAsked && !graded && notes.length) notes.at(-1).ends = true;
  if (alreadyAsked) return { note: null, replaces: false, stage: session.stageNow, step: { next_move: "wait", advice: "You have already asked your question and they have not answered it yet. There is nothing to grade. Say nothing at all and wait for their answer." } };
  const answer = readAnswer(args, mode, stages);
  const replaces = Boolean(answer) && !interviewerSpoke && notes.length > 0;
  const stageNow = replaces ? notes.at(-1).round : session.stageNow;
  if (replaces) notes.pop();
  // The answer belongs to the stage in which its question was asked.
  const note = answer ? { ...answer, level: levelOf(start, notes, mode), round: stageNow, atSeconds: Math.round(elapsedSeconds) } : null;
  if (note) {
    // An answer that fits no point belongs to the one that was asked about.
    const previous = notes.at(-1)?.round === note.round || notes.at(-1)?.move === "next_stage" ? notes.at(-1) : null;
    const asked = previous?.nextTopic || (STAYS_ON_ANSWER.includes(previous?.move) ? previous.topic : "");
    if (!note.topic && asked) note.topic = asked;
    notes.push(note);
  }
  const { settled, ...step } = nextStep({ stages, start, notes, elapsedSeconds, stageNow, mode, answered: Boolean(note) });
  if (note) Object.assign(note, { move: step.next_move }, step.next_topic ? { nextTopic: step.next_topic } : {}, settled ? { settled } : {});
  // Said again with every reply, because the model otherwise forgets to grade now and then.
  if (stages.some((stage) => stage.coverage)) step.reminder = "Now say only your question, never your reasoning. After their next answer, call record_answer again before you say anything.";
  return { note, step, replaces, stage: Math.max(0, stages.findIndex((stage) => stage.name === step.stage)) };
}
