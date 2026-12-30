/** Stands for the technical question categories of the chosen role. The planner fills it in. */
export const ROLE_TECHNICAL = "Role technical";

/**
 * The stages of a normal interview, in the order real ones follow.
 * `coverage` is what a stage has to show. With "topics" the interviewer goes a few answers deep on one point and then
 * takes the next one. With "steps" there is one problem, taken through its steps in order. The points say what to
 * ask about; the interviewer writes every question from the conversation.
 */
const STAGES = {
  intro: { name: "Introduction", focus: "Put the candidate at ease, hear their background and what they are looking for. No technical grilling yet.", categories: ["Introduction"], mix: { Easy: 100 }, coverage: { style: "topics", depth: 2, points: ["Background and motivation"] } },
  projects: { name: "Experience and projects", focus: "One or two real pieces of work: the problem, what they personally built, why they chose that approach, what broke, and the result.", categories: ["Projects"], mix: { Medium: 70, Hard: 30 }, coverage: { style: "topics", depth: 3, returnsToMistakes: true, points: ["What they built and their own part", "Design and technology choices", "Hardest problem or failure", "Result and what they would change"] } },
  technical: { name: "Technical knowledge", focus: "The core skills of this role. Cover at least three different topics, from how a thing works to where it fails.", categories: [ROLE_TECHNICAL], mix: { Easy: 30, Medium: 50, Hard: 20 }, coverage: { style: "topics", depth: 3, returnsToMistakes: true, points: [] } },
  solving: { name: "Problem solving", focus: "One problem, talked through aloud: clarifying questions, a first approach, a better one, edge cases, and time and space cost.", categories: ["DSA"], mix: { Easy: 30, Medium: 50, Hard: 20 }, coverage: { style: "steps", depth: 2, open: "State one small coding problem of your own that fits the role and the level, in at most three short sentences with one example input and output. Then ask how they understand it or what they would clarify first.", points: ["Understanding the problem", "First approach", "Better approach", "Edge cases", "Time and space cost"] } },
  scenario: { name: "Practical scenario", focus: "One realistic work situation for this role, such as a bug in production or a small design, with a follow-up that changes the constraints.", categories: ["Incident", "System Design"], mix: { Medium: 60, Hard: 40 }, coverage: { style: "steps", depth: 2, open: "Describe one realistic situation at work for this role that has gone wrong, in at most three short sentences with one concrete symptom or number. Then ask what they would do first.", points: ["First response", "Finding the cause", "Fix and prevention", "Changed constraints"] } },
  behavioural: { name: "Behavioural", focus: "Real past situations: teamwork, conflict, deadlines, mistakes, ownership. Ask for the situation, what they did, and the result.", categories: ["Behavioural"], mix: { Medium: 100 }, coverage: { style: "topics", depth: 3, points: ["Teamwork and disagreement", "Deadlines and pressure", "Mistakes and learning", "Ownership and initiative"] } },
  close: { name: "Your questions and feedback", focus: "Invite the candidate's questions, then close with two strengths and two improvements based on what they said.", categories: ["Closing"], mix: { Easy: 100 } },
};
const plan = (formatTitle, stages) => {
  const durationMinutes = stages.reduce((sum, [, minutes]) => sum + minutes, 0);
  return {
    durationMinutes,
    formatTitle: `${formatTitle} (${durationMinutes} min)`,
    description: stages.map(([key, minutes]) => `${STAGES[key].name} ${minutes} min`).join(", "),
    targetArchetype: formatTitle,
    rounds: stages.map(([key, minutes, questionCount]) => ({
      name: STAGES[key].name, durationMinutes: minutes, questionCount, focus: STAGES[key].focus,
      questionCategories: [...STAGES[key].categories], difficultyDistribution: { ...STAGES[key].mix },
      ...(STAGES[key].coverage ? { coverage: { ...STAGES[key].coverage, points: [...STAGES[key].coverage.points] } } : {}),
      codingChallengeRequired: false, crisisScenarioRequired: false,
    })),
  };
};

export const DURATION_BLUEPRINTS = {
  20: plan("Short screening interview", [["intro", 2, 1], ["projects", 4, 2], ["technical", 6, 4], ["solving", 3, 1], ["behavioural", 3, 2], ["close", 2, 1]]),
  30: plan("Standard interview", [["intro", 2, 1], ["projects", 6, 3], ["technical", 8, 5], ["solving", 6, 2], ["behavioural", 5, 3], ["close", 3, 1]]),
  40: plan("Full interview", [["intro", 3, 1], ["projects", 8, 3], ["technical", 10, 6], ["solving", 6, 2], ["scenario", 5, 2], ["behavioural", 5, 3], ["close", 3, 1]]),
  45: plan("Full interview", [["intro", 3, 1], ["projects", 9, 3], ["technical", 11, 6], ["solving", 7, 2], ["scenario", 6, 2], ["behavioural", 6, 3], ["close", 3, 1]]),
  50: plan("In-depth interview", [["intro", 3, 1], ["projects", 10, 4], ["technical", 12, 7], ["solving", 8, 2], ["scenario", 7, 2], ["behavioural", 7, 4], ["close", 3, 1]]),
  60: plan("In-depth interview", [["intro", 4, 1], ["projects", 12, 4], ["technical", 15, 8], ["solving", 9, 3], ["scenario", 8, 2], ["behavioural", 8, 4], ["close", 4, 1]]),
};
