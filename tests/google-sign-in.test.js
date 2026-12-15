import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { OAuth2Client } from 'google-auth-library';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';

test('Google sign-in checks the flow and keeps existing email accounts separate', async (t) => {
  const db = openDatabase(':memory:');
  const server = createServer().listen(0, '127.0.0.1');
  const keys = ['AUTH_ORIGIN', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'];
  const previous = keys.map((key) => [key, process.env[key]]);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  await once(server, 'listening');
  const origin = `http://localhost:${server.address().port}`;
  process.env.AUTH_ORIGIN = origin;
  process.env.GOOGLE_CLIENT_ID = 'test.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
  server.on('request', createApp(db));
  const request = (route, headers = {}) =>
    fetch(`${origin}/api/auth${route}`, { headers, redirect: 'manual' });
  assert.deepEqual(await (await request('/options')).json(), { passkey: true, google: true });

  const subject = 'google-reader';
  const email = 'reader@example.test';
  let nonce;
  let proof;
  const exchange = t.mock.method(
    OAuth2Client.prototype,
    'getToken',
    async ({ code, codeVerifier }) => {
      assert.equal(code, 'google-code');
      assert.equal(createHash('sha256').update(codeVerifier).digest('base64url'), proof);
      return { tokens: { id_token: 'test-id-token' } };
    },
  );
  const identity = { sub: subject, email, email_verified: true, name: 'Bạn đọc' };
  t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async ({ audience, idToken }) => {
    assert.equal(audience, process.env.GOOGLE_CLIENT_ID);
    assert.equal(idToken, 'test-id-token');
    return { getPayload: () => ({ ...identity, nonce }) };
  });

  async function startGoogle() {
    const start = await request('/google/start');
    assert.equal(start.status, 302);
    const redirect = new URL(start.headers.get('location'));
    assert.equal(redirect.hostname, 'accounts.google.com');
    assert.equal(redirect.searchParams.get('redirect_uri'), `${origin}/api/auth/google/callback`);
    assert.equal(redirect.searchParams.get('code_challenge_method'), 'S256');
    proof = redirect.searchParams.get('code_challenge');
    nonce = redirect.searchParams.get('nonce');
    const state = redirect.searchParams.get('state');
    const cookie = start.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly; SameSite=Lax/);
    return {
      callback: `/google/callback?state=${state}&code=google-code`,
      cookie: cookie.split(';')[0],
    };
  }

  const flow = await startGoogle();
  assert.equal(
    (await request(flow.callback)).headers.get('location'),
    '/tai-khoan?authError=google',
  );
  assert.equal(exchange.mock.callCount(), 0);
  const signedIn = await request(flow.callback, { cookie: flow.cookie });
  assert.equal(signedIn.headers.get('location'), '/tai-khoan');
  const session = signedIn.headers
    .getSetCookie()
    .find((header) => header.startsWith('book_session='));
  assert.ok(session);
  const me = await request('/me', { cookie: session.split(';')[0] });
  assert.deepEqual(await me.json(), {
    id: db.prepare('SELECT user_id FROM google_identities WHERE subject=?').get(subject).user_id,
    name: identity.name,
    email,
    role: 'customer',
    hasPassword: false,
  });
  assert.equal(
    (await request(flow.callback, { cookie: flow.cookie })).headers.get('location'),
    '/tai-khoan?authError=google',
  );
  assert.equal(exchange.mock.callCount(), 1);

  const invalidNonce = await startGoogle();
  nonce = 'different-nonce';
  assert.equal(
    (await request(invalidNonce.callback, { cookie: invalidNonce.cookie })).headers.get('location'),
    '/tai-khoan?authError=google',
  );

  identity.sub = 'other-google-account';
  const duplicate = await startGoogle();
  const blocked = await request(duplicate.callback, { cookie: duplicate.cookie });
  assert.equal(blocked.headers.get('location'), '/tai-khoan?authError=email');
  assert.equal(db.prepare('SELECT count(*) AS total FROM users').get().total, 1);
});
