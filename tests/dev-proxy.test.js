import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, loadConfigFromFile } from 'vite';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';

test('the demo proxy is opt-in and only trusts loopback connections', () => {
  const db = openDatabase(':memory:');
  const previous = process.env.TRUST_LOCAL_PROXY;
  try {
    delete process.env.TRUST_LOCAL_PROXY;
    assert.equal(createApp(db).get('trust proxy'), false);
    process.env.TRUST_LOCAL_PROXY = 'true';
    const trust = createApp(db).get('trust proxy fn');
    assert.equal(trust('127.0.0.1'), true);
    assert.equal(trust('203.0.113.50'), false);
  } finally {
    if (previous === undefined) delete process.env.TRUST_LOCAL_PROXY;
    else process.env.TRUST_LOCAL_PROXY = previous;
    db.close();
  }
});

test('Vite loads product styles from HTML and preserves the browser origin for authenticated mutations', async () => {
  const db = openDatabase(':memory:');
  const apiServer = createApp(db).listen(0, '127.0.0.1');
  await once(apiServer, 'listening');
  const loaded = await loadConfigFromFile({ command: 'serve', mode: 'test' }, 'vite.config.ts');
  const proxyConfig = loaded.config.server.proxy['/api'];
  const vite = await createServer({
    configFile: false,
    root: process.cwd(),
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true, include: [] },
    server: {
      host: '127.0.0.1',
      hmr: false,
      port: 0,
      proxy: { '/api': { ...proxyConfig, target: `http://127.0.0.1:${apiServer.address().port}` } },
    },
  });
  try {
    await vite.listen();
    const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
    const page = await fetch(origin + '/sach/8938568423028', {
      headers: { Accept: 'text/html' },
    });
    assert.equal(page.status, 200);
    const html = await page.text();
    const stylesheet = html.match(/<link rel="stylesheet" href="([^"]+)"\s*\/>/);
    assert.ok(stylesheet, 'the detail page must load its styles before the app renders');
    const styles = await fetch(origin + stylesheet[1], {
      headers: { Accept: 'text/css,*/*;q=0.1' },
    });
    assert.match(styles.headers.get('content-type') ?? '', /^text\/css/);
    const css = await styles.text();
    assert.match(css, /\.product-reading-grid\s*\{\s*display:\s*grid/);
    assert.match(css, /\.product-media-sticky\s*\{\s*position:\s*sticky/);

    const response = await fetch(origin + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ email: 'nobody@example.com', password: 'test' }),
    });
    assert.equal(
      response.status,
      401,
      'same-origin request must reach auth, not be rejected as cross-origin',
    );
    const foreign = await fetch(origin + '/api/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://foreign.example' },
      body: '{}',
    });
    assert.equal(foreign.status, 403);
  } finally {
    await vite.close();
    apiServer.closeAllConnections();
    await new Promise((resolve) => apiServer.close(resolve));
    db.close();
  }
});
