# API reference

All routes are served by the existing Express API. Gemini credentials remain on the server.

## `POST /api/ai/chat`

Request:

```json
{
  "message": "How can I track my complaint?",
  "history": [
    { "role": "user", "text": "Hello" },
    { "role": "assistant", "text": "Namaste!" }
  ]
}
```

`history` is optional and limited to 12 turns. Each text is limited to 3,000 characters; the current message is limited to 2,000.

Response:

```json
{
  "language": "en",
  "reply": "Enter your reference number and private tracking code in Track Complaint.",
  "model": "gemini-3.5-flash-lite"
}
```

## `POST /api/ai/chat/voice`

Request:

```json
{
  "audioBase64": "...",
  "audioMimeType": "audio/webm",
  "history": []
}
```

Supported MIME families: WebM, Ogg, WAV, MPEG audio, and MP4 audio. Encoded audio is limited to 3,000,000 base64 characters (about 2 MiB of audio).

Response:

```json
{
  "transcript": "माझी तक्रार कुठे आहे?",
  "transcriptLanguage": "mr",
  "replyLanguage": "mr",
  "reply": "तुमच्या स्वतःच्या तक्रारींची माहिती पाहण्यासाठी…",
  "audioBase64": "...",
  "audioMimeType": "audio/wav",
  "model": "gemini-3.5-flash-lite"
}
```

If speech synthesis fails after the text reply succeeds, `audioError` is returned with the transcript and reply so the text answer remains usable.

Both endpoints return `400` for invalid input, `429` when rate-limited, `503` when Gemini is not configured, and `502` for an upstream generation failure.

## `POST /api/ai/live-token`

The request body is empty. The server determines whether the session is guest, citizen, or officer from existing authentication, then embeds only that role's verified minimal context in the Live session's locked system instruction.

Response:

```json
{
  "token": "authTokens/short-lived-token",
  "model": "gemini-live-1"
}
```

The token is single-use, expires after 10 minutes, and only allows a new connection for about one minute. It is locked to audio input/output and transcript settings. The frontend must not persist it.
