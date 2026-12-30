"use client";

import { planFiles } from "@/lib/recording/cloud-files";
import { deleteRecording, forgetUploads, markUploaded, pendingPart, pendingSessions, removeOldUploaded } from "@/lib/recording/recording-store";

/**
 * Copies recordings from this browser to the account of the signed-in user. The browser remembers how far it got, so an
 * upload that was cut off by a closed tab or a lost connection goes on from there the next time.
 */
const PIECES_LIVE = 5;
const PIECES_AFTER = 20;
const LINKS_AT_ONCE = 10;
const DOWNLOADS_AT_ONCE = 4;
/** One upload at a time over all tabs. */
const LOCK = "interviewx-recording-upload";
const running = new Map();
const listeners = new Set();

export class CloudError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}
const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const alone = (work) => navigator.locks ? navigator.locks.request(LOCK, work) : work();
const tell = (event) => { for (const listener of listeners) listener(event); };

/** Reports `{ sessionId, state: "uploading" | "done" | "failed", share, status }` until the returned function is called. */
export function onUpload(listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

async function api(sessionId, method, body) {
  const response = await fetch(`/api/reports/${sessionId}/recording`, { method, cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new CloudError(data.error || "The recording storage did not answer.", response.status);
  return data;
}

/** Repeats what a bad connection or a busy service can cause, but not a refusal. */
async function patiently(work) {
  for (let attempt = 1; ; attempt++) {
    try { return await work(); }
    catch (error) {
      if (attempt >= 4 || (error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status)) || error.status === 501) throw error;
      await pause(1000 * 2 ** (attempt - 1));
    }
  }
}

async function send(link, file, mimeType) {
  const response = await fetch(link, { method: "PUT", headers: { "Content-Type": mimeType, "x-upsert": "true" }, body: new Blob(file.blobs, { type: mimeType }) });
  if (!response.ok) throw new CloudError("The recording could not be saved to your account.", response.status);
}

async function upload(sessionId, live, all) {
  let part;
  while ((part = await pendingPart(sessionId, all))) {
    const files = planFiles(part, part.pieces, live ? PIECES_LIVE : PIECES_AFTER, live).slice(0, LINKS_AT_ONCE);
    if (!files.length) return;
    const mimeType = part.mimeType.includes("mp4") ? "video/mp4" : "video/webm";
    if (!live) tell({ sessionId, state: "uploading", share: part.uploaded / part.count });
    const { links } = await patiently(() => api(sessionId, "POST", { names: files.map((file) => file.name) }));
    for (const [index, file] of files.entries()) {
      await patiently(() => send(links[index], file, mimeType));
      // False when the recording was deleted in the meantime.
      if (!await markUploaded(sessionId, part.part, file.to + 1)) return;
      if (!live) tell({ sessionId, state: "uploading", share: (file.to + 1) / part.count });
    }
  }
}

/**
 * Uploads what is missing. `live` is for during the interview: small files, and only full ones. `all` includes
 * recordings from before accounts had storage, which were made with the promise not to upload them.
 */
export function syncRecording(sessionId, { live = false, all = false } = {}) {
  const current = running.get(sessionId);
  if (current && live) return current;
  const run = (current || Promise.resolve()).catch(() => {}).then(() => alone(() => upload(sessionId, live, all))).then(
    () => { if (!live) tell({ sessionId, state: "done", share: 1 }); },
    (error) => { if (!live) tell({ sessionId, state: "failed", status: error.status }); throw error; },
  ).finally(() => { if (running.get(sessionId) === run) running.delete(sessionId); });
  running.set(sessionId, run);
  return run;
}

/** Finishes uploads that were cut off, and frees space that old uploaded recordings take up in this browser. */
export async function syncAllRecordings() {
  for (const sessionId of await pendingSessions()) {
    try { await syncRecording(sessionId); }
    // An interview of another account that uses this browser is left alone.
    catch (error) { if (![401, 403, 404].includes(error.status)) return; }
  }
  await removeOldUploaded();
}

/** Uploads everything this browser has of an interview, also what the account once had. */
export async function saveToAccount(sessionId) {
  await forgetUploads(sessionId);
  return syncRecording(sessionId, { all: true });
}

export const cloudRecording = async (sessionId) => (await api(sessionId, "GET")).parts;

/** Gets the video of one part. `onProgress` is called with the share that has arrived. */
export async function downloadPart(sessionId, partId, onProgress) {
  // Links expire, so they are fetched when they are needed.
  const part = (await patiently(() => api(sessionId, "GET"))).parts.find((item) => item.id === partId);
  if (!part) throw new CloudError("This recording is no longer in your account.", 404);
  const blobs = [], waiting = [...part.files.entries()];
  let arrived = 0;
  await Promise.all(Array.from({ length: DOWNLOADS_AT_ONCE }, async () => {
    for (let next; (next = waiting.shift());) {
      const [index, link] = next;
      blobs[index] = await patiently(async () => {
        const response = await fetch(link);
        if (!response.ok) throw new CloudError("The recording could not be loaded.", response.status);
        return response.blob();
      });
      arrived += blobs[index].size;
      onProgress?.(Math.min(1, arrived / part.bytes));
    }
  }));
  return new Blob(blobs, { type: part.mimeType });
}

/** Deletes the copy in this browser first, which also ends a running upload, and then the one in the account. */
export async function deleteEverywhere(sessionId, inAccount) {
  await deleteRecording(sessionId);
  if (inAccount) await alone(() => patiently(() => api(sessionId, "DELETE")));
}
