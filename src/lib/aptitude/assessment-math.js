export const MAX_ASSESSMENT_QUESTIONS = 150;
export const LEVEL_MIX = {
  easy: ["easy", "medium", "easy", "easy", "medium"],
  balanced: ["easy", "medium", "hard", "medium", "easy", "medium", "hard", "medium", "easy", "medium"],
  hard: ["hard", "medium", "hard", "hard", "medium"],
};
const LEVEL_TIME = { easy: 0.75, medium: 1, hard: 1.35 };

export const questionSeconds = (topicSeconds, difficulty) => Math.round(topicSeconds * LEVEL_TIME[difficulty] / 5) * 5;

/** How many questions fit the time. The server picks the exact set, so this is close, not exact. */
export function estimateQuestions(topics, minutes, level, pace) {
  if (!topics.length) return 0;
  const mix = LEVEL_MIX[level];
  const perTopic = topics.map((topic) => mix.reduce((sum, difficulty) => sum + questionSeconds(topic.seconds, difficulty), 0) / mix.length);
  const average = perTopic.reduce((sum, seconds) => sum + seconds, 0) / perTopic.length * pace;
  return Math.max(1, Math.min(MAX_ASSESSMENT_QUESTIONS, Math.round(minutes * 60 / average)));
}
