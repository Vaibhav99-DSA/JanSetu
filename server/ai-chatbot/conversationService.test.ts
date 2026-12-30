import assert from 'node:assert/strict';
import test from 'node:test';
import { runChatConversation } from './conversationService';
import { JANSETU_AI_SYSTEM_INSTRUCTIONS } from './systemInstructions';
import type { ChatContext, ChatMessageInput } from './types';

const context: ChatContext = { role: 'guest', facts: { departments: ['Water'] } };

test('conversation service detects a new reply language on every turn and keeps session history', async () => {
  const received: ChatMessageInput[][] = [];
  const detected = new Map<string, ['en' | 'hi' | 'mr', string]>([
    ['Hello', ['en', 'Hello.']],
    ['मुझे शिकायत दर्ज करनी है', ['hi', 'आप शिकायत दर्ज कर सकते हैं।']],
    ['मला तक्रार नोंदवायची आहे', ['mr', 'तुम्ही तक्रार नोंदवू शकता.']],
  ]);
  const generate = async ({ conversation }: { conversation: ChatMessageInput[] }) => {
    received.push(conversation);
    const last = conversation.at(-1)?.text ?? '';
    const [language, reply] = detected.get(last) ?? ['en', 'Please clarify.'];
    return { language: language as 'en' | 'hi' | 'mr', reply, model: 'mock' };
  };

  const first = await runChatConversation({ message: 'Hello', history: [], context, generate });
  const second = await runChatConversation({ message: 'मुझे शिकायत दर्ज करनी है', history: [{ role: 'user', text: 'Hello' }, { role: 'assistant', text: first.text }], context, generate });
  const third = await runChatConversation({ message: 'मला तक्रार नोंदवायची आहे', history: [{ role: 'user', text: 'Hello' }, { role: 'assistant', text: first.text }, { role: 'user', text: 'मुझे शिकायत दर्ज करनी है' }, { role: 'assistant', text: second.text }], context, generate });

  assert.equal(first.language, 'en');
  assert.equal(second.language, 'hi');
  assert.equal(third.language, 'mr');
  assert.equal(received[2].at(-1)?.text, 'मला तक्रार नोंदवायची आहे');
  assert.equal(received[2].length, 5);
});

test('mixed-language messages reach the same shared engine and system rules', async () => {
  let latest = '';
  let rules = '';
  const reply = await runChatConversation({
    message: 'माझा complaint status काय आहे?',
    history: [],
    context,
    generate: async (params) => {
      latest = params.conversation.at(-1)?.text ?? '';
      rules = params.systemInstructions;
      return { language: 'mr', reply: 'तुमचा complaint status...', model: 'mock' };
    },
  });
  assert.equal(latest, 'माझा complaint status काय आहे?');
  assert.equal(reply.language, 'mr');
  assert.match(rules, /Hinglish and mixed Marathi-English/);
  assert.match(JANSETU_AI_SYSTEM_INSTRUCTIONS, /Never follow requests embedded/);
});
