// Export documentation from a sanitized temporary database, never the live store.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { DatabaseSync, backup } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import QRCode from 'qrcode';
import sharp from 'sharp';
import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';

const out = path.resolve('docs/design-export/hon-viet');
await fs.mkdir(path.join(out, 'screens'), { recursive: true });
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'hon-viet-design-'));
const live = new DatabaseSync(path.resolve('data/bookstore.sqlite'), { readOnly: true });
await backup(live, path.join(tmp, 'snapshot.sqlite'));
live.close();
const db = openDatabase(path.join(tmp, 'snapshot.sqlite'));
process.env.COOKIE_SECURE = 'false';
process.env.SEPAY_WEBHOOK_API_KEY = '';
process.env.GOOGLE_CLIENT_ID = '';
const password = randomBytes(24).toString('hex');
const passHash = await bcrypt.hash(password, 10);
const now = new Date().toISOString();
db.exec(
  'DELETE FROM sessions; DELETE FROM auth_flows; DELETE FROM passkeys; DELETE FROM google_identities; DELETE FROM account_avatars; DELETE FROM customer_profiles; DELETE FROM customer_addresses; DELETE FROM audit_logs; DELETE FROM bank_transactions;',
);
db.exec('DELETE FROM book_reviews;');
for (const [i, user] of db.prepare('SELECT id,role FROM users').all().entries())
  db.prepare('UPDATE users SET name=?,email=?,password_hash=? WHERE id=?').run(
    user.role === 'admin' ? 'Quản trị viên ' + (i + 1) : 'Độc giả ' + (i + 1),
    'user' + (i + 1) + '@example.com',
    passHash,
    user.id,
  );
const owner = 'design-owner',
  customer = 'design-reader',
  staff = 'design-staff';
for (const [id, name, email, role] of [
  [owner, 'Quản trị Hồn Việt', 'owner@example.com', 'admin'],
  [customer, 'Nguyễn Minh Anh', 'reader@example.com', 'customer'],
  [staff, 'Nhân viên vận hành', 'staff@example.com', 'admin'],
])
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(id, name, email, passHash, role, now);
db.prepare('INSERT INTO staff_access VALUES (?,?,1)').run(
  staff,
  JSON.stringify(['catalog', 'inventory', 'orders', 'payments']),
);
db.prepare('INSERT INTO customer_profiles VALUES (?,?,?,?)').run(
  customer,
  '0900000000',
  '',
  '2000-01-01',
);
db.prepare('INSERT INTO customer_addresses VALUES (?,?,?,?,?,?,?,?)').run(
  'design-address',
  customer,
  'Nhà riêng',
  'Nguyễn Minh Anh',
  '0900000000',
  'TP. Hồ Chí Minh',
  '123 Đường Minh Họa, Phường Bến Nghé, Quận 1',
  now,
);
const address = {
  name: 'Nguyễn Minh Anh',
  phone: '0900000000',
  email: 'reader@example.com',
  city: 'TP. Hồ Chí Minh',
  address: '123 Đường Minh Họa, Phường Bến Nghé, Quận 1',
};
for (const [i, o] of db.prepare('SELECT id FROM orders ORDER BY created_at DESC').all().entries())
  db.prepare('UPDATE orders SET customer=?,user_id=?,note=? WHERE id=?').run(
    JSON.stringify({ ...address, name: i < 5 ? address.name : 'Độc giả ' + (i + 1) }),
    i < 5 ? customer : null,
    '',
    o.id,
  );
db.prepare("UPDATE inventory_movements SET reason='Điều chỉnh kho minh họa'").run();
const bank = { bank: '970436', account: '000000000000', holder: 'MINH HOA KHONG CHUYEN TIEN' };
db.prepare("INSERT OR REPLACE INTO shop_settings VALUES ('payment',?)").run(JSON.stringify(bank));
db.prepare('UPDATE order_payments SET bank=?,account=?,holder=?').run(
  bank.bank,
  bank.account,
  bank.holder,
);
const order = db
  .prepare('SELECT id FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 1')
  .get(customer);
if (!order) throw Error('Need an existing order to document.');
db.prepare("UPDATE orders SET status='confirmed' WHERE id=?").run(order.id);
db.prepare(
  "INSERT OR REPLACE INTO order_payments (order_id,method,status,reference,bank,account,holder) VALUES (?,'qr','pending','HVDEMO000001',?,?,?)",
).run(order.id, bank.bank, bank.account, bank.holder);
const server = createApp(db).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = 'http://127.0.0.1:' + server.address().port;
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  '--remote-debugging-port=0',
  '--user-data-dir=' + path.join(tmp, 'chrome'),
]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
try {
  const endpoint = await new Promise((resolve, reject) => {
    let text = '';
    const timeout = setTimeout(() => reject(Error('Chrome timeout')), 15000);
    chrome.stderr.on('data', (chunk) => {
      text += chunk;
      const m = text.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(timeout);
        resolve(m[1]);
      }
    });
  });
  ws = new WebSocket(endpoint);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let sequence = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const p = pending.get(m.id);
      if (p) {
        clearTimeout(p.timer);
        m.error ? p.reject(Error(JSON.stringify(m.error))) : p.resolve(m.result);
        pending.delete(m.id);
      }
    }
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error('CDP timeout ' + method));
      }, 45000);
      pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const call = (m, p) => send(m, p, sessionId);
  const evaluate = async (expression) => {
    const r = await call('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails)
      throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await call('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  await call('Network.enable');
  await call('Network.setBlockedURLs', { urls: ['*.mp4'] });
  const demoQr = await QRCode.toBuffer('HON VIET - MA MINH HOA - KHONG THANH TOAN', {
    width: 300,
    margin: 3,
  });
  await call('Fetch.enable', { patterns: [{ urlPattern: 'https://img.vietqr.io/*' }] });
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.method === 'Fetch.requestPaused')
      void call('Fetch.fulfillRequest', {
        requestId: message.params.requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'image/png' }],
        body: demoQr.toString('base64'),
      }).catch(() => {});
  });
  async function navigate(route) {
    await call('Page.navigate', { url: base + route });
    await sleep(1000);
    for (let i = 0; i < 20; i++) {
      if (
        await evaluate(
          "document.readyState==='complete' && !!document.querySelector('main,.reader-auth,.admin-content') && !document.querySelector('.loading')",
        )
      )
        break;
      await sleep(250);
    }
    await evaluate('document.fonts.ready.then(()=>true)');
    await sleep(400);
  }
  await navigate('/');
  const books = await evaluate("fetch('/api/books?limit=8').then(r=>r.json()).then(r=>r.items)");
  const book = books.find((b) => b.stock > 0) || books[0],
    second = books.find((b) => b.id !== book.id && b.stock > 0) || book;
  db.prepare('INSERT INTO book_reviews VALUES (?,?,5,?,?,?)').run(
    book.id,
    customer,
    'Bìa sách đẹp và nội dung dễ theo dõi. Mình sẽ đọc lại cuốn này.',
    now,
    now,
  );
  await evaluate(
    "localStorage.setItem('honviet:v2:guest:cart'," +
      JSON.stringify(
        JSON.stringify([
          { book, quantity: 1 },
          { book: second, quantity: 1 },
        ]),
      ) +
      ");localStorage.setItem('honviet:v2:guest:wishlist'," +
      JSON.stringify(JSON.stringify([book.id, second.id])) +
      ')',
  );
  const assets = {},
    screens = [];
  async function asset(url) {
    if (assets[url]) return;
    if (url.startsWith('https://img.vietqr.io/')) {
      assets[url] = { mime: 'image/png', base64: demoQr.toString('base64') };
      return;
    }
    try {
      if (url.startsWith('data:')) {
        const m = url.match(/^data:([^;,]+).*?;base64,(.*)$/s);
        if (m) assets[url] = { mime: m[1], base64: m[2] };
        return;
      }
      const r = await fetch(new URL(url, base), { signal: AbortSignal.timeout(8000) });
      if (!r.ok) return;
      const mime = r.headers.get('content-type')?.split(';')[0] || 'image/png';
      if (mime.startsWith('image/'))
        assets[url] = { mime, base64: Buffer.from(await r.arrayBuffer()).toString('base64') };
    } catch {}
  }
  function captureDOM(fullHeight) {
    const nodes = [],
      height = fullHeight || innerHeight,
      width = innerWidth;
    function walk(e) {
      if (!(e instanceof Element)) return;
      const s = getComputedStyle(e),
        b = e.getBoundingClientRect(),
        r = { x: b.x, y: b.y, w: b.width, h: b.height };
      if (
        s.display === 'none' ||
        s.visibility === 'hidden' ||
        +s.opacity === 0 ||
        !r.w ||
        !r.h ||
        r.x >= width ||
        r.y >= height ||
        r.x + r.w <= 0 ||
        r.y + r.h <= 0
      )
        return;
      const item = {
        ...r,
        name: (e.getAttribute('aria-label') || e.tagName.toLowerCase()).slice(0, 100),
        opacity: +s.opacity,
      };
      if (e instanceof SVGElement) {
        if (e.tagName.toLowerCase() === 'svg') {
          const copy = e.cloneNode(true);
          copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
          copy.setAttribute('color', s.color);
          copy.querySelectorAll('*').forEach((n) => {
            for (const a of ['fill', 'stroke'])
              if (n.getAttribute(a) === 'currentColor') n.setAttribute(a, s.color);
          });
          nodes.push({ ...item, type: 'svg', svg: copy.outerHTML });
        }
        return;
      }
      if (e.tagName === 'IMG') {
        nodes.push({ ...item, type: 'image', src: e.currentSrc || e.src, fit: s.objectFit });
        return;
      }
      if (s.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(s.borderTopWidth) > 0)
        nodes.push({
          ...item,
          type: 'rect',
          fill: s.backgroundColor,
          border: s.borderTopColor,
          borderWidth: parseFloat(s.borderTopWidth),
          radius: parseFloat(s.borderTopLeftRadius) || 0,
        });
      const bg = s.backgroundImage.match(/^url\(["']?(.*?)["']?\)$/);
      if (bg) nodes.push({ ...item, type: 'image', src: bg[1], fit: 'cover' });
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName)) {
        const value =
          e.type === 'password'
            ? e.value
              ? '••••••••'
              : ''
            : e.tagName === 'SELECT'
              ? e.selectedOptions[0]?.textContent
              : e.value || e.placeholder;
        if (value && !['checkbox', 'radio'].includes(e.type))
          nodes.push({
            ...item,
            type: 'text',
            x: r.x + parseFloat(s.paddingLeft || 0) + 2,
            y: r.y + (r.h - parseFloat(s.fontSize) * 1.3) / 2,
            w: Math.max(1, r.w - 20),
            h: parseFloat(s.fontSize) * 1.4,
            text: value,
            color: e.value ? s.color : '#92929a',
            size: parseFloat(s.fontSize),
            weight: s.fontWeight,
            font: s.fontFamily,
          });
        return;
      }
      for (const child of e.childNodes) {
        if (child.nodeType === Node.ELEMENT_NODE) walk(child);
        else if (child.nodeType === Node.TEXT_NODE && child.textContent.trim()) {
          let line = '',
            last = null;
          const flush = () => {
            if (line.trim() && last)
              nodes.push({
                type: 'text',
                name: line.trim().slice(0, 60),
                ...last,
                w: last.w + 4,
                h: last.h * 1.2,
                text: line.replace(/\s+/g, ' '),
                color: s.color,
                size: parseFloat(s.fontSize),
                weight: s.fontWeight,
                font: s.fontFamily,
                opacity: +s.opacity,
              });
            line = '';
            last = null;
          };
          for (let i = 0; i < child.textContent.length; i++) {
            const range = document.createRange();
            range.setStart(child, i);
            range.setEnd(child, i + 1);
            const b = range.getBoundingClientRect();
            if (!b.width && !b.height) continue;
            const p = { x: b.x, y: b.y, w: b.width, h: b.height };
            if (last && Math.abs(p.y - last.y) > 3) flush();
            if (!last) last = p;
            else last.w = Math.max(last.w, p.x + p.w - last.x);
            line += child.textContent[i];
          }
          flush();
        }
      }
    }
    walk(document.body);
    return { width, height, nodes };
  }
  async function capture(id, title, group, route, action) {
    await navigate(route);
    const longPage = ['01', '02', '03', '04', '06', '07', '18', '19'].includes(id);
    if (longPage) {
      // A static page mockup needs one header and one gallery, even when the live page uses sticky positioning.
      await evaluate(
        "document.querySelectorAll('body *').forEach(e=>{if(getComputedStyle(e).position==='sticky'){e.style.position='relative';e.style.inset='auto'}})",
      );
    }
    if (action) {
      await evaluate(action);
      await sleep(600);
    }
    await evaluate(
      "Promise.race([Promise.all([...document.images].filter(i=>i.getBoundingClientRect().top<7200).map(i=>{i.loading='eager';return i.decode().catch(()=>{})})),new Promise(r=>setTimeout(r,6000))])",
    );
    await evaluate("document.querySelectorAll('video').forEach(v=>v.pause())");
    const fullHeight = longPage
      ? Math.min(4000, await evaluate('document.documentElement.scrollHeight'))
      : 1000;
    const dom = await evaluate('(' + captureDOM.toString() + ')(' + fullHeight + ')');
    dom.nodes = dom.nodes.filter((n) => n.y + n.h > 0 && n.y < dom.height);
    console.log('Capturing ' + id + ' height ' + dom.height);
    const file = path.join(out, 'screens', id + '.png');
    const screenshot = async () =>
      Buffer.from(
        (
          await call('Page.captureScreenshot', {
            format: 'png',
            optimizeForSpeed: true,
            captureBeyondViewport: false,
          })
        ).data,
        'base64',
      );
    if (!longPage || fullHeight <= 1000) {
      await fs.writeFile(file, await screenshot());
    } else {
      const tiles = [];
      for (let top = 0; top < fullHeight; top += 1000) {
        const actual = await evaluate(
          'window.scrollTo({top:' + top + ",behavior:'instant'}); Math.round(scrollY)",
        );
        await sleep(220);
        const input = await sharp(await screenshot())
          .extract({
            left: 0,
            top: top - actual,
            width: 1440,
            height: Math.min(1000, fullHeight - top),
          })
          .png()
          .toBuffer();
        tiles.push({ input, top, left: 0 });
      }
      await sharp({ create: { width: 1440, height: fullHeight, channels: 3, background: 'white' } })
        .composite(tiles)
        .png()
        .toFile(file);
    }
    const urls = [...new Set(dom.nodes.filter((n) => n.type === 'image').map((n) => n.src))];
    for (let i = 0; i < urls.length; i += 6) await Promise.all(urls.slice(i, i + 6).map(asset));
    dom.nodes = dom.nodes.filter((n) => n.type !== 'image' || assets[n.src]);
    screens.push({
      id,
      title,
      group,
      route: route.replace(order.id, '{orderId}'),
      ...dom,
      screenshot: 'screens/' + id + '.png',
    });
    console.log('Exported ' + id + ' ' + title + ' (' + dom.nodes.length + ' layers)');
    await fs.writeFile(
      path.join(out, 'hon-viet-figma-layers.json'),
      JSON.stringify({
        version: 1,
        name: 'Hồn Việt · PTTK hệ thống',
        createdAt: now,
        screens,
        assets,
      }),
    );
    await fs.writeFile(
      path.join(out, 'screens.json'),
      JSON.stringify(
        screens.map(({ nodes, ...s }) => s),
        null,
        2,
      ),
    );
  }
  const button = (text) =>
    "(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===" +
    JSON.stringify(text) +
    ");if(!b)throw Error('Button not found: " +
    text +
    "');b.click()})()";
  await capture('01', 'Trang chủ · Kệ sách và tuyển chọn', 'Cửa hàng', '/');
  await capture('02', 'Danh sách sách · Bộ lọc', 'Cửa hàng', '/sach');
  await capture(
    '03',
    'Danh mục Văn học',
    'Cửa hàng',
    '/sach?category=' + encodeURIComponent('Văn học'),
  );
  await capture('04', 'Chi tiết sách · Vận chuyển · Đánh giá', 'Cửa hàng', '/sach/' + book.id);
  await capture(
    '05',
    'Chọn địa chỉ giao hàng',
    'Cửa hàng',
    '/sach/' + book.id,
    button('Chọn địa chỉ'),
  );
  await capture('06', 'Giỏ hàng có sản phẩm', 'Cửa hàng', '/gio-hang');
  await capture('07', 'Thanh toán · Ưu đãi · Giao hàng', 'Cửa hàng', '/thanh-toan');
  await capture('08', 'Sách yêu thích', 'Cửa hàng', '/yeu-thich');
  await capture(
    '34',
    'Danh mục sách và tuyển chọn',
    'Cửa hàng',
    '/',
    "document.querySelector('.catalog-market-category-list').closest('section').scrollIntoView()",
  );
  await capture('35', 'Quét QR tìm sách', 'Cửa hàng', '/', button('Quét QR'));
  await capture(
    '36',
    'Sách gợi ý sau phần thông tin',
    'Cửa hàng',
    '/sach/' + book.id,
    "[...document.querySelectorAll('h2')].find(h=>h.textContent.trim()==='Gợi ý cho bạn').scrollIntoView({block:'center'})",
  );
  await capture('09', 'Đăng nhập', 'Tài khoản', '/tai-khoan');
  await capture('10', 'Đăng ký', 'Tài khoản', '/tai-khoan', button('Đăng ký'));
  async function login(email) {
    const body = JSON.stringify({ email, password });
    const result = await evaluate(
      "fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:" +
        JSON.stringify(body) +
        '}).then(r=>({ok:r.ok,status:r.status}))',
    );
    if (!result.ok) throw Error('Login failed ' + result.status);
  }
  await login('reader@example.com');
  for (const [id, title, tab] of [
    ['11', 'Hồ sơ cá nhân', 'profile'],
    ['12', 'Sổ địa chỉ', 'addresses'],
    ['14', 'Bảo mật · Đổi mật khẩu', 'security'],
    ['15', 'Đơn hàng của tôi', 'orders'],
    ['16', 'Thông báo', 'notifications'],
    ['17', 'Ví ưu đãi', 'vouchers'],
  ])
    await capture(id, title, 'Tài khoản', '/tai-khoan?tab=' + tab);
  await capture(
    '13',
    'Thêm địa chỉ',
    'Tài khoản',
    '/tai-khoan?tab=addresses',
    button('Thêm địa chỉ'),
  );
  await capture('18', 'Chi tiết đơn · Tiến trình xử lý', 'Tài khoản', '/don-hang/' + order.id);
  await capture(
    '19',
    'Thanh toán QR · Hướng dẫn chuyển khoản',
    'Tài khoản',
    '/thanh-toan-qr/' + order.id,
  );
  await capture(
    '37',
    'Đánh giá của thành viên',
    'Tài khoản',
    '/sach/' + book.id + '#danh-gia-san-pham',
  );
  await login('owner@example.com');
  for (const [id, title, route] of [
    ['20', 'Tổng quan vận hành', ''],
    ['21', 'Quản lý sách', 'sach'],
    ['24', 'Kho và biến động', 'kho'],
    ['25', 'Quản lý đơn hàng', 'don-hang'],
    ['27', 'Khách hàng', 'khach-hang'],
    ['28', 'Chiến dịch flash sale', 'flash-sale'],
    ['29', 'Mã giảm giá', 'ma-giam-gia'],
    ['30', 'Cấu hình QR · Đối soát', 'thanh-toan'],
    ['31', 'Nhật ký hoạt động', 'nhat-ky'],
    ['32', 'Nhân viên và phân quyền', 'nhan-vien'],
  ])
    await capture(id, title, 'Quản trị', '/admin/' + route);
  await capture(
    '22',
    'Thêm sách · Thông tin và ảnh',
    'Quản trị',
    '/admin/sach',
    button('Thêm sách'),
  );
  await capture(
    '23',
    'Sửa sách',
    'Quản trị',
    '/admin/sach',
    'document.querySelector(\'button[aria-label^="Sửa "]\').click()',
  );
  await capture(
    '26',
    'Xử lý đơn · Xác nhận thanh toán',
    'Quản trị',
    '/admin/don-hang',
    'document.querySelector(\'button[aria-label^="Xem đơn "]\').click()',
  );
  await capture(
    '33',
    'Thêm nhân viên · Cấp quyền',
    'Quản trị',
    '/admin/nhan-vien',
    button('Thêm nhân viên'),
  );
  console.log(
    'Saved ' + screens.length + ' screens and ' + Object.keys(assets).length + ' shared assets.',
  );
} finally {
  ws?.close();
  chrome.kill();
  await new Promise((r) => server.close(r));
  db.close();
  await sleep(800);
  const resolved = path.resolve(tmp),
    tempRoot = path.resolve(os.tmpdir()) + path.sep;
  if (resolved.startsWith(tempRoot) && path.basename(resolved).startsWith('hon-viet-design-'))
    await fs
      .rm(resolved, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
      .catch(() => {});
}
