import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Bot,
  ChevronDown,
  ClipboardPlus,
  CircleStop,
  Headphones,
  LoaderCircle,
  Mic,
  MicOff,
  Minus,
  Play,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { sendChatText, sendChatVoice, type ChatTurn } from './api';
import { useGeminiLive } from './useGeminiLive';
import type { DraftComplaint } from '../../core/types';
import { confirmAnonymousGrievanceDraft, submitIntakeDraft } from '../../utils/api';

interface DisplayMessage extends ChatTurn {
  id: string;
  at: Date;
  audioBase64?: string;
  audioMimeType?: string;
}

interface ComplaintRegistration {
  sourceMessageId: string;
  sourceText: string;
  draft: DraftComplaint | null;
  additionalDetails: string;
  working: 'prepare' | 'update' | 'submit' | null;
  error: string;
  receipt?: { reference: string; trackingCode: string };
}

const MAX_RECORDING_SECONDS = 60;
const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
function newComplaintIdempotencyKey(): string {
  const suffix = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2, 14);
  return `CHAT-${Date.now().toString(36)}-${suffix}`;
}

const welcomeMessage = (): DisplayMessage => ({
  id: 'welcome',
  role: 'assistant',
  text: 'Namaste! I’m JanSetu AI. I can help with JanSetu and your authorised complaint information. After describing a civic issue, choose “Review as complaint” to prepare and confirm a registration.',
  at: new Date(),
});

function createMessage(role: ChatTurn['role'], text: string, extra?: Partial<DisplayMessage>): DisplayMessage {
  return { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, role, text, at: new Date(), ...extra };
}

function bytesToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mimeType });
}

function timeLabel(date: Date): string {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<DisplayMessage[]>([welcomeMessage()]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [error, setError] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [audioPaused, setAudioPaused] = useState(false);
  const [complaintRegistration, setComplaintRegistration] = useState<ComplaintRegistration | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef(messages);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const recordingStartedAtRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioObjectUrlRef = useRef<string | null>(null);
  const liveUserMessageIdRef = useRef<string | null>(null);
  const liveAssistantMessageIdRef = useRef<string | null>(null);
  const liveAssistantTranscriptRef = useRef('');

  const handleLiveInputTranscript = useCallback((transcript: string, final: boolean) => {
    const clean = transcript.trim();
    if (!clean) {
      if (final) liveUserMessageIdRef.current = null;
      return;
    }
    const id = liveUserMessageIdRef.current ?? `live-user-${Date.now()}`;
    liveUserMessageIdRef.current = final ? null : id;
    setMessages((current) => {
      const exists = current.some((message) => message.id === id);
      if (!exists) return [...current, { ...createMessage('user', clean), id }];
      return current.map((message) => message.id === id ? { ...message, text: clean } : message);
    });
  }, []);

  const handleLiveOutputTranscript = useCallback((transcript: string, final: boolean) => {
    const clean = transcript.trim();
    if (!clean) {
      if (final) {
        liveAssistantMessageIdRef.current = null;
        liveAssistantTranscriptRef.current = '';
      }
      return;
    }
    const previous = liveAssistantTranscriptRef.current;
    const accumulated = clean.startsWith(previous) ? clean : `${previous}${clean}`;
    liveAssistantTranscriptRef.current = accumulated;
    const id = liveAssistantMessageIdRef.current ?? `live-assistant-${Date.now()}`;
    liveAssistantMessageIdRef.current = final ? null : id;
    setMessages((current) => {
      const exists = current.some((message) => message.id === id);
      if (!exists) return [...current, { ...createMessage('assistant', accumulated), id }];
      return current.map((message) => message.id === id ? { ...message, text: accumulated } : message);
    });
    if (final) liveAssistantTranscriptRef.current = '';
  }, []);

  const live = useGeminiLive({
    onInputTranscript: handleLiveInputTranscript,
    onOutputTranscript: handleLiveOutputTranscript,
  });

  useEffect(() => {
    messagesRef.current = messages;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy, open]);

  useEffect(() => {
    if (!recording) return;
    const intervalId = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - recordingStartedAtRef.current) / 1000);
      setRecordingSeconds(elapsed);
      if (elapsed >= MAX_RECORDING_SECONDS) recorderRef.current?.stop();
    }, 250);
    return () => window.clearInterval(intervalId);
  }, [recording]);

  useEffect(() => () => {
    recorderRef.current?.stop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    audioRef.current?.pause();
    if (audioObjectUrlRef.current) URL.revokeObjectURL(audioObjectUrlRef.current);
  }, []);

  const history = (): ChatTurn[] => messagesRef.current
    .filter((message) => message.id !== 'welcome')
    .map(({ role, text: messageText }) => ({ role, text: messageText }));

  const prepareComplaint = async (message: DisplayMessage) => {
    if (busy || complaintRegistration?.working) return;
    setComplaintRegistration({
      sourceMessageId: message.id,
      sourceText: message.text,
      draft: null,
      additionalDetails: '',
      working: 'prepare',
      error: '',
    });
    try {
      const result = await submitIntakeDraft({ text: message.text });
      setComplaintRegistration((current) => current?.sourceMessageId === message.id
        ? { ...current, draft: { ...result.draft, idempotency_key: newComplaintIdempotencyKey() }, working: null }
        : current);
    } catch (err) {
      setComplaintRegistration((current) => current?.sourceMessageId === message.id
        ? { ...current, working: null, error: err instanceof Error ? err.message : 'Could not prepare this complaint.' }
        : current);
    }
  };

  const updateComplaintDraft = async () => {
    if (!complaintRegistration || complaintRegistration.working) return;
    const source = complaintRegistration.sourceText.trim();
    const details = complaintRegistration.additionalDetails.trim();
    if (!details) {
      setComplaintRegistration((current) => current ? { ...current, error: 'Add a correction or missing detail first.' } : current);
      return;
    }
    setComplaintRegistration((current) => current ? { ...current, working: 'update', error: '' } : current);
    try {
      const result = await submitIntakeDraft({ text: `${source}\nAdditional details: ${details}` });
      setComplaintRegistration((current) => current ? {
        ...current,
        draft: { ...result.draft, idempotency_key: newComplaintIdempotencyKey() },
        working: null,
        error: '',
      } : current);
    } catch (err) {
      setComplaintRegistration((current) => current ? {
        ...current,
        working: null,
        error: err instanceof Error ? err.message : 'Could not update the complaint details.',
      } : current);
    }
  };

  const submitComplaintRegistration = async () => {
    if (!complaintRegistration?.draft || complaintRegistration.working) return;
    setComplaintRegistration((current) => current ? { ...current, working: 'submit', error: '' } : current);
    try {
      const result = await confirmAnonymousGrievanceDraft(complaintRegistration.draft);
      setComplaintRegistration((current) => current ? {
        ...current,
        working: null,
        error: '',
        receipt: { reference: result.ticket.ref_number, trackingCode: result.tracking_code },
      } : current);
    } catch (err) {
      setComplaintRegistration((current) => current ? {
        ...current,
        working: null,
        error: err instanceof Error ? err.message : 'The complaint could not be registered. Review the details and try again.',
      } : current);
    }
  };

  const submitText = async (value: string) => {
    const clean = value.trim();
    if (!clean || busy || recording || live.status !== 'idle') return;
    const pastTurns = history();
    setMessages((current) => [...current, createMessage('user', clean)]);
    setText('');
    setError('');
    setBusy(true);
    try {
      const answer = await sendChatText(clean, pastTurns);
      setMessages((current) => [...current, createMessage('assistant', answer.reply)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'JanSetu AI could not answer right now.');
    } finally {
      setBusy(false);
    }
  };

  const submitVoice = async (blob: Blob, mimeType: string) => {
    if (blob.size === 0) {
      setError('No audio was captured. Please try again or type your message.');
      return;
    }
    if (blob.size > MAX_AUDIO_BYTES) {
      setError('This recording is too large. Try a shorter message or type instead.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const audioBase64 = bytesToBase64(await blob.arrayBuffer());
      const result = await sendChatVoice(audioBase64, mimeType.split(';')[0], history());
      const userMessage = createMessage('user', result.transcript);
      const assistantMessage = createMessage('assistant', result.reply, {
        audioBase64: result.audioBase64,
        audioMimeType: result.audioMimeType,
      });
      setMessages((current) => [...current, userMessage, assistantMessage]);
      if (assistantMessage.audioBase64) void togglePlayback(assistantMessage);
      if (result.audioError) setError('The text reply is ready; speech playback is unavailable right now.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voice chat could not be completed. You can type instead.');
    } finally {
      setBusy(false);
    }
  };

  const startRecording = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('This browser does not support voice recording. You can type your message instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']
        .find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorderRef.current = recorder;
      recordingStartedAtRef.current = Date.now();
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const audioBlob = new Blob(chunksRef.current, { type: recorder.mimeType || mimeType || 'audio/webm' });
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setRecording(false);
        void submitVoice(audioBlob, recorder.mimeType || mimeType || 'audio/webm');
      };
      recorder.start(250);
      setRecordingSeconds(0);
      setRecording(true);
    } catch (err) {
      setError(err instanceof DOMException && err.name === 'NotAllowedError'
        ? 'Microphone permission was denied. You can type your message instead.'
        : 'Could not start the microphone. You can type your message instead.');
    }
  };

  const stopPlayback = () => {
    audioRef.current?.pause();
    if (audioRef.current) audioRef.current.currentTime = 0;
    setPlayingId(null);
    setAudioPaused(false);
  };

  const togglePlayback = async (message: DisplayMessage) => {
    if (!message.audioBase64 || !message.audioMimeType) return;
    if (playingId === message.id && audioRef.current) {
      if (audioRef.current.paused) {
        await audioRef.current.play().catch(() => setError('Audio playback could not start.'));
        setAudioPaused(false);
      } else {
        audioRef.current.pause();
        setAudioPaused(true);
      }
      return;
    }
    stopPlayback();
    if (audioObjectUrlRef.current) URL.revokeObjectURL(audioObjectUrlRef.current);
    const url = URL.createObjectURL(base64ToBlob(message.audioBase64, message.audioMimeType));
    audioObjectUrlRef.current = url;
    const player = new Audio(url);
    audioRef.current = player;
    player.onended = () => {
      setPlayingId(null);
      setAudioPaused(false);
    };
    setPlayingId(message.id);
    setAudioPaused(false);
    await player.play().catch(() => {
      setPlayingId(null);
      setError('Audio playback could not start. Use the audio controls to try again.');
    });
  };

  const clearConversation = () => {
    live.stop();
    stopPlayback();
    setMessages([welcomeMessage()]);
    setComplaintRegistration(null);
    setError('');
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitText(text);
  };

  const closeWidget = () => {
    if (live.status !== 'idle') live.stop();
    setOpen(false);
  };

  const toggleLive = () => {
    setError('');
    if (live.status === 'live') {
      live.stop();
      return;
    }
    if (live.status === 'connecting') return;
    void live.start(history());
  };

  const suggestions = [
    'How do I track a complaint?',
    'Which department handles streetlights?',
    'How do I register a grievance?',
  ];

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      {open && (
        <section
          className="flex h-[min(680px,calc(100dvh-6rem))] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          aria-label="JanSetu AI chat"
        >
          <header className="flex items-center justify-between gap-3 bg-[#17365D] px-4 py-3 text-white">
            <div className="flex min-w-0 items-center gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/15"><Bot size={21} /></div>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold">JanSetu AI</h2>
                <p className="flex items-center gap-1 text-[11px] text-blue-100"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />English · हिंदी · मराठी</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" onClick={clearConversation} className="rounded-lg p-2 text-blue-100 hover:bg-white/10 hover:text-white" aria-label="Clear conversation" title="Clear conversation"><Trash2 size={16} /></button>
              <button type="button" onClick={closeWidget} className="rounded-lg p-2 text-blue-100 hover:bg-white/10 hover:text-white" aria-label="Minimise chatbot" title="Minimise"><Minus size={17} /></button>
              <button type="button" onClick={closeWidget} className="rounded-lg p-2 text-blue-100 hover:bg-white/10 hover:text-white" aria-label="Close chatbot" title="Close"><X size={17} /></button>
            </div>
          </header>

          <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-600">
            <Sparkles size={14} className="text-[#C06A15]" />
            <span>Ask in English, Hindi, Marathi, or a mix.</span>
            <button type="button" onClick={toggleLive} disabled={live.status === 'connecting'} className={`ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold hover:bg-blue-50 disabled:opacity-60 ${live.status === 'live' ? 'text-red-700' : 'text-[#17365D]'}`} title={live.status === 'live' ? 'Stop live conversation' : 'Start live conversation'}>
              {live.status === 'connecting' ? <LoaderCircle size={14} className="animate-spin" /> : live.status === 'live' ? <MicOff size={14} /> : <Headphones size={14} />}
              {live.status === 'connecting' ? 'Connecting…' : live.status === 'live' ? 'Stop live' : 'Live'}
            </button>
          </div>
          {live.status === 'live' && <p className="border-b border-emerald-100 bg-emerald-50 px-4 py-2 text-[11px] text-emerald-900">Live conversation is on. Speak naturally; you can interrupt JanSetu AI at any time. Tap Stop live to finish.</p>}
          {live.error && <p className="border-b border-red-100 bg-red-50 px-4 py-2 text-[11px] text-red-800" role="alert">{live.error}</p>}

          <div className="flex-1 space-y-3 overflow-y-auto bg-[#F7F9FC] px-3 py-4 sm:px-4" aria-live="polite">
            {messages.map((message) => {
              const isAssistant = message.role === 'assistant';
              const isPlaying = playingId === message.id;
              return (
                <article key={message.id} className={`flex ${isAssistant ? 'justify-start' : 'justify-end'}`}>
                  <div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 shadow-sm ${isAssistant ? 'rounded-bl-md border border-slate-200 bg-white text-slate-800' : 'rounded-br-md bg-[#17365D] text-white'}`}>
                    <p className="whitespace-pre-wrap text-[13px] leading-relaxed">{message.text}</p>
                    <div className={`mt-1.5 flex items-center justify-between gap-3 text-[10px] ${isAssistant ? 'text-slate-400' : 'text-blue-100'}`}>
                      <time dateTime={message.at.toISOString()}>{timeLabel(message.at)}</time>
                      {message.audioBase64 && (
                        <div className="flex items-center gap-1.5">
                          <Volume2 size={13} />
                          <button type="button" onClick={() => void togglePlayback(message)} className={`rounded p-1 ${isAssistant ? 'hover:bg-slate-100' : 'hover:bg-white/15'}`} aria-label={isPlaying && !audioPaused ? 'Pause spoken reply' : 'Play spoken reply'} title={isPlaying && !audioPaused ? 'Pause' : 'Play'}>
                            {isPlaying && !audioPaused ? <CircleStop size={14} /> : <Play size={14} />}
                          </button>
                          {isPlaying && <button type="button" onClick={stopPlayback} className={`rounded p-1 ${isAssistant ? 'hover:bg-slate-100' : 'hover:bg-white/15'}`} aria-label="Stop audio" title="Stop audio"><Square size={12} /></button>}
                        </div>
                      )}
                    </div>
                    {!isAssistant && message.id !== 'welcome' && message.text.trim() && (
                      <button
                        type="button"
                        onClick={() => void prepareComplaint(message)}
                        disabled={busy || Boolean(complaintRegistration?.working)}
                        className="mt-2 inline-flex items-center gap-1 rounded-md border border-white/30 px-2 py-1 text-[10px] font-semibold text-white hover:bg-white/10 disabled:opacity-50"
                      >
                        <ClipboardPlus size={12} />
                        Review as complaint
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
            {complaintRegistration && (
              <article className="flex justify-start">
                <div className="w-full max-w-[94%] rounded-xl border border-blue-200 bg-white p-3 text-slate-800 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-[#17365D]">Complaint registration</p>
                      <p className="mt-1 text-[10px] leading-relaxed text-slate-600">Review the details. Nothing is filed until you confirm anonymous registration.</p>
                    </div>
                    {!complaintRegistration.working && !complaintRegistration.receipt && (
                      <button type="button" onClick={() => setComplaintRegistration(null)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Cancel complaint registration"><X size={14} /></button>
                    )}
                  </div>
                  {complaintRegistration.working === 'prepare' && <p className="mt-3 flex items-center gap-2 text-xs text-slate-600"><LoaderCircle size={14} className="animate-spin" />Preparing a complaint draft…</p>}
                  {complaintRegistration.working === 'update' && <p className="mt-3 flex items-center gap-2 text-xs text-slate-600"><LoaderCircle size={14} className="animate-spin" />Updating the complaint draft…</p>}
                  {complaintRegistration.working === 'submit' && <p className="mt-3 flex items-center gap-2 text-xs text-slate-600"><LoaderCircle size={14} className="animate-spin" />Registering your complaint…</p>}
                  {complaintRegistration.draft && !complaintRegistration.receipt && complaintRegistration.working !== 'submit' && (
                    <div className="mt-3 space-y-2.5">
                      <div className="rounded-lg bg-slate-50 p-2.5 text-[11px]">
                        <p><span className="font-semibold">Category:</span> {complaintRegistration.draft.category_name}{complaintRegistration.draft.subcategory ? ` · ${complaintRegistration.draft.subcategory}` : ''}</p>
                        <p className="mt-1"><span className="font-semibold">Area:</span> {complaintRegistration.draft.taluka || 'Needs confirmation'} · {complaintRegistration.draft.locality || 'Not specified'}</p>
                        <p className="mt-1"><span className="font-semibold">Description:</span> {complaintRegistration.draft.description}</p>
                        {complaintRegistration.draft.missing_details.length > 0 && <p className="mt-1 text-amber-800"><span className="font-semibold">Still needed:</span> {complaintRegistration.draft.missing_details.join(', ')}</p>}
                        {complaintRegistration.draft.follow_up_question && <p className="mt-1 text-amber-800">{complaintRegistration.draft.follow_up_question}</p>}
                      </div>
                      <label className="block text-[10px] font-medium text-slate-600">
                        Correct or add details (optional)
                        <textarea value={complaintRegistration.additionalDetails} onChange={(event) => setComplaintRegistration((current) => current ? { ...current, additionalDetails: event.target.value, error: '' } : current)} maxLength={1200} rows={2} placeholder="For example, the exact ward, landmark, or pole number" className="mt-1 w-full resize-y rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] outline-none focus:border-blue-700" />
                      </label>
                      {complaintRegistration.error && <p className="text-[10px] text-red-700" role="alert">{complaintRegistration.error}</p>}
                      <div className="flex flex-wrap justify-end gap-2">
                        <button type="button" onClick={() => void updateComplaintDraft()} disabled={!complaintRegistration.additionalDetails.trim()} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Update draft</button>
                        <button type="button" onClick={() => void submitComplaintRegistration()} className="rounded-lg bg-[#17365D] px-2.5 py-1.5 text-[10px] font-semibold text-white hover:bg-blue-900">Confirm anonymous registration</button>
                      </div>
                    </div>
                  )}
                  {complaintRegistration.receipt && (
                    <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-[11px] text-emerald-950">
                      <p className="font-bold">Complaint registered successfully.</p>
                      <p className="mt-2"><span className="font-semibold">Registration ID:</span> <span className="font-mono">{complaintRegistration.receipt.reference}</span></p>
                      <p className="mt-1"><span className="font-semibold">Private tracking ID:</span> <span className="font-mono font-bold">{complaintRegistration.receipt.trackingCode}</span></p>
                      <p className="mt-2">Save the tracking ID now. It is needed to view or update this anonymous complaint and will not be shown again after this chat is cleared or reloaded.</p>
                    </div>
                  )}
                  {!complaintRegistration.draft && complaintRegistration.error && <p className="mt-3 text-[10px] text-red-700" role="alert">{complaintRegistration.error}</p>}
                </div>
              </article>
            )}
            {(busy || live.status === 'connecting') && <div className="flex justify-start"><div className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-500"><LoaderCircle size={14} className="animate-spin" />{live.status === 'connecting' ? 'Connecting live voice…' : recordingSeconds ? 'Transcribing your voice…' : 'JanSetu AI is thinking…'}</div></div>}
            <div ref={messagesEndRef} />
          </div>

          {messages.length === 1 && !busy && (
            <div className="flex flex-wrap gap-2 border-t border-slate-100 bg-white px-3 py-2.5">
              {suggestions.map((suggestion) => <button key={suggestion} type="button" onClick={() => void submitText(suggestion)} className="rounded-full border border-slate-200 px-2.5 py-1.5 text-[10px] font-medium text-[#17365D] hover:border-blue-300 hover:bg-blue-50">{suggestion}</button>)}
            </div>
          )}

          {error && <p className="border-t border-red-100 bg-red-50 px-3 py-2 text-[11px] text-red-800" role="alert">{error}</p>}
          <form onSubmit={onSubmit} className="flex items-end gap-2 border-t border-slate-200 bg-white p-3">
            <label className="sr-only" htmlFor="jansetu-ai-message">Message JanSetu AI</label>
            <textarea
              id="jansetu-ai-message"
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  void submitText(text);
                }
              }}
              disabled={busy || recording || live.status !== 'idle'}
              maxLength={2000}
              rows={1}
              placeholder={recording ? 'Recording…' : 'Ask JanSetu AI…'}
              className="max-h-28 min-h-10 flex-1 resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none placeholder:text-slate-400 focus:border-[#17365D] focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
            />
            {recording ? (
              <button type="button" onClick={() => recorderRef.current?.stop()} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700" aria-label="Stop recording">
                <MicOff size={16} /> {recordingSeconds}s
              </button>
            ) : (
              <button type="button" onClick={() => void startRecording()} disabled={busy || live.status !== 'idle'} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 text-[#17365D] hover:bg-slate-50 disabled:opacity-50" aria-label="Record voice message" title="Record voice message"><Mic size={17} /></button>
            )}
            <button type="submit" disabled={busy || recording || live.status !== 'idle' || !text.trim()} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#17365D] text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-40" aria-label="Send message" title="Send message"><Send size={16} /></button>
          </form>
          <div className="flex items-center justify-between bg-white px-3 pb-2 text-[9px] text-slate-400"><span>Conversations stay in this browser session.</span><span>Max voice note: 60 sec</span></div>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="group flex h-14 items-center gap-2 rounded-full bg-[#17365D] px-4 text-white shadow-lg transition hover:bg-blue-900 focus:outline-none focus:ring-4 focus:ring-blue-200"
        aria-expanded={open}
        aria-label={open ? 'Minimise JanSetu AI' : 'Open JanSetu AI'}
      >
        {open ? <ChevronDown size={18} /> : <span className="grid h-9 w-9 place-items-center rounded-full bg-white/15"><Bot size={20} /></span>}
        {!open && <span className="text-sm font-semibold">Ask JanSetu AI</span>}
      </button>
    </div>
  );
}
