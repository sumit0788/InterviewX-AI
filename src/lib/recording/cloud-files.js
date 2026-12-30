/**
 * Names of the video files in the account storage. Everything needed to put a recording together again is in the name,
 * so the storage folder of an interview describes itself: <user id>/<interview id>/<part>_<from>_<to>_<offset>_<length>.webm
 */
export const RECORDING_BUCKET = "interview-recordings";
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** Longer than any interview, so that nobody can fill the storage through one interview. */
const MAX_PIECES = 4000;
const NAME = /^(\d{10,16})_(\d{1,5})_(\d{1,5})_(\d{1,8})_(\d{1,8})\.(webm|mp4)$/;

/** `from` and `to` are the first and last saved piece in this file. Times are in milliseconds in the name. */
export function recordingFileName({ id, from, to, offsetSeconds, seconds, mimeType }) {
  return `${id}_${from}_${to}_${Math.round(offsetSeconds * 1000)}_${Math.round(seconds * 1000)}.${mimeType.includes("mp4") ? "mp4" : "webm"}`;
}

export function readRecordingFileName(name) {
  const match = NAME.exec(typeof name === "string" ? name : "");
  if (!match) return null;
  const [id, from, to, offset, length] = match.slice(1, 6).map(Number);
  if (to < from || to >= MAX_PIECES) return null;
  return { id, from, to, offsetSeconds: offset / 1000, seconds: length / 1000, mimeType: `video/${match[6]}` };
}

/** Sorts the files of one interview into its parts. Of files that overlap after a repeated upload, the longest counts. */
export function partsFromFiles(files) {
  const byPart = new Map();
  for (const { name, size } of files) {
    const read = readRecordingFileName(name);
    if (read && size > 0) byPart.set(read.id, [...(byPart.get(read.id) || []), { ...read, name, size }]);
  }
  const parts = [];
  for (const [id, own] of byPart) {
    own.sort((a, b) => a.from - b.from || b.to - a.to);
    const used = [];
    // A video cannot be played past a gap.
    for (const file of own) if (file.from === (used.length ? used.at(-1).to + 1 : 0)) used.push(file);
    if (!used.length) continue;
    parts.push({ id, mimeType: used[0].mimeType, offsetSeconds: used[0].offsetSeconds, seconds: used.at(-1).seconds, bytes: used.reduce((sum, file) => sum + file.size, 0), files: used.map((file) => file.name) });
  }
  return parts.sort((a, b) => a.offsetSeconds - b.offsetSeconds || a.id - b.id);
}

/** Joins what this device has with what the account has. The more complete copy of a part wins, and a local one on a tie. */
export function mergeParts(local, cloud) {
  const merged = new Map(cloud.map((part) => [part.id, part]));
  for (const part of local) if (part.bytes >= (merged.get(part.id)?.bytes || 0)) merged.set(part.id, part);
  return [...merged.values()].sort((a, b) => a.offsetSeconds - b.offsetSeconds || a.id - b.id);
}

/** Splits saved pieces into files of `size` pieces. While the interview runs, a file that is not full yet has to wait. */
export function planFiles(part, pieces, size, onlyFull) {
  const files = [];
  for (let start = 0; start < pieces.length; start += size) {
    const own = pieces.slice(start, start + size);
    if (onlyFull && own.length < size) break;
    const to = own.at(-1).index;
    const seconds = own.at(-1).seconds ?? part.seconds * (to + 1) / Math.max(1, part.count || to + 1);
    files.push({ name: recordingFileName({ ...part, from: own[0].index, to, seconds }), to, blobs: own.map((piece) => piece.blob) });
  }
  return files;
}
