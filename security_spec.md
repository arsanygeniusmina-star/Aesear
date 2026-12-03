# ARSEAR — Security and Data Architecture

## No database and no accounts

ARSEAR does not use Firebase, Firestore, Supabase, SQLite, IndexedDB, or any other database. It does not create user accounts or authentication sessions.

Conversations, messages, settings, voice profiles, memories, and local error history are stored in versioned browser `localStorage` keys. This storage belongs to the current browser profile on the current device. It is not encrypted application storage, does not synchronize across devices, and can be removed by clearing browser data. Do not use it for passwords, provider secrets, or other highly sensitive information.

Users should export a local backup before clearing browser data or changing devices. Import routines must validate the backup schema before replacing existing data.

## Server-side secrets

The following values must exist only in server environment variables:

- `NVIDIA_API_KEY`
- `GROQ_API_KEY`
- `FISH_AUDIO_API_KEY`

Never send complete keys to the browser, include them in logs, put them in localStorage, or bundle them into frontend assets. The local-development key-entry endpoints must reject requests on Vercel because function filesystems are not durable.

## Public API threat model

With no authentication, the AI, transcription, speech synthesis, model-test, and voice-catalog endpoints are publicly reachable. They must:

1. Validate HTTP methods and request shapes.
2. Enforce strict text and audio payload size limits.
3. Apply request timeouts.
4. Apply best-effort IP-based rate limiting.
5. Avoid returning provider secrets or sensitive internals.
6. Return consistent errors.
7. Use same-origin application requests and avoid permissive cross-origin credential behavior.

In-memory rate limits are best-effort and may not be shared between independent serverless instances. Configure provider-level rate limits and spending caps as an additional safeguard. Never treat an Origin header as authentication.

## Data sent to external AI providers

The active conversation context and selected relevant local memories are sent to NVIDIA NIM for generation. Recorded audio is sent to Groq for transcription. Generated response text and the selected voice profile are sent to Fish Audio for speech synthesis. These requests are necessary for the corresponding AI features.

The application server does not persist user conversations or memories.
