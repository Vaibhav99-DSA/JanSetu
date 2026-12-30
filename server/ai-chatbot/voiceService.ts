import type { ChatContext, ChatbotAIAdapter, ChatMessageInput } from './types';
import { runChatConversation } from './conversationService';

export async function runVoiceConversation(params: {
  audioBase64: string;
  audioMimeType: string;
  history: ChatMessageInput[];
  context: ChatContext | ((transcript: string) => ChatContext);
  ai: ChatbotAIAdapter;
}): Promise<{
  transcript: string;
  transcriptLanguage: 'en' | 'hi' | 'mr';
  replyLanguage: 'en' | 'hi' | 'mr';
  reply: string;
  audioBase64?: string;
  audioMimeType?: string;
  audioError?: string;
  model: string;
}> {
  const transcriptResult = await params.ai.transcribeAudio({
    audioBase64: params.audioBase64,
    audioMimeType: params.audioMimeType,
  });
  const context = typeof params.context === 'function'
    ? params.context(transcriptResult.transcript)
    : params.context;
  const answer = await runChatConversation({
    message: transcriptResult.transcript,
    history: params.history,
    context,
    generate: params.ai.generateChatReply,
  });
  try {
    const spoken = await params.ai.generateSpeech(answer.text, answer.language);
    return {
      transcript: transcriptResult.transcript,
      transcriptLanguage: transcriptResult.language,
      replyLanguage: answer.language,
      reply: answer.text,
      audioBase64: spoken.audioBase64,
      audioMimeType: spoken.audioMimeType,
      model: answer.model,
    };
  } catch {
    return {
      transcript: transcriptResult.transcript,
      transcriptLanguage: transcriptResult.language,
      replyLanguage: answer.language,
      reply: answer.text,
      audioError: 'Speech generation is unavailable.',
      model: answer.model,
    };
  }
}
