import index from "./bank/index.json" with { type: "json" };
/** Where a problem comes from. The order matches scripts/build-coding-bank.mjs. */
export const COLLECTIONS = ["Classic", "Original", "Contest"];
const LEVELS = ["Easy", "Medium", "Hard"];
const rows = index.problems;

export const CATALOG = rows.map(([slug, title, level, topics, shard, collection, time], i) => ({ slug, title, level: LEVELS[level], topics: topics.map((t) => index.topics[t]), shard, number: i + 1, collection: COLLECTIONS[collection], time: index.times[time] }));
const bySlug = new Map(CATALOG.map((item) => [item.slug, item]));
export const catalogItem = (slug) => bySlug.get(slug) || null;
export const TOPIC_COUNTS = index.topics.map((name) => ({ name, count: CATALOG.filter((item) => item.topics.includes(name)).length })).filter((topic) => topic.count).sort((a, b) => b.count - a.count);
export const LEVEL_COUNTS = Object.fromEntries(LEVELS.map((level) => [level, CATALOG.filter((item) => item.level === level).length]));
export const COLLECTION_COUNTS = Object.fromEntries(COLLECTIONS.map((name) => [name, CATALOG.filter((item) => item.collection === name).length]));
