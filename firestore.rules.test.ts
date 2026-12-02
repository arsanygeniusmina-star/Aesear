import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';

/**
 * Security Rules Structural & Dirty-Dozen Contract Verification Suite.
 * Verifies that firestore.rules enforces every Phase 0 invariant,
 * Eight-Pillar guard, and Dirty Dozen rejection condition.
 */

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesText = fs.readFileSync(rulesPath, 'utf8');

test('Dirty Dozen #1 & #12: Default deny catch-all and strict owner-scoped list enforcement', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2'/);
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
  assert.doesNotMatch(rulesText, /allow list:\s*if isSignedIn\(\);/);
  assert.match(rulesText, /resource\.data\.userId\s*==\s*request\.auth\.uid/);
});

test('Guest sessions are accepted while every user document remains UID-scoped', () => {
  assert.match(rulesText, /function isOwner\\(userId\\)/);
  assert.match(rulesText, /request\\.auth\\.uid\\s*==\\s*userId/);
  assert.match(rulesText, /data\\.userId\\s*==\\s*userId/);
  assert.doesNotMatch(rulesText, /email_verified/);
});

test('Dirty Dozen #4: Strict key allowlisting on create and affectedKeys on update', () => {
  assert.match(rulesText, /data\.keys\(\)\.hasAll\(/);
  assert.match(rulesText, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesText, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(/);
});

test('Dirty Dozen #5 & #6: Server timestamp enforcement and immutable createdAt/userId', () => {
  assert.match(rulesText, /incoming\(\)\.createdAt\s*==\s*request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
  assert.match(rulesText, /incoming\(\)\.createdAt\s*==\s*existing\(\)\.createdAt/);
  assert.match(rulesText, /incoming\(\)\.userId\s*==\s*existing\(\)\.userId/);
});

test('Dirty Dozen #7 & #8: ID poisoning regex and string size bounds on every string field', () => {
  assert.match(rulesText, /function isValidId\(id\)/);
  assert.ok(rulesText.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')"));
  assert.match(rulesText, /data\.content\.size\(\)\s*<=\s*1000/);
  assert.match(rulesText, /data\.content\.size\(\)\s*<=\s*8000/);
});

test('Dirty Dozen #9 & #10: Numeric bounds and strict enum allowlists', () => {
  assert.match(rulesText, /data\.masterVolume\s*>=\s*0\.05\s*&&\s*data\.masterVolume\s*<=\s*1\.2/);
  assert.match(rulesText, /data\.speechSpeed\s*>=\s*0\.5\s*&&\s*data\.speechSpeed\s*<=\s*2\.0/);
  assert.ok(rulesText.includes("v in ['american_male', 'british_male', 'american_female', 'british_female']"));
  assert.match(rulesText, /p is string && p == 'nvidia'/);
  assert.ok(rulesText.includes("c in ['preference', 'interest', 'project', 'context', 'adaptive_behavior']"));
});

test('Dirty Dozen #11: Master Gate parent verification for nested messages', () => {
  assert.match(rulesText, /existsAfter\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\/conversations\/\$\(conversationId\)\)/);
  assert.match(rulesText, /getAfter\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\/conversations\/\$\(conversationId\)\)\.data\.userId\s*==\s*request\.auth\.uid/);
});


test('Current Firestore seed contract: rules match the active profile and voice payloads', () => {
  const settingsValidator = rulesText.split('function isValidAppSettings')[1]?.split('function isValidVoiceProfile')[0] ?? '';
  const voiceValidator = rulesText.split('function isValidVoiceProfile')[1]?.split('function isValidAIConfig')[0] ?? '';

  assert.ok(settingsValidator.length > 0, 'app settings validator exists');
  assert.ok(voiceValidator.length > 0, 'voice profile validator exists');
  assert.doesNotMatch(settingsValidator, /ttsFallbackEnabled/);
  assert.doesNotMatch(voiceValidator, /data\.provider|data\.browserVoiceHint/);

  // Legacy OpenRouter/Gemini configuration documents can be removed by their authenticated owner.
  assert.match(
    rulesText,
    /allow delete: if isValidId\(userId\) && isValidId\(providerId\) && isOwner\(userId\);/
  );
});
