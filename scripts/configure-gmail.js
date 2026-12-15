import { existsSync, readFileSync, writeFileSync, utimesSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import nodemailer from 'nodemailer';
import { mailFailureSummary } from '../server/services/mail-errors.js';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
const examplePath = fileURLToPath(new URL('../.env.example', import.meta.url));
const checkOnly = process.argv.includes('--check');
const source = readFileSync(existsSync(envPath) ? envPath : examplePath, 'utf8');
const current = dotenv.parse(source);

async function main() {
  const address = (
    (checkOnly ? current.SMTP_USER : process.env.HONVIET_GMAIL_ADDRESS) || ''
  ).trim();
  const password = (
    checkOnly ? current.SMTP_PASSWORD || '' : process.env.HONVIET_GMAIL_APP_PASSWORD || ''
  ).replace(/\s/g, '');
  delete process.env.HONVIET_GMAIL_ADDRESS;
  delete process.env.HONVIET_GMAIL_APP_PASSWORD;
  if (!/^[a-zA-Z0-9._%+-]+@(?:gmail|googlemail)\.com$/i.test(address || '')) {
    throw new Error('Nhập địa chỉ Gmail hợp lệ. Chạy npm run smtp:setup để thiết lập.');
  }
  if (!/^[a-zA-Z]{16}$/.test(password)) {
    throw new Error(
      'Cần mật khẩu ứng dụng Gmail gồm 16 chữ cái, không phải mật khẩu đăng nhập. Chạy npm run smtp:setup để nhập lại.',
    );
  }
  const origin = new URL(current.PUBLIC_APP_URL || 'http://127.0.0.1:5173');
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
    throw new Error('PUBLIC_APP_URL phải là địa chỉ HTTP hoặc HTTPS của cửa hàng.');
  }
  if (
    checkOnly &&
    (current.SMTP_HOST !== 'smtp.gmail.com' ||
      current.SMTP_PORT !== '587' ||
      current.SMTP_SECURE !== 'false' ||
      !current.SMTP_FROM)
  ) {
    throw new Error('Cấu hình Gmail chưa đầy đủ. Chạy npm run smtp:setup.');
  }
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    requireTLS: true,
    auth: { user: address, pass: password },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  try {
    console.log('Đang kiểm tra kết nối TLS và đăng nhập Gmail SMTP…');
    await transport.verify();
  } catch (error) {
    throw new Error(mailFailureSummary(error));
  } finally {
    transport.close();
  }
  if (!checkOnly) {
    const fields = {
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_ALLOW_INSECURE: 'false',
      SMTP_USER: address,
      SMTP_PASSWORD: password,
      SMTP_FROM: `Hồn Việt <${address}>`,
      PUBLIC_APP_URL: origin.origin,
    };
    let next = source;
    for (const [key, value] of Object.entries(fields)) {
      const line = `${key}=${value}`;
      const pattern = new RegExp(`^${key}=.*$`, 'gm');
      next = pattern.test(next)
        ? next.replace(pattern, () => line)
        : next.trimEnd() + '\n' + line + '\n';
    }
    writeFileSync(envPath, next, { encoding: 'utf8', mode: 0o600 });
    console.log('Đã xác thực Gmail và lưu cấu hình vào .env. Mật khẩu không được hiển thị.');
    // Node --watch tracks the entry point, but does not track dotenv's .env reads.
    // Updating its mtime reloads the dev API without modifying application code.
    try {
      const now = new Date();
      utimesSync(fileURLToPath(new URL('../server/index.js', import.meta.url)), now, now);
      console.log('API đang chạy bằng npm run dev sẽ tự nạp lại cấu hình.');
    } catch {
      console.log('Khởi động lại API để nạp cấu hình mới.');
    }
    console.log('Nếu đang dùng npm start, hãy khởi động lại máy chủ.');
  } else console.log('Kết nối và đăng nhập Gmail SMTP thành công.');
  console.log(
    'Kiểm tra này chưa gửi email. Dùng Quên mật khẩu với tài khoản của bạn để kiểm tra thư thực tế.',
  );
}

main().catch((error) => {
  // Do not log the transport object or raw SMTP response: neither is needed here.
  console.error(error.message);
  process.exitCode = 1;
});
