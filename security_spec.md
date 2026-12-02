# ARSEAR Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Guest Ownership**: Every user document (`/users/{userId}`) and every nested resource (`settings`, `voiceProfiles`, `aiConfigs`, `memories`, `conversations`, `messages`, `errorLogs`) may only be read or written by an authenticated Firebase session whose `request.auth.uid == userId`. New visitors receive anonymous guest sessions automatically; email verification is not required.
2. **PII Isolation**: `/users/{userId}` contains `email` and `displayName`. `allow list` on `/users` is forbidden; only owner `get`/`create`/`update`/`delete` is permitted.
3. **Parent Integrity (Master Gate)**:
   - Every subcollection under `/users/{userId}` requires `/users/{userId}` to exist (`existsAfter(...)` to allow atomic initial user seeding in a single batch).
   - Every message under `/users/{userId}/conversations/{conversationId}/messages/{messageId}` requires the parent conversation `/users/{userId}/conversations/{conversationId}` to exist with `userId == request.auth.uid` (`existsAfter` + `getAfter`).
4. **No Shadow Fields**: All `create` operations enforce `keys().hasAll(...)` and `keys().hasOnly(...)`. All `update` operations enforce `incoming().diff(existing()).affectedKeys().hasOnly([...])` per named action.
5. **Temporal Integrity & Immortality**: `createdAt` must equal `request.time` on `create` and must remain immutable (`incoming().createdAt == existing().createdAt`) on `update`. `updatedAt` must equal `request.time` on `create` and `update`. `userId` and `conversationId` are immutable after creation.
6. **Secret Exclusion**: API keys (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `NVIDIA_API_KEY`, `FISH_AUDIO_API_KEY`) are never stored in any Firestore document.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Read**: User B attempts `get(/users/userA/memories/mem1)` -> `PERMISSION_DENIED`.
2. **Unauthenticated Write**: A visitor with no Firebase session attempts `set(/users/userA, ...)` -> `PERMISSION_DENIED`. A valid anonymous session may write only under its own UID.
3. **Identity Spoofing on Create**: User A writes `/users/userA/memories/mem1` with `userId: "userB"` -> `PERMISSION_DENIED`.
4. **Ghost / Shadow Field Injection**: User A creates `/users/userA` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Timestamp Forgery on Create**: User A creates memory with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
6. **Immutable Field Tampering on Update**: User A updates memory `createdAt` or `userId` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: User A writes `/users/userA/memories/${'x'.repeat(200)}` or `bad/id` -> `PERMISSION_DENIED`.
8. **Value Poisoning (Size Exhaustion)**: User A creates memory with `content` of 5,000 characters (limit 1,000) -> `PERMISSION_DENIED`.
9. **Out-of-Range Numeric Values**: User A updates settings with `masterVolume: 99` (limit 0.05..1.2) or `speechSpeed: 10` (limit 0.5..2.0) -> `PERMISSION_DENIED`.
10. **Invalid Enum Injection**: User A updates `activeAiProvider: "evil_proxy"` or memory `category: "admin_override"` -> `PERMISSION_DENIED`.
11. **Orphaned Message Creation**: User A creates a message under a non-existent `conversationId` -> `PERMISSION_DENIED`.
12. **Blanket Collection Listing**: User B runs `list` on `/users/userA/conversations` -> `PERMISSION_DENIED`.
