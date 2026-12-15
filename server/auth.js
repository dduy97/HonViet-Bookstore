import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
export const GOOGLE_PASSWORD_MARKER = '!google';
export const adminPermissions = [
  'overview',
  'catalog',
  'inventory',
  'orders',
  'customers',
  'promotions',
  'audit',
  'payments',
  'reviews',
];
export const isAdminOwner = (user) => user?.role === 'admin' && user.staff_permissions == null;
export function hasAdminPermission(user, permission) {
  return (
    isAdminOwner(user) ||
    (user?.role === 'admin' && JSON.parse(user.staff_permissions).includes(permission))
  );
}
export function requireOwner(req, res, next) {
  return requireAdmin(req, res, () =>
    isAdminOwner(req.user)
      ? next()
      : res.status(403).json({ message: 'Chỉ chủ cửa hàng có quyền thực hiện.' }),
  );
}
export function requirePermission(...permissions) {
  return (req, res, next) =>
    requireAdmin(req, res, () =>
      permissions.every((permission) => hasAdminPermission(req.user, permission))
        ? next()
        : res.status(403).json({ message: 'Tài khoản chưa được cấp quyền cho thao tác này.' }),
    );
}
export const hash = (value) => createHash('sha256').update(value).digest('hex');
export const safeEqual = (a, b) =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  a.length === b.length &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const safeUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  ...(user.role === 'admin'
    ? {
        adminOwner: isAdminOwner(user),
        permissions: isAdminOwner(user) ? adminPermissions : JSON.parse(user.staff_permissions),
      }
    : {}),
  hasPassword: user.password_hash !== GOOGLE_PASSWORD_MARKER,
  ...(user.avatar_version ? { avatar: `/api/account/avatar?v=${user.avatar_version}` } : {}),
});
export function createSession(db, userId, res, remember = true) {
  const token = randomBytes(32).toString('hex');
  const duration = (remember ? 7 : 1) * 86400000;
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(token), userId, Date.now() + duration);
  res.cookie('book_session', token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.COOKIE_SECURE === 'true',
    ...(remember ? { maxAge: duration } : {}),
    path: '/',
  });
}
export function sessionMiddleware(db) {
  const lookup = db.prepare(
    `SELECT u.*,a.version AS avatar_version,p.permissions AS staff_permissions
     FROM users u JOIN sessions s ON s.user_id=u.id
     LEFT JOIN account_avatars a ON a.user_id=u.id
     LEFT JOIN staff_access p ON p.user_id=u.id
     WHERE s.token_hash=? AND s.expires_at>? AND COALESCE(p.active,1)=1`,
  );
  return (req, res, next) => {
    const cookie = req.headers.cookie
      ?.split(';')
      .map((v) => v.trim())
      .find((v) => v.startsWith('book_session='))
      ?.slice(13);
    req.sessionHash = cookie ? hash(cookie) : null;
    req.user = cookie ? lookup.get(req.sessionHash, Date.now()) : null;
    next();
  };
}
export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ message: 'Vui lòng đăng nhập.' });
  if (req.user.role !== 'admin')
    return res.status(403).json({ message: 'Bạn không có quyền quản trị.' });
  next();
}
