import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { MAX_FILE_BYTES, partsFromFiles, readRecordingFileName, RECORDING_BUCKET } from "@/lib/recording/cloud-files";

/**
 * Recordings in the account storage. The bucket is private and has no access rules for browsers: they get links that
 * expire, and only after the caller has checked that the interview belongs to the signed-in user.
 */
const LINK_SECONDS = 60 * 60;
const PAGE = 1000;
const folderOf = (userId, sessionId) => `${userId}/${sessionId}`;
const isMissing = (error) => Number(error?.status) === 404 || Number(error?.statusCode) === 404 || /not found|does not exist/i.test(error?.message || "");

/** Storage calls report problems instead of throwing them. Those without an answer from the service are tried again. */
async function ask(request) {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await request();
    if (!error) return data;
    if (error.status || attempt >= 3) throw error;
    await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
  }
}

export async function ownsInterview(userId, sessionId) {
  const { data, error } = await createAdminClient().from("interview_engine_sessions").select("user_id").eq("session_id", sessionId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

let bucketReady;
/** Makes the private bucket the first time it is needed, so nobody has to set it up by hand. */
function ensureBucket(storage) {
  return bucketReady ??= (async () => {
    try { await ask(() => storage.getBucket(RECORDING_BUCKET)); return; }
    catch (error) { if (!isMissing(error)) throw error; }
    try { await ask(() => storage.createBucket(RECORDING_BUCKET, { public: false, fileSizeLimit: MAX_FILE_BYTES, allowedMimeTypes: ["video/webm", "video/mp4"] })); }
    // Another server was faster.
    catch (error) { if (!/exist/i.test(error?.message || "")) throw error; }
  })().catch((error) => { bucketReady = undefined; throw error; });
}

async function listFiles(storage, folder) {
  const files = [];
  for (;;) {
    let page;
    try { page = await ask(() => storage.from(RECORDING_BUCKET).list(folder, { limit: PAGE, offset: files.length })); }
    catch (error) { if (isMissing(error)) return files; throw error; }
    files.push(...page.map((file) => ({ name: file.name, size: file.metadata?.size || 0 })));
    if (page.length < PAGE) return files;
  }
}

/** One upload link for each file name, in the same order. */
export async function uploadLinks(userId, sessionId, names) {
  if (!Array.isArray(names) || !names.length || names.length > 20 || !names.every(readRecordingFileName)) return null;
  const { storage } = createAdminClient();
  await ensureBucket(storage);
  return Promise.all(names.map(async (name) => (await ask(() => storage.from(RECORDING_BUCKET).createSignedUploadUrl(`${folderOf(userId, sessionId)}/${name}`, { upsert: true }))).signedUrl));
}

/** The parts of a recording, each with the links to its files. */
export async function readRecording(userId, sessionId) {
  const { storage } = createAdminClient(), folder = folderOf(userId, sessionId);
  const parts = partsFromFiles(await listFiles(storage, folder));
  const paths = parts.flatMap((part) => part.files.map((name) => `${folder}/${name}`));
  if (!paths.length) return [];
  const links = new Map((await ask(() => storage.from(RECORDING_BUCKET).createSignedUrls(paths, LINK_SECONDS))).map((item) => [item.path, item.signedUrl]));
  return parts.map((part) => ({ ...part, files: part.files.map((name) => links.get(`${folder}/${name}`)) })).filter((part) => part.files.every(Boolean));
}

export async function deleteRecordingFiles(userId, sessionId) {
  const { storage } = createAdminClient(), folder = folderOf(userId, sessionId);
  const paths = (await listFiles(storage, folder)).map((file) => `${folder}/${file.name}`);
  for (let start = 0; start < paths.length; start += 500) await ask(() => storage.from(RECORDING_BUCKET).remove(paths.slice(start, start + 500)));
}
