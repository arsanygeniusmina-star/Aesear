# ARSEAR — Voice-First Physical AI Companion

ARSEAR is a voice-first companion designed to run on an Android phone inside a cardboard robot body. Conversations, settings, voice profiles, and long-term memories are stored locally in the browser using versioned `localStorage` keys. ARSEAR does not use a database, user accounts, or cloud synchronization.

## Fixed AI architecture

There are exactly three external AI/audio services:

- **NVIDIA NIM — language-model brain.** The default model is `nvidia/nemotron-3.5-lightning-30b-a3b`. The server streams responses through NVIDIA's OpenAI-compatible Chat Completions endpoint.
- **Groq Whisper — speech-to-text.** The phone captures a short utterance with MediaRecorder, detects the pause after speech, and uploads the audio to the server using `whisper-large-v3-turbo`.
- **Fish Audio — text-to-speech.** Generated speech uses the selected saved voice reference. Browser speech synthesis is not used as a fallback.

## Local data

Application data is saved in this browser profile. It survives normal page reloads but does not sync to another device or browser profile. Clearing browser storage can remove saved conversations and settings. Users should export a backup before clearing browser data or switching devices.

API keys are server-side only. They are never placed in browser JavaScript or stored in local browser storage.

## Required environment variables

Set these in the Vercel project or local server environment:

- `NVIDIA_API_KEY` — required for the language-model brain.
- `GROQ_API_KEY` — required for microphone transcription.
- `FISH_AUDIO_API_KEY` — required for spoken responses.
- `NVIDIA_API_BASE_URL` — optional; defaults to `https://integrate.api.nvidia.com/v1`.
- `NVIDIA_MODEL` — optional; defaults to `nvidia/nemotron-3.5-lightning-30b-a3b`.

On Vercel, add the three required keys under Project Settings → Environment Variables and redeploy. Keys entered through the local-development UI are not persisted by Vercel serverless functions.

## Speech pipeline

1. Android Chrome requests microphone permission on the first voice activation.
2. The browser records the user's utterance and stops after about 1.35 seconds of silence (with a 25-second maximum segment).
3. The audio clip is sent to `/api/stt/groq`; the Groq key stays on the server.
4. The transcript enters the conversation pipeline. During processing and TTS playback, microphone capture is suspended to reduce speaker echo.
5. The response streams from NVIDIA NIM, is saved in local browser storage, then sent to Fish Audio for playback.

The Whisper implementation sends completed utterances rather than streaming partial words. This is deliberate: the Groq transcription endpoint is a file-transcription API, not a browser-side real-time streaming socket.

## Public API security

The application has no account authentication or database. Its AI/audio API endpoints are therefore public and protected with request validation, payload limits, timeouts, and best-effort IP-based rate limits. Serverless instances may not share in-memory rate-limit state; configure NVIDIA, Groq, and Fish Audio usage/spending limits as an additional safeguard. Keep provider keys in server environment variables.

## Run locally

Install dependencies and start the development server:

    npm install
    npm run dev

Copy `.env.example` to `.env` and provide the three required keys. Do not commit `.env` or any server-secrets file.

## Android notes

Use the HTTPS deployment in Chrome and grant microphone permission. Keep the phone awake during active listening; mobile browsers can suspend microphone capture when the screen locks. Pair the Bluetooth speaker before starting ARSEAR.

## Backups

The local workspace service provides versioned export/import functions for ARSEAR JSON backups. Export your data before clearing browser storage. API keys are never included in application backups.
