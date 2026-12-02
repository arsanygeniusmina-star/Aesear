import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeUserRateLimit, requireVerifiedUser, verifyFirebaseIdToken } from './requestAuth.ts';

test('Firebase auth rejects absent and malformed bearer tokens locally', async () => {
  assert.equal(await verifyFirebaseIdToken(undefined), null);
  assert.equal(await verifyFirebaseIdToken('not-a-bearer-token'), null);
  assert.equal(await verifyFirebaseIdToken(['Basic abc']), null);
});

test('protected request helper returns 401 without a valid token', async () => {
  let statusCode = 0;
  let body: unknown;
  const response = {
    status(code: number) {
      statusCode = code;
      return { json(value: unknown) { body = value; } };
    },
    setHeader() {},
  };
  const uid = await requireVerifiedUser(undefined, response, { scope: 'auth-test', maxRequests: 1 });
  assert.equal(uid, null);
  assert.equal(statusCode, 401);
  assert.deepEqual(body, { error: 'Sign-in required.', code: 'AUTH_REQUIRED' });
});

test('sliding-window rate limits are scoped per user and report a retry delay', () => {
  const scope = 'rate-limit-unit-test-' + Date.now();
  const first = consumeUserRateLimit('user-a', scope, 2, 60_000);
  const second = consumeUserRateLimit('user-a', scope, 2, 60_000);
  const blocked = consumeUserRateLimit('user-a', scope, 2, 60_000);
  const otherUser = consumeUserRateLimit('user-b', scope, 2, 60_000);
  assert.equal(first.allowed, true);
  assert.equal(second.allowed, true);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterMs > 0);
  assert.equal(otherUser.allowed, true);
});
