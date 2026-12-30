import type { SupportedLanguage } from '../../core/types';
import { getOfficerToken, API_BASE_URL } from '../../utils/api';

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface ChatTextResult {
  language: SupportedLanguage;
  reply: string;
  model: string;
}

export interface ChatVoiceResult {
  transcript: string;
  transcriptLanguage: SupportedLanguage;
  replyLanguage: SupportedLanguage;
  reply: string;
  audioBase64?: string;
  audioMimeType?: string;
  audioError?: string;
}

export interface LiveSessionCredential {
  token: string;
  model: string;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const token = getOfficerToken();
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof payload?.error === 'string' ? payload.error : 'The request failed. Please try again.');
  }
  return payload as T;
}

export function sendChatText(message: string, history: ChatTurn[]): Promise<ChatTextResult> {
  return post('/api/ai/chat', { message, history: history.slice(-12) });
}

export function sendChatVoice(
  audioBase64: string,
  audioMimeType: string,
  history: ChatTurn[],
): Promise<ChatVoiceResult> {
  return post('/api/ai/chat/voice', {
    audioBase64,
    audioMimeType,
    history: history.slice(-12),
  });
}

export function requestLiveSessionCredential(): Promise<LiveSessionCredential> {
  return post('/api/ai/live-token', {});
}
