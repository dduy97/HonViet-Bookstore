import 'dotenv/config';
import { openDatabase, initializeDatabase } from './db.js';
import { createApp } from './app.js';
import { expireQr } from './routes/after-sales.js';
const db = openDatabase();
initializeDatabase(db);
const sweep = () => {
  try {
    expireQr(db);
  } catch {
    console.error('Không thể kiểm tra thời hạn giữ hàng QR.');
  }
};
sweep();
const timer = setInterval(sweep, 15000);
timer.unref();
const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '127.0.0.1';
const server = createApp(db).listen(port, host, () =>
  console.log(`Bookstore API: http://${host}:${port}`),
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () =>
    server.close(() => {
      clearInterval(timer);
      db.close();
      process.exit(0);
    }),
  );
