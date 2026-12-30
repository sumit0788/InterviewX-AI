"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CloudUpload, Download, LoaderCircle, Play, Trash2 } from "lucide-react";
import { GRADES, GRADE_TONE, RESULTS } from "@/components/interview/AnswerTimeline";
import { mergeParts } from "@/lib/recording/cloud-files";
import { cloudRecording, deleteEverywhere, downloadPart, onUpload, saveToAccount, syncRecording } from "@/lib/recording/cloud-sync";
import { loadRecording } from "@/lib/recording/recording-store";
import { locate, momentAt, reviewMoments, secondsToClock } from "@/lib/recording/timeline";

const megabytes = (bytes) => bytes < 1024 * 1024 ? "less than 1 MB" : `${Math.round(bytes / 1024 / 1024)} MB`;

const percent = (share) => `${Math.floor((share || 0) * 100)}%`;
const isUploaded = (part) => part.count > 0 && part.uploaded >= part.count;

/** Plays the interview back, with every answer that needs work one click away. The video comes from this browser or the account. */
export default function InterviewRecording({ report }) {
  const [parts, setParts] = useState(null);
  /** Where the copy in the account stands: checking, saved, waiting, uploading, failed, asking (made before accounts had storage) or none. */
  const [account, setAccount] = useState({ state: "checking" });
  /** The share of the video that has arrived from the account, by part. */
  const [loading, setLoading] = useState({});
  const [current, setCurrent] = useState(0);
  const [position, setPosition] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const videoRef = useRef(null);
  /** Where to go once the video is ready, and whether to play from there. */
  const targetRef = useRef({ time: 0, play: false });
  const measuringRef = useRef(false);

  const urlsRef = useRef([]);
  const loadingRef = useRef(new Set());

  /** Next.js keeps the page alive, hidden, after the user opens another one. Without this the sound would go on. */
  const attachVideo = useCallback((video) => {
    videoRef.current = video;
    return () => { video.pause(); videoRef.current = null; };
  }, []);

  const showLink = useCallback((blob) => { const url = URL.createObjectURL(blob); urlsRef.current.push(url); return url; }, []);

  /** `fresh` uploads everything again, not only what is missing. */
  const save = useCallback((fresh) => {
    setAccount({ state: "uploading", share: 0 });
    // The result arrives through onUpload.
    void (fresh ? saveToAccount(report.id) : syncRecording(report.id)).catch(() => {});
  }, [report.id]);

  useEffect(() => {
    let active = true;
    const stopListening = onUpload((event) => {
      if (!active || event.sessionId !== report.id) return;
      if (event.state === "done") setAccount({ state: "saved" });
      else if (event.state === "failed") setAccount({ state: event.status === 501 ? "none" : "failed" });
      else setAccount({ state: "uploading", share: event.share });
    });
    const open = async () => {
      const local = (await loadRecording(report.id).catch(() => [])).map((part) => ({ ...part, url: showLink(part.blob) }));
      if (!active) return;
      // What is on this device can be watched at once. The account may have more, or all of it.
      if (local.length) setParts(local);
      let cloud = [], problem = null;
      try { cloud = await cloudRecording(report.id); } catch (reason) { problem = reason; }
      if (!active) return;
      setParts(mergeParts(local, cloud));
      if (problem?.status === 501) setAccount({ state: "none" });
      else if (local.some((part) => part.forAccount && !isUploaded(part))) save(false);
      // Made before accounts had storage, or deleted from the account on another device.
      else if (local.some((part) => !isUploaded(part) || (!problem && !cloud.some((item) => item.id === part.id && item.bytes >= part.bytes)))) setAccount({ state: "asking" });
      else setAccount({ state: problem ? "unreachable" : cloud.length || local.length ? "saved" : "none" });
    };
    void open();
    return () => { active = false; stopListening(); targetRef.current.play = false; urlsRef.current.forEach((url) => URL.revokeObjectURL(url)); urlsRef.current = []; };
  }, [report.id, save, showLink]);

  /** Gets a part that is only in the account. */
  const fetchPart = async (part) => {
    if (!part || part.url || loadingRef.current.has(part.id)) return;
    loadingRef.current.add(part.id);
    setError("");
    setLoading((current) => ({ ...current, [part.id]: 0 }));
    try {
      const url = showLink(await downloadPart(report.id, part.id, (share) => setLoading((current) => ({ ...current, [part.id]: share }))));
      setParts((current) => current.map((item) => item.id === part.id ? { ...item, url } : item));
    } catch { setError("The recording could not be loaded from your account. Check your connection and try again."); }
    finally {
      loadingRef.current.delete(part.id);
      setLoading((current) => { const rest = { ...current }; delete rest[part.id]; return rest; });
    }
  };

  const moments = useMemo(() => reviewMoments(report), [report]);
  const toImprove = moments.filter((moment) => moment.needsWork);
  const listed = showAll || !toImprove.length ? moments : toImprove;
  const playing = momentAt(moments, position);

  if (parts === null) return <section role="status" className="mt-5 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm print:hidden"><LoaderCircle size={16} className="animate-spin text-blue-600" aria-hidden="true" />Looking for the recording of this interview</section>;
  if (!parts.length) return <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:hidden"><h2 className="text-lg font-semibold text-slate-950">Interview recording</h2><p className="mt-1 text-sm leading-6 text-slate-600">{account.state === "unreachable" ? "Your account could not be reached to look for the recording. Reload the page to try again." : "There is no recording of this interview. If you recorded it in another browser, open this website there once so that the upload can finish."}</p></section>;

  /** The browser can still report from a video that is no longer shown, such as after the user has opened another page. */
  const isShown = (event) => event.currentTarget === videoRef.current;
  const settle = () => {
    const video = videoRef.current;
    if (!video) return;
    measuringRef.current = false;
    video.currentTime = targetRef.current.time;
    if (targetRef.current.play) void video.play().catch(() => undefined);
  };
  const onMetadata = (event) => {
    if (!isShown(event)) return;
    // Recorded video has no length until the player has seen its end, and cannot be searched before that.
    if (Number.isFinite(videoRef.current.duration)) settle();
    else { measuringRef.current = true; videoRef.current.currentTime = 1e7; }
  };
  const watch = (seconds) => {
    const found = locate(parts, seconds);
    targetRef.current = { time: found.time, play: true };
    setPosition(seconds);
    void fetchPart(parts[found.index]);
    if (found.index !== current) setCurrent(found.index);
    else if (!measuringRef.current && videoRef.current?.readyState > 0) settle();
    videoRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const onEnded = (event) => {
    if (!isShown(event) || measuringRef.current || current >= parts.length - 1) return;
    targetRef.current = { time: 0, play: true };
    void fetchPart(parts[current + 1]);
    setCurrent(current + 1);
  };
  const remove = async () => {
    try { await deleteEverywhere(report.id, account.state !== "none"); setParts([]); }
    catch { setError("The copy in your account could not be deleted. Check your connection and try again."); }
  };
  const part = parts[Math.min(current, parts.length - 1)], share = loading[part.id], size = parts.reduce((sum, item) => sum + item.bytes, 0);

  return <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 print:hidden">
    <h2 className="text-lg font-semibold text-slate-950">Watch your interview</h2>
    <p className="mt-1 text-sm leading-6 text-slate-600">{toImprove.length ? `${toImprove.length} of ${moments.length} answers need work. Pick one to hear the question and your answer again.` : moments.length ? "Pick an answer to hear the question and what you said." : "Your camera with both voices, from start to end."}</p>
    <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="min-w-0">
        {part.url ? <video ref={attachVideo} key={part.url} src={part.url} controls playsInline preload="metadata" className="always-dark aspect-video w-full rounded-xl bg-slate-950 object-contain"
          onLoadedMetadata={onMetadata} onDurationChange={(event) => { if (isShown(event) && measuringRef.current && Number.isFinite(event.currentTarget.duration)) settle(); }} onEnded={onEnded}
          onTimeUpdate={(event) => { if (isShown(event) && !measuringRef.current) setPosition(part.offsetSeconds + event.currentTarget.currentTime); }} />
          : <div className="always-dark grid aspect-video w-full place-items-center rounded-xl bg-slate-950 p-4 text-center text-sm text-slate-200">{share !== undefined
            ? <div role="status" className="w-full max-w-56"><p>Loading your recording, {percent(share)}</p><div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-blue-500" style={{ width: percent(share) }} /></div></div>
            : <button type="button" onClick={() => { targetRef.current = { time: 0, play: true }; void fetchPart(part); }} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 font-semibold text-[#fff] hover:bg-blue-500"><Play size={16} aria-hidden="true" />Watch recording ({megabytes(part.bytes)})</button>}</div>}
        {parts.length > 1 && <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-600"><span>You rejoined, so there are {parts.length} parts:</span>{parts.map((item, index) => <button key={item.id} type="button" aria-pressed={index === current} onClick={() => watch(item.offsetSeconds)} className={`rounded-lg border px-2.5 py-1 font-medium ${index === current ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}>From {secondsToClock(item.offsetSeconds)}</button>)}</div>}
        {playing?.question && <p className="mt-3 text-sm leading-6 text-slate-700"><span className="font-semibold text-slate-900">Question:</span> {playing.question}</p>}
      </div>
      {moments.length > 0 && <div className="min-w-0">
        {toImprove.length > 0 && toImprove.length < moments.length && <div className="mb-2 flex gap-2 text-sm" role="group" aria-label="Which answers to list">{[[false, `Needs work (${toImprove.length})`], [true, `All answers (${moments.length})`]].map(([all, label]) => <button key={label} type="button" aria-pressed={showAll === all} onClick={() => setShowAll(all)} className={`rounded-lg border px-2.5 py-1 font-medium ${showAll === all ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}>{label}</button>)}</div>}
        <ol className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">{listed.map((moment) => <li key={moment.index}><button type="button" onClick={() => watch(moment.start)} aria-current={playing?.index === moment.index ? "true" : undefined} className={`flex w-full gap-3 px-3 py-2.5 text-left text-sm hover:bg-slate-50 ${playing?.index === moment.index ? "bg-blue-50" : ""}`}>
          <Play size={15} className="mt-1 shrink-0 text-blue-600" aria-hidden="true" />
          <span className="min-w-0"><span className="flex flex-wrap gap-x-2"><span className="tabular-nums text-slate-500">{secondsToClock(moment.start)}</span><span className="font-medium text-slate-900">{moment.skill}</span><span className={`font-semibold ${GRADE_TONE[moment.score]}`}>{RESULTS[moment.result] || GRADES[moment.score]}</span></span>{moment.gap && <span className="mt-0.5 block leading-6 text-slate-600">{moment.gap}</span>}</span>
        </button></li>)}</ol>
      </div>}
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 text-sm">
      {parts.map((item, index) => item.url && <a key={item.id} href={item.url} download={`interview-${report.id.slice(0, 8)}${parts.length > 1 ? `-part-${index + 1}` : ""}.${item.mimeType.includes("mp4") ? "mp4" : "webm"}`} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 font-medium text-slate-700 hover:bg-slate-50"><Download size={15} />{parts.length > 1 ? `Download part ${index + 1}` : "Download video"}</a>)}
      {confirming ? <><span className="text-slate-700">Delete this recording for good?</span><button type="button" onClick={() => void remove()} className="rounded-lg bg-red-600 px-3 py-2 font-semibold text-[#fff] hover:bg-red-700">Delete</button><button type="button" onClick={() => setConfirming(false)} className="rounded-lg border border-slate-300 px-3 py-2 font-medium text-slate-700 hover:bg-slate-50">Keep</button></>
        : <button type="button" onClick={() => setConfirming(true)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 font-medium text-slate-700 hover:bg-slate-50"><Trash2 size={15} />Delete recording</button>}
    </div>
    {error && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
    <p role="status" className="mt-3 flex flex-wrap items-center gap-2 text-sm leading-6 text-slate-600">
      {account.state === "saved" ? `Saved to your account (${megabytes(size)}). Only you can open it, on any device where you sign in.`
        : account.state === "uploading" ? <><LoaderCircle size={15} className="animate-spin text-blue-600" aria-hidden="true" />Saving to your account, {percent(account.share)}. You can keep using the website. If you close it, the upload goes on at your next visit in this browser.</>
        : account.state === "asking" ? <>This recording is only in this browser.<button type="button" onClick={() => save(true)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"><CloudUpload size={15} aria-hidden="true" />Save to my account</button></>
        : account.state === "failed" ? <>The upload to your account did not finish. The recording is safe in this browser.<button type="button" onClick={() => save(false)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"><CloudUpload size={15} aria-hidden="true" />Try again</button></>
        : account.state === "unreachable" ? "Your account could not be reached, so this shows the copy in this browser."
        : account.state === "none" ? "This recording is only in this browser. Clearing the browser's data deletes it, so download it if you want to keep it."
        : "Checking your account"}
    </p>
  </section>;
}
