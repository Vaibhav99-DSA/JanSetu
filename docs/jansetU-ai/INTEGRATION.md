# Integration notes

## Frontend

`ChatWidget` is mounted once in `src/App.tsx`, outside the citizen/officer page switch, so it is available in both authenticated experiences. It uses the current officer token helper and sends citizen cookies with `credentials: include`.

The conversation is held in React state. Requests carry at most the last 12 turns. Clearing the conversation resets that state; reloading the page removes it. Audio is kept in memory as base64 only while the widget is mounted.

Each user message has a **Review as complaint** action. It uses the existing intake-draft API, shows the extracted category, area, and description, accepts corrections, and submits only after the citizen confirms anonymous registration. The receipt and private tracking code are shown in the chat for the current browser session.

## Backend

`server.ts` provides text chat, recorded voice, and Live credential POST routes. `resolveChatIdentity()` verifies the existing officer bearer token and citizen session cookie on the server. Frontend role values are never accepted.

`contextProvider.ts` depends on the `ChatContextSource` interface rather than the concrete store. `jansetuContextAdapter.ts` connects that reusable boundary to the existing store's active categories, departments, policy summary, and complaint read methods. Citizen requests receive only their own ticket summaries. Officer requests receive a minimal complaint summary only when the message contains a matching tracking reference. Anonymous requests receive public platform context only. No admin role exists in the current auth implementation.

`runChatConversation()` is the shared text-and-audio conversation engine. Text requests enter it directly. Voice requests first call the existing `transcribeVoiceAudio()`, then enter the same engine, then pass its exact reply to Gemini speech generation.

Live voice uses `POST /api/ai/live-token`. The backend determines the session role, builds authorized context, and returns a one-use, config-locked ephemeral token for the selected Gemini Live model. The browser uses that token with `@google/genai` and never receives `GEMINI_API_KEY`. The Live session runs with automatic VAD, native speech output, and input/output transcription. New Live sessions are rate-limited.

## Security and limits

- Chat and audio are rate-limited by source IP.
- Message history has a 12-turn limit, message text has length limits, and audio has a 2 MiB body limit.
- The browser stops recording at 60 seconds. Server-side byte and MIME checks still apply if a client bypasses the UI.
- Gemini requests have a 25-second timeout.
- Conversation text and recordings are not stored in the database.
- Context omits citizen identity and raw complaint narratives.
- The model cannot call tools or mutate complaint records. Complaint submission is a separate UI action that uses the existing anonymous submission route after user confirmation.

## Reuse interface

The frontend boundary is `sendChatText()` / `sendChatVoice()` in `src/components/ai-chatbot/api.ts`. A host application can retain the widget while adapting those calls to its own routes.

The backend boundary is `runChatConversation()` plus `runVoiceConversation()`. Supply a `ChatContext`, conversation history, and optional generator/transcriber/speech functions. For a different application, replace `provideChatContext()` with a server-side adapter that verifies session identity and returns only authorized, minimal facts.
