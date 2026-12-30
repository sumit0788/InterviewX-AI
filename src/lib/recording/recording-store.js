"use client";

/**
 * Interview recordings in this browser. A recording is one or more parts, and each part is saved in small pieces while
 * the interview runs, so a crash loses only the last few seconds. cloud-sync.js copies them to the account from here.
 */
const DATABASE = "interviewx-recordings";

const done = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const finished = (transaction) => new Promise((resolve, reject) => {
  transaction.oncomplete = () => resolve();
  transaction.onerror = transaction.onabort = () => reject(transaction.error || new Error("The recording could not be saved."));
});
/** Every key of one interview. */
const ofSession = (sessionId) => IDBKeyRange.bound([sessionId], [sessionId, []]);

async function withStores(mode, work) {
  const opening = indexedDB.open(DATABASE, 1);
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore("parts", { keyPath: ["sessionId", "part"] });
    opening.result.createObjectStore("pieces", { keyPath: ["sessionId", "part", "index"] });
  };
  const database = await done(opening);
  try {
    const transaction = database.transaction(["parts", "pieces"], mode);
    const saved = finished(transaction);
    // The transaction can fail before the work does; both are reported through the await below.
    saved.catch(() => {});
    const result = await work(transaction.objectStore("parts"), transaction.objectStore("pieces"));
    await saved;
    return result;
  } finally { database.close(); }
}

/** Starts a new part and returns its number. */
export function addPart(sessionId, { mimeType, offsetSeconds }) {
  return withStores("readwrite", async (parts) => {
    const part = await done(parts.count(ofSession(sessionId)));
    await done(parts.add({ sessionId, part, mimeType, offsetSeconds, seconds: 0, bytes: 0, createdAt: Date.now(), count: 0, uploaded: 0, forAccount: true }));
    return part;
  });
}

export function addPiece(sessionId, part, index, blob, seconds) {
  return withStores("readwrite", async (parts, pieces) => {
    const saved = await done(parts.get([sessionId, part]));
    if (!saved) throw new Error("The recording was deleted.");
    pieces.put({ sessionId, part, index, blob, seconds });
    parts.put({ ...saved, seconds, count: index + 1, bytes: saved.bytes + blob.size });
  });
}

/** The parts of one interview with their video, or an empty list. */
export function loadRecording(sessionId) {
  return withStores("readonly", async (parts, pieces) => {
    const [found, all] = await Promise.all([done(parts.getAll(ofSession(sessionId))), done(pieces.getAll(ofSession(sessionId)))]);
    return found.filter((part) => part.bytes > 0).map((part) => ({ ...part, id: part.createdAt, blob: new Blob(all.filter((piece) => piece.part === part.part).map((piece) => piece.blob), { type: part.mimeType }) }));
  });
}

/** Recordings from before accounts had storage were made with the promise not to upload them. */
const mayUpload = (part, all) => all || part.forAccount;

/** The first part that is not completely in the account, with the pieces that are missing there, or null. */
export function pendingPart(sessionId, all) {
  return withStores("readonly", async (parts, pieces) => {
    for (const part of await done(parts.getAll(ofSession(sessionId)))) {
      if (!mayUpload(part, all)) continue;
      const uploaded = part.uploaded || 0;
      const missing = await done(pieces.getAll(IDBKeyRange.bound([sessionId, part.part, uploaded], [sessionId, part.part, []])));
      if (missing.length) return { ...part, id: part.createdAt, uploaded, count: missing.at(-1).index + 1, pieces: missing };
    }
    return null;
  });
}

/** Remembers how many pieces are in the account. False if the recording was deleted in the meantime. */
export function markUploaded(sessionId, part, uploaded) {
  return withStores("readwrite", async (parts) => {
    const saved = await done(parts.get([sessionId, part]));
    if (!saved) return false;
    parts.put({ ...saved, uploaded, forAccount: true });
    return true;
  });
}

/** For when the account no longer has what was uploaded, such as after deleting the recording on another device. */
export function forgetUploads(sessionId) {
  return withStores("readwrite", async (parts) => { for (const part of await done(parts.getAll(ofSession(sessionId)))) parts.put({ ...part, uploaded: 0 }); });
}

/** Interviews with a part that is not completely in the account, newest first. */
export function pendingSessions() {
  return withStores("readonly", async (parts) => {
    const waiting = (await done(parts.getAll())).filter((part) => part.forAccount && part.uploaded < part.count).sort((a, b) => b.createdAt - a.createdAt);
    return [...new Set(waiting.map((part) => part.sessionId))];
  });
}

/** Frees space: recordings that have been in the account for two weeks are loaded from there. */
export function removeOldUploaded(now = Date.now()) {
  return withStores("readwrite", async (parts, pieces) => {
    for (const part of await done(parts.getAll())) {
      if (!part.count || part.uploaded < part.count || now - part.createdAt < 14 * 24 * 60 * 60 * 1000) continue;
      parts.delete([part.sessionId, part.part]);
      pieces.delete(IDBKeyRange.bound([part.sessionId, part.part], [part.sessionId, part.part, []]));
    }
  });
}

export function deleteRecording(sessionId) {
  return withStores("readwrite", async (parts, pieces) => { parts.delete(ofSession(sessionId)); pieces.delete(ofSession(sessionId)); });
}

