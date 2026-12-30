import {
  generateJanSetuChatReply,
  generateJanSetuSpeech,
  transcribeVoiceAudio,
} from '../gemini';
import type { ChatbotAIAdapter } from './types';

/** Reuses the Gemini client and existing voice transcription service. */
export const jansetuGeminiAdapter: ChatbotAIAdapter = {
  generateChatReply: generateJanSetuChatReply,
  transcribeAudio: transcribeVoiceAudio,
  generateSpeech: generateJanSetuSpeech,
};
