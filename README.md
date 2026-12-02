# ARSEAR — Voice-First Physical AI Companion

ARSEAR is a voice-first companion designed to run on an Android phone inside a cardboard robot body. Conversations and long-term memories remain in Firebase Cloud Firestore.

## Fixed AI architecture

There are exactly three external AI/audio services:

- **NVIDIA NIM — language-model brain.** The default model is nvidia/nemotron-3.5-lightning-30b-a3b. The server streams responses through NVIDIA's OpenAI-compatible Chat Completions endpoint. Provider switching and cross-provider fallbacks are removed.
- **Groq Whisper — speech-to-text.** The phone captures a short utterance with MediaRecorder, detects the pause after speech, and uploads the audio to the server. The server sends it to Groq's transcription endpoint using whisper-large-v3-turbo.
- **Fish Audio — text-to-speech.** All generated speech is synthesized by Fish Audio using the selected saved voice reference. Browser speech synthesis is not used as a fallback.

API keys are server-side only. They are never placed in browser JavaScript or stored in Firestore.

## Required environment variables

Set these in the Vercel project or local server environment:

- NVIDIA_API_KEY — required for the language-model brain.
- GROQ_API_KEY — required for microphone transcription.
- FISH_AUDIO_API_KEY — required for spoken responses.
- NVIDIA_API_BASE_URL — optional override; defaults to https://integrate.api.nvidia.com/v1.
- NVIDIA_MODEL — optional model override; defaults to nvidia/nemotron-3.5-lightning-30b-a3b.

On Vercel, add the three required keys under Project Settings → Environment Variables, select the Production environment, and redeploy. Keys entered in the app are saved only for local development because serverless filesystems are not persistent.

## Speech pipeline

1. Android Chrome requests microphone permission on the first voice activation.
2. The browser records the user's utterance and stops after about 1.35 seconds of silence (with a 25-second maximum segment).
3. The audio clip is sent to /api/stt/groq; the Groq key stays on the server.
4. The transcript enters the conversation pipeline. During processing and TTS playback, microphone capture is suspended to reduce speaker echo.
5. The response streams from NVIDIA NIM, is saved to Firestore, then sent to Fish Audio for playback.

The Whisper implementation sends completed utterances rather than streaming partial words. This is deliberate: the Groq transcription endpoint is a file-transcription API, not a browser-side real-time streaming socket.

## Existing in-app actions

The local command handler supports saved voice switching, personality mode, volume/speed adjustments, playback stop/replay, and status queries. The assistant must not claim it has controlled physical hardware or other external services unless a real integration is added.

## Run locally

Install dependencies and start the development server:

    npm install
    npm run dev

Copy .env.example to .env and provide the three required keys. Do not commit .env or any server-secrets file.

## Android notes

Use the HTTPS deployment in Chrome and grant microphone permission. Keep the phone awake during active listening; mobile browsers can suspend microphone capture when the screen locks. Pair the Bluetooth speaker before starting ARSEAR.

## Data migration

On a user's next authenticated session, ARSEAR normalizes the active brain to NVIDIA NIM, removes legacy provider configuration documents from that user's aiConfigs collection, and retains conversations, messages, memories, voice profiles, and application settings.
