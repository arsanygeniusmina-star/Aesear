# ARSEAR — Voice-First Physical AI Companion Robot

ARSEAR is a voice-first AI companion robot brain designed to run on an Android smartphone placed inside a physical humanoid cardboard body, hearing through an external microphone and speaking through an external Bluetooth speaker.

Created by **Arsany**.

## Architecture

- **Brain & Identity (`src/core/identity.ts`, `src/core/personality.ts`)**: Permanent identity, creator recognition (Arsany), cardboard/smartphone construction knowledge, and dynamic age calculation from the configurable creation date. Automatic routing between **Friend** (casual conversation) and **Scientist** (evidence-based STEM education) plus manual overrides.
- **Spoken Command Engine (`src/core/commands.ts`)**: Natural-language command parsing for switching between the four voices, toggling Friend/Scientist/Auto personalities, controlling playback (stop, repeat, speed, volume), and querying active robot status.
- **Voice Input / STT (`src/services/sttService.ts`)**: Web Speech API (`SpeechRecognition`) with microphone permission handling, `echoCancellation` / `noiseSuppression`, pause detection, and half-duplex suspension during playback so ARSEAR does not hear its own Bluetooth speaker output. Includes a manual text input fallback.
- **Voice Output / TTS (`src/server/ttsService.ts`, `src/services/audioPlayerService.ts`)**:
  - Preferred provider: **Fish Audio** (`POST https://api.fish.audio/v1/tts`) with live voice catalog discovery (`GET https://api.fish.audio/model`) and verified public voice model IDs for all four profiles: **Energetic Male** (American), **Brian British** (British), **Abby: English Woman (US)** (American), and **British Woman Accent** (British). The default model is `s2.1-pro-free`; switch to a paid model only when the account has access and the operator deliberately chooses it.
  - Fallback provider: Browser `speechSynthesis` with accent (`en-US`/`en-GB`) and gender voice matching.
  - Cardboard Enclosure Clarity EQ: Optional Web Audio `BiquadFilterNode` high-pass (130Hz) + vocal presence boost (2.8kHz) + `DynamicsCompressorNode`.
- **Modular AI Engine (`src/server/aiService.ts`, `src/server/secretStore.ts`)**: Server-side streaming SSE integration for **OpenRouter**, **NVIDIA NIM API**, and **Google Gemini** (`@google/genai`). Private API keys remain strictly on the server.
- **Firebase Cloud Firestore & Automatic Adaptive Memory (`src/firebase/firestoreService.ts`, `src/core/memoryPipeline.ts`)**: Signs in operators via Google Auth (`signInWithPopup`), extracts preferences, interests, ongoing projects, conversational context, and adaptive explanation styles, filters out passwords/secrets/tokens, deduplicates, and persists profiles, settings, voices, conversations, messages, memories, and error logs in **Cloud Firestore** secured by `firestore.rules`.
- **Android PWA (`vite.config.ts`)**: Installable standalone PWA with offline interface caching.

## Required Credentials & Environment Setup

Copy `.env.example` or configure secrets in your environment:

- `OPENROUTER_API_KEY` or `NVIDIA_API_KEY` or `GEMINI_API_KEY`: Required for conversational AI responses (can also be entered securely in the **AI Brain** UI tab, which stores keys server-side).
- `FISH_AUDIO_API_KEY`: Recommended for Fish Audio neural TTS voices (can also be saved in **Voice Studio**).
- **Firebase (`firebase-applet-config.json` & `firestore.rules`)**: Provisioned automatically with Google Sign-In and Cloud Firestore persistence.

## Running Locally

```bash
npm install
npm run dev
```

Run core unit tests, security rules tests, and ESLint security audit:

```bash
npx --yes tsx --test src/core/core.test.ts firestore.rules.test.ts
npx eslint firestore.rules
```

## Physical Android & Bluetooth Setup Notes

1. Pair the external Bluetooth speaker in Android Settings before launching ARSEAR; Android routes browser Web Audio and SpeechSynthesis output to the active Bluetooth A2DP sink.
2. Tap **Install App** (or Chrome's Add to Home Screen) to run ARSEAR as a standalone PWA.
3. Because mobile browsers suspend background microphone capture when the screen locks, keep the smartphone screen awake inside the cardboard enclosure during active sessions, or wrap the web app in Capacitor with an Android Foreground Service and `AudioManager` for unattended background listening.
