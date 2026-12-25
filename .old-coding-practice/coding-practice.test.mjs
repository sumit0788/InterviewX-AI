import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CODING_PRACTICE_PROBLEMS, difficultyForPackage, publicPracticeProblem } from "../src/lib/coding-practice/problem-bank.ts";
import { buildPracticeProfile, chooseProblemLanguage, getProblemLanguages, validatePracticeCode } from "../src/lib/coding-practice/runtime.ts";
import { isJudge0ExecutionResponse, readPracticeApiResponse } from "../src/lib/coding-practice/api-response.ts";

test("the practice bank contains the full 20 problem catalog with unique slugs", () => {
  assert.equal(CODING_PRACTICE_PROBLEMS.length, 20);
  assert.equal(new Set(CODING_PRACTICE_PROBLEMS.map((problem) => problem.slug)).size, 20);
  for (const problem of CODING_PRACTICE_PROBLEMS) {
    assert.ok(problem.publicTests.length > 0, `${problem.slug} public tests`);
    assert.ok(problem.hiddenTests.length > 0, `${problem.slug} hidden tests`);
    assert.ok(problem.examples.length > 0, `${problem.slug} examples`);
  }
});

test("the package difficulty guidance matches product requirements", () => {
  assert.deepEqual(difficultyForPackage("0-10"), ["Easy", "Medium"]);
  assert.deepEqual(difficultyForPackage("10-20"), ["Easy", "Medium", "Hard"]);
  assert.deepEqual(difficultyForPackage("20-30"), ["Medium", "Hard"]);
  assert.deepEqual(difficultyForPackage("30-40"), ["Medium", "Hard", "Advanced"]);
  assert.deepEqual(difficultyForPackage("40-50"), ["Hard", "Advanced"]);
});

test("candidate problem payload omits private test data and harness source", () => {
  const candidate = publicPracticeProblem(CODING_PRACTICE_PROBLEMS[0]);
  assert.equal("hiddenTests" in candidate, false);
  assert.equal("harnesses" in candidate, false);
  assert.ok("publicTests" in candidate);
  assert.ok(candidate.availableLanguages.includes("javascript"));
});

test("only complete Judge0 runners are listed as practice languages", () => {
  const implemented = new Set(["javascript", "typescript", "python"]);
  for (const problem of CODING_PRACTICE_PROBLEMS) {
    for (const key of implemented) {
      assert.equal(typeof problem.starterCode[key], "string", `${problem.slug}/${key} starter`);
      assert.equal(problem.harnesses[key]?.split("{{CANDIDATE_CODE}}").length, 2, `${problem.slug}/${key} harness`);
    }
  }
});

test("every seeded problem's candidate function, starter and JS/TS/Python runner share one contract", () => {
  for (const problem of CODING_PRACTICE_PROBLEMS) {
    for (const key of ["javascript", "typescript", "python"]) {
      const contract = problem.functionContracts[key];
      assert.ok(contract?.name, `${problem.slug}/${key} function name`);
      assert.ok(contract.parameters.length, `${problem.slug}/${key} parameters`);
      assert.ok(contract.returnType, `${problem.slug}/${key} return type`);
      assert.match(problem.starterCode[key], new RegExp(contract.name + "\\s*\\("), `${problem.slug}/${key} starter`);
      assert.ok(problem.harnesses[key].includes(contract.name), `${problem.slug}/${key} runner`);
      assert.doesNotMatch(problem.harnesses[key], /solve\(\s*\.\.\.args/);
    }
  }
});

test("Two Sum response metadata lists only complete supported runners", () => {
  const problem = publicPracticeProblem(CODING_PRACTICE_PROBLEMS.find((item) => item.slug === "two-sum"));
  assert.equal(problem.title, "Two Sum");
  assert.ok(problem.availableLanguages.includes("javascript"));
  assert.equal(problem.starterCode.javascript.includes("twoSum"), true);
  assert.deepEqual(problem.availableLanguages.slice().sort(), ["c", "cpp", "csharp", "go", "java", "javascript", "php", "python", "rust", "typescript"]);
  assert.match(problem.starterCode.python, /^def twoSum\(nums: list\[int\], target: int\) -> list\[int\]:/);
  assert.match(problem.starterCode.java, /class Solution[\s\S]*int\[\] twoSum\(int\[\] nums, int target\)/);
  assert.match(problem.starterCode.cpp, /vector<int> twoSum\(vector<int>& nums, int target\)/);
  assert.match(problem.starterCode.c, /int\* twoSum\(int\* nums, int numsSize, int target, int\* returnSize\)/);
  for (const language of ["c", "cpp", "java"]) {
    assert.equal(problem.functionContracts[language].name, "twoSum");
    assert.match(CODING_PRACTICE_PROBLEMS.find((item) => item.slug === "two-sum").harnesses[language], /twoSum\(/);
  }
  assert.equal("harnesses" in problem, false);
});

test("every seeded problem generates complete contracts and harnesses for all ten supported runtimes", () => {
  for (const problem of CODING_PRACTICE_PROBLEMS) {
    for (const language of ["c", "cpp", "java", "javascript", "typescript", "python", "go", "csharp", "rust", "php"]) {
      assert.equal(typeof problem.starterCode[language], "string", `${problem.slug}/${language} starter`);
      assert.equal(typeof problem.harnesses?.[language], "string", `${problem.slug}/${language} harness`);
      assert.equal(problem.harnesses[language].split("{{CANDIDATE_CODE}}").length, 2, `${problem.slug}/${language} harness marker`);
      const contract = problem.functionContracts?.[language];
      assert.ok(contract?.name && contract.declaration.includes(contract.name), `${problem.slug}/${language} named function contract`);
    }
    for (const language of Object.keys(problem.starterCode)) {
      assert.equal(validatePracticeCode(problem, language, problem.starterCode[language]).valid, false, `${problem.slug}/${language} starter placeholder is rejected`);
    }
  }
});

test("language selection defaults to a compatible runner and switches to another supported language", () => {
  const problem = publicPracticeProblem(CODING_PRACTICE_PROBLEMS.find((item) => item.slug === "two-sum"));
  const discovered = [
    { key: "c", label: "C (GCC)", judge0Id: 1, editorLanguage: "c" },
    { key: "cpp", label: "C++", judge0Id: 2, editorLanguage: "cpp" },
    { key: "java", label: "Java", judge0Id: 3, editorLanguage: "java" },
    { key: "javascript", label: "JavaScript (Node.js)", judge0Id: 4, editorLanguage: "javascript" },
    { key: "python", label: "Python 3", judge0Id: 5, editorLanguage: "python" },
    { key: "typescript", label: "TypeScript", judge0Id: 6, editorLanguage: "typescript" },
  ];
  assert.deepEqual(getProblemLanguages(problem, discovered).map((language) => language.key), ["c", "cpp", "java", "javascript", "python", "typescript"]);
  assert.equal(chooseProblemLanguage(problem, discovered)?.key, "c");
  assert.equal(chooseProblemLanguage(problem, discovered, "python")?.key, "python");
  assert.equal(chooseProblemLanguage(problem, discovered, "go")?.key, "c");
});

test("reported problems expose the shared discovered runners and workspace starts language discovery", () => {
  const discovered = ["c", "cpp", "java", "javascript", "python", "typescript", "go", "csharp", "rust", "php"].map((key, index) => ({ key, label: key, judge0Id: index + 1, editorLanguage: key }));
  for (const slug of ["two-sum", "contains-duplicate", "number-of-islands", "maximum-subarray"]) {
    const problem = publicPracticeProblem(CODING_PRACTICE_PROBLEMS.find((item) => item.slug === slug));
    assert.deepEqual(getProblemLanguages(problem, discovered).map((language) => language.key), discovered.map((language) => language.key), `${slug} should share generated adapters`);
  }
  const workspace = readFileSync("src/components/coding-practice/PracticeWorkspace.tsx", "utf8");
  assert.match(workspace, /useEffect\(\(\)=>\{void loadLanguages\(\);\},\[loadLanguages\]\)/);
});

test("global Judge0 language discovery does not depend on a Supabase user or admin client", () => {
  const route = readFileSync("src/app/api/coding-practice/languages/route.ts", "utf8");
  assert.doesNotMatch(route, /requirePracticeUser|createAdminClient|supabase\.auth/);
  assert.match(route, /getSupportedCodingLanguages\(\)/);
  assert.match(route, /status: 503/);
});

test("blank, unchanged, and stale generic-function drafts are rejected", async () => {
  const { isUnmodifiedStarter, matchesPracticeFunctionContract } = await import("../src/lib/coding-practice/runtime.ts");
  const problem = CODING_PRACTICE_PROBLEMS.find((item) => item.slug === "two-sum");
  const starter = problem.starterCode.python;
  assert.equal(isUnmodifiedStarter("", starter), true);
  assert.equal(isUnmodifiedStarter(starter, starter), true);
  assert.equal(isUnmodifiedStarter(`${starter}\n# my attempt`, starter), false);
  assert.equal(matchesPracticeFunctionContract(problem, "python", "def solve(*args):\n    return []"), false);
  assert.equal(matchesPracticeFunctionContract(problem, "python", "def twoSum(nums, target):\n    return []"), true);
});

test("empty, comment-only and placeholder implementations are rejected before execution", () => {
  const problem = CODING_PRACTICE_PROBLEMS.find((item) => item.slug === "two-sum");
  for (const language of ["c", "cpp", "java", "javascript", "python", "typescript"]) {
    const result = validatePracticeCode(problem, language, problem.starterCode[language]);
    assert.equal(result.valid, false, `${language} untouched template`);
  }
  assert.equal(validatePracticeCode(problem, "javascript", "function twoSum(nums,target) { /* TODO */ }").valid, false);
  assert.equal(validatePracticeCode(problem, "typescript", "function twoSum(nums: number[], target: number): number[] { return null; }").valid, false);
  assert.equal(validatePracticeCode(problem, "python", "def twoSum(nums, target):\n    # TODO\n    pass").valid, false);
  assert.equal(validatePracticeCode(problem, "c", "int* twoSum(int* nums,int numsSize,int target,int* returnSize){ *returnSize=0; return NULL; }").valid, false);
  assert.equal(validatePracticeCode(problem, "cpp", "class Solution { public: vector<int> twoSum(vector<int>& nums,int target){ return {}; } };").valid, false);
  assert.equal(validatePracticeCode(problem, "java", "class Solution { public int[] twoSum(int[] nums,int target){ return new int[]{}; } }").valid, false);
  assert.equal(validatePracticeCode(problem, "python", "def solve(*args):\n    return []").valid, false);
});

test("invalid problem slugs do not resolve to seeded problem records", () => {
  assert.equal(CODING_PRACTICE_PROBLEMS.find((problem) => problem.slug === "../two-sum") || null, null);
  assert.equal(CODING_PRACTICE_PROBLEMS.find((problem) => problem.slug === "missing-problem") || null, null);
});

test("API failures and malformed Judge0 responses are classified without successful fallbacks", async () => {
  await assert.rejects(readPracticeApiResponse({ ok: false, status: 503, json: async () => ({ error: "Judge0 is unavailable." }) }), /Judge0 is unavailable/);
  await assert.rejects(readPracticeApiResponse({ ok: true, status: 200, json: async () => null }), /invalid response/i);
  assert.equal(isJudge0ExecutionResponse({ status: { id: 6, description: "Compilation Error" }, stderr: "compile failed" }), true);
  assert.equal(isJudge0ExecutionResponse({ status: { id: "3", description: "Accepted" } }), false);
  assert.equal(isJudge0ExecutionResponse({ stdout: "[]" }), false);
});

test("a problem with missing or incomplete harness metadata is safe and exposes no unsupported runner", () => {
  const original = CODING_PRACTICE_PROBLEMS.find((item) => item.slug === "two-sum");
  const noHarness = publicPracticeProblem({ ...original, harnesses: undefined });
  assert.deepEqual(noHarness.availableLanguages, []);
  assert.deepEqual(noHarness.starterCode, {});
  assert.deepEqual(getProblemLanguages(noHarness, [{ key: "javascript", label: "JS", judge0Id: 1, editorLanguage: "javascript" }]), []);

  const incomplete = publicPracticeProblem({ ...original, harnesses: { javascript: "missing marker" } });
  assert.deepEqual(incomplete.availableLanguages, []);
});

test("a new user's practice profile is a valid all-zero empty profile", () => {
  assert.deepEqual(buildPracticeProfile([], new Date("2026-11-29T12:00:00Z")), {
    totalSolved: 0,
    totalSubmissions: 0,
    acceptanceRate: 0,
    currentStreak: 0,
    longestStreak: 0,
    totalActiveDays: 0,
    todayAcceptedCount: 0,
    dailyGoal: 1,
    activity: Array.from({ length: 365 }, (_, index) => ({ date: new Date(Date.UTC(2025, 10, 30 + index)).toISOString().slice(0, 10), count: 0 })),
    weeklyActivity: 0,
    monthlyActivity: 0,
    nextMilestone: 3,
    attempted: 0,
    solvedByDifficulty: {},
    recent: [],
  });
});

test("coding streak uses accepted submissions, local dates, and permits activity yesterday", () => {
  const attempts = [
    { problem_slug: "a", submission_status: "accepted", created_at: "2026-11-27T12:00:00Z" },
    { problem_slug: "b", submission_status: "accepted", created_at: "2026-11-28T12:00:00Z" },
    { problem_slug: "c", submission_status: "accepted", created_at: "2026-11-29T12:00:00Z" },
    { problem_slug: "d", submission_status: "wrong_answer", created_at: "2026-11-26T12:00:00Z" },
  ];
  const today = buildPracticeProfile(attempts, new Date("2026-11-29T12:02:00Z"), "UTC");
  assert.equal(today.currentStreak, 3);
  assert.equal(today.longestStreak, 3);
  assert.equal(today.totalActiveDays, 3);
  assert.equal(today.weeklyActivity, 3);
  const yesterday = buildPracticeProfile(attempts, new Date("2026-11-30T12:00:00Z"), "UTC");
  assert.equal(yesterday.currentStreak, 3);
  const localDay = buildPracticeProfile([{ problem_slug: "tz", submission_status: "accepted", created_at: "2026-11-30T01:00:00Z" }], new Date("2026-11-30T06:00:00Z"), "America/Los_Angeles");
  assert.equal(localDay.todayAcceptedCount, 1);
});

test("repeated attempts for one problem remain separate and carry their submission IDs", () => {
  const attempts = [
    { submission_id: "submission-2", problem_slug: "two-sum", submission_status: "wrong_answer", created_at: "2026-11-29T12:01:00Z" },
    { submission_id: "submission-1", problem_slug: "two-sum", submission_status: "accepted", created_at: "2026-11-29T12:00:00Z" },
  ];
  const profile = buildPracticeProfile(attempts, new Date("2026-11-29T12:02:00Z"));
  assert.deepEqual(profile.recent.map((row) => row.submission_id), ["submission-2", "submission-1"]);
  assert.equal(profile.totalSubmissions, 2);
  assert.equal(profile.totalSolved, 1);
  assert.match(readFileSync("src/app/api/coding-practice/progress/route.ts", "utf8"), /select\("submission_id,problem_slug,submission_status,created_at/);
  assert.match(readFileSync("src/app/coding-practice/page.tsx", "utf8"), /key=\{problem\.id\}/);
});

test("workspace uses the route slug as its only problem-navigation source", () => {
  const workspace = readFileSync(new URL("../src/components/coding-practice/PracticeWorkspace.tsx", import.meta.url), "utf8");
  assert.match(workspace, /const slug=initialSlug/);
  assert.doesNotMatch(workspace, /setSlug\(/);
  assert.doesNotMatch(workspace, /useState\(initialSlug\)/);
  assert.match(workspace, /useEffect\(\(\)=>\{const controller=new AbortController\(\);void loadProblem\(controller.signal\)/);
});
