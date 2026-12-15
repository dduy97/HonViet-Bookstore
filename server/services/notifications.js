import { randomUUID } from 'node:crypto';

export function notifyAccount(db, userId, { kind, title, body, href, eventKey = null }) {
  if (!userId) return;
  db.prepare(
    `INSERT OR IGNORE INTO account_notifications
    (id,user_id,kind,title,body,href,created_at,event_key)
    SELECT ?,id,?,?,?,?,?,? FROM users WHERE id=?`,
  ).run(randomUUID(), kind, title, body, href, new Date().toISOString(), eventKey, userId);
}
