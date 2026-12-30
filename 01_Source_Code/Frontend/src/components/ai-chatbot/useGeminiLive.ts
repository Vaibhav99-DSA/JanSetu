import { useCallback, useEffect, useRef, useState } from 'react';
import type { LiveServerMessage, Session } from '@google/genai';
import { requestLiveSessionCredential, type ChatTurn } from './api';

export type LiveStatus = 'idle' | 'connecting' | 'live';

interface LiveTranscriptHandlers {
  onInputTranscript: (text: string, final: boolean) => void;
  onOutputTranscript: (text: string, final: boolean) => void;
}

function floatToPcm16Base64(input: Float32Array, sourceRate: number): string {
  const ratio = sourceRate / 16_000;
  const sampleCount = Math.floor(input.length / ratio);
  const bytes = new Uint8Array(sampleCount * 2);
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < sampleCount; index += 1) {
    const position = index * ratio;
    const lower = Math.floor(position);
    const upper = Math.min(lower + 1, input.length - 1);
    const fraction = position - lower;
    const sample = Math.max(-1, Math.min(1, input[lower] * (1 - fraction) + input[upper] * fraction));
    view.setInt16(index * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function playPcmChunk(
  data: string | Uint8Array,
  mimeType: string | undefined,
  context: AudioContext,
  playhead: { current: number },
  sources: Set<AudioBufferSourceNode>,
) {
  const bytes = typeof data === 'string'
    ? Uint8Array.from(atob(data), (character) => character.charCodeAt(0))
    : data;
  const sampleCount = Math.floor(bytes.byteLength / 2);
  if (sampleCount === 0) return;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sampleRate = Number(/rate=(\d+)/i.exec(mimeType ?? '')?.[1] ?? 24_000);
  const buffer = context.createBuffer(1, sampleCount, sampleRate);
  const channel = buffer.getChannelData(0);
  for (let index = 0; index < sampleCount; index += 1) {
    const sample = view.getInt16(index * 2, true);
    channel[index] = sample < 0 ? sample / 0x8000 : sample / 0x7fff;
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  sources.add(source);
  source.onended = () => sources.delete(source);
  const startAt = Math.max(context.currentTime + 0.015, playhead.current);
  source.start(startAt);
  playhead.current = startAt + buffer.duration;
}

export function useGeminiLive(handlers: LiveTranscriptHandlers) {
  const [status, setStatus] = useState<LiveStatus>('idle');
  const [error, setError] = useState('');
  const handlersRef = useRef(handlers);
  const sessionRef = useRef<Session | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const playbackSourcesRef = useRef(new Set<AudioBufferSourceNode>());
  const playbackHeadRef = useRef(0);
  const manualStopRef = useRef(false);
  const generationRef = useRef(0);

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  const stop = useCallback(() => {
    generationRef.current += 1;
    manualStopRef.current = true;
    processorRef.current?.disconnect();
    sourceRef.current?.disconnect();
    silentGainRef.current?.disconnect();
    processorRef.current = null;
    sourceRef.current = null;
    silentGainRef.current = null;
    for (const source of playbackSourcesRef.current) {
      try { source.stop(); } catch { /* already stopped */ }
    }
    playbackSourcesRef.current.clear();
    sessionRef.current?.close();
    sessionRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    const audioContext = audioContextRef.current;
    audioContextRef.current = null;
    if (audioContext && audioContext.state !== 'closed') void audioContext.close();
    playbackHeadRef.current = 0;
    setStatus('idle');
  }, []);

  useEffect(() => () => stop(), [stop]);

  const start = useCallback(async (history: ChatTurn[]) => {
    if (status !== 'idle') return;
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined') {
      setError('Live voice is not supported in this browser. Try a recent version of Chrome or Edge.');
      return;
    }
    setError('');
    setStatus('connecting');
    manualStopRef.current = false;
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (generation !== generationRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const [credential, { GoogleGenAI }] = await Promise.all([
        requestLiveSessionCredential(),
        import('@google/genai'),
      ]);
      if (generation !== generationRef.current) return;
      const client = new GoogleGenAI({
        apiKey: credential.token,
        httpOptions: { apiVersion: 'v1alpha' },
      });

      let resolveSetup: (() => void) | undefined;
      let rejectSetup: ((reason: Error) => void) | undefined;
      const setupReady = new Promise<void>((resolve, reject) => {
        resolveSetup = resolve;
        rejectSetup = reject;
      });
      const handleMessage = (message: LiveServerMessage) => {
        if (message.setupComplete) resolveSetup?.();
        const content = message.serverContent;
        if (!content) return;
        if (content.interrupted) {
          for (const playing of playbackSourcesRef.current) {
            try { playing.stop(); } catch { /* already stopped */ }
          }
          playbackSourcesRef.current.clear();
          playbackHeadRef.current = audioContextRef.current?.currentTime ?? 0;
        }
        const interimInput = content.interimInputTranscription?.text;
        if (interimInput) handlersRef.current.onInputTranscript(interimInput, false);
        const inputTranscript = content.inputTranscription?.text;
        if (inputTranscript) handlersRef.current.onInputTranscript(inputTranscript, true);
        const outputTranscript = content.outputTranscription?.text;
        if (outputTranscript) handlersRef.current.onOutputTranscript(outputTranscript, false);
        for (const part of content.modelTurn?.parts ?? []) {
          const inline = part.inlineData;
          if (inline?.data && audioContextRef.current) {
            playPcmChunk(
              inline.data,
              inline.mimeType,
              audioContextRef.current,
              playbackHeadRef,
              playbackSourcesRef.current,
            );
          }
        }
        if (content.turnComplete) handlersRef.current.onOutputTranscript('', true);
      };

      const session = await client.live.connect({
        model: credential.model,
        callbacks: {
          onmessage: handleMessage,
          onerror: (event) => {
            const failure = new Error(event.message || 'Gemini Live connection failed.');
            rejectSetup?.(failure);
            setError(failure.message);
            stop();
          },
          onclose: (event) => {
            if (!manualStopRef.current) {
              setError(event.reason || 'The live voice session disconnected.');
              stop();
            }
          },
        },
      });
      if (generation !== generationRef.current) {
        session.close();
        return;
      }
      sessionRef.current = session;
      await Promise.race([
        setupReady,
        new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('Live voice setup timed out.')), 12_000)),
      ]);
      if (generation !== generationRef.current) return;

      const previousTurns = history.slice(-12).map((turn) => ({
        role: turn.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: turn.text }],
      }));
      if (previousTurns.length > 0) session.sendClientContent({ turns: previousTurns, turnComplete: false });

      const audioContext = new AudioContext();
      audioContextRef.current = audioContext;
      await audioContext.resume();
      const microphone = audioContext.createMediaStreamSource(stream);
      const processor = audioContext.createScriptProcessor(4096, 1, 1);
      const silentGain = audioContext.createGain();
      silentGain.gain.value = 0;
      microphone.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioContext.destination);
      processor.onaudioprocess = (event) => {
        if (sessionRef.current !== session) return;
        const audioBase64 = floatToPcm16Base64(event.inputBuffer.getChannelData(0), audioContext.sampleRate);
        if (audioBase64) {
          try {
            session.sendRealtimeInput({ audio: { data: audioBase64, mimeType: 'audio/pcm;rate=16000' } });
          } catch {
            setError('The live connection was interrupted. Start a new live conversation.');
          }
        }
      };
      sourceRef.current = microphone;
      processorRef.current = processor;
      silentGainRef.current = silentGain;
      setStatus('live');
    } catch (err) {
      const message = err instanceof DOMException && err.name === 'NotAllowedError'
        ? 'Microphone permission was denied. Allow microphone access and try again.'
        : err instanceof Error ? err.message : 'Live voice could not connect.';
      setError(message);
      stop();
    }
  }, [status, stop]);

  return { status, error, start, stop };
}
