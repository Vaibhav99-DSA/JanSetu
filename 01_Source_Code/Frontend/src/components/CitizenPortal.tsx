import { LocationPickerMap } from './LocationPickerMap';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  LogOut,
  Mic,
  Search,
  Send,
  ShieldAlert,
  Square,
  User,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { UI_STRINGS } from '../core/i18n';
import type {
  CitizenNotification,
  CitizenTicketView,
  DemoScenario,
  DraftComplaint,
  PolicyVersionRecord,
  PublicBootstrapPayload,
  PublicCitizenProfile,
  SupportedLanguage,
} from '../core/types';
import {
  ApiError,
  confirmAnonymousGrievanceDraft,
  confirmGrievanceDraft,
  fetchCitizenDrafts,
  fetchCitizenNotifications,
  fetchCurrentCitizen,
  fetchMyCitizenTickets,
  fetchTicketEvidence,
  logoutCitizenAccount,
  markAllCitizenNotificationsRead,
  markCitizenNotificationRead,
  saveCitizenDraftToServer,
  submitCitizenAction,
  submitIntakeDraft,
  trackCitizenTicket,
  transcribeVoiceNote,
  uploadTicketEvidence,
} from '../utils/api';
import { CitizenAuthModal } from './CitizenAuthModal';
import { computeBackoffDelayMs, deleteAttachmentBlob, loadAttachmentBlob, saveAttachmentBlob } from '../utils/offlineStorage';
import { formatTimestamp, statusTextColor } from '../utils/format';

interface CitizenPortalProps {
  lang: SupportedLanguage;
  onChangeLang: (lang: SupportedLanguage) => void;
  categories: PublicBootstrapPayload['categories'];
  talukas: string[];
  demoScenarios: DemoScenario[];
  activePolicy?: PolicyVersionRecord;
  onTicketSubmitted?: () => void;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart?: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function speechLocale(lang: SupportedLanguage): string {
  if (lang === 'mr') return 'mr-IN';
  if (lang === 'hi') return 'hi-IN';
  return 'en-IN';
}

export function CitizenPortal({
  lang,
  onChangeLang,
  categories,
  talukas,
  demoScenarios,
  activePolicy,
  onTicketSubmitted,
}: CitizenPortalProps) {
  const t = UI_STRINGS[lang];

  const [inputText, setInputText] = useState('');
  const [submissionMode, setSubmissionMode] = useState<'registered' | 'anonymous'>('registered');
  const [citizenName, setCitizenName] = useState('');
  const [citizenContact, setCitizenContact] = useState('');
  const [draft, setDraft] = useState<DraftComplaint | null>(null);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    ticket: CitizenTicketView;
    trackingCode: string;
    ackMessage: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<'ref' | 'code' | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [editingDescription, setEditingDescription] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState('');
  const [editingCategory, setEditingCategory] = useState(false);
  const [categoryDraftId, setCategoryDraftId] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [pickedLocation, setPickedLocation] = useState<{ latitude?: number; longitude?: number }>({});
  const [trackedEvidence, setTrackedEvidence] = useState<Array<{ evidence_id: string; phase: string; image_data_url: string; assessment: string; created_at?: string }>>([]);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceError, setEvidenceError] = useState('');
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [citizenUser, setCitizenUser] = useState<PublicCitizenProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [pendingSubmitAfterAuth, setPendingSubmitAfterAuth] = useState(false);
  const [myTickets, setMyTickets] = useState<CitizenTicketView[]>([]);
  const [myTicketsLoading, setMyTicketsLoading] = useState(false);
  const [myTicketsError, setMyTicketsError] = useState('');
  const [mySearch, setMySearch] = useState('');
  const [myStatusFilter, setMyStatusFilter] = useState('all');
  const [mySortOrder, setMySortOrder] = useState<'newest' | 'oldest'>('newest');
  const [notifications, setNotifications] = useState<CitizenNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const getDraftStorageKey = (cid?: string) =>
    cid ? `jansetu_saved_drafts_${cid}` : 'jansetu_saved_drafts_anon';

  const [savedDrafts, setSavedDrafts] = useState<DraftComplaint[]>(() => {
    try {
      const raw = localStorage.getItem(getDraftStorageKey());
      return raw ? (JSON.parse(raw) as DraftComplaint[]) : [];
    } catch {
      return [];
    }
  });
  const [offlineOutbox, setOfflineOutbox] = useState<
    Array<{
      idempotency_key: string;
      citizen_id?: string;
      draft: DraftComplaint;
      attachment_keys?: Record<string, string>;
      status: 'pending' | 'syncing' | 'submitted' | 'failed';
      retry_count?: number;
      created_at?: string;
      last_retry_at?: string;
      error?: string;
      ref_number?: string;
    }>
  >(() => {
    try {
      const raw = localStorage.getItem('jansetu_offline_outbox');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const outboxSyncingRef = useRef(false);
  const outboxRetryTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(getDraftStorageKey(citizenUser?.citizen_id), JSON.stringify(savedDrafts));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedDrafts, citizenUser?.citizen_id]);

  useEffect(() => {
    try {
      localStorage.setItem('jansetu_offline_outbox', JSON.stringify(offlineOutbox));
    } catch {
      // Ignore storage quota errors
    }
  }, [offlineOutbox]);

  const syncOfflineOutbox = async () => {
    if (!citizenUser || !navigator.onLine || outboxSyncingRef.current) return;
    const pendingItems = offlineOutbox.filter(
      (item) =>
        (!item.citizen_id || item.citizen_id === citizenUser.citizen_id) &&
        (item.status === 'pending' || item.status === 'failed'),
    );
    if (pendingItems.length === 0) return;

    outboxSyncingRef.current = true;
    try {
      for (const item of pendingItems) {
        const nowIso = new Date().toISOString();
        setOfflineOutbox((prev) =>
          prev.map((x) =>
            x.idempotency_key === item.idempotency_key
              ? { ...x, status: 'syncing', last_retry_at: nowIso, error: undefined }
              : x,
          ),
        );
        try {
          const rehydratedExtra = { ...(item.draft.extra_fields ?? {}) };
          if (item.attachment_keys) {
            for (const [fieldKey, blobKey] of Object.entries(item.attachment_keys)) {
              const blob = await loadAttachmentBlob(blobKey);
              if (blob) rehydratedExtra[fieldKey] = blob;
            }
          }
          const cleanExtra = Object.fromEntries(
            Object.entries(rehydratedExtra).filter(([k]) => !k.startsWith('complaint_photo_')),
          );
          let targetRef = item.ref_number;
          if (!targetRef) {
            const res = await confirmGrievanceDraft({
              ...item.draft,
              extra_fields: cleanExtra,
              idempotency_key: item.idempotency_key,
            });
            targetRef = res.ticket.ref_number;
            setOfflineOutbox((prev) =>
              prev.map((x) =>
                x.idempotency_key === item.idempotency_key ? { ...x, ref_number: targetRef } : x,
              ),
            );
          }
          const photoEntries = Object.entries(rehydratedExtra).filter(
            ([k, v]) =>
              k.startsWith('complaint_photo_') &&
              !k.endsWith('_name') &&
              typeof v === 'string' &&
              v.startsWith('data:image/'),
          );
          for (const [fieldKey, dataUrl] of photoEntries) {
            await uploadTicketEvidence(targetRef, {
              phase: 'before',
              image_data_url: dataUrl,
            });
            const blobKey = item.attachment_keys?.[fieldKey];
            if (blobKey) await deleteAttachmentBlob(blobKey);
            setOfflineOutbox((prev) =>
              prev.map((x) => {
                if (x.idempotency_key !== item.idempotency_key) return x;
                const nextKeys = { ...(x.attachment_keys ?? {}) };
                delete nextKeys[fieldKey];
                const nextExtra = { ...(x.draft.extra_fields ?? {}) };
                delete nextExtra[fieldKey];
                return {
                  ...x,
                  attachment_keys: nextKeys,
                  draft: { ...x.draft, extra_fields: nextExtra },
                };
              }),
            );
          }
          setOfflineOutbox((prev) =>
            prev.map((x) =>
              x.idempotency_key === item.idempotency_key
                ? { ...x, status: 'submitted', ref_number: targetRef }
                : x,
            ),
          );
          void loadCitizenData();
          onTicketSubmitted?.();
        } catch (err) {
          const nextRetry = (item.retry_count ?? 0) + 1;
          const isPermanentClientError =
            err instanceof ApiError && err.status >= 400 && err.status < 500;
          setOfflineOutbox((prev) =>
            prev.map((x) =>
              x.idempotency_key === item.idempotency_key
                ? {
                    ...x,
                    status: 'failed',
                    retry_count: nextRetry,
                    error: err instanceof Error ? err.message : 'Sync failed',
                  }
                : x,
            ),
          );
          if (!isPermanentClientError && navigator.onLine && !outboxRetryTimerRef.current) {
            const delayMs = computeBackoffDelayMs(nextRetry);
            outboxRetryTimerRef.current = window.setTimeout(() => {
              outboxRetryTimerRef.current = null;
              void syncOfflineOutbox();
            }, delayMs);
          }
        }
      }
    } finally {
      outboxSyncingRef.current = false;
    }
  };

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncOfflineOutbox();
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  });

  const loadCitizenData = async (cidOverride?: string) => {
    const activeCid = cidOverride ?? citizenUser?.citizen_id;
    setMyTicketsLoading(true);
    setMyTicketsError('');
    try {
      const [tRes, nRes, dRes] = await Promise.all([
        fetchMyCitizenTickets(),
        fetchCitizenNotifications(),
        fetchCitizenDrafts().catch(() => ({ drafts: [] })),
      ]);
      setMyTickets(tRes.tickets);
      setNotifications(nRes.notifications);
      setUnreadCount(nRes.unread_count);
      const localRaw = activeCid ? localStorage.getItem(getDraftStorageKey(activeCid)) : null;
      const localList: DraftComplaint[] = localRaw ? (JSON.parse(localRaw) as DraftComplaint[]) : [];
      const map = new Map(localList.map((d) => [d.draft_id, d]));
      for (const rec of dRes.drafts) {
        if (!map.has(rec.draft_id)) map.set(rec.draft_id, rec.draft);
      }
      setSavedDrafts(Array.from(map.values()));
    } catch (err) {
      setMyTicketsError(err instanceof Error ? err.message : 'Unable to load your grievances.');
    } finally {
      setMyTicketsLoading(false);
    }
  };

  useEffect(() => {
    void fetchCurrentCitizen()
      .then((res) => {
        if (res.authenticated) {
          setCitizenUser(res.citizen);
          void loadCitizenData();
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!citizenUser) return;
    const id = window.setInterval(() => {
      void loadCitizenData();
    }, 15_000);
    return () => window.clearInterval(id);
  }, [citizenUser]);
  const [errorMsg, setErrorMsg] = useState('');

  // Voice recording & live transcription state
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceMode, setVoiceMode] = useState<'live' | 'audio' | null>(null);
  const [voiceTranscriptNotice, setVoiceTranscriptNotice] = useState('');
  const [lastInputWasVoice, setLastInputWasVoice] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const speechRecRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceBaseTextRef = useRef('');
  const voiceFinalRef = useRef('');
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  // Private ticket tracker state (reference number + private tracking code)
  const [trackRefInput, setTrackRefInput] = useState('');
  const [trackCodeInput, setTrackCodeInput] = useState('');
  const [trackedTicket, setTrackedTicket] = useState<CitizenTicketView | null>(null);

  useEffect(() => {
    if (!trackedTicket?.ref_number) {
      setTrackedEvidence([]);
      setEvidenceError('');
      return;
    }
    let cancelled = false;
    setEvidenceLoading(true);
    setEvidenceError('');
    void fetchTicketEvidence(trackedTicket.ref_number, trackedCodeVerified || undefined)
      .then((res) => {
        if (!cancelled) setTrackedEvidence(res.items ?? []);
      })
      .catch((err) => {
        if (!cancelled) {
          setEvidenceError(err instanceof Error ? err.message : 'Unable to load photographs.');
        }
      })
      .finally(() => {
        if (!cancelled) setEvidenceLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [trackedTicket?.ref_number, trackedTicket?.status, trackedTicket?.updated_at, notifications.length]);
  const [trackedCodeVerified, setTrackedCodeVerified] = useState('');
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [trackFeedback, setTrackFeedback] = useState('');
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [trackActionBusy, setTrackActionBusy] = useState(false);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {
          // Ignore already stopped recognition
        }
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const stopTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const startTimer = () => {
    stopTimer();
    setRecordSeconds(0);
    timerRef.current = window.setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
  };

  const copyValue = async (text: string, field: 'ref' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const runIntakeAnalysis = async (opts: {
    text: string;
    preferredLang?: SupportedLanguage;
    name?: string;
    contact?: string;
    inputMode?: 'text' | 'voice';
  }) => {
    setErrorMsg('');
    setSubmittedReceipt(null);
    setVoiceTranscriptNotice('');
    setAnalyzing(true);

    try {
      const res = await submitIntakeDraft({
        text: opts.text,
        preferredLanguage: opts.preferredLang ?? lang,
        citizenName: submissionMode === 'anonymous' ? undefined : (opts.name ?? citizenName),
        citizenContact: submissionMode === 'anonymous' ? undefined : (opts.contact ?? citizenContact),
      });

      const preservedDescription =
        (res.draft.description ?? '').trim() || opts.text || res.draft.raw_text || '';
      setDraft({
        ...res.draft,
        description: preservedDescription,
        raw_text: opts.text || res.draft.raw_text || preservedDescription,
        input_mode: opts.inputMode ?? 'text',
      });
      setEditingDescription(false);
      setDescriptionDraft(preservedDescription);
      setLastInputWasVoice(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to review complaint right now.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmitText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || analyzing || transcribing || recording) return;
    void runIntakeAnalysis({
      text: inputText.trim(),
      inputMode: lastInputWasVoice ? 'voice' : 'text',
    });
  };

  const handleStartRecording = async () => {
    setErrorMsg('');
    setVoiceTranscriptNotice('');

    const SpeechRecCtor = getSpeechRecognitionCtor();
    if (SpeechRecCtor) {
      try {
        const recognition = new SpeechRecCtor();
        recognition.lang = speechLocale(lang);
        recognition.continuous = true;
        recognition.interimResults = true;
        voiceBaseTextRef.current = inputText.trim();
        voiceFinalRef.current = '';

        recognition.onresult = (ev) => {
          let interim = '';
          let finalAll = '';
          for (let i = 0; i < ev.results.length; i += 1) {
            const res = ev.results[i];
            const chunk = res[0]?.transcript ?? '';
            if (res.isFinal) {
              finalAll += `${chunk} `;
            } else {
              interim += chunk;
            }
          }
          voiceFinalRef.current = finalAll.replace(/\s+/g, ' ').trim();
          const combined = [voiceBaseTextRef.current, voiceFinalRef.current, interim.trim()]
            .filter(Boolean)
            .join(' ');
          setInputText(combined);
        };

        recognition.onstart = () => {
          setVoiceMode('live');
          setRecording(true);
          startTimer();
        };

        recognition.onerror = (ev) => {
          const code = ev.error ?? '';
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            setErrorMsg('Microphone permission was denied. Allow access or type your complaint.');
          } else if (code === 'network') {
            speechRecRef.current = null;
            stopTimer();
            setRecording(false);
            setVoiceMode(null);
            void startMediaRecorderFallback();
          } else if (code !== 'no-speech' && code !== 'aborted') {
            setErrorMsg(`Voice input stopped (${code}). You can type or edit directly.`);
          }
        };

        recognition.onend = () => {
          stopTimer();
          setRecording(false);
          setVoiceMode(null);
          setRecordSeconds(0);
          speechRecRef.current = null;
          if (voiceFinalRef.current.trim()) {
            setLastInputWasVoice(true);
            setVoiceTranscriptNotice(t.voiceReadyHint);
          }
        };

        speechRecRef.current = recognition;
        recognition.start();
        return;
      } catch {
        speechRecRef.current = null;
        setVoiceMode(null);
        setRecording(false);
        stopTimer();
      }
    }

    await startMediaRecorderFallback();
  };

  const startMediaRecorderFallback = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Voice recording is not supported in this browser. Please type your complaint.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        stopTimer();
        setRecording(false);
        setVoiceMode(null);
        setRecordSeconds(0);

        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 400) {
          setErrorMsg('Recording was too short. Please try again.');
          return;
        }
        setTranscribing(true);
        setVoiceTranscriptNotice(t.transcribingHint);
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = String(reader.result ?? '');
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          void transcribeVoiceNote({
            audioBase64: base64,
            audioMimeType: mimeType.split(';')[0],
            preferredLanguage: lang,
          })
            .then((res) => {
              setInputText((prev) =>
                [prev.trim(), res.transcript.trim()].filter(Boolean).join(' '),
              );
              onChangeLang(res.language);
              setLastInputWasVoice(true);
              setVoiceTranscriptNotice(t.voiceReadyHint);
            })
            .catch((err) => {
              setVoiceTranscriptNotice('');
              setErrorMsg(err instanceof Error ? err.message : 'Could not convert voice to text.');
            })
            .finally(() => {
              setTranscribing(false);
            });
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setVoiceMode('audio');
      setRecording(true);
      startTimer();
    } catch {
      setErrorMsg('Microphone permission was denied. Allow access or type your complaint.');
    }
  };

  const handleStopRecording = () => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // Ignore stop error
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleScenarioClick = (scenario: DemoScenario) => {
    onChangeLang(scenario.language);
    setCitizenName(scenario.citizen_name);
    setCitizenContact(scenario.citizen_contact);
    setInputText(scenario.text);
    setLastInputWasVoice(false);
    setVoiceTranscriptNotice('');
    setSubmittedReceipt(null);
    setDraft(null);
    setErrorMsg('');
  };

  const getActiveRequiredFields = (categoryId: string) =>
    (activePolicy?.schema_config?.required_fields ?? []).filter(
      (f) =>
        f.required &&
        (!f.applies_to_categories ||
          f.applies_to_categories.length === 0 ||
          f.applies_to_categories.includes(categoryId)),
    );

  const isImageField = (field: { key: string; label: string; question: string }) =>
    /photo|image|picture|selfie|snapshot/i.test(`${field.key} ${field.label} ${field.question}`);

  const executeSubmitDraft = async () => {
    if (!draft || confirming) return;
    const isAnonymous = submissionMode === 'anonymous';
    const idempotencyKey =
      draft.idempotency_key || `IDEM-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const preparedDraft: DraftComplaint = isAnonymous
      ? {
          ...draft,
          idempotency_key: idempotencyKey,
          citizen_name: undefined,
          citizen_contact: undefined,
        }
      : {
          ...draft,
          idempotency_key: idempotencyKey,
          citizen_name: citizenUser?.full_name || citizenName.trim() || draft.citizen_name || 'Citizen Applicant',
          citizen_contact: citizenUser?.mobile || citizenContact.trim() || draft.citizen_contact || '',
        };

    const queueOfflineItem = async () => {
      const attachmentKeys: Record<string, string> = {};
      const slimExtra: Record<string, string> = {};
      for (const [k, v] of Object.entries(preparedDraft.extra_fields ?? {})) {
        if (typeof v === 'string' && v.startsWith('data:image/')) {
          const blobKey = `${idempotencyKey}:${k}`;
          const saved = await saveAttachmentBlob(blobKey, v);
          if (saved) {
            attachmentKeys[k] = blobKey;
          } else {
            slimExtra[k] = v; // Fallback to localStorage if IndexedDB unavailable
          }
        } else {
          slimExtra[k] = v;
        }
      }
      const slimDraft = { ...preparedDraft, extra_fields: slimExtra };
      setOfflineOutbox((prev) =>
        prev.some(
          (x) =>
            x.idempotency_key === idempotencyKey ||
            (x.draft.draft_id && x.draft.draft_id === preparedDraft.draft_id && x.status !== 'submitted'),
        )
          ? prev
          : [
              {
                idempotency_key: idempotencyKey,
                citizen_id: citizenUser?.citizen_id,
                draft: slimDraft,
                attachment_keys: attachmentKeys,
                status: 'pending',
                retry_count: 0,
                created_at: new Date().toISOString(),
              },
              ...prev,
            ],
      );
    };

    if (!navigator.onLine) {
      if (isAnonymous) {
        setErrorMsg('An internet connection is required for anonymous complaint submission. Please reconnect and try again.');
        return;
      }
      await queueOfflineItem();
      setDraft(null);
      setErrorMsg('You are offline. Your grievance has been queued and will auto-submit when connectivity returns.');
      return;
    }

    setConfirming(true);
    setErrorMsg('');
    try {
      const photoEntries = Object.entries(preparedDraft.extra_fields ?? {}).filter(([k, v]) =>
        k.startsWith('complaint_photo_') && !k.endsWith('_name') && typeof v === 'string' && v.startsWith('data:image/'),
      );
      const cleanExtraFields = Object.fromEntries(
        Object.entries(preparedDraft.extra_fields ?? {}).filter(
          ([k]) => !k.startsWith('complaint_photo_'),
        ),
      );
      const draftPayload = {
        ...preparedDraft,
        latitude: pickedLocation.latitude ?? preparedDraft.latitude ?? null,
        longitude: pickedLocation.longitude ?? preparedDraft.longitude ?? null,
        extra_fields: cleanExtraFields,
      };
      const res = isAnonymous
        ? await confirmAnonymousGrievanceDraft(draftPayload)
        : await confirmGrievanceDraft(draftPayload);
      for (const [, dataUrl] of photoEntries) {
        await uploadTicketEvidence(res.ticket.ref_number, {
          phase: 'before',
          image_data_url: dataUrl,
          tracking_code: isAnonymous ? res.tracking_code : undefined,
        }).catch(() => undefined);
      }
      setSubmittedReceipt({
        ticket: res.ticket,
        trackingCode: res.tracking_code,
        ackMessage: res.ack_message ?? '',
      });
      setSavedDrafts((prev) => prev.filter((d) => d.draft_id !== draft.draft_id));
      setDraft(null);
      setTrackRefInput(res.ticket.ref_number);
      setTrackCodeInput(res.tracking_code);
      setTrackedTicket(res.ticket);
      setTrackedCodeVerified(res.tracking_code);
      setTrackError('');
      setTrackFeedback('');
      setDisputeOpen(false);
      void (isAnonymous ? Promise.resolve() : loadCitizenData());
      onTicketSubmitted?.();
    } catch (err) {
      if (!navigator.onLine || (err instanceof TypeError && /fetch/i.test(err.message))) {
        if (isAnonymous) {
          setErrorMsg('Connection lost. An internet connection is required for anonymous complaint submission.');
        } else {
          setOfflineOutbox((prev) =>
            prev.some((x) => x.idempotency_key === idempotencyKey)
              ? prev
              : [{ idempotency_key: idempotencyKey, draft: preparedDraft, status: 'pending' }, ...prev],
          );
          setDraft(null);
          setErrorMsg('Connection lost. Your grievance was saved to the offline retry queue.');
        }
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to submit complaint.');
      }
    } finally {
      setConfirming(false);
    }
  };

  const handleConfirmSubmit = async () => {
    if (!draft || confirming) return;
    const missingRequired = getActiveRequiredFields(draft.category_id).filter(
      (f) => !(draft.extra_fields?.[f.key] ?? '').trim(),
    );
    if (missingRequired.length > 0) {
      setErrorMsg(
        `Please provide required field "${missingRequired[0].label}": ${missingRequired[0].question}`,
      );
      return;
    }
    if (submissionMode === 'registered' && !citizenUser) {
      setPendingSubmitAfterAuth(true);
      setAuthModalOpen(true);
      return;
    }
    await executeSubmitDraft();
  };

  const handleTrackLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackRefInput.trim() || !trackCodeInput.trim() || trackingBusy) return;
    setTrackingBusy(true);
    setTrackError('');
    setTrackFeedback('');
    setDisputeOpen(false);
    try {
      const res = await trackCitizenTicket({
        refNumber: trackRefInput.trim(),
        trackingCode: trackCodeInput.trim(),
      });
      setTrackedTicket(res.ticket);
      setTrackedCodeVerified(trackCodeInput.trim());
    } catch (err) {
      setTrackedTicket(null);
      setTrackedCodeVerified('');
      setTrackError(err instanceof Error ? err.message : t.trackNotFound);
    } finally {
      setTrackingBusy(false);
    }
  };

  const handleCitizenConfirm = async () => {
    if (!trackedTicket || trackActionBusy) return;
    if (!trackedCodeVerified && !citizenUser) {
      setTrackError('Please sign in or verify your private tracking code first.');
      return;
    }
    setTrackActionBusy(true);
    setTrackFeedback('');
    setTrackError('');
    try {
      const res = await submitCitizenAction({
        refNumber: trackedTicket.ref_number,
        trackingCode: trackedCodeVerified || undefined,
        action: 'confirm',
      });
      setTrackedTicket(res.ticket);
      setTrackFeedback(t.confirmedThanks);
      onTicketSubmitted?.();
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Could not update status.');
    } finally {
      setTrackActionBusy(false);
    }
  };

  const handleCitizenDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackedTicket || trackActionBusy) return;
    if (!trackedCodeVerified && !citizenUser) {
      setTrackError('Please sign in or verify your private tracking code first.');
      return;
    }
    if (disputeReason.trim().length < 5) {
      setTrackError(t.disputePrompt);
      return;
    }
    setTrackActionBusy(true);
    setTrackFeedback('');
    setTrackError('');
    try {
      const res = await submitCitizenAction({
        refNumber: trackedTicket.ref_number,
        trackingCode: trackedCodeVerified || undefined,
        action: 'dispute',
        reason: disputeReason.trim(),
      });
      setTrackedTicket(res.ticket);
      setDisputeReason('');
      setDisputeOpen(false);
      setTrackFeedback(t.statusMap[res.ticket.status]);
      onTicketSubmitted?.();
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Could not reopen complaint.');
    } finally {
      setTrackActionBusy(false);
    }
  };

  const selectedCategory = draft
    ? categories.find((c) => c.category_id === draft.category_id)
    : undefined;

  const hasUnknownField = Boolean(
    draft && (!draft.category_id || draft.category_unknown || !draft.taluka || draft.taluka_unknown),
  );

  const urgencyLabel = (level: DraftComplaint['urgency']) => {
    if (level === 'critical') return t.urgencyCritical;
    if (level === 'high') return t.urgencyHigh;
    if (level === 'medium') return t.urgencyMedium;
    return t.urgencyLow;
  };

  return (
    <div className="space-y-5">
      {authModalOpen && (
        <CitizenAuthModal
          talukas={talukas}
          hasPendingDraft={Boolean(draft)}
          onClose={() => {
            setAuthModalOpen(false);
            setPendingSubmitAfterAuth(false);
          }}
          onAuthenticated={(citizen) => {
            setCitizenUser(citizen);
            setAuthModalOpen(false);
            void loadCitizenData(citizen.citizen_id);
            if (pendingSubmitAfterAuth && draft) {
              setPendingSubmitAfterAuth(false);
              void executeSubmitDraft();
            }
          }}
        />
      )}

      {/* Citizen Auth & Notification Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
        {citizenUser ? (
          <div className="flex items-center gap-2 text-xs text-slate-700">
            <User className="h-4 w-4 text-blue-900" />
            <span className="font-semibold text-slate-900">{citizenUser.full_name}</span>
            <span className="text-slate-400">•</span>
            <span>{myTickets.length} grievance(s)</span>
          </div>
        ) : (
          <div className="text-xs text-slate-600">
            Sign in or register to submit grievances and receive real-time status notifications.
          </div>
        )}

        <div className="flex items-center gap-2 relative">
          {citizenUser ? (
            <>
              <button
                type="button"
                onClick={() => setNotifOpen(!notifOpen)}
                aria-label="Notifications"
                className="relative inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Bell className="h-3.5 w-3.5" />
                <span>Notifications</span>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  void logoutCitizenAccount();
                  setCitizenUser(null);
                  setMyTickets([]);
                  setSavedDrafts([]);
                  setNotifications([]);
                  setUnreadCount(0);
                  setNotifOpen(false);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Logout</span>
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-10 z-40 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-lg space-y-2">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-semibold text-slate-900">Notifications ({unreadCount} unread)</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          void markAllCitizenNotificationsRead().then(() => loadCitizenData());
                        }}
                        className="text-[11px] font-medium text-blue-900 hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-64 overflow-y-auto space-y-1.5">
                    {notifications.length === 0 ? (
                      <p className="text-xs text-slate-500 py-3 text-center">No notifications yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.notification_id}
                          type="button"
                          onClick={() => {
                            if (!n.read) {
                              void markCitizenNotificationRead(n.notification_id).then(() => loadCitizenData());
                            }
                            setTrackRefInput(n.ticket_ref);
                            setNotifOpen(false);
                          }}
                          className={`w-full text-left rounded-lg border p-2 text-xs transition-colors ${
                            n.read ? 'border-slate-100 bg-white' : 'border-blue-200 bg-blue-50/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900">{n.title}</span>
                            {!n.read && <span className="h-2 w-2 rounded-full bg-blue-600 shrink-0" />}
                          </div>
                          <p className="text-[11px] text-slate-600 mt-0.5">{n.explanation}</p>
                          <div className="text-[10px] text-slate-400 mt-1">{formatTimestamp(n.created_at)}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
            >
              Sign In / Register
            </button>
          )}
        </div>
      </div>

      {(!isOnline || savedDrafts.length > 0 || offlineOutbox.length > 0) && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs space-y-2">
          {!isOnline && (
            <div className="font-medium text-amber-800">
              Offline mode: drafts and submissions will be saved locally and synced automatically when online.
            </div>
          )}
          {savedDrafts.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-700">Saved Drafts:</span>
              {savedDrafts.map((sd) => (
                <button
                  key={sd.draft_id}
                  type="button"
                  onClick={() => setDraft(sd)}
                  className="rounded-md border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-900 hover:bg-blue-50"
                >
                  Resume: {sd.category_name || 'Draft'} ({sd.taluka || 'Unconfirmed'})
                </button>
              ))}
            </div>
          )}
          {offlineOutbox.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">Offline Submission Queue:</span>
                {isOnline && (
                  <button
                    type="button"
                    onClick={() => void syncOfflineOutbox()}
                    className="text-[11px] font-medium text-blue-900 hover:underline"
                  >
                    Retry Now
                  </button>
                )}
              </div>
              {offlineOutbox.map((item) => (
                <div key={item.idempotency_key} className="flex items-center justify-between rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px]">
                  <span className="truncate max-w-xs">{item.draft.description}</span>
                  <span className="font-mono font-semibold uppercase text-slate-700">
                    {item.status} {item.ref_number ? `(${item.ref_number})` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* My Grievances — Citizen Complaint Dashboard */}
      {citizenUser && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">My Grievances ({myTickets.length})</h2>
              <p className="text-xs text-slate-500">Click any grievance to view full status, escalation, and history.</p>
            </div>
            <button
              type="button"
              onClick={() => void loadCitizenData()}
              disabled={myTicketsLoading}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              {myTicketsLoading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={mySearch}
              onChange={(e) => setMySearch(e.target.value)}
              placeholder="Search Track ID…"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900"
            />
            <select
              value={myStatusFilter}
              onChange={(e) => setMyStatusFilter(e.target.value)}
              aria-label="Filter grievances by status"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="human_review_hold">Human Review Hold</option>
              <option value="escalated">Escalated</option>
              <option value="disputed">Disputed</option>
              <option value="auto_resolved">Auto-Resolved</option>
              <option value="resolved">Resolved</option>
            </select>
            <select
              value={mySortOrder}
              onChange={(e) => setMySortOrder(e.target.value as 'newest' | 'oldest')}
              aria-label="Sort grievances"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
            </select>
            {(mySearch || myStatusFilter !== 'all' || mySortOrder !== 'newest') && (
              <button
                type="button"
                onClick={() => {
                  setMySearch('');
                  setMyStatusFilter('all');
                  setMySortOrder('newest');
                }}
                className="text-xs font-medium text-blue-900 hover:underline"
              >
                Clear Filters
              </button>
            )}
          </div>

          {myTicketsError && (
            <div className="flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <span>{myTicketsError}</span>
              <button type="button" onClick={() => void loadCitizenData()} className="font-semibold underline">
                Retry
              </button>
            </div>
          )}

          {myTicketsLoading && myTickets.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">Loading your grievances…</div>
          ) : myTickets.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
              You have not submitted any grievances yet. Use the form above to submit a new grievance.
            </div>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {myTickets
                .filter((t) => {
                  if (myStatusFilter !== 'all' && t.status !== myStatusFilter) return false;
                  if (mySearch.trim() && !t.ref_number.toLowerCase().includes(mySearch.trim().toLowerCase())) {
                    return false;
                  }
                  return true;
                })
                .sort((a, b) => {
                  const diff = Date.parse(b.created_at) - Date.parse(a.created_at);
                  return mySortOrder === 'newest' ? diff : -diff;
                })
                .map((ticket) => (
                  <button
                    key={ticket.ref_number}
                    type="button"
                    onClick={() => {
                      setTrackedTicket(ticket);
                      setTrackRefInput(ticket.ref_number);
                    }}
                    className={`text-left rounded-xl border p-3 transition-colors space-y-1.5 ${
                      trackedTicket?.ref_number === ticket.ref_number
                        ? 'border-blue-600 bg-blue-50/40'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-blue-900">{ticket.ref_number}</span>
                      <span className={`text-[11px] font-semibold uppercase ${statusTextColor(ticket.status)}`}>
                        {ticket.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-slate-900 truncate">
                      {ticket.category_name} — {ticket.subcategory}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{ticket.department_name}</div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-400">
                      <span>Submitted: {formatTimestamp(ticket.created_at)}</span>
                      <div className="flex items-center gap-1">
                        {ticket.work_status && ticket.work_status !== 'not_started' && (
                          <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono font-semibold text-blue-800 uppercase">
                            {ticket.work_status.replace(/_/g, ' ')}
                          </span>
                        )}
                        {ticket.escalation_level && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-700">
                            Tier {ticket.escalation_level}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                ))}
            </div>
          )}
        </section>
      )}

      {/* Compact Header — keeps the complaint box above the fold on mobile */}
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl text-balance">
            {t.heroTitle}
          </h1>
          <p className="max-w-2xl text-sm text-slate-600 leading-relaxed">
            {t.heroSubtitle}
          </p>
        </div>

        <div
          className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 shrink-0"
          role="group"
          aria-label="Language"
        >
          {(['en', 'hi', 'mr'] as SupportedLanguage[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => onChangeLang(code)}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                lang === code
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {code === 'en' ? 'English' : code === 'hi' ? 'हिन्दी' : 'मराठी'}
            </button>
          ))}
        </div>
      </section>

      {/* Main Split: Complaint Box FIRST (above the fold on mobile) + Review/Receipt Panel */}
      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* Complaint Box */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
            <h2 className="text-sm font-semibold text-slate-900">{t.intakeHeading}</h2>
            {inputText && !recording && !transcribing && (
              <button
                type="button"
                onClick={() => {
                  setInputText('');
                  setLastInputWasVoice(false);
                  setVoiceTranscriptNotice('');
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                {t.clearBtn}
              </button>
            )}
          </div>

          <form onSubmit={handleSubmitText} className="p-4 sm:p-5 space-y-3.5">
            <div>
              <label
                htmlFor="complaint-input"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                {recording && voiceMode === 'live' ? t.complaintLabelLive : t.complaintLabel}
              </label>
              <textarea
                id="complaint-input"
                rows={4}
                value={inputText}
                onChange={(e) => {
                  setInputText(e.target.value);
                  if (lastInputWasVoice && !e.target.value.trim()) {
                    setLastInputWasVoice(false);
                  }
                }}
                placeholder={t.complaintPlaceholder}
                className={`w-full resize-none rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                  recording
                    ? 'border-blue-600 ring-2 ring-blue-100'
                    : 'border-slate-200 focus:border-blue-700 focus:ring-blue-100'
                }`}
              />
              {(recording || transcribing || voiceTranscriptNotice) && (
                <p
                  className={`mt-1.5 text-xs ${
                    recording || transcribing ? 'text-blue-800 font-medium' : 'text-emerald-700'
                  }`}
                  role="status"
                >
                  {recording
                    ? voiceMode === 'live'
                      ? t.listeningHint
                      : t.recordingAudioHint
                    : voiceTranscriptNotice}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-1.5 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Submission Mode">
              <button
                type="button"
                role="radio"
                aria-checked={submissionMode === 'registered'}
                onClick={() => setSubmissionMode('registered')}
                className={`rounded-lg px-3 py-2 text-left transition ${
                  submissionMode === 'registered'
                    ? 'bg-white text-blue-900 shadow-sm ring-1 ring-blue-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <div className="text-xs font-semibold">Registered Citizen</div>
                <div className="text-[11px] text-slate-500">Track history &amp; notifications</div>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={submissionMode === 'anonymous'}
                onClick={() => {
                  setSubmissionMode('anonymous');
                  setCitizenName('');
                  setCitizenContact('');
                }}
                className={`rounded-lg px-3 py-2 text-left transition ${
                  submissionMode === 'anonymous'
                    ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-300'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <div className="text-xs font-semibold">Anonymous Submission</div>
                <div className="text-[11px] text-slate-500">No login or personal info</div>
              </button>
            </div>

            {submissionMode === 'anonymous' ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900">
                <strong>Anonymous mode:</strong> No name, mobile, email, or account is attached. After submitting, save your Reference Number and Private Tracking Code — they cannot be recovered through an account.
              </div>
            ) : (
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label htmlFor="citizen-name" className="sr-only">
                  {t.namePlaceholder}
                </label>
                <input
                  id="citizen-name"
                  type="text"
                  value={citizenName}
                  onChange={(e) => setCitizenName(e.target.value)}
                  placeholder={t.namePlaceholder}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
              <div>
                <label htmlFor="citizen-contact" className="sr-only">
                  {t.contactPlaceholder}
                </label>
                <input
                  id="citizen-contact"
                  type="text"
                  value={citizenContact}
                  onChange={(e) => setCitizenContact(e.target.value)}
                  placeholder={t.contactPlaceholder}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
            </div>
            )}

            {errorMsg && (
              <div
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                role="alert"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              {!recording ? (
                <button
                  type="button"
                  onClick={handleStartRecording}
                  disabled={analyzing || transcribing}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Mic className="h-4 w-4 text-blue-800" aria-hidden="true" />
                  <span>{transcribing ? t.transcribingBtn : t.speakBtn}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStopRecording}
                  className="inline-flex items-center gap-2 rounded-lg bg-red-700 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-red-800 transition-colors whitespace-nowrap tabular-nums"
                >
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span>
                    {voiceMode === 'live'
                      ? `${t.stopSpeakingBtn} (${recordSeconds}s)`
                      : `${t.stopTranscribeBtn} (${recordSeconds}s)`}
                  </span>
                </button>
              )}

              <button
                type="submit"
                disabled={analyzing || transcribing || recording || !inputText.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{analyzing ? t.analyzingBtn : t.analyzeBtn}</span>
              </button>
            </div>

            {analyzing && (
              <p className="text-xs text-blue-800" role="status">
                {t.extractingMsg}
              </p>
            )}
          </form>

          {/* Compact example starters moved BELOW the complaint box */}
          <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500">{t.sampleLabel}</span>
              {demoScenarios.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => handleScenarioClick(sc)}
                  disabled={analyzing || recording}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-700 hover:text-blue-900 disabled:opacity-60 transition-colors"
                >
                  {sc.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right: Review Draft / Private Receipt / Plain-Language Help */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          {draft ? (
            <div className="space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-sm font-semibold text-slate-900">{t.draftHeading}</h2>
                <p className="mt-0.5 text-xs text-slate-500">{t.draftSub}</p>
              </div>

              {(selectedCategory?.is_sensitive || selectedCategory?.identity_hidden) && (
                <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <div className="font-semibold">{t.privateNoticeTitle}</div>
                    <p className="text-red-800 leading-relaxed">{t.privateNoticeBody}</p>
                  </div>
                </div>
              )}

              {hasUnknownField && (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <div className="font-semibold">{t.unknownFieldsTitle}</div>
                    <p className="text-amber-800 leading-relaxed">{t.unknownFieldsBody}</p>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="block text-xs font-medium text-slate-600">{t.categoryLabel}</span>
                    {!editingCategory && (
                      <button
                        type="button"
                        onClick={() => {
                          setCategoryDraftId(draft.category_id);
                          setEditingCategory(true);
                        }}
                        className="text-[11px] font-medium text-blue-900 hover:underline"
                      >
                        Edit Category
                      </button>
                    )}
                  </div>
                  {editingCategory ? (
                    <div className="space-y-2">
                      <select
                        id="draft-category"
                        value={categoryDraftId}
                        onChange={(e) => setCategoryDraftId(e.target.value)}
                        className="w-full rounded-lg border border-blue-400 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                      >
                        <option value="">{t.selectCategoryPlaceholder}</option>
                        {categories.map((cat) => (
                          <option key={cat.category_id} value={cat.category_id}>
                            {cat.category_name} — {cat.subcategory}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const cat = categories.find((c) => c.category_id === categoryDraftId);
                            if (!cat) return;
                            setDraft({
                              ...draft,
                              category_id: cat.category_id,
                              category_name: cat.category_name,
                              subcategory: cat.subcategory,
                              category_unknown: false,
                            });
                            setEditingCategory(false);
                          }}
                          className="rounded-md bg-blue-900 px-3 py-1 text-[11px] font-medium text-white hover:bg-blue-800"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCategory(false)}
                          className="rounded-md border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900">
                      <div className="font-medium">
                        {draft.category_name} — {draft.subcategory}
                      </div>
                      {draft.ai_recommended_category_id &&
                        draft.ai_recommended_category_id !== draft.category_id && (
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            AI recommended: {draft.ai_recommended_category_name} — {draft.ai_recommended_subcategory}
                          </div>
                        )}
                    </div>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="draft-taluka" className="block text-xs font-medium text-slate-600 mb-1">
                      {t.talukaLabel}
                    </label>
                    <select
                      id="draft-taluka"
                      value={draft.taluka}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          taluka: e.target.value,
                          taluka_unknown: !e.target.value,
                        })
                      }
                      className={`w-full rounded-lg border bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none ${
                        !draft.taluka || draft.taluka_unknown
                          ? 'border-amber-400'
                          : 'border-slate-200'
                      }`}
                    >
                      <option value="">{t.selectTalukaPlaceholder}</option>
                      {talukas.map((tal) => (
                        <option key={tal} value={tal}>
                          {tal}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="draft-urgency" className="block text-xs font-medium text-slate-600 mb-1">
                      {t.urgencyLabel}
                    </label>
                    <select
                      id="draft-urgency"
                      value={draft.urgency}
                      onChange={(e) =>
                        setDraft({ ...draft, urgency: e.target.value as DraftComplaint['urgency'] })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                    >
                      <option value="low">{urgencyLabel('low')}</option>
                      <option value="medium">{urgencyLabel('medium')}</option>
                      <option value="high">{urgencyLabel('high')}</option>
                      <option value="critical">{urgencyLabel('critical')}</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <LocationPickerMap
                      latitude={pickedLocation.latitude}
                      longitude={pickedLocation.longitude}
                      taluka={draft.taluka}
                      onChange={(next) =>
                        setPickedLocation({
                          latitude: next.latitude,
                          longitude: next.longitude,
                        })
                      }
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="draft-locality" className="block text-xs font-medium text-slate-600 mb-1">
                    {t.landmarkLabel}
                  </label>
                  <input
                    id="draft-locality"
                    type="text"
                    value={draft.locality}
                    onChange={(e) => setDraft({ ...draft, locality: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="draft-description" className="block text-xs font-medium text-slate-600">
                      {t.descriptionLabel}
                    </label>
                    {!editingDescription && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setDescriptionDraft(draft.description || draft.raw_text || '');
                            setEditingDescription(true);
                          }}
                          className="text-[11px] font-medium text-blue-900 hover:underline"
                        >
                          Edit Description
                        </button>
                        <button
                          type="button"
                          disabled={analyzing || !(draft.description || draft.raw_text).trim()}
                          onClick={() =>
                            void runIntakeAnalysis({
                              text: (draft.description || draft.raw_text).trim(),
                              inputMode: draft.input_mode,
                            })
                          }
                          className="text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:underline disabled:opacity-50"
                        >
                          {analyzing ? 'Reviewing...' : 'Re-run Review Details'}
                        </button>
                      </div>
                    )}
                  </div>
                  {editingDescription ? (
                    <div className="space-y-2">
                      <textarea
                        id="draft-description"
                        rows={4}
                        value={descriptionDraft}
                        onChange={(e) => setDescriptionDraft(e.target.value)}
                        className="w-full resize-y rounded-lg border border-blue-400 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const updated = descriptionDraft.trim();
                            if (!updated) return;
                            setDraft({ ...draft, description: updated, raw_text: updated });
                            setInputText(updated);
                            setEditingDescription(false);
                          }}
                          className="rounded-md bg-blue-900 px-3 py-1 text-[11px] font-medium text-white hover:bg-blue-800"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDescriptionDraft(draft.description);
                            setEditingDescription(false);
                          }}
                          className="rounded-md border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p
                      id="draft-description"
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 whitespace-pre-wrap"
                    >
                      {draft.description}
                    </p>
                  )}
                </div>

                {/* Upload Complaint Photos (Optional) */}
                <div
                  className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-3 space-y-2"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const files = Array.from(e.dataTransfer.files ?? []);
                    if (files.length === 0) return;
                    const existingKeys = Object.keys(draft.extra_fields ?? {}).filter(
                      (k) => k.startsWith('complaint_photo_') && !k.endsWith('_name'),
                    );
                    if (existingKeys.length + files.length > 5) {
                      setPhotoError('Maximum 5 photographs allowed per complaint.');
                      return;
                    }
                    setPhotoError('');
                    files.forEach((file, idx) => {
                      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
                        setPhotoError(`Unsupported format: ${file.name}. Use JPG, PNG, or WEBP.`);
                        return;
                      }
                      if (file.size > 10 * 1024 * 1024) {
                        setPhotoError(`File too large: ${file.name} (max 10 MB).`);
                        return;
                      }
                      const reader = new FileReader();
                      reader.onload = () => {
                        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
                        if (!dataUrl) return;
                        const key = `complaint_photo_${Date.now()}_${idx}`;
                        setDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                extra_fields: {
                                  ...(prev.extra_fields ?? {}),
                                  [key]: dataUrl,
                                  [`${key}_name`]: file.name,
                                },
                              }
                            : prev,
                        );
                      };
                      reader.readAsDataURL(file);
                    });
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Upload Complaint Photos (Optional) —{' '}
                      {
                        Object.keys(draft.extra_fields ?? {}).filter(
                          (k) => k.startsWith('complaint_photo_') && !k.endsWith('_name'),
                        ).length
                      }{' '}
                      / 5
                    </span>
                    <label className="cursor-pointer rounded-md bg-white border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100">
                      Choose Photos
                      <input
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const files = Array.from(e.target.files ?? []);
                          if (files.length === 0) return;
                          const existingKeys = Object.keys(draft.extra_fields ?? {}).filter(
                            (k) => k.startsWith('complaint_photo_') && !k.endsWith('_name'),
                          );
                          if (existingKeys.length + files.length > 5) {
                            setPhotoError('Maximum 5 photographs allowed per complaint.');
                            return;
                          }
                          setPhotoError('');
                          files.forEach((file, idx) => {
                            if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
                              setPhotoError(`Unsupported format: ${file.name}. Use JPG, PNG, or WEBP.`);
                              return;
                            }
                            if (file.size > 10 * 1024 * 1024) {
                              setPhotoError(`File too large: ${file.name} (max 10 MB).`);
                              return;
                            }
                            const reader = new FileReader();
                            reader.onload = () => {
                              const dataUrl = typeof reader.result === 'string' ? reader.result : '';
                              if (!dataUrl) return;
                              const key = `complaint_photo_${Date.now()}_${idx}`;
                              setDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      extra_fields: {
                                        ...(prev.extra_fields ?? {}),
                                        [key]: dataUrl,
                                        [`${key}_name`]: file.name,
                                      },
                                    }
                                  : prev,
                              );
                            };
                            reader.readAsDataURL(file);
                          });
                        }}
                      />
                    </label>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Drag & drop or select up to 5 JPG, PNG, or WEBP images (max 10 MB each).
                  </p>
                  {photoError && <div className="text-[11px] font-medium text-rose-700">{photoError}</div>}
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(draft.extra_fields ?? {})
                      .filter(([k, v]) => k.startsWith('complaint_photo_') && !k.endsWith('_name') && v.startsWith('data:image/'))
                      .map(([k, v]) => (
                        <div key={k} className="relative rounded border border-slate-200 bg-white p-1 text-[10px]">
                          <img src={v} alt="Complaint preview" className="h-16 w-16 rounded object-cover" />
                          <div className="truncate w-16 text-slate-600 mt-0.5">
                            {draft.extra_fields?.[`${k}_name`] ?? 'photo'}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setDraft((prev) => {
                                if (!prev) return prev;
                                const nextExtra = { ...(prev.extra_fields ?? {}) };
                                delete nextExtra[k];
                                delete nextExtra[`${k}_name`];
                                return { ...prev, extra_fields: nextExtra };
                              });
                            }}
                            className="mt-0.5 w-full rounded bg-rose-50 text-rose-700 hover:bg-rose-100 py-0.5 font-medium"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                  </div>
                </div>

                {draft.analysis_provider && (
                  <div
                    className={`rounded-lg border px-3 py-1.5 text-[11px] flex items-center justify-between ${
                      draft.analysis_provider === 'gemini'
                        ? 'border-blue-200 bg-blue-50 text-blue-900'
                        : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}
                  >
                    <span className="font-semibold">
                      {draft.analysis_provider === 'gemini'
                        ? 'Analysis Provider: Gemini AI'
                        : 'Analysis Provider: Fallback Rule Engine'}
                    </span>
                    {draft.fallback_reason && (
                      <span className="font-mono text-[10px]">({draft.fallback_reason})</span>
                    )}
                  </div>
                )}

                {draft.missing_details.length > 0 && (
                  <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    <span className="font-semibold">{t.missingDetailsLabel}:</span>{' '}
                    {draft.missing_details.join(', ')}
                  </div>
                )}
              </div>

              {getActiveRequiredFields(draft.category_id).length > 0 && (
                <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/50 p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-900">
                    Additional Required Policy Information
                  </div>
                  {getActiveRequiredFields(draft.category_id).map((field) => {
                    const value = draft.extra_fields?.[field.key] ?? '';
                    const isImage = isImageField(field);
                    return (
                      <div key={field.key} className="space-y-1.5">
                        <label className="block text-xs font-medium text-slate-800">
                          {field.label} <span className="text-rose-600">*</span>
                        </label>
                        <p className="text-[11px] text-slate-600">{field.question}</p>
                        {isImage ? (
                          <div className="space-y-2">
                            <input
                              type="file"
                              accept="image/*"
                              aria-label={field.label}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const reader = new FileReader();
                                reader.onload = () => {
                                  const dataUrl = typeof reader.result === 'string' ? reader.result : '';
                                  if (!dataUrl) return;
                                  setDraft((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          extra_fields: {
                                            ...(prev.extra_fields ?? {}),
                                            [field.key]: dataUrl,
                                          },
                                        }
                                      : prev,
                                  );
                                };
                                reader.readAsDataURL(file);
                              }}
                              className="block w-full text-xs text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-blue-900 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-blue-800"
                            />
                            {value.startsWith('data:image/') && (
                              <img
                                src={value}
                                alt={field.label}
                                className="h-24 w-auto rounded-md border border-slate-200 object-cover"
                              />
                            )}
                          </div>
                        ) : (
                          <input
                            type="text"
                            value={value}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                extra_fields: {
                                  ...(draft.extra_fields ?? {}),
                                  [field.key]: e.target.value,
                                },
                              })
                            }
                            placeholder={field.question}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleConfirmSubmit}
                  disabled={confirming}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>{confirming ? t.submittingBtn : t.confirmSubmitBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSavedDrafts((prev) => [draft, ...prev.filter((d) => d.draft_id !== draft.draft_id)]);
                    if (citizenUser && navigator.onLine) {
                      void saveCitizenDraftToServer(draft).catch(() => undefined);
                    }
                    setDraft(null);
                  }}
                  disabled={confirming}
                  className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-medium text-blue-900 hover:bg-blue-100 transition-colors whitespace-nowrap"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  disabled={confirming}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  {t.discardBtn}
                </button>
              </div>
            </div>
          ) : submittedReceipt ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-emerald-700">
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h2 className="text-sm font-semibold">{t.receiptTitle}</h2>
              </div>

              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed">
                {t.receiptSaveCodeNote}
              </p>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">{t.refNumberLabel}</div>
                    <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                      {submittedReceipt.ticket.ref_number}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyValue(submittedReceipt.ticket.ref_number, 'ref')}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    {copiedField === 'ref' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedField === 'ref' ? t.copiedBtn : t.copyBtn}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2.5">
                  <div>
                    <div className="flex items-center gap-1 text-[11px] font-medium text-blue-800">
                      <KeyRound className="h-3 w-3" aria-hidden="true" />
                      <span>{t.trackingCodeLabel}</span>
                    </div>
                    <div className="font-mono text-base font-bold text-blue-950 tabular-nums">
                      {submittedReceipt.trackingCode}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyValue(submittedReceipt.trackingCode, 'code')}
                    className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-white px-2.5 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-50"
                  >
                    {copiedField === 'code' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedField === 'code' ? t.copiedBtn : t.copyBtn}</span>
                  </button>
                </div>
              </div>

              {submittedReceipt.ackMessage && (
                <p className="text-xs text-slate-700 leading-relaxed bg-slate-50 rounded-lg px-3.5 py-2.5 border border-slate-100">
                  {submittedReceipt.ackMessage}
                </p>
              )}

              <dl className="divide-y divide-slate-100 text-xs">
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-slate-500">{t.statusLabel}</dt>
                  <dd className={`font-semibold text-right ${statusTextColor(submittedReceipt.ticket.status)}`}>
                    {t.statusMap[submittedReceipt.ticket.status]}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-slate-500">{t.departmentLabel}</dt>
                  <dd className="font-medium text-slate-900 text-right">
                    {submittedReceipt.ticket.department_name}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-slate-500">{t.expectedTimelineLabel}</dt>
                  <dd className="font-medium text-slate-900 text-right tabular-nums">
                    {submittedReceipt.ticket.sla_days} {t.daysWord}
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={() => setSubmittedReceipt(null)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {t.fileAnotherBtn}
              </button>
            </div>
          ) : (
            <div className="space-y-3 py-2 text-sm text-slate-600">
              <h2 className="text-sm font-semibold text-slate-900">{t.draftEmptyTitle}</h2>
              <p className="text-xs leading-relaxed text-slate-500">{t.draftEmptyBody}</p>
              <div className="border-t border-slate-100 pt-3.5 space-y-2 text-xs text-slate-600 leading-relaxed">
                <div className="font-semibold text-slate-800">{t.safeguardTitle}</div>
                <p>1. {t.safeguard1}</p>
                <p>2. {t.safeguard2}</p>
                <p>3. {t.safeguard3}</p>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Private "Track my complaint" Box */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{t.trackHeading}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{t.trackSub}</p>
        </div>

        <form onSubmit={handleTrackLookup} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] items-end">
          <div>
            <label htmlFor="track-ref" className="block text-xs font-medium text-slate-600 mb-1">
              {t.refNumberLabel}
            </label>
            <input
              id="track-ref"
              type="text"
              value={trackRefInput}
              onChange={(e) => setTrackRefInput(e.target.value)}
              placeholder={t.trackRefPlaceholder}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:bg-white focus:border-blue-700 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="track-code" className="block text-xs font-medium text-slate-600 mb-1">
              {t.trackingCodeLabel}
            </label>
            <input
              id="track-code"
              type="text"
              value={trackCodeInput}
              onChange={(e) => setTrackCodeInput(e.target.value)}
              placeholder={t.trackCodePlaceholder}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:bg-white focus:border-blue-700 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={trackingBusy || !trackRefInput.trim() || !trackCodeInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{trackingBusy ? t.checkingBtn : t.checkStatusBtn}</span>
          </button>
        </form>

        {trackError && (
          <div
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
            role="alert"
          >
            {trackError}
          </div>
        )}

        {trackedTicket ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {trackedTicket.ref_number}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={`font-semibold ${statusTextColor(trackedTicket.status)}`}>
                    {t.statusMap[trackedTicket.status]}
                  </span>
                  {trackedTicket.identity_hidden && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-red-700">{t.protectedLabel}</span>
                    </>
                  )}
                </div>
                <div className="mt-1 text-sm font-semibold text-slate-900">
                  {trackedTicket.category_name} — {trackedTicket.subcategory}
                </div>
                <div className="mt-0.5 text-xs text-slate-500">
                  {trackedTicket.department_name} · {trackedTicket.taluka} · {trackedTicket.locality} ·{' '}
                  <span className="tabular-nums">{formatTimestamp(trackedTicket.updated_at)}</span>
                </div>
              </div>

              {(trackedTicket.escalation_level ||
                trackedTicket.requires_human_intervention ||
                (trackedTicket.escalation_history && trackedTicket.escalation_history.length > 0)) && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      Administrative Level:{' '}
                      {trackedTicket.escalation_level === 3
                        ? 'Tier 3 – Senior Officer'
                        : trackedTicket.escalation_level === 2
                          ? 'Tier 2 – Supervisor'
                          : 'Tier 1 – Duty Officer'}
                    </span>
                    {trackedTicket.escalation_deadline_at && (
                      <span className="text-slate-600 tabular-nums">
                        Deadline: {formatTimestamp(trackedTicket.escalation_deadline_at)}
                      </span>
                    )}
                  </div>
                  {trackedTicket.requires_human_intervention && (
                    <div className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-rose-900 font-medium">
                      This grievance has been flagged for urgent human intervention after missing the final deadline.
                    </div>
                  )}
                  {trackedTicket.escalation_history && trackedTicket.escalation_history.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-slate-200">
                      <div className="text-[11px] font-semibold text-slate-600">Escalation History</div>
                      {trackedTicket.escalation_history.map((ev) => (
                        <div key={ev.event_id} className="text-[11px] text-slate-700">
                          <span className="font-mono font-semibold">
                            Tier {ev.from_tier} → Tier {ev.to_tier}
                          </span>{' '}
                          · {ev.reason} ({formatTimestamp(ev.created_at)})
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Before Work – Citizen Evidence & After Work – Officer Resolution Proof */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-3 text-xs">
                <div className="font-semibold text-slate-800">
                  Photographic Evidence Exchange
                </div>
                {evidenceLoading && (
                  <p className="text-slate-500">Loading photographs...</p>
                )}
                {evidenceError && (
                  <p className="text-rose-700">{evidenceError}</p>
                )}
                {!evidenceLoading && !evidenceError && (
                  <>
                    <div>
                      <div className="font-medium text-slate-700 mb-1.5">
                        Before Work – Citizen Evidence ({trackedEvidence.filter((e) => e.phase === 'before').length})
                      </div>
                      {trackedEvidence.filter((e) => e.phase === 'before').length === 0 ? (
                        <p className="text-slate-500">No citizen photographs attached.</p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {trackedEvidence
                            .filter((e) => e.phase === 'before')
                            .map((ev) => (
                              <button
                                key={ev.evidence_id}
                                type="button"
                                onClick={() => setPreviewImageUrl(ev.image_data_url)}
                                className="rounded border border-slate-200 bg-white p-1 hover:border-blue-400 text-left"
                              >
                                <img src={ev.image_data_url} alt="Citizen before evidence" className="h-20 w-20 rounded object-cover" />
                                <div className="text-[10px] font-mono text-slate-500 mt-0.5">Click to enlarge</div>
                              </button>
                            ))}
                        </div>
                      )}
                    </div>

                    <div className="border-t border-slate-200 pt-2">
                      <div className="font-medium text-slate-700 mb-1.5">
                        Officer Resolution Proof – After Work ({trackedEvidence.filter((e) => e.phase === 'after').length})
                      </div>
                      {trackedEvidence.filter((e) => e.phase === 'after').length === 0 ? (
                        <p className="text-slate-500">
                          {trackedTicket.status === 'resolved' || trackedTicket.status === 'auto_resolved'
                            ? 'Resolved without after-work photographs.'
                            : 'Pending officer resolution proof.'}
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {trackedEvidence
                            .filter((e) => e.phase === 'after')
                            .map((ev) => (
                              <button
                                key={ev.evidence_id}
                                type="button"
                                onClick={() => setPreviewImageUrl(ev.image_data_url)}
                                className="rounded border border-emerald-200 bg-white p-1 hover:border-emerald-500 text-left"
                              >
                                <img src={ev.image_data_url} alt="Officer resolution proof" className="h-20 w-20 rounded object-cover" />
                                <div className="text-[10px] font-mono text-emerald-700 mt-0.5">Click to enlarge</div>
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>

              {previewImageUrl && (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
                  onClick={() => setPreviewImageUrl(null)}
                >
                  <div className="relative max-h-[90vh] max-w-[90vw] rounded-lg bg-white p-2" onClick={(e) => e.stopPropagation()}>
                    <img src={previewImageUrl} alt="Full size evidence" className="max-h-[82vh] max-w-[85vw] rounded object-contain" />
                    <button
                      type="button"
                      onClick={() => setPreviewImageUrl(null)}
                      className="mt-2 w-full rounded bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
                    >
                      Close Preview
                    </button>
                  </div>
                </div>
              )}

              {trackedTicket.work_status && (
                <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-blue-950">
                      Work Status: {trackedTicket.work_status.replace(/_/g, ' ').toUpperCase()}
                    </span>
                    {trackedTicket.work_status_updated_at && (
                      <span className="text-slate-600 tabular-nums">
                        Updated: {formatTimestamp(trackedTicket.work_status_updated_at)}
                      </span>
                    )}
                  </div>
                  {trackedTicket.work_status_remarks && (
                    <p className="text-slate-700">Officer Remarks: {trackedTicket.work_status_remarks}</p>
                  )}
                  {trackedTicket.work_status_history && trackedTicket.work_status_history.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-blue-200/70">
                      <div className="text-[11px] font-semibold text-slate-600">Work Status History</div>
                      {trackedTicket.work_status_history.map((w) => (
                        <div key={w.entry_id} className="text-[11px] text-slate-700">
                          <span className="font-mono font-semibold uppercase">
                            {w.new_work_status.replace(/_/g, ' ')}
                          </span>{' '}
                          · {w.remarks} ({formatTimestamp(w.timestamp)})
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="text-xs text-slate-600 tabular-nums">
                {t.expectedTimelineLabel}: <strong>{trackedTicket.sla_days} {t.daysWord}</strong>
              </div>
            </div>

            <p className="text-xs text-slate-700 leading-relaxed">{trackedTicket.description}</p>

            {trackedTicket.resolution_note && (
              <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-700">
                <span className="font-semibold text-slate-900">{t.resolutionNoteLabel}:</span>{' '}
                {trackedTicket.resolution_note}
              </div>
            )}

            {trackedTicket.dispute_reason && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                <span className="font-semibold">{t.disputeLoggedLabel}:</span>{' '}
                {trackedTicket.dispute_reason}
              </div>
            )}

            {(trackedTicket.status === 'auto_resolved' ||
              trackedTicket.status === 'resolved' ||
              trackedTicket.status === 'in_progress' ||
              trackedTicket.status === 'open') && (
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap gap-2">
                  {(trackedTicket.status === 'auto_resolved' ||
                    trackedTicket.status === 'resolved') &&
                    !trackedTicket.citizen_confirmed && (
                      <button
                        type="button"
                        onClick={handleCitizenConfirm}
                        disabled={trackActionBusy}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.confirmResolutionBtn}</span>
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => setDisputeOpen((open) => !open)}
                    disabled={trackActionBusy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 whitespace-nowrap"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.disputeReopenBtn}</span>
                  </button>
                </div>

                {disputeOpen && (
                  <form onSubmit={handleCitizenDispute} className="space-y-2.5">
                    <label htmlFor="dispute-reason" className="block text-xs font-medium text-slate-700">
                      {t.disputePrompt}
                    </label>
                    <textarea
                      id="dispute-reason"
                      rows={2}
                      value={disputeReason}
                      onChange={(e) => setDisputeReason(e.target.value)}
                      placeholder={t.disputePlaceholder}
                      className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-red-600 focus:outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={trackActionBusy}
                        className="rounded-lg bg-red-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                      >
                        {trackActionBusy ? t.reopeningBtn : t.submitDisputeBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDisputeOpen(false)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                      >
                        {t.cancelBtn}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {trackFeedback && (
              <p className="text-xs font-medium text-emerald-800" role="status">
                {trackFeedback}
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-500">{t.trackEmptyHint}</p>
        )}
      </section>
    </div>
  );
}
