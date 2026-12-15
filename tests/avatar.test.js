import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import sharp from 'sharp';
import { createApp } from '../server/app.js';
import { hash } from '../server/auth.js';
import { openDatabase } from '../server/db.js';

test('account avatars are private and can be uploaded, replaced and removed', async (t) => {
  const db = openDatabase(':memory:');
  const cookies = {};
  for (const userId of ['reader', 'other']) {
    db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
      userId,
      userId,
      `${userId}@example.com`,
      'unused',
      'customer',
      new Date().toISOString(),
    );
    const token = randomUUID();
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(token), userId, Date.now() + 60000);
    cookies[userId] = `book_session=${token}`;
  }
  const server = createApp(db).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    db.close();
  });
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const path = '/api/account/avatar';
  const request = (url, userId, options) =>
    fetch(base + url, {
      ...options,
      headers: { ...(userId && { Cookie: cookies[userId] }), ...options?.headers },
    });
  const image = await sharp({
    create: { width: 80, height: 120, channels: 3, background: '#942b44' },
  })
    .png()
    .toBuffer();
  const upload = (body, type = 'image/png', headers = {}) =>
    request(path, 'reader', { method: 'PUT', body, headers: { 'Content-Type': type, ...headers } });

  assert.equal((await request(path)).status, 401);
  assert.equal((await upload(image, 'image/png', { Origin: 'https://other.example' })).status, 403);
  assert.equal((await upload(image, 'image/jpeg')).status, 415);
  assert.equal((await upload(Buffer.from('broken png'))).status, 400);
  assert.equal((await upload(Buffer.alloc(4 * 1024 ** 2 + 1))).status, 413);

  const first = await upload(image);
  assert.equal(first.status, 200);
  const { avatar } = await first.json();
  assert.match(avatar, /^\/api\/account\/avatar\?v=/);
  assert.equal((await (await request('/api/auth/me', 'reader')).json()).avatar, avatar);
  assert.equal((await (await request('/api/account/profile', 'reader')).json()).avatar, avatar);
  assert.equal((await request(avatar, 'other')).status, 404);

  const download = await request(avatar, 'reader');
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('Content-Type'), 'image/webp');
  assert.equal(download.headers.get('Cache-Control'), 'no-store');
  const { width, height, format } = await sharp(
    Buffer.from(await download.arrayBuffer()),
  ).metadata();
  assert.deepEqual([width, height, format], [256, 256, 'webp']);

  const replacementResponse = await upload(image);
  assert.equal(replacementResponse.status, 200);
  const replacement = (await replacementResponse.json()).avatar;
  assert.notEqual(replacement, avatar);
  assert.equal((await request(avatar, 'reader')).status, 404);
  assert.equal((await request(replacement, 'reader')).status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM account_avatars').get().count, 1);

  assert.deepEqual(await (await request(path, 'reader', { method: 'DELETE' })).json(), {
    avatar: null,
  });
  assert.equal((await request(replacement, 'reader')).status, 404);
  assert.equal((await (await request('/api/auth/me', 'reader')).json()).avatar, undefined);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM account_avatars').get().count, 0);
});
