"use client";

/**
 * Raw PCM Audio Player & Microphone Streamer for Gemini Live API
 *
 * Technical Specifications:
 * - Output (Gemini -> Candidate): 24,000 Hz, 16-bit Linear PCM, Little-Endian, Mono
 * - Input (Candidate -> Gemini): 16,000 Hz, 16-bit Linear PCM, Little-Endian, Mono
 *
 * NOTE: Raw PCM contains no container header (no WAV/RIFF header).
 * Calling AudioContext.decodeAudioData() directly on raw PCM causes an EncodingError.
 * This player manually converts raw PCM Int16 samples to normalized Float32 values (-1.0 to 1.0)
 * and schedules them directly into AudioBuffers via AudioBufferSourceNode.
 */

import { StreamResampler } from "@/lib/audio/resample";

/** Time for a remote sink to render audio before it is heard. */
const SINK_LATENCY_MS = 500;

export class RawPcmPlayer {
  sink = null;
  sinkResampler = null;
  sinkEndsAt = 0;
  sinkTimer = null;
  audioCtx = null;
  nextPlayTime = 0;
  activeSources = [];
  isPlaying = false;
  onStateChange;
  onLevelChange;
  analyser = null;
  analyserSamples = null;
  levelFrame = null;
  lastLevelUpdate = 0;

  constructor(onStateChange, onLevelChange) {
    this.onStateChange = onStateChange;
    this.onLevelChange = onLevelChange;
  }

  get playing() {
    return this.isPlaying;
  }

  initContext() {
    if (!this.audioCtx || this.audioCtx.state === "closed") {
      const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtxClass) throw new Error("Web Audio is not supported in this browser.");
      this.audioCtx = new AudioCtxClass();
      this.nextPlayTime = 0;
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyserSamples = new Float32Array(this.analyser.fftSize);
      // Lip-sync analysis runs slightly behind the signal, so delay what is
      // heard by the same amount to keep the mouth and the voice together.
      const lipSyncDelay = this.audioCtx.createDelay(0.5);
      lipSyncDelay.delayTime.value = 0.08;
      this.analyser.connect(lipSyncDelay);
      lipSyncDelay.connect(this.audioCtx.destination);
    }
    if (this.audioCtx.state === "suspended") {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  /** Route speech to a remote sink, or back to local playback with null. */
  setSink(sink) {
    if (this.sink === sink) return;
    this.stop();
    this.sink = sink;
    this.sinkResampler = null;
  }

  sendToSink(sink, bytes, sampleRate) {
    const samples = new Int16Array(bytes.slice(0, bytes.length - (bytes.length % 2)).buffer);
    this.sinkResampler ??= new StreamResampler(sampleRate, 16000);
    const resampled = this.sinkResampler.process(samples);
    const now = performance.now();
    this.sinkEndsAt = Math.max(this.sinkEndsAt, now + SINK_LATENCY_MS) + (samples.length / sampleRate) * 1000;
    if (!this.isPlaying) {
      this.isPlaying = true;
      this.onStateChange?.(true);
    }
    if (this.sinkTimer) clearTimeout(this.sinkTimer);
    this.sinkTimer = setTimeout(() => this.finishSink(), this.sinkEndsAt - now);
    if (resampled.length) sink.send(new Uint8Array(resampled.buffer));
  }

  finishSink() {
    if (this.sinkTimer) clearTimeout(this.sinkTimer);
    this.sinkTimer = null;
    this.sinkEndsAt = 0;
    if (this.isPlaying) {
      this.isPlaying = false;
      this.onStateChange?.(false);
    }
  }

  /** Open the audio output early and expose it so an avatar can lip-sync to it. */
  getOutputNode() {
    this.initContext();
    return this.analyser;
  }

  /**
   * Queue a raw PCM chunk (base64 string or ArrayBuffer) for seamless playback
   */
  queueChunk(pcmData, sampleRate = 24000) {
    if (typeof window === "undefined") return;

    let bytes;
    if (typeof pcmData === "string") {
      const binaryString = atob(pcmData);
      bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
    } else if (pcmData instanceof ArrayBuffer) {
      bytes = new Uint8Array(pcmData);
    } else {
      bytes = pcmData;
    }

    if (bytes.length < 2) return;
    if (this.sink) {
      this.sendToSink(this.sink, bytes, sampleRate);
      return;
    }

    const ctx = this.initContext();
    const numSamples = Math.floor(bytes.length / 2);
    const audioBuffer = ctx.createBuffer(1, numSamples, sampleRate);
    const channelData = audioBuffer.getChannelData(0);

    // Convert raw 16-bit little-endian PCM to 32-bit float [-1.0, 1.0]
    const dataView = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i < numSamples; i++) {
      const int16 = dataView.getInt16(i * 2, true);
      channelData[i] = int16 < 0 ? int16 / 32768.0 : int16 / 32767.0;
    }
    // Use the PCM buffer itself for playback. The analyser below measures the
    // signal as it is actually rendered, so visual output follows playout time
    // instead of future chunks waiting in the scheduler queue.

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.analyser || ctx.destination);

    const currentTime = ctx.currentTime;
    if (this.nextPlayTime < currentTime) {
      this.nextPlayTime = currentTime;
    }

    source.start(this.nextPlayTime);
    this.nextPlayTime += audioBuffer.duration;

    this.activeSources.push(source);
    if (!this.isPlaying) {
      this.isPlaying = true;
      this.onStateChange?.(true);
      this.monitorPlaybackLevel();
    }

    source.onended = () => {
      const idx = this.activeSources.indexOf(source);
      if (idx !== -1) {
        this.activeSources.splice(idx, 1);
      }
      if (this.activeSources.length === 0) {
        this.isPlaying = false;
        this.stopPlaybackLevelMonitor();
        this.onStateChange?.(false);
        this.onLevelChange?.(0);
      }
    };
  }

  /**
   * Immediately halt all audio playback (used for candidate barge-in / interruptions)
   */
  stop() {
    if (this.sink) {
      this.sink.clear();
      this.sinkResampler = null;
      this.finishSink();
    }
    this.stopPlaybackLevelMonitor();
    for (const source of this.activeSources) {
      try {
        source.stop();
        source.disconnect();
      } catch {}
    }
    this.activeSources = [];
    if (this.audioCtx) {
      this.nextPlayTime = this.audioCtx.currentTime;
    }
    if (this.isPlaying) {
      this.isPlaying = false;
      this.onStateChange?.(false);
    }
    this.onLevelChange?.(0);
  }

  close() {
    this.stop();
    if (this.audioCtx && this.audioCtx.state !== "closed") {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.analyser = null;
      this.analyserSamples = null;
    }
  }

  monitorPlaybackLevel() {
    if (!this.analyser || !this.analyserSamples || this.levelFrame !== null) return;
    const tick = (now) => {
      if (!this.isPlaying || !this.analyser || !this.analyserSamples) {
        this.levelFrame = null;
        return;
      }
      if (now - this.lastLevelUpdate >= 33) {
        this.analyser.getFloatTimeDomainData(this.analyserSamples);
        let squareSum = 0;
        for (const sample of this.analyserSamples) squareSum += sample * sample;
        this.onLevelChange?.(Math.sqrt(squareSum / this.analyserSamples.length));
        this.lastLevelUpdate = now;
      }
      this.levelFrame = requestAnimationFrame(tick);
    };
    this.levelFrame = requestAnimationFrame(tick);
  }

  stopPlaybackLevelMonitor() {
    if (this.levelFrame !== null) cancelAnimationFrame(this.levelFrame);
    this.levelFrame = null;
    this.lastLevelUpdate = 0;
  }
}

export class MicrophonePcmStreamer {
  mediaStream = null;
  audioCtx = null;
  scriptProcessor = null;
  sourceNode = null;
  onAudioChunk;
  isMuted = false;
  isRunning = false;

  constructor(onAudioChunk) {
    this.onAudioChunk = onAudioChunk;
  }

  async start(stream) {
    if (typeof window === "undefined" || this.isRunning) return;

    this.mediaStream = stream;
    const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtxClass) throw new Error("Web Audio is not supported in this browser.");
    this.audioCtx = new AudioCtxClass();
    const context = this.audioCtx;
    this.isRunning = true;
    try {
      if (context.state === "suspended") await context.resume();
    } catch {
      this.isRunning = false;
      this.audioCtx = null;
      await context.close().catch(() => {});
      throw new Error("Browser audio could not be started. Allow audio playback and try again.");
    }
    if (!this.isRunning || this.audioCtx !== context || context.state === "closed") return;

    this.sourceNode = context.createMediaStreamSource(stream);
    // Buffer size 2048 or 4096 gives ~50-100ms chunks
    this.scriptProcessor = context.createScriptProcessor(4096, 1, 1);

    this.scriptProcessor.onaudioprocess = (event) => {
      if (this.isMuted || !this.isRunning) return;

      const inputBuffer = event.inputBuffer.getChannelData(0);
      const inputSampleRate = event.inputBuffer.sampleRate;
      const targetSampleRate = 16000;

      // Downsample to 16,000 Hz if needed
      const resampled = this.downsampleTo16k(inputBuffer, inputSampleRate, targetSampleRate);
      if (resampled.length === 0) return;

      // Convert Float32 to 16-bit PCM little-endian
      const pcm16 = new Int16Array(resampled.length);
      for (let i = 0; i < resampled.length; i++) {
        const s = Math.max(-1, Math.min(1, resampled[i]));
        pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }

      // Convert to base64
      const bytes = new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength);
      let binary = "";
      const len = bytes.byteLength;
      for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64 = btoa(binary);
      this.onAudioChunk(base64);
    };

    this.sourceNode.connect(this.scriptProcessor);
    // ScriptProcessor requires connection to destination to keep processing in Chrome
    const silentGain = context.createGain();
    silentGain.gain.value = 0;
    this.scriptProcessor.connect(silentGain);
    silentGain.connect(this.audioCtx.destination);

  }

  setMuted(muted) {
    this.isMuted = muted;
  }

  stop() {
    this.isRunning = false;
    if (this.scriptProcessor) {
      try {
        this.scriptProcessor.disconnect();
      } catch {}
      this.scriptProcessor = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {}
      this.sourceNode = null;
    }
    if (this.audioCtx && this.audioCtx.state !== "closed") {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  downsampleTo16k(buffer, fromRate, toRate) {
    if (fromRate === toRate) return buffer;
    if (fromRate < toRate) return buffer; // edge-case fallback

    const sampleRateRatio = fromRate / toRate;
    const newLength = Math.round(buffer.length / sampleRateRatio);
    const result = new Float32Array(newLength);

    let offsetResult = 0;
    let offsetBuffer = 0;

    while (offsetResult < result.length) {
      const nextOffsetBuffer = Math.round((offsetResult + 1) * sampleRateRatio);
      let accum = 0;
      let count = 0;

      for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
        accum += buffer[i];
        count++;
      }

      result[offsetResult] = count > 0 ? accum / count : 0;
      offsetResult++;
      offsetBuffer = nextOffsetBuffer;
    }

    return result;
  }
}
