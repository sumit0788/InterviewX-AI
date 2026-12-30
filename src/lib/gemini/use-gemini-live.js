"use client";

import { gradeLiveAnswer, nextPoint, openThreads, RECORD_ANSWER } from "@/lib/interview-engine/adaptive";
import { englishOnly, reasoningStart, spokenOnly } from "@/lib/gemini/english-transcript";
import { useCallback, useEffect, useRef, useState } from "react";
import { GoogleGenAI } from "@google/genai";
import { RawPcmPlayer, MicrophonePcmStreamer } from "@/lib/audio/pcm-audio";

/** Live transcription arrives in fragments that already carry their own spacing. */
function appendTranscript(current, fragment) {
  return `${current}${fragment}`.replace(/\s+/g, " ").trimStart();
}

function timestamp() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function useGeminiLive(config) {
  const [voiceState, setVoiceState] = useState("disconnected");
  const [liveCaptions, setLiveCaptions] = useState("");
  const [candidateCaptions, setCandidateCaptions] = useState("");
  const [connectionError, setConnectionError] = useState(null);
  const [transcriptHistory, setTranscriptHistory] = useState([]);
  const [activeModel, setActiveModel] = useState("gemini-3.8-live");
  const [outputLevel, setOutputLevel] = useState(0);
  const [speechOutput, setSpeechOutput] = useState(null);

  const configRef = useRef(config);
  useEffect(() => { configRef.current = config; }, [config]);
  const sessionRef = useRef(null);
  const playerRef = useRef(null);
  const micStreamerRef = useRef(null);
  const micStreamRef = useRef(null);
  const connectingRef = useRef(false);
  const manuallyClosedRef = useRef(false);
  const reconnectCountRef = useRef(0);
  const generationRef = useRef(0);
  const suppressOutputRef = useRef(false);
  const outputTextRef = useRef("");
  const inputTextRef = useRef("");
  const persistenceQueueRef = useRef(Promise.resolve());
  const reconnectTimerRef = useRef(null);
  const speakerMutedRef = useRef(false);
  const microphoneMutedRef = useRef(false);
  const codingToolSignaledThisTurnRef = useRef(false);
  const startLiveVoiceRef = useRef(null);
  const observedRoundRef = useRef(null);
  const pendingSectionInstructionRef = useRef(false);
  const thinkingTimerRef = useRef(null);
  const answerNotesRef = useRef([]);
  const startLevelRef = useRef(2);
  const gradingRef = useRef(false);
  /** Stage the interviewer was last told about. */
  const observedStageRef = useRef(null);
  /** False from a grade until the interviewer has said something. */
  const spokeSinceGradeRef = useRef(true);
  /** Why the rest of this turn is not played: an "echo" of a question already asked, or "reasoning" read aloud. */
  const hiddenTurnRef = useRef(null);
  /** What the interviewer has said since the candidate last spoke. */
  const saidSinceAnswerRef = useRef("");
  const gradedSinceAnswerRef = useRef(true);
  /** Lets a new connection go on with everything the old one knew. */
  const resumeHandleRef = useRef(null);

  const clearThinkingTimer = useCallback(() => {
    if (thinkingTimerRef.current) clearTimeout(thinkingTimerRef.current);
    thinkingTimerRef.current = null;
  }, []);

  /** Show "thinking" only once the candidate has stopped talking. */
  const scheduleThinking = useCallback(() => {
    clearThinkingTimer();
    thinkingTimerRef.current = setTimeout(() => {
      setVoiceState((state) => state === "listening" ? "thinking" : state);
      thinkingTimerRef.current = setTimeout(() => setVoiceState((state) => state === "thinking" ? "listening" : state), 8000);
    }, 2200);
  }, [clearThinkingTimer]);

  const sendSectionInstruction = useCallback(() => {
    const active = sessionRef.current;
    const latest = configRef.current;
    if (!active || latest.currentRoundIndex === undefined) return false;
    try {
      active.sendClientContent({ turns: [{ role: "user", parts: [{ text: `The server has moved this same interview into the scheduled section “${latest.currentRoundName || "next section"}”. Its goal: ${JSON.stringify(latest.stages?.[latest.currentRoundIndex]?.goal || "")}.${nextPoint(latest.stages?.[latest.currentRoundIndex], answerNotesRef.current) ? ` Open with: ${JSON.stringify(nextPoint(latest.stages[latest.currentRoundIndex], answerNotesRef.current))}.` : ""} Questions already asked: ${JSON.stringify(latest.askedQuestionTexts || [])}. Things the candidate mentioned that you have not explored: ${JSON.stringify(openThreads(answerNotesRef.current))}. Move on with a short, natural transition that links to something the candidate already said, then ask one new question of your own that serves this goal and suits how well they have been answering.${latest.interviewType === "resume" ? " Base it on something in their resume you have not covered yet." : ""} Speak English only. Do not restart the interview, mention this message, or change the deadline.` }] }], turnComplete: true });
      pendingSectionInstructionRef.current = false;
      observedStageRef.current = latest.currentRoundIndex;
      return true;
    } catch { return false; }
  }, []);

  useEffect(() => {
    const roundIndex = config.currentRoundIndex;
    if (roundIndex === undefined) return;
    if (observedRoundRef.current === null) { observedRoundRef.current = roundIndex; return; }
    if (observedRoundRef.current === roundIndex) return;
    observedRoundRef.current = roundIndex;
    // The reply to the next graded answer moves the interviewer on, so the current question is never cut off.
    // This is only the fallback for a candidate who has gone quiet.
    pendingSectionInstructionRef.current = true;
  }, [config.currentRoundIndex]);

  useEffect(() => {
    if (voiceState !== "listening" || candidateCaptions.trim()) return;
    const quiet = setTimeout(() => { if (pendingSectionInstructionRef.current && !inputTextRef.current.trim()) sendSectionInstruction(); }, 40_000);
    return () => clearTimeout(quiet);
  }, [candidateCaptions, sendSectionInstruction, voiceState]);

  const persistTranscript = useCallback((message) => {
    const { sessionId, sessionToken } = configRef.current;
    if (!sessionId || !sessionToken || message.text.length < 2) return;
    persistenceQueueRef.current = persistenceQueueRef.current.then(async () => {
      const response = await fetch("/api/interview/session/transcript", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken}` },
        body: JSON.stringify({ sessionId, speaker: message.speaker === "candidate" ? "candidate" : "ai", text: message.text }),
      });
      if (!response.ok) setConnectionError("Live transcript could not be saved. Keep this tab open and retry before ending the interview.");
    }).catch(() => setConnectionError("Live transcript could not be saved. Keep this tab open and retry before ending the interview."));
  }, []);

  /** Answer the interviewer's private grade at once, and save it in the background. */
  const gradeAnswer = useCallback((args) => {
    const { sessionId, sessionToken, stages, deadlineAt, interviewMode } = configRef.current;
    if (!stages?.length) return { advice: "Continue with the next question." };
    const total = stages.reduce((sum, stage) => sum + stage.duration, 0) * 60;
    const elapsedSeconds = deadlineAt ? total - (deadlineAt - Date.now()) / 1000 : 0;
    const { note, step, replaces, stage } = gradeLiveAnswer({ stages, start: startLevelRef.current, mode: interviewMode, notes: answerNotesRef.current, elapsedSeconds, stageNow: observedStageRef.current ?? 0 }, args, { interviewerSpoke: spokeSinceGradeRef.current, alreadyAsked: saidSinceAnswerRef.current.includes("?"), graded: gradedSinceAnswerRef.current });
    gradedSinceAnswerRef.current = true;
    if (step.next_move === "wait") { hiddenTurnRef.current = "echo"; return step; }
    spokeSinceGradeRef.current = false;
    observedStageRef.current = stage;
    pendingSectionInstructionRef.current = false;
    if (note && sessionId && sessionToken) {
      persistenceQueueRef.current = persistenceQueueRef.current.then(async () => {
        const response = await fetch("/api/interview/session/answer", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken}` },
          body: JSON.stringify({ sessionId, answer: { ...note, replaces } }),
        });
        if (!response.ok) console.warn("[interview] An answer note could not be saved", response.status);
      }).catch(() => console.warn("[interview] An answer note could not be saved"));
    }
    return step;
  }, []);

  const addTranscript = useCallback((speaker, text) => {
    const cleanText = text.trim();
    if (!cleanText) return;
    const message = { id: `${speaker}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, speaker, text: cleanText, timestamp: timestamp() };
    setTranscriptHistory((previous) => [...previous, message]);
    persistTranscript(message);
  }, [persistTranscript]);

  const updateTranscript = useCallback((items) => {
    setTranscriptHistory(items.filter((item) => item.role === "candidate" || item.role === "ai").map((item, index) => ({
      id: `restored-${index}-${item.timestamp || ""}`,
      speaker: item.role === "candidate" ? "candidate" : "interviewer",
      text: item.text,
      timestamp: item.timestamp || "",
    })));
  }, []);

  const stopPlayback = useCallback((interrupted = false) => {
    playerRef.current?.stop();
    if (interrupted) {
      suppressOutputRef.current = true;
      setVoiceState("interrupted");
    }
  }, []);

  const startLiveVoice = useCallback(async (stream, sessionToken, reconnect = false) => {
    if (connectingRef.current || sessionRef.current) return;
    const currentConfig = configRef.current;
    if (!currentConfig.sessionId || !sessionToken) {
      setConnectionError("The interview session is not ready yet. Please wait a moment and retry.");
      setVoiceState("error");
      return;
    }
    connectingRef.current = true;
    manuallyClosedRef.current = false;
    setVoiceState("connecting");
    setConnectionError(null);
    if (stream) micStreamRef.current = stream;
    try { setSpeechOutput(playerRef.current?.getOutputNode() ?? null); } catch { /* Playback reports its own errors. */ }
    const myGeneration = ++generationRef.current;

    try {
      const response = await fetch("/api/ai/voice/token", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken}` },
        body: JSON.stringify({
          sessionId: currentConfig.sessionId,
          candidateName: currentConfig.candidateName || "Candidate",
          roleTitle: currentConfig.roleTitle || "Software Engineer",
          experienceLevel: currentConfig.experienceLevel || "Candidate",
          durationMinutes: currentConfig.durationMinutes || 30,
          interviewerName: currentConfig.interviewerName || "InterviewX AI Technical Interviewer",
          companyOrTeam: currentConfig.companyOrTeam || "InterviewX AI",
          voiceName: currentConfig.voiceName || "Aoede",
          interviewType: currentConfig.interviewType || "role",
        }),
      });
      const tokenData = await response.json();
      if (!response.ok || !tokenData.token) throw new Error(tokenData.error?.message || "Gemini Live could not be authorized for this interview.");
      startLevelRef.current = Number(tokenData.startLevel) || 2;
      if (Array.isArray(tokenData.answerNotes) && tokenData.answerNotes.length > answerNotesRef.current.length) answerNotesRef.current = tokenData.answerNotes;
      observedStageRef.current = currentConfig.currentRoundIndex ?? 0;
      const targetModel = tokenData.model || "gemini-3.8-live";
      setActiveModel(targetModel);

      const handle = resumeHandleRef.current;
      let ready = false;
      const clientAi = new GoogleGenAI({ apiKey: tokenData.token, httpOptions: { apiVersion: "v1alpha" } });
      const liveSession = await clientAi.live.connect({
        model: targetModel,
        config: handle ? { sessionResumption: { handle } } : {},
        callbacks: {
          onopen: () => { if (generationRef.current === myGeneration) setVoiceState("listening"); },
          onmessage: (message) => {
            if (generationRef.current !== myGeneration) return;
            const resumption = message.sessionResumptionUpdate;
            if (resumption?.resumable && resumption.newHandle) resumeHandleRef.current = resumption.newHandle;
            const calls = message.toolCall?.functionCalls;
            if (calls?.length) {
              clearThinkingTimer();
              gradingRef.current = true;
              hiddenTurnRef.current = null;
              setVoiceState("thinking");
              try {
                sessionRef.current?.sendToolResponse({ functionResponses: calls.map((call) => ({ id: call.id, name: call.name || RECORD_ANSWER, response: call.name === RECORD_ANSWER ? gradeAnswer(call.args) : { error: "Unknown function." } })) });
                // Nothing new is coming: the question was asked before the grade arrived.
                if (hiddenTurnRef.current === "echo") { gradingRef.current = false; setVoiceState(playerRef.current?.playing ? "speaking" : "listening"); }
              } catch {
                setConnectionError("The interviewer lost its place. Reconnect to continue.");
                setVoiceState("error");
              }
            }
            if (message.setupComplete) {
              ready = true;
              setTimeout(() => {
                if (generationRef.current !== myGeneration || !sessionRef.current) return;
                try {
                  const latestConfig = configRef.current;
                  const prompt = handle
                    ? "The call dropped for a moment and is back. Say so in a few words, repeat your last question briefly, and let the candidate go on. Do not greet, do not ask a new question, and do not call record_answer now."
                    : reconnect || (latestConfig.currentRoundIndex || 0) > 0
                    ? `Continue this same interview in the ${latestConfig.currentRoundName || "next scheduled"} round from the saved recent transcript. ${latestConfig.continuationContext ? `Acknowledge this coding result first: ${latestConfig.continuationContext}.` : ""} Do not repeat the last question. Address the candidate naturally and ask one relevant next question.`
                    : "The candidate has joined. Begin the interview in English exactly as your opening instructions describe. Ask one question only, then listen. There is no answer to grade yet, so do not call record_answer now.";
                  sessionRef.current.sendClientContent({ turns: [{ role: "user", parts: [{ text: prompt }] }], turnComplete: true });
                } catch {
                  setConnectionError("Could not start the interviewer turn. Reconnect to continue.");
                  setVoiceState("error");
                }
              }, 0);
            }

            const content = message.serverContent;
            if (!content) return;
            if (content.interrupted) {
              stopPlayback(true);
              // What was said before the interruption was heard, so it belongs in the transcript.
              const heard = spokenOnly(outputTextRef.current);
              if (heard.split(" ").length >= 4) {
                if (inputTextRef.current.trim()) addTranscript("candidate", englishOnly(inputTextRef.current));
                addTranscript("interviewer", `${heard} …`);
                inputTextRef.current = "";
              }
              outputTextRef.current = "";
              suppressOutputRef.current = false;
              hiddenTurnRef.current = null;
              setLiveCaptions("");
              setVoiceState("listening");
            }

            if (content.interimInputTranscription?.text) setCandidateCaptions(englishOnly(content.interimInputTranscription.text));
            if (content.inputTranscription?.text) {
              inputTextRef.current = appendTranscript(inputTextRef.current, content.inputTranscription.text);
              saidSinceAnswerRef.current = "";
              gradedSinceAnswerRef.current = false;
              hiddenTurnRef.current = null;
              setCandidateCaptions(englishOnly(inputTextRef.current));
            }
            if (hiddenTurnRef.current === "echo" && (content.outputTranscription?.text || content.modelTurn)) hiddenTurnRef.current = "echoing";
            if (content.outputTranscription?.text && !hiddenTurnRef.current) {
              gradingRef.current = false;
              outputTextRef.current = appendTranscript(outputTextRef.current, content.outputTranscription.text);
              if (spokenOnly(outputTextRef.current)) spokeSinceGradeRef.current = true;
              saidSinceAnswerRef.current += content.outputTranscription.text;
              const leak = reasoningStart(outputTextRef.current);
              if (leak > 0) {
                hiddenTurnRef.current = "echoing";
                outputTextRef.current = outputTextRef.current.slice(0, leak);
              } else if (leak === 0) {
                hiddenTurnRef.current = "reasoning";
                playerRef.current?.stop();
                outputTextRef.current = "";
                saidSinceAnswerRef.current = "";
              }
              setLiveCaptions(spokenOnly(outputTextRef.current));
            }

            if (!content.interrupted && !suppressOutputRef.current && !hiddenTurnRef.current && !speakerMutedRef.current) {
              for (const part of content.modelTurn?.parts || []) {
                if (part.inlineData?.data) playerRef.current?.queueChunk(part.inlineData.data, 24000);
              }
            }

            if (content.turnComplete || content.outputTranscription?.text || content.modelTurn) clearThinkingTimer();
            if (content.turnComplete && gradingRef.current) thinkingTimerRef.current = setTimeout(() => setVoiceState((state) => state === "thinking" ? "listening" : state), 10_000);
            if (content.turnComplete) {
              codingToolSignaledThisTurnRef.current = false;
              if (inputTextRef.current.trim()) addTranscript("candidate", englishOnly(inputTextRef.current));
              if (spokenOnly(outputTextRef.current)) addTranscript("interviewer", spokenOnly(outputTextRef.current));
              inputTextRef.current = "";
              outputTextRef.current = "";
              setCandidateCaptions("");
              setLiveCaptions("");
              suppressOutputRef.current = false;
              reconnectCountRef.current = 0;
              // Gemini may mark its turn complete while the final PCM chunks
              // are still queued in the browser audio context. Keep the UI in
              // the speaking state until those samples have actually played.
              // Grading an answer ends a turn too, but the interviewer is about to speak.
              const grading = gradingRef.current;
              gradingRef.current = false;
              const hidden = hiddenTurnRef.current;
              // The grade itself ends a turn, and the echo comes in the next one.
              if (hidden !== "echo") hiddenTurnRef.current = null;
              if (hidden === "reasoning") {
                try { sessionRef.current?.sendClientContent({ turns: [{ role: "user", parts: [{ text: "The candidate heard nothing. Say only your question to them, in one or two short sentences, without any reasoning. Do not call record_answer now." }] }], turnComplete: true }); } catch { /* The candidate can ask for the question again. */ }
              }
              setVoiceState((state) => state === "error" ? state : playerRef.current?.playing ? "speaking" : grading ? "thinking" : "listening");
            } else if (content.outputTranscription?.text && !hiddenTurnRef.current) {
              setVoiceState("speaking");
            } else if (content.inputTranscription?.text || content.interimInputTranscription?.text) {
              setVoiceState((state) => state === "thinking" ? "listening" : state);
              scheduleThinking();
            }
          },
          onerror: (error) => {
            if (generationRef.current !== myGeneration) return;
            const message = error instanceof Error ? error.message : "Gemini Live connection interrupted.";
            setConnectionError(message);
            setVoiceState("error");
          },
          onclose: () => {
            if (generationRef.current !== myGeneration) return;
            sessionRef.current = null;
            micStreamerRef.current?.stop();
            micStreamerRef.current = null;
            if (manuallyClosedRef.current) {
              setVoiceState("disconnected");
              return;
            }
            // A handle the service does not accept must not be tried again.
            if (!ready) resumeHandleRef.current = null;
            setVoiceState("reconnecting");
            if (reconnectCountRef.current >= 5) {
              setConnectionError("Gemini Live disconnected repeatedly. Your saved transcript is available; retry the connection to continue.");
              setVoiceState("error");
              return;
            }
            reconnectCountRef.current += 1;
            const delay = Math.min(1000 * 2 ** (reconnectCountRef.current - 1), 12000);
            reconnectTimerRef.current = setTimeout(() => {
              if (startLiveVoiceRef.current) void startLiveVoiceRef.current(micStreamRef.current || undefined, sessionToken, true);
            }, delay);
          },
        },
      });
      if (generationRef.current !== myGeneration) {
        liveSession.close();
        return;
      }
      sessionRef.current = liveSession;
      if (stream || micStreamRef.current) {
        micStreamerRef.current?.stop();
        micStreamerRef.current = new MicrophonePcmStreamer((base64Pcm16k) => {
          const current = sessionRef.current;
          if (!current || manuallyClosedRef.current) return;
          try {
            // @google/genai requires one object containing an audio Blob.
            current.sendRealtimeInput({ audio: { mimeType: "audio/pcm;rate=16000", data: base64Pcm16k } });
          } catch {
            setConnectionError("Microphone audio could not be streamed to Gemini Live.");
            setVoiceState("error");
          }
        });
        micStreamerRef.current.setMuted(microphoneMutedRef.current || Boolean(configRef.current.codingRoundActive));
        void micStreamerRef.current.start(micStreamRef.current).catch((error) => {
          micStreamerRef.current?.stop();
          micStreamerRef.current = null;
          setConnectionError(error instanceof Error ? error.message : "Browser microphone audio could not be started.");
          setVoiceState("error");
        });
        setVoiceState("listening");
      }
      if (!reconnect) reconnectCountRef.current = 0;
    } catch (error) {
      resumeHandleRef.current = null;
      setConnectionError(error instanceof Error ? error.message : "Could not connect to Gemini Live voice service.");
      setVoiceState("error");
    } finally {
      connectingRef.current = false;
    }
  }, [addTranscript, clearThinkingTimer, gradeAnswer, scheduleThinking, stopPlayback]);

  useEffect(() => { startLiveVoiceRef.current = startLiveVoice; }, [startLiveVoice]);

  const sendCandidateTextTurn = useCallback((text) => {
    const cleanText = text.trim();
    if (!sessionRef.current || !cleanText) return false;
    stopPlayback(false);
    try {
      sessionRef.current.sendClientContent({ turns: [{ role: "user", parts: [{ text: cleanText }] }], turnComplete: true });
      inputTextRef.current = cleanText;
      saidSinceAnswerRef.current = "";
      gradedSinceAnswerRef.current = false;
      hiddenTurnRef.current = null;
      setCandidateCaptions(cleanText);
      setVoiceState("thinking");
      return true;
    } catch {
      setConnectionError("Your typed answer could not be sent to Gemini Live.");
      setVoiceState("error");
      return false;
    }
  }, [stopPlayback]);

  const sendInterviewerInstruction = useCallback((text) => {
    const cleanText = text.trim().slice(0, 3000);
    if (!sessionRef.current || !cleanText) return false;
    stopPlayback(false);
    suppressOutputRef.current = false;
    try {
      sessionRef.current.sendClientContent({ turns: [{ role: "user", parts: [{ text: cleanText }] }], turnComplete: true });
      setCandidateCaptions("");
      setLiveCaptions("");
      setVoiceState("thinking");
      return true;
    } catch {
      setConnectionError("Gemini Live could not continue after the coding round.");
      setVoiceState("error");
      return false;
    }
  }, [stopPlayback]);

  const retryLiveVoice = useCallback((stream, sessionToken) => {
    reconnectCountRef.current = 0;
    generationRef.current += 1;
    playerRef.current?.stop();
    micStreamerRef.current?.stop();
    micStreamerRef.current = null;
    const currentSession = sessionRef.current;
    sessionRef.current = null;
    try { currentSession?.close(); } catch { /* Reconnect replaces this socket. */ }
    connectingRef.current = false;
    manuallyClosedRef.current = false;
    return startLiveVoice(stream, sessionToken, true);
  }, [startLiveVoice]);

  const interruptInterviewer = useCallback(() => {
    // Keep the Live session open. Its automatic VAD receives the candidate's
    // continuing microphone PCM and cancels model output server-side.
    stopPlayback(true);
  }, [stopPlayback]);

  const setMicrophoneMuted = useCallback((muted) => {
    microphoneMutedRef.current = muted;
    micStreamerRef.current?.setMuted(muted);
  }, []);
  const setSpeakerMuted = useCallback((muted) => {
    speakerMutedRef.current = muted;
    if (muted) playerRef.current?.stop();
  }, []);

  const setSpeechSink = useCallback((sink) => { playerRef.current?.setSink(sink); }, []);

  const flushTranscript = useCallback(async () => {
    await persistenceQueueRef.current;
  }, []);

  const endLiveVoice = useCallback(() => {
    manuallyClosedRef.current = true;
    generationRef.current += 1;
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    reconnectTimerRef.current = null;
    clearThinkingTimer();
    playerRef.current?.stop();
    micStreamerRef.current?.stop();
    micStreamerRef.current = null;
    const session = sessionRef.current;
    sessionRef.current = null;
    try { session?.close(); } catch { /* Already closed. */ }
    setVoiceState("disconnected");
    setLiveCaptions("");
    setCandidateCaptions("");
  }, [clearThinkingTimer]);

  useEffect(() => {
    playerRef.current = new RawPcmPlayer((isPlaying) => {
      setVoiceState((state) => state === "interrupted" || state === "disconnected" || state === "error" ? state : isPlaying ? "speaking" : "listening");
    }, setOutputLevel);
    return () => {
      manuallyClosedRef.current = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (thinkingTimerRef.current) clearTimeout(thinkingTimerRef.current);
      micStreamerRef.current?.stop();
      playerRef.current?.close();
      try { sessionRef.current?.close(); } catch { /* Unmount cleanup. */ }
      sessionRef.current = null;
    };
  }, []);

  return {
    voiceState,
    liveCaptions,
    candidateCaptions,
    connectionError,
    transcriptHistory,
    activeModel,
    outputLevel,
    speechOutput,
    startLiveVoice,
    retryLiveVoice,
    sendCandidateTextTurn,
    sendInterviewerInstruction,
    interruptInterviewer,
    setMicrophoneMuted,
    setSpeakerMuted,
    setSpeechSink,
    flushTranscript,
    endLiveVoice,
    updateTranscript,
  };
}
