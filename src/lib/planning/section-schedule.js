export function scheduledRoundIndex(rounds, elapsedSeconds) {
  let boundary = 0;
  for (let index = 0; index < rounds.length; index++) {
    boundary += rounds[index].duration * 60;
    if (elapsedSeconds < boundary) return index;
  }
  return Math.max(0, rounds.length - 1);
}

export function normalizeQuestionKey(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function nextUnaskedQuestionInSection(
  round,
  roundIndex,
  currentQuestionIndex,
  askedIds,
  askedTexts,
) {
  const used = new Set(askedTexts.map(normalizeQuestionKey));
  for (let index = Math.max(-1, currentQuestionIndex) + 1; index < round.questions.length; index++) {
    const question = round.questions[index];
    if (!askedIds.includes(question.id) && !used.has(normalizeQuestionKey(question.questionText))) {
      return { roundIndex, questionIndex: index, question, roundName: round.name };
    }
  }
  return { roundIndex, questionIndex: round.questions.length, question: null, roundName: round.name };
}

export function remainingInterviewSeconds(status, startedAt, durationMinutes, serverNow) {
  if (status === "waiting" || startedAt <= 0) return durationMinutes * 60;
  return Math.max(0, Math.ceil((startedAt + durationMinutes * 60_000 - serverNow) / 1000));
}
