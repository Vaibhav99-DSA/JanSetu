import type { ChatContext, ChatGenerator, ChatMessageInput, ChatReply } from './types';
import { JANSETU_AI_SYSTEM_INSTRUCTIONS } from './systemInstructions';

export async function runChatConversation(params: {
  message: string;
  history: ChatMessageInput[];
  context: ChatContext;
  generate: ChatGenerator;
}): Promise<ChatReply> {
  const message = params.message.trim();
  if (!message) throw new Error('Enter a message to continue.');
  const conversation = [
    ...params.history.slice(-10).map((item) => ({ role: item.role, text: item.text.slice(0, 3000) })),
    { role: 'user' as const, text: message },
  ];
  const result = await params.generate({
    systemInstructions: JANSETU_AI_SYSTEM_INSTRUCTIONS,
    conversation,
    context: params.context,
  });
  return { language: result.language, text: result.reply.trim(), model: result.model };
}
