# JanSetu AI Chatbot

JanSetu AI adds a floating, multilingual text and turn-based voice assistant to the JanSetu application. It uses the project's existing Express server, Google GenAI SDK, Gemini key, authentication sessions, and grievance store.

## Features

- Text conversation in English, Hindi, Marathi, Hinglish, and mixed Marathi-English.
- Per-turn language detection by Gemini, so a user can switch language during a conversation.
- Recorded voice messages transcribed by the existing `transcribeVoiceAudio()` function.
- Spoken replies generated from the same text that appears in the chat.
- In-memory browser session history only. No chatbot message or recording is written to the database.
- Context uses public departments, categories, active policy summary, and only records permitted by the authenticated server session.
- Users can prepare an anonymous complaint from a chat message, review or update the draft, and explicitly confirm registration. The chatbot shows the real registration reference and private tracking code returned by the existing grievance API.
- The assistant never files a complaint without the user's explicit confirmation and treats messages as untrusted input.

## Files

- `src/components/ai-chatbot/ChatWidget.tsx` — floating chat and voice UI.
- `src/components/ai-chatbot/api.ts` — typed frontend API calls.
- `server/ai-chatbot/` — shared conversation, context, system instruction, voice services, and tests.
- `server/ai-chatbot/jansetuContextAdapter.ts` — JanSetu-specific bridge to the existing grievance store.
- `server/gemini.ts` — existing Gemini client plus chatbot response and speech functions.
- `server.ts` — rate-limited chat and voice API routes.

See [INSTALLATION.md](./INSTALLATION.md), [INTEGRATION.md](./INTEGRATION.md), and [API_REFERENCE.md](./API_REFERENCE.md).

## Live voice

Live voice uses Gemini Live over the browser SDK with automatic voice activity detection, native audio replies, input/output transcripts, and interruption handling. The backend verifies the current session and supplies the matching public/citizen/officer context in a one-use, configuration-locked ephemeral credential. The permanent API key remains server-side. Set `GEMINI_LIVE_MODEL` to another enabled Live model if needed.
