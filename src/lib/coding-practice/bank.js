import { SHARDS } from "./bank/loaders.js";
import { catalogItem } from "./catalog.js";
import { VISIBLE_CASES } from "./types.js";

/** Loads one problem with its hidden tests. Server and test use only. */
export async function getProblem(slug) {
  const item = catalogItem(slug);
  if (!item) return null;
  const shard = (await SHARDS[item.shard]()).default;
  return shard.find((problem) => problem.slug === slug) || null;
}

/** Fills the panel up to VISIBLE_CASES with tests that are short enough to read, spread from the smallest to the largest. */
function samplesOf({ examples, tests }) {
  const wanted = VISIBLE_CASES - examples.length, size = (item) => JSON.stringify(item).length;
  const sorted = [...tests].sort((a, b) => size(a) - size(b)), short = sorted.filter((item) => size(item) <= 200);
  const pool = short.length >= wanted ? short : sorted.slice(0, wanted);
  return pool.length <= wanted ? pool : Array.from({ length: wanted }, (_, i) => pool[Math.round(i * (pool.length - 1) / (wanted - 1))]);
}

export function publicProblem(full, showSolution) {
  const { tests, solution, ...rest } = full;
  void tests;
  const problem = { ...rest, samples: samplesOf(full) };
  return showSolution ? { ...problem, solution } : problem;
}
