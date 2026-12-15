import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';
import { hash } from '../server/auth.js';
import express from 'express';
import { passwordResetRoutes } from '../server/routes/password-reset.js';
import { mailFailureSummary } from '../server/services/mail-errors.js';

test('mail diagnostics identify the SMTP stage without exposing raw provider responses', () => {
  for (const code of ['EAUTH', 'ETIMEDOUT', 'ETLS', 'EENVELOPE', 'EMESSAGE']) {
    const summary = mailFailureSummary({
      code,
      responseCode: 550,
      command: 'DATA',
      message: 'secret-password',
      response: 'private@example.test secret-token',
    });
    assert.ok(summary.includes(code));
    assert.match(summary, /550/);
    assert.doesNotMatch(summary, /secret|private@example/);
  }
  assert.match(
    mailFailureSummary({ code: 'secret', command: 'secret', responseCode: 'secret' }),
    /UNKNOWN/,
  );
  assert.doesNotMatch(
    mailFailureSummary({ code: 'secret', command: 'secret', responseCode: 'secret' }),
    /secret/,
  );
});

test('failed email delivery invalidates the reset link and logs only safe diagnostics', async (t) => {
  const db = openDatabase(':memory:');
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
    'reader',
    'Reader',
    'reader@example.test',
    'unused',
    'customer',
    new Date().toISOString(),
  );
  const logs = t.mock.method(console, 'error', () => {});
  const app = express();
  app.use(express.json());
  app.use(
    passwordResetRoutes(
      db,
      {
        SMTP_HOST: 'example.test',
        SMTP_FROM: 'store@example.test',
        PUBLIC_APP_URL: 'https://store.example.test',
      },
      () => ({
        sendMail: async () => {
          throw Object.assign(new Error('private-password'), {
            code: 'EENVELOPE',
            responseCode: 550,
            command: 'RCPT TO',
            response: 'reader@example.test',
          });
        },
      }),
    ),
  );
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const request = (email) =>
    fetch(`http://127.0.0.1:${server.address().port}/password-reset/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
  const known = await request('reader@example.test'),
    unknown = await request('unknown@example.test');
  assert.equal(known.status, 202);
  assert.deepEqual(await known.json(), await unknown.json());
  assert.equal(db.prepare('SELECT count(*) n FROM password_resets').get().n, 0);
  const diagnostic = JSON.stringify(logs.mock.calls.map((call) => call.arguments));
  assert.match(diagnostic, /EENVELOPE.*550.*RCPT TO/);
  assert.doesNotMatch(diagnostic, /private-password|reader@example/);
});

test('recovery email uses one-time links, masks unknown accounts and prevents rapid resend', async (t) => {
  const db = openDatabase(':memory:');
  const mail = [];
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
    'mail-reader',
    'Reader',
    'reader@example.test',
    await bcrypt.hash('OriginalPassword8', 4),
    'customer',
    new Date().toISOString(),
  );
  const app = express();
  app.use(express.json());
  app.use(
    passwordResetRoutes(
      db,
      {
        SMTP_HOST: 'example.test',
        SMTP_FROM: 'store@example.test',
        PUBLIC_APP_URL: 'https://store.example.test',
      },
      () => ({
        sendMail: async (message) => {
          mail.push(message);
        },
      }),
    ),
  );
  app.use((error, req, res, next) =>
    res.status(error.status || 400).json({ message: error.message }),
  );
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const post = (path, body) =>
    fetch(`http://127.0.0.1:${server.address().port}/password-reset/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const known = await post('request', { email: ' Reader@example.test ' });
  const unknown = await post('request', { email: 'nobody@example.test' });
  assert.equal(known.status, 202);
  assert.deepEqual(await known.json(), await unknown.json());
  assert.equal(mail.length, 1);
  assert.equal(mail[0].to, 'reader@example.test');
  const token = new URLSearchParams(
    new URL(mail[0].text.match(/https:\/\/\S+/)[0]).hash.slice(1),
  ).get('token');
  assert.equal(db.prepare('SELECT token_hash FROM password_resets').get().token_hash, hash(token));
  assert.equal((await post('validate', { token })).status, 200);
  assert.equal((await post('request', { email: 'reader@example.test' })).status, 202);
  assert.equal(mail.length, 1);
  assert.equal((await post('confirm', { token, password: 'OriginalPassword8' })).status, 400);
  db.prepare('UPDATE password_resets SET requested_at=?').run(Date.now() - 61000);
  assert.equal((await post('request', { email: 'reader@example.test' })).status, 202);
  assert.equal(mail.length, 2);
  assert.equal((await post('validate', { token })).status, 400);
  assert.equal((await post('request', { email: 'reader@example.test' })).status, 429);
});

test('admin recovery preserves the stronger password requirement', async (t) => {
  const db = openDatabase(':memory:');
  const token = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
    'admin',
    'Admin',
    'admin@example.test',
    await bcrypt.hash('OriginalPassword12', 4),
    'admin',
    new Date().toISOString(),
  );
  db.prepare('INSERT INTO password_resets VALUES (?,?,?,?)').run(
    hash(token),
    'admin',
    Date.now() + 60000,
    Date.now(),
  );
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const post = (path, body) =>
    fetch(`http://127.0.0.1:${server.address().port}/api/auth/password-reset/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  assert.equal((await (await post('validate', { token })).json()).minLength, 12);
  assert.equal((await post('confirm', { token, password: 'Short123' })).status, 400);
  assert.equal((await post('confirm', { token, password: 'ChangedPassword12' })).status, 200);
  assert.equal((await post('validate', { token })).status, 400);
});

test('reset links expire and can only be used once, and reset revokes old login sessions', async (t) => {
  const db = openDatabase(':memory:');
  const userId = 'reset-reader';
  const original = await bcrypt.hash('ReaderInitial8', 4);
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
    userId,
    'Reader',
    'reader@example.test',
    original,
    'customer',
    new Date().toISOString(),
  );
  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  const insert = db.prepare('INSERT OR REPLACE INTO password_resets VALUES (?,?,?,?)');
  insert.run(hash(token), userId, now - 1, now - 1000);
  const cookie = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(cookie), userId, now + 60_000);
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const reset = () =>
    fetch('http://127.0.0.1:' + server.address().port + '/api/auth/password-reset/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: 'book_session=' + cookie },
      body: JSON.stringify({ token, password: 'DifferentPassword12' }),
    });
  assert.equal((await reset()).status, 400);
  insert.run(hash(token), userId, now + 60_000, now);
  const result = await reset();
  assert.equal(result.status, 200);
  assert.match(result.headers.get('set-cookie'), /book_session=;/);
  assert.equal(
    await bcrypt.compare(
      'DifferentPassword12',
      db.prepare('SELECT password_hash FROM users WHERE id=?').get(userId).password_hash,
    ),
    true,
  );
  assert.equal(
    db.prepare('SELECT COUNT(*) AS count FROM sessions WHERE user_id=?').get(userId).count,
    0,
  );
  assert.equal((await reset()).status, 400);
});

test('six-digit recovery codes are disabled after five wrong attempts even across API restarts; legacy codes still work', async (t) => {
  const db = openDatabase(':memory:');
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
    'reader',
    'Reader',
    'reader@example.test',
    await bcrypt.hash('OriginalPassword8', 4),
    'customer',
    new Date().toISOString(),
  );
  db.prepare('INSERT INTO password_recovery_codes(user_id,code_hash) VALUES (?,?)').run(
    'reader',
    await bcrypt.hash('001234', 4),
  );
  let server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const recover = (code) =>
    fetch(`http://127.0.0.1:${server.address().port}/api/auth/password-reset/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reader@example.test', code, password: 'DifferentPassword9' }),
    });
  for (let index = 0; index < 3; index++) assert.equal((await recover('999999')).status, 400);
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  for (let index = 0; index < 2; index++) assert.equal((await recover('999999')).status, 400);
  assert.equal(db.prepare('SELECT count(*) n FROM password_recovery_codes').get().n, 0);
  assert.equal((await recover('001234')).status, 400);
  const legacy = 'ABCDEF0123456789'.repeat(2);
  db.prepare('INSERT INTO password_recovery_codes(user_id,code_hash) VALUES (?,?)').run(
    'reader',
    hash(legacy),
  );
  assert.equal((await recover(legacy)).status, 200);
});

test('a backup code requires the current password to generate and can recover without email access', async (t) => {
  const db = openDatabase(':memory:');
  const email = 'unreachable@example.test';
  const password = 'OriginalPassword8';
  const cookie = 'book_session=' + randomBytes(32).toString('hex');
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
    'reader',
    'Reader',
    email,
    await bcrypt.hash(password, 4),
    'customer',
    new Date().toISOString(),
  );
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(
    hash(cookie.slice(13)),
    'reader',
    Date.now() + 60_000,
  );
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const post = (path, body, session) =>
    fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(session ? { Cookie: session } : {}) },
      body: JSON.stringify(body),
    });
  const generate = (value) => post('/account/recovery-code', { password: value }, cookie);
  assert.equal((await post('/account/recovery-code', { password })).status, 401);
  assert.equal((await generate('wrong')).status, 400);
  const first = await (await generate(password)).json();
  assert.match(first.code, /^[0-9]{6}$/);
  const next = await (await generate(password)).json();
  const saved = await (
    await fetch(base + '/account/recovery-code', { headers: { Cookie: cookie } })
  ).json();
  assert.deepEqual(saved, { configured: true });
  assert.ok(
    await bcrypt.compare(
      next.code,
      db.prepare('SELECT code_hash FROM password_recovery_codes').get().code_hash,
    ),
  );
  const recover = (code, address = email) =>
    post('/auth/password-reset/confirm', { email: address, code, password: 'ReplacedPassword9' });
  assert.equal((await recover(first.code)).status, 400);
  assert.equal((await recover(next.code, 'other@example.test')).status, 400);
  assert.equal((await recover(next.code.toLowerCase())).status, 200);
  assert.equal((await recover(next.code)).status, 400);
  assert.equal(db.prepare('SELECT COUNT(*) count FROM sessions').get().count, 0);
  assert.ok(
    await bcrypt.compare(
      'ReplacedPassword9',
      db.prepare('SELECT password_hash FROM users').get().password_hash,
    ),
  );
});
