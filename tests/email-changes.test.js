import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import bcrypt from 'bcryptjs';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';
import { hash, GOOGLE_PASSWORD_MARKER } from '../server/auth.js';

const email = 'reader@test.example';
const newEmail = 'new@test.example';
const original = 'InitialReaderPassword';
const ownerPass = 'InitialOwnerPassword';
const password = 'NewReaderPassword';

async function setup(t) {
  const db = openDatabase(':memory:');
  const mail = [];
  const delivery = { fail: false };
  for (const id of ['owner', 'reader', 'staff', 'google']) {
    const customer = ['reader', 'google'].includes(id);
    const digest =
      id === 'google'
        ? GOOGLE_PASSWORD_MARKER
        : await bcrypt.hash(customer ? original : ownerPass, 4);
    db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
      id,
      id,
      id + '@test.example',
      digest,
      customer ? 'customer' : 'admin',
      new Date().toISOString(),
    );
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(id), id, Date.now() + 600000);
  }
  db.prepare('INSERT INTO staff_access VALUES (?,?,1)').run('staff', '["customers"]');
  const listener = createApp(
    db,
    {
      SMTP_HOST: 'test.invalid',
      SMTP_FROM: 'store@test.example',
      PUBLIC_APP_URL: 'https://shop.test',
    },
    () => ({
      sendMail: async (msg) => {
        if (delivery.fail) throw new Error('SMTP unavailable');
        mail.push(msg);
      },
    }),
  ).listen(0, '127.0.0.1');
  await once(listener, 'listening');
  t.after(async () => {
    listener.closeAllConnections();
    await new Promise((resolve) => listener.close(resolve));
    db.close();
  });
  const call = async (path, body, as) => {
    const result = await fetch(
      'http://127.0.0.1:' + listener.address().port + '/api/auth/' + path,
      {
        method: body ? 'POST' : 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(as ? { Cookie: 'book_session=' + as } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      },
    );
    return { status: result.status, data: await result.json() };
  };
  const request = async () => {
    const response = await call('recovery-support', { email, newEmail });
    assert.equal(response.status, 202);
    return response.data.receipt;
  };
  const list = async () => (await call('recovery-support', null, 'owner')).data.items;
  const current = () => db.prepare("SELECT * FROM users WHERE id='reader'").get();
  const link = () => {
    const url = new URL(mail.at(-1).text.match(/https:\/\/shop\.test\/[^\s]+/)[0]);
    return {
      kind: url.searchParams.get('method'),
      token: new URLSearchParams(url.hash.slice(1)).get('token'),
    };
  };
  return { db, delivery, mail, call, request, list, current, link };
}

test('Owner approval plus a single-use link to the new inbox are both required to recover a reader', async (t) => {
  const { db, call, request, list, mail, current, link } = await setup(t);
  const receipt = await request();
  assert.match(receipt, /^\d{8}$/);
  assert.equal((await call('recovery-support', null, 'staff')).status, 403);
  assert.equal((await call('recovery-support', null, 'reader')).status, 403);
  const [ticket] = await list();
  assert.equal(ticket.newEmail, newEmail);
  assert.equal(ticket.receipt, undefined);
  assert.equal(mail.length, 0);
  const target = 'recovery-support/' + ticket.id;
  const proof = { action: 'approve', password: ownerPass, receipt, proof: 'in_person' };
  assert.equal((await call(target, proof, 'staff')).status, 403);
  assert.equal((await call(target, { ...proof, password: 'wrong' }, 'owner')).status, 403);
  assert.equal(
    (
      await call(
        target,
        { ...proof, receipt: receipt === '00000000' ? '11111111' : '00000000' },
        'owner',
      )
    ).status,
    400,
  );
  assert.equal((await call(target, { ...proof, proof: 'callback' }, 'owner')).status, 409);
  assert.equal((await call(target, proof, 'owner')).status, 200);
  assert.equal((await call(target, proof, 'owner')).status, 409);
  assert.equal(mail.length, 1);
  assert.equal(mail[0].to, newEmail);
  assert.equal(current().email, email);
  const key = link();
  assert.equal(key.kind, 'support');
  assert.equal((await call('email-change/validate', key)).status, 200);
  assert.equal((await call('email-change/validate', { ...key, kind: 'email' })).status, 400);
  assert.equal((await call('email-change/confirm', { ...key, password: 'short' })).status, 400);
  db.prepare("INSERT INTO password_recovery_codes VALUES ('reader','x',0)").run();
  db.prepare("INSERT INTO password_resets VALUES ('token','reader',?,?)").run(
    Date.now() + 100000,
    Date.now(),
  );
  db.prepare("INSERT INTO passkeys VALUES ('key','reader','localhost',?,0,'[]','today')").run(
    Buffer.from([1]),
  );
  assert.equal((await call('email-change/confirm', { ...key, password })).status, 200);
  assert.equal((await call('email-change/confirm', { ...key, password })).status, 400);
  assert.equal(current().email, newEmail);
  assert.ok(await bcrypt.compare(password, current().password_hash));
  assert.equal(mail.at(-1).to, email);
  for (const table of [
    'password_recovery_codes',
    'password_resets',
    'passkeys',
    'sessions',
    'email_changes',
  ]) {
    assert.equal(
      db.prepare('SELECT COUNT(*) n FROM ' + table + " WHERE user_id='reader'").get().n,
      0,
    );
  }
  const logs = db.prepare('SELECT action,details FROM audit_logs ORDER BY rowid').all();
  assert.deepEqual(
    logs.map((l) => l.action),
    ['customer.recovery_requested', 'customer.recovery_approved', 'customer.recovery_completed'],
  );
  assert.ok(!JSON.stringify(logs).includes(key.token));
  assert.equal((await call('login', { email: newEmail, password })).data.id, 'reader');
});

test('Ineligible accounts receive the same response and only the owner can reject a real request', async (t) => {
  const { call, mail, list, current, request } = await setup(t);
  for (const address of [
    'owner@test.example',
    'staff@test.example',
    'google@test.example',
    'unknown@test.example',
  ]) {
    const res = await call('recovery-support', { email: address, newEmail });
    assert.equal(res.status, 202);
    assert.match(res.data.receipt, /^\d{8}$/);
  }
  assert.deepEqual(await list(), []);
  await request();
  const [ticket] = await list();
  const path = 'recovery-support/' + ticket.id;
  assert.equal((await call(path, { action: 'reject' }, 'staff')).status, 403);
  assert.equal((await call(path, { action: 'reject' }, 'owner')).status, 200);
  assert.deepEqual(await list(), []);
  assert.equal(mail.length, 0);
  assert.equal(current().email, email);
});

test('Self-service change needs the current password, a free email and an unexpired link', async (t) => {
  const { db, call, current, link } = await setup(t);
  const send = (body, as = 'reader') => call('email-change/request', body, as);
  const credentials = { newEmail, password: original };
  assert.equal((await send(credentials, 'owner')).status, 403);
  assert.equal((await send({ ...credentials, password: 'incorrect' })).status, 403);
  assert.equal((await send({ ...credentials, newEmail: 'OWNER@test.example' })).status, 409);
  assert.equal((await send(credentials)).status, 200);
  const expired = link();
  db.exec('UPDATE email_changes SET expires_at=0');
  assert.equal(
    (await call('email-change/confirm', { ...expired, password: original })).status,
    400,
  );
  assert.equal((await send(credentials)).status, 200);
  const key = link();
  assert.equal(key.kind, 'email');
  assert.equal((await call('email-change/confirm', { ...key, password: 'wrong' })).status, 403);
  assert.equal(current().email, email);
  assert.equal((await call('email-change/confirm', { ...key, password: original })).status, 200);
  assert.equal(current().email, newEmail);
  assert.ok(await bcrypt.compare(original, current().password_hash));
  assert.equal((await call('me', null, 'reader')).data, null);
  assert.equal((await call('email-change/confirm', { ...key, password: original })).status, 400);
});
test('Failed SMTP approval stays pending, password reset voids the subsequent link', async (t) => {
  const { db, call, mail, delivery, request, list, link, current } = await setup(t);
  t.mock.method(console, 'error', () => {});
  const receipt = await request();
  const [ticket] = await list();
  const approve = () =>
    call(
      'recovery-support/' + ticket.id,
      { action: 'approve', password: ownerPass, receipt, proof: 'in_person' },
      'owner',
    );
  delivery.fail = true;
  assert.equal((await approve()).status, 503);
  assert.equal((await list()).length, 1);
  assert.equal(mail.length, 0);
  delivery.fail = false;
  assert.equal((await approve()).status, 200);
  const key = link();
  db.prepare("UPDATE users SET password_hash=? WHERE id='reader'").run(
    await bcrypt.hash('different', 4),
  );
  assert.equal((await call('email-change/confirm', { ...key, password })).status, 400);
  assert.equal(current().email, email);
});

test('A newly registered destination cannot be overwritten, and a newer self-service request supersedes the first', async (t) => {
  const { db, call, link, current } = await setup(t);
  const send = () => call('email-change/request', { newEmail, password: original }, 'reader');
  await send();
  const first = link();
  await send();
  const next = link();
  assert.equal((await call('email-change/validate', first)).status, 400);
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
    'another',
    'Someone',
    newEmail,
    'unused',
    'customer',
    new Date().toISOString(),
  );
  assert.equal((await call('email-change/confirm', { ...next, password: original })).status, 409);
  assert.equal(current().email, email);
  assert.equal((await call('me', null, 'reader')).data.id, 'reader');
});
