import { areasFor, LEVELS, levelOf } from "../interview-engine/adaptive.js";

const categoryWeights = {
  "Communication Skills": 15,
  "Confidence in Answers": 10,
  "Technical Skills": 25,
  "Coding Skills": 10,
  "Computer Fundamentals": 10,
  "Thinking Ability": 15,
  "Behavioural and Ownership": 15,
};

const categoryAdvice = {
  "Communication Skills": "Practice explaining your reasoning in a clear sequence, then summarize the result.",
  "Confidence in Answers": "State your answer first, give one reason, and say plainly what you are not sure about instead of hedging throughout.",
  "Behavioural and Ownership": "Prepare five real situations. For each, practise the situation, what you personally did, and the result.",
  "Technical Skills": "Review the technical concepts discussed in this interview and practice applying them to a small project.",
  "Coding Skills": "Work through timed problems and explain your approach, edge cases, and complexity.",
  "Computer Fundamentals": "Revisit the underlying data, operating-system, networking, and database concepts from your answers.",
  "Thinking Ability": "Practice breaking unfamiliar problems into assumptions, options, and trade-offs before choosing a solution.",
};

const systemDesignWeights = {
  "Architecture Quality": 25,
  "Scalability": 25,
  "Trade-offs": 20,
  "Reliability": 20,
  "Communication": 10,
};

const systemDesignAdvice = {
  "Architecture Quality": "Practice defining clear service boundaries, core request flows, and data ownership.",
  Scalability: "Revisit capacity estimates, likely bottlenecks, and scaling strategies tied to measured load.",
  "Trade-offs": "State the alternatives you considered and the constraints that led to your choice.",
  Reliability: "Practice failure handling, recovery paths, and the consistency guarantees your design needs.",
  Communication: "Explain the design in stages and make assumptions explicit before adding detail.",
};

function normalizeCategory(input) {
  if (!input) return null;
  if (input in categoryWeights) return input;
  if (input === "JavaScript and React" || input === "Backend and APIs") return "Technical Skills";
  if (input === "Database") return "Computer Fundamentals";
  if (input === "DSA") return "Coding Skills";
  if (input === "Projects") return "Thinking Ability";
  if (input === "Communication") return "Communication Skills";
  return null;
}

/** "pending" until the interview has been scored, "failed" once scoring has stopped trying by itself. */
export function scoringState(state) {
  if (!state.evaluationAttempted) return "pending";
  return state.evaluationFailures >= 3 ? "failed" : "done";
}

export function toInterviewReport(row) {
  const state = row.session_state || {};
  const evidence = new Map();
  for (const item of Array.isArray(state.evaluationEvidence) ? state.evaluationEvidence : []) {
    const name = normalizeCategory(item.category);
    if (!name || typeof item.score !== "number" || !Number.isFinite(item.score)) continue;
    const weight = typeof item.weight === "number" && item.weight > 0 ? item.weight : categoryWeights[name];
    const bucket = evidence.get(name) || { points: 0, weight: 0, storedWeight: weight, quotes: [] };
    bucket.points += Math.max(0, Math.min(100, item.score)) * weight;
    bucket.weight += weight;
    if (typeof item.evidence === "string" && item.evidence.trim()) bucket.quotes.push(item.evidence.trim());
    evidence.set(name, bucket);
  }

  const categories = Object.entries(categoryWeights).map(([name, weight]) => {
    const key = name;
    const bucket = evidence.get(key);
    // Older reports keep the weights they were scored with.
    return { name: key, weight: bucket?.storedWeight ?? weight, score: bucket ? Math.round(bucket.points / bucket.weight) : null, evidence: bucket?.quotes.slice(0, 3) || [] };
  });
  const interviewMode = state.activePlan?.planMetadata?.interviewMode === "system-design" ? "system-design" : "technical";
  const systemDesignScores = Object.entries(systemDesignWeights).map(([name, weight]) => {
    const key = name;
    const entries = (Array.isArray(state.evaluationEvidence) ? state.evaluationEvidence : []).filter((entry) => entry.category === key && typeof entry.score === "number" && Number.isFinite(entry.score));
    const totalWeight = entries.reduce((total, entry) => total + (typeof entry.weight === "number" && entry.weight > 0 ? entry.weight : weight), 0);
    const points = entries.reduce((total, entry) => total + Math.max(0, Math.min(100, entry.score || 0)) * (typeof entry.weight === "number" && entry.weight > 0 ? entry.weight : weight), 0);
    return { name: key, weight, score: totalWeight ? Math.round(points / totalWeight) : null, evidence: entries.flatMap((entry) => typeof entry.evidence === "string" ? [entry.evidence] : []).slice(0, 3) };
  });
  const scored = categories.filter((category) => category.score !== null);
  const scoredWeight = scored.reduce((total, category) => total + category.weight, 0);
  const designScored = systemDesignScores.filter((category) => category.score !== null);
  const designWeight = designScored.reduce((total, category) => total + category.weight, 0);
  const overallScore = interviewMode === "system-design" && designWeight > 0
    ? Math.round(designScored.reduce((total, category) => total + (category.score || 0) * category.weight, 0) / designWeight)
    : scoredWeight > 0
    ? Math.round(scored.reduce((total, category) => total + (category.score || 0) * category.weight, 0) / scoredWeight)
    : null;
  const scoredSorted = [...(interviewMode === "system-design" ? designScored : scored)].sort((a, b) => (b.score || 0) - (a.score || 0));
  const strongestPoints = scoredSorted.filter((category) => category.score !== null).slice(0, Math.min(2, scoredSorted.length)).map((category) => `${category.name}: ${category.score}/100 based on your answer evidence.`);
  const weaknessAreas = [...scoredSorted].reverse().filter((category) => (category.score || 0) < 70).slice(0, 3).map((category) => `${category.name}: ${category.score}/100`);
  const recommendations = interviewMode === "system-design"
    ? systemDesignScores.filter((category) => category.score !== null && (category.score || 0) < 75).slice(0, 3).map((category) => systemDesignAdvice[category.name])
    : categories.filter((category) => category.score !== null && (category.score || 0) < 75).slice(0, 3).map((category) => categoryAdvice[category.name]);
  const meta = state.activePlan?.planMetadata;
  const durationSeconds = typeof state.elapsedSeconds === "number" ? state.elapsedSeconds : 0;
  const notes = (Array.isArray(state.answerNotes) ? state.answerNotes : []).filter((note) => note && Number.isFinite(note.score) && Number.isFinite(note.level));
  const interviewType = row.interview_type === "resume" ? "resume" : "role";
  const roleTitle = row.source_label || meta?.roleName || (interviewType === "resume" ? "Resume interview" : "Interview");
  return {
    id: row.session_id,
    interviewType,
    interviewMode,
    title: roleTitle,
    date: row.started_at,
    durationSeconds,
    scoring: scoringState(state),
    durationMinutes: Math.max(1, Math.ceil(durationSeconds / 60)),
    overallScore,
    readinessAssessment: overallScore === null
      ? "Not enough recorded answer evidence to assess readiness."
      : overallScore >= 80
        ? "Strong readiness across the areas measured in this interview."
        : overallScore >= 65
          ? "Developing readiness; review the evidence-based recommendations below."
          : "More practice is recommended in the areas measured below.",
    status: row.status,
    categories: interviewMode === "system-design" ? [] : categories,
    systemDesignScores,
    strongestPoints,
    weaknessAreas,
    recommendations,
    sectionScores: (Array.isArray(state.evaluationSectionScores) ? state.evaluationSectionScores : []).flatMap((item) =>
      typeof item.sectionName === "string" && typeof item.score === "number" && Number.isFinite(item.score)
        ? [{ sectionName: item.sectionName, score: Math.max(0, Math.min(100, Math.round(item.score))), evidence: Array.isArray(item.evidence) ? item.evidence.filter((value) => typeof value === "string").slice(0, 3) : [] }]
        : []
    ),
    findings: (Array.isArray(state.evaluationFindings) ? state.evaluationFindings : []).flatMap((item) =>
      typeof item.question === "string" && typeof item.answerEvidence === "string"
        ? [{ question: item.question, answerEvidence: item.answerEvidence, gap: item.gap || "", conceptToReview: item.conceptToReview || "", recommendedPractice: item.recommendedPractice || "" }]
        : []
    ).slice(0, 12),
    answers: notes.map((note) => ({ stage: state.activePlan?.rounds?.[note.round]?.name || "", area: note.area, skill: note.skill, score: note.score, result: note.result || null, level: note.level, levelName: LEVELS[note.level - 1]?.name || "", evidence: note.evidence || "", gap: note.gap || "", atSeconds: note.atSeconds || 0, next: note.move ? { move: note.move, canFollowUp: note.canFollowUp ?? null, why: note.why || "", thread: note.thread || "" } : null })),
    areas: notes.length ? areasFor(interviewMode).map((name) => { const own = notes.filter((note) => note.area === name); return { name, answers: own.length, score: own.length ? Math.round(own.reduce((sum, note) => sum + note.score, 0) / own.length * 10) / 10 : null }; }) : [],
    finalLevel: notes.length ? (() => { const level = levelOf(state.startLevel || notes[0].level, notes, interviewMode); return { level, name: LEVELS[level - 1].name }; })() : null,
    turns: (Array.isArray(state.transcript) ? state.transcript : []).map((turn, index) => ({
      id: turn.id || `${row.session_id}-${index}`,
      role: turn.role || "system",
      speaker: turn.speaker || (turn.role === "candidate" ? "You" : "Interviewer"),
      text: turn.text || "",
      timestamp: turn.timestamp || "",
    })).filter((turn) => turn.text),
  };
}

export function summarizeReports(reports) {
  const scored = reports.filter((report) => report.overallScore !== null);
  const average = scored.length ? Math.round(scored.reduce((total, report) => total + (report.overallScore || 0), 0) / scored.length) : null;
  const best = scored.length ? Math.max(...scored.map((report) => report.overallScore || 0)) : null;
  const categoryAverages = Object.keys(categoryWeights).map((name) => {
    const category = name;
    const observations = reports.map((report) => report.categories.find((item) => item.name === category)?.score).filter((score) => typeof score === "number");
    return { name: category, score: observations.length ? Math.round(observations.reduce((total, score) => total + score, 0) / observations.length) : null };
  });
  const sorted = categoryAverages.filter((item) => item.score !== null).sort((a, b) => (b.score || 0) - (a.score || 0));
  return {
    completedCount: reports.length,
    averageScore: average,
    bestScore: best,
    categoryAverages,
    strongestArea: sorted[0] || null,
    weakestArea: sorted.length ? sorted[sorted.length - 1] : null,
    progress: [...scored].reverse().slice(-8).map((report) => ({ id: report.id, date: report.date, score: report.overallScore })),
  };
}
