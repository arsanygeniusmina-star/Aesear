import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addLocalMessage,
  createLocalConversation,
  initializeLocalWorkspace,
  subscribeLocalMessages,
  subscribeLocalWorkspace,
} from './localWorkspaceService.ts';

test('initializes a local workspace without network services', async () => {
  await initializeLocalWorkspace('local-test', 'nvidia');

  let capturedSettings: { activeAiProvider: string } | undefined;
  let capturedVoices: unknown[] = [];
  let capturedConversations: Array<{ id: string; title: string }> = [];

  const unsubscribe = subscribeLocalWorkspace('local-test', {
    onSettings: (value) => { capturedSettings = value; },
    onVoiceProfiles: (value) => { capturedVoices = value; },
    onAIConfigs: () => undefined,
    onConversations: (value) => { capturedConversations = value; },
    onMemories: () => undefined,
    onErrorLogs: () => undefined,
  });

  assert.equal(capturedSettings?.activeAiProvider, 'nvidia');
  assert.equal(capturedVoices.length, 4);
  assert.ok(capturedConversations.length >= 1);
  unsubscribe();
});

test('persists conversation messages in local browser storage', async () => {
  const conversationId = await createLocalConversation('local-test', 'Local persistence test');
  await addLocalMessage('local-test', {
    conversationId,
    role: 'user',
    content: 'Remember this locally.',
  });

  let messages: Array<{ role: string; content: string }> = [];
  const unsubscribe = subscribeLocalMessages('local-test', conversationId, (value) => {
    messages = value;
  });

  assert.equal(messages.length, 1);
  assert.equal(messages[0].role, 'user');
  assert.equal(messages[0].content, 'Remember this locally.');
  unsubscribe();
});
