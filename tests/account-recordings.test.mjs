import "./support/app-modules.mjs";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { database, resetDatabase, storage } from "./support/fake-supabase.mjs";
import { mergeParts, partsFromFiles, planFiles, readRecordingFileName, RECORDING_BUCKET, recordingFileName } from "../src/lib/recording/cloud-files.js";
const cloud = await import("../src/lib/recording/cloud-storage.js");

const ID = 1767100000000, SESSION = "11111111-1111-4111-8111-111111111111";
const name = (from, to, extra = {}) => recordingFileName({ id: ID, from, to, offsetSeconds: 1.5, seconds: (to + 1) * 3, mimeType: "video/webm;codecs=vp8,opus", ...extra });
beforeEach(() => { resetDatabase(); storage.files.clear(); storage.fail = null; });

test("a file name keeps everything about its piece of video, and other names are refused", () => {
  assert.deepEqual(readRecordingFileName(name(5, 9)), { id: ID, from: 5, to: 9, offsetSeconds: 1.5, seconds: 30, mimeType: "video/webm" });
  assert.equal(readRecordingFileName(name(0, 1, { mimeType: "video/mp4" })).mimeType, "video/mp4");
  for (const bad of ["../../other/1.webm", name(9, 5), name(0, 4000), `${name(0, 1)}/x`, "a.webm", 7, null]) assert.equal(readRecordingFileName(bad), null);
});

test("files become parts again in the right order, without repeats and without going past a gap", () => {
  const second = { id: ID + 9, offsetSeconds: 90 };
  const parts = partsFromFiles([
    { name: name(0, 4, second), size: 7 }, { name: name(5, 9), size: 20 }, { name: name(0, 4), size: 10 },
    { name: name(5, 7), size: 12 }, { name: name(10, 11), size: 5 }, { name: name(15, 19), size: 99 }, { name: ".emptyFolderPlaceholder", size: 0 },
  ]);
  assert.deepEqual(parts.map((part) => [part.id, part.bytes, part.seconds, part.files.length]), [[ID, 35, 36, 3], [ID + 9, 7, 15, 1]]);
  assert.deepEqual(partsFromFiles([{ name: name(5, 9), size: 20 }]), [], "the start of the video is missing");
});

test("ten or more files are still in the right order", () => {
  const files = Array.from({ length: 24 }, (_, i) => ({ name: name(i * 5, i * 5 + 4), size: 1 })).sort((a, b) => a.name < b.name ? -1 : 1);
  assert.deepEqual(partsFromFiles(files)[0].files.map((file) => readRecordingFileName(file).from), Array.from({ length: 24 }, (_, i) => i * 5));
});

test("during the interview only full files are uploaded, afterwards everything", () => {
  const pieces = Array.from({ length: 12 }, (_, i) => ({ index: 5 + i, blob: i, seconds: (6 + i) * 3 }));
  const part = { id: ID, offsetSeconds: 0, seconds: 51, count: 17, mimeType: "video/webm" };
  assert.deepEqual(planFiles(part, pieces, 5, true).map((file) => file.to), [9, 14]);
  const all = planFiles(part, pieces, 5, false);
  assert.deepEqual(all.map((file) => [readRecordingFileName(file.name).from, file.to, file.blobs.length]), [[5, 9, 5], [10, 14, 5], [15, 16, 2]]);
  assert.equal(readRecordingFileName(all[2].name).seconds, 51);
  const old = planFiles({ ...part, count: undefined, seconds: 9 }, [{ index: 0, blob: 0 }, { index: 1, blob: 1 }, { index: 2, blob: 2 }], 20, false);
  assert.equal(readRecordingFileName(old[0].name).seconds, 9);
});

test("the more complete copy of each part is shown", () => {
  const local = [{ id: 1, bytes: 10, offsetSeconds: 0, url: "here" }, { id: 2, bytes: 3, offsetSeconds: 50, url: "cut off" }];
  const merged = mergeParts(local, [{ id: 3, bytes: 5, offsetSeconds: 90 }, { id: 1, bytes: 10, offsetSeconds: 0 }, { id: 2, bytes: 8, offsetSeconds: 50 }]);
  assert.deepEqual(merged.map((part) => [part.id, part.url]), [[1, "here"], [2, undefined], [3, undefined]]);
});

test("the private bucket is made on first use, and each user has their own folder", async () => {
  const links = await cloud.uploadLinks("asha", SESSION, [name(0, 4), name(5, 9)]);
  assert.deepEqual(links, [name(0, 4), name(5, 9)].map((file) => `upload:asha/${SESSION}/${file}`));
  assert.equal(storage.buckets.get(RECORDING_BUCKET).public, false);
  assert.equal(await cloud.uploadLinks("asha", SESSION, ["../other/x.webm"]), null);
  assert.equal(await cloud.uploadLinks("asha", SESSION, []), null);
  storage.files.set(`asha/${SESSION}/${name(0, 4)}`, 10);
  storage.files.set(`ben/${SESSION}/${name(0, 4)}`, 99);
  const [part] = await cloud.readRecording("asha", SESSION);
  assert.deepEqual([part.bytes, part.files], [10, [`read:asha/${SESSION}/${name(0, 4)}`]]);
  await cloud.deleteRecordingFiles("asha", SESSION);
  assert.deepEqual(await cloud.readRecording("asha", SESSION), []);
  assert.equal(storage.files.size, 1, "the other user's recording is still there");
});

test("more files than one page are all found", async () => {
  for (let i = 0; i < 1005; i++) storage.files.set(`asha/${SESSION}/${name(i, i)}`, 1);
  assert.equal((await cloud.readRecording("asha", SESSION))[0].files.length, 1005);
  await cloud.deleteRecordingFiles("asha", SESSION);
  assert.equal(storage.files.size, 0);
});

test("a lost connection is tried again, a refusal is not", async () => {
  let calls = 0;
  storage.fail = () => ++calls <= 2 ? { message: "fetch failed" } : null;
  assert.deepEqual(await cloud.readRecording("asha", SESSION), []);
  assert.equal(calls, 3);
  calls = 0;
  storage.fail = () => { calls++; return { status: 403, message: "denied" }; };
  await assert.rejects(cloud.readRecording("asha", SESSION), { status: 403 });
  assert.equal(calls, 1);
});

test("only the owner of an interview counts as its owner", async () => {
  database.tables.interview_engine_sessions.set(SESSION, { session_id: SESSION, user_id: "asha" });
  assert.equal(await cloud.ownsInterview("asha", SESSION), true);
  assert.equal(await cloud.ownsInterview("ben", SESSION), false);
});
