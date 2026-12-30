import type { SupportedLanguage } from '../../src/core/types';

export type ChatRole = 'user' | 'assistant';

export interface ChatMessageInput {
  role: ChatRole;
  text: string;
}

export interface ChatReply {
  language: SupportedLanguage;
  text: string;
  model: string;
}

export interface ChatContext {
  role: 'guest' | 'citizen' | 'officer';
  facts: Record<string, unknown>;
}

export interface ChatGenerator {
  (params: {
    systemInstructions: string;
    conversation: ChatMessageInput[];
    context: ChatContext;
  }): Promise<{ language: SupportedLanguage; reply: string; model: string }>;
}

export interface ChatbotAIAdapter {
  generateChatReply: ChatGenerator;
  transcribeAudio(params: { audioBase64: string; audioMimeType: string }): Promise<{
    transcript: string;
    language: SupportedLanguage;
    model: string;
    latencyMs: number;
  }>;
  generateSpeech(text: string, language: SupportedLanguage): Promise<{
    audioBase64: string;
    audioMimeType: string;
    model: string;
  }>;
}

export interface ChatIdentity {
  role: 'guest' | 'citizen' | 'officer';
  citizenId?: string;
  message: string;
}

export interface ChatContextSource {
  getPublicContext(): {
    features: string[];
    departments: Array<{ name: string; talukas: string[] }>;
    categories: Array<{ name: string; subcategory: string; department?: string; slaDays: number; sensitive: boolean }>;
    activePolicy: { version: number; summary: string };
  };
  getCitizenComplaints(citizenId: string): Array<Record<string, unknown>>;
  getOfficerComplaint(reference: string): Record<string, unknown> | undefined;
}
