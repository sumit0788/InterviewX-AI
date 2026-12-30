"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { syncRecording } from "@/lib/recording/cloud-sync";
import { addPart, addPiece } from "@/lib/recording/recording-store";

/** VP8 first: it costs the least processor time, and the interview needs that for voice and video. */
const TYPES = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
const PIECE_MS = 3000;
const STOP_LIMIT_MS = 5000;
/** Good enough to watch yourself, at about 2.5 MB a minute, which uploads on almost any connection. */
const VIDEO_BITS = 300_000;
const AUDIO_BITS = 48_000;
const UPLOAD_EVERY_PIECES = 5;

export function recordingSupported() {
  return typeof window !== "undefined" && "MediaRecorder" in window && "indexedDB" in window && TYPES.some((type) => MediaRecorder.isTypeSupported(type));
}

/** Records the candidate's camera with both voices. A problem here never stops the interview. */
export function useInterviewRecorder() {
  const [status, setStatus] = useState("idle");
  const activeRef = useRef(null);
  const mutedRef = useRef(false);

  const stop = useCallback(async () => {
    const active = activeRef.current;
    activeRef.current = null;
    if (!active) return;
    if (active.recorder.state !== "inactive") active.recorder.stop();
    await Promise.race([active.ended, new Promise((resolve) => setTimeout(resolve, STOP_LIMIT_MS))]);
  }, []);

  /** `voice` is the interviewer's audio node, `remoteVoice` the stream of the video face if there is one. */
  const start = useCallback(async ({ sessionId, stream, voice, remoteVoice, offsetSeconds }) => {
    if (activeRef.current?.stream === stream || !recordingSupported()) return;
    void stop();
    const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    const nodes = [];
    try {
      const context = voice.context;
      const mix = context.createMediaStreamDestination();
      const microphone = context.createMediaStreamSource(stream);
      const gate = context.createGain();
      gate.gain.value = mutedRef.current ? 0 : 1;
      microphone.connect(gate).connect(mix);
      voice.connect(mix);
      nodes.push([microphone, gate], [gate, mix], [voice, mix]);
      if (remoteVoice?.getAudioTracks().length) { const remote = context.createMediaStreamSource(remoteVoice); remote.connect(mix); nodes.push([remote, mix]); }

      const recorder = new MediaRecorder(new MediaStream([...stream.getVideoTracks(), ...mix.stream.getAudioTracks()]), { mimeType, videoBitsPerSecond: VIDEO_BITS, audioBitsPerSecond: AUDIO_BITS });
      let index = 0, saving, finish, failed = false;
      const active = { stream, recorder, gate, ended: new Promise((resolve) => { finish = resolve; }) };
      const fail = (error) => {
        if (failed) return;
        failed = true;
        console.warn("[recording] Stopped", error);
        setStatus(error?.name === "QuotaExceededError" ? "full" : "failed");
        if (recorder.state !== "inactive") recorder.stop();
      };
      const began = performance.now();
      saving = addPart(sessionId, { mimeType: recorder.mimeType || mimeType, offsetSeconds });
      const part = saving;
      recorder.ondataavailable = ({ data }) => {
        if (!data.size || failed) return;
        const own = index++, seconds = (performance.now() - began) / 1000;
        saving = saving.then(async () => { if (!failed) await addPiece(sessionId, await part, own, data, seconds); }).catch(fail);
        // A failed upload is no reason to stop recording: whatever is missing is uploaded after the interview.
        if ((own + 1) % UPLOAD_EVERY_PIECES === 0) void saving.then(() => syncRecording(sessionId, { live: true })).catch(() => {});
      };
      recorder.onerror = (event) => fail(event.error);
      recorder.onstop = () => {
        for (const [from, to] of nodes) { try { from.disconnect(to); } catch { /* The audio context is already closed. */ } }
        if (activeRef.current === active) activeRef.current = null;
        if (!failed) setStatus((current) => activeRef.current ? current : "idle");
        void saving.catch(fail).then(finish);
      };
      activeRef.current = active;
      recorder.start(PIECE_MS);
      setStatus("recording");
      // Ask the browser not to clear recordings when the disk gets full.
      void navigator.storage?.persist?.().catch(() => {});
    } catch (error) {
      for (const [from, to] of nodes) { try { from.disconnect(to); } catch { /* Was not connected. */ } }
      activeRef.current = null;
      console.warn("[recording] Could not start", error);
      setStatus("failed");
    }
  }, [stop]);

  /** Nothing said while muted ends up in the recording. */
  const setMuted = useCallback((muted) => {
    mutedRef.current = muted;
    if (activeRef.current) activeRef.current.gate.gain.value = muted ? 0 : 1;
  }, []);

  useEffect(() => () => { void stop(); }, [stop]);
  return { status, start, stop, setMuted };
}
