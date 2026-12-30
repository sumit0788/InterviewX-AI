/** Connects the moments of an interview, in seconds since it began, with positions in its recording. */

export function clockToSeconds(value) {
  const match = /^(\d{1,3}):(\d{2})$/.exec(typeof value === "string" ? value.trim() : "");
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function secondsToClock(value) {
  const seconds = Math.max(0, Math.floor(value || 0));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Leaving and rejoining the room makes a new part. A moment that fell between two parts is shown from the next one. */
export function locate(parts, seconds) {
  if (!parts.length) return null;
  let index = 0;
  for (let i = 0; i < parts.length; i++) if (parts[i].offsetSeconds <= seconds) index = i;
  const time = Math.max(0, seconds - parts[index].offsetSeconds);
  if (time > parts[index].seconds && index < parts.length - 1) return { index: index + 1, time: 0 };
  return { index, time: Math.min(time, Math.max(0, parts[index].seconds - 1)) };
}

const NEEDS_WORK = ["vague", "wrong", "no_idea"];
const SPOKEN_WORDS_PER_SECOND = 2.5;

/** Every graded answer, starting where its question was asked. */
export function reviewMoments(report) {
  const turns = (report.turns || []).map((turn) => ({ ...turn, at: clockToSeconds(turn.timestamp) })).filter((turn) => turn.at !== null);
  return (report.answers || []).map((answer, index) => {
    // A turn is saved when it has been spoken, so the last one before the grade is the question.
    const question = turns.filter((turn) => turn.role === "ai" && turn.at < answer.atSeconds).at(-1);
    const length = question ? question.text.split(/\s+/).length / SPOKEN_WORDS_PER_SECOND : 0;
    return {
      index, start: question ? Math.max(0, Math.floor(question.at - length)) : Math.max(0, answer.atSeconds - 30), end: answer.atSeconds,
      question: question?.text || "", skill: answer.skill, score: answer.score, result: answer.result || null, gap: answer.gap || "",
      needsWork: answer.score <= 2 || NEEDS_WORK.includes(answer.result),
    };
  });
}

/** The answer that is being given at this second. */
export function momentAt(moments, seconds) {
  return moments.filter((moment) => moment.start <= seconds + 0.5).at(-1) || null;
}
