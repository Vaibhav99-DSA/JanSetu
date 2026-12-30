import assert from 'node:assert/strict';
import test from 'node:test';
import { runVoiceConversation } from './voiceService';

test('voice transcript uses the shared conversation engine and the reply text is passed to speech', async () => {
  let spokenText = '';
  let spokenLanguage = '';
  let contextMessage = '';
  const result = await runVoiceConversation({
    audioBase64: 'ZmFrZQ==',
    audioMimeType: 'audio/webm',
    history: [{ role: 'assistant', text: 'नमस्कार' }],
    context: (message) => { contextMessage = message; return { role: 'citizen', facts: {} }; },
    ai: {
      transcribeAudio: async () => ({ transcript: 'माझा अर्ज कुठे आहे?', language: 'mr', model: 'mock-transcribe', latencyMs: 1 }),
      generateChatReply: async ({ conversation }) => {
        assert.equal(conversation.at(-1)?.text, 'माझा अर्ज कुठे आहे?');
        return { language: 'mr', reply: 'तुमच्या अर्जाची माहिती येथे उपलब्ध नाही.', model: 'mock-chat' };
      },
      generateSpeech: async (text, language) => {
        spokenText = text;
        spokenLanguage = language;
        return { audioBase64: 'YXVkaW8=', audioMimeType: 'audio/wav', model: 'mock-tts' };
      },
    },
  });
  assert.equal(contextMessage, 'माझा अर्ज कुठे आहे?');
  assert.equal(result.transcript, 'माझा अर्ज कुठे आहे?');
  assert.equal(result.reply, spokenText);
  assert.equal(result.replyLanguage, spokenLanguage);
  assert.equal(result.audioBase64, 'YXVkaW8=');
});

test('speech failure preserves the text answer and transcript', async () => {
  const result = await runVoiceConversation({
    audioBase64: 'ZmFrZQ==',
    audioMimeType: 'audio/webm',
    history: [],
    context: { role: 'guest', facts: {} },
    ai: {
      transcribeAudio: async () => ({ transcript: 'Track my complaint', language: 'en', model: 'mock', latencyMs: 1 }),
      generateChatReply: async () => ({ language: 'en', reply: 'Enter your reference number in Track Complaint.', model: 'mock' }),
      generateSpeech: async () => { throw new Error('TTS unavailable'); },
    },
  });
  assert.equal(result.transcript, 'Track my complaint');
  assert.equal(result.reply, 'Enter your reference number in Track Complaint.');
  assert.equal(result.audioError, 'Speech generation is unavailable.');
});
