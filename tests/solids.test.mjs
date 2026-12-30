import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SOLID_TOPICS, solidFor } from "../src/lib/aptitude/solids.js";

const number = (text) => Number(text.replace(/,/g, "").match(/\d+(?:\.\d+)?/)[0]);
for (const topic of SOLID_TOPICS) test(`every ${topic} question has a 3D model that agrees with the answer key`, () => {
  const { questions } = JSON.parse(readFileSync(new URL(`../src/lib/aptitude/bank/${topic}.json`, import.meta.url), "utf8"));
  assert.ok(questions.length >= 100);
  for (const question of questions) {
    const solid = solidFor(question.p);
    assert.ok(solid, `No model for: ${question.p}`);
    const right = question.o[question.a];
    if (typeof solid.answer === "string") assert.equal(solid.answer, right, question.p);
    else assert.ok(Math.abs(solid.answer - number(right)) < 0.051, `${question.p} The model gives ${solid.answer}, the key says ${right}.`);
    assert.ok(solid.caption && !/NaN|undefined/.test(solid.caption), question.p);
  }
});

test("other questions have no model", () => {
  assert.equal(solidFor("What is 20% of 50?"), null);
  assert.equal(solidFor("A solid sphere has a radius of 7 cm. Find its volume."), null);
});
