import { readStorage, writeStorage } from './api';
import type { Order, User } from '../types';

export type SavedReceipt = { id: string; token: string };

export function shopStorageKey(key: 'cart' | 'wishlist' | 'orders', user: User | null) {
  const scope = user ? user.role + ':' + encodeURIComponent(user.id) : 'guest';
  return 'honviet:v2:' + scope + ':' + key;
}

export const cleanOrderId = (value: string) =>
  value.match(/\bHV-(?:[A-Z0-9]+-[A-Z0-9]+|[A-Z0-9]{6})\b/i)?.[0].toUpperCase() || '';
export const cleanOrderToken = (value: string) => {
  const legacy = value.match(/\b[a-f0-9]{64}\b/i)?.[0];
  if (legacy) return legacy.toLowerCase();
  return value.match(/(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{22}(?![A-Za-z0-9_-])/)?.[0] || '';
};

export function compactReceiptToken(token: string) {
  if (!/^[a-f0-9]{64}$/i.test(token)) return token;
  const bytes = token
    .slice(0, 32)
    .match(/../g)!
    .map((byte) => parseInt(byte, 16));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function readReceipts(user: User | null) {
  const saved = readStorage<unknown>(shopStorageKey('orders', user), []);
  return Array.isArray(saved)
    ? saved.filter(
        (r): r is SavedReceipt =>
          typeof r?.id === 'string' &&
          cleanOrderId(r.id) === r.id &&
          typeof r?.token === 'string' &&
          cleanOrderToken(r.token) === r.token,
      )
    : [];
}

export function saveReceipt(user: User | null, receipt: SavedReceipt) {
  const saved = readReceipts(user);
  writeStorage(
    shopStorageKey('orders', user),
    [receipt, ...saved.filter((item) => item.id !== receipt.id)].slice(0, 30),
  );
}

export function claimLegacyReceipt(user: User | null, order: Order) {
  if (
    !user ||
    order.user_id !== user.id ||
    readReceipts(user).some((entry) => entry.id === order.id)
  )
    return;
  const legacy = readStorage<unknown>('fahasa-orders', []);
  const receipt =
    Array.isArray(legacy) &&
    legacy.find(
      (entry) =>
        entry?.id === order.id &&
        typeof entry?.token === 'string' &&
        cleanOrderToken(entry.token) === entry.token,
    );
  if (receipt) saveReceipt(user, { id: order.id, token: receipt.token });
}
