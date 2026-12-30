# Installation and demonstration

## Requirements

- Node.js 20 or newer (the lockfile resolves `@google/genai` 2.32.0).
- Existing JanSetu dependencies from `package.json`.
- A server-side `GEMINI_API_KEY` with access to the configured Gemini text and TTS models.

No new npm dependency is required.

## Configure

Copy the relevant values from `.env.example` to the server environment:

```dotenv
GEMINI_API_KEY=your_server_side_key
GEMINI_CHAT_MODEL=gemini-3.5-flash-lite
GEMINI_CHAT_TTS_MODEL=gemini-3.8-flash-tts
GEMINI_LIVE_MODEL=gemini-live-1
```

Model IDs can be changed with these server variables. Never put `GEMINI_API_KEY` in a `VITE_` variable or frontend bundle. The speech endpoint returns generated audio to the current browser session only.

## Run the project

```bash
npm ci
npm run dev
```

Open the Vite/Express app shown in the terminal, then use the **Ask JanSetu AI** button at the lower right. Try an English question, a Hindi follow-up, then a Marathi question in the same conversation. Select **Live**, allow microphone access, and speak naturally. Gemini Live streams speech and transcripts both ways, detects pauses, and accepts interruptions. Select **Stop live** to end the session. The microphone button remains available for recorded voice messages.

If Gemini is not configured or the Live model is unavailable to the API key, the Live control shows an error and the recorded voice/text modes remain available. The core project continues to use its current `.env` and deployment configuration.

## Checks

```bash
npx tsx --test server/ai-chatbot/*.test.ts
npm run lint
npm run build
```

`npm test` is not defined by the current project. The chatbot tests inject mocked transcriber, chat, and speech functions, so they do not call Gemini or incur API charges.
