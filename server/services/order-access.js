import { hash, safeEqual } from '../auth.js';

// 128 bits in 22 URL-safe characters. Keep receipt retries deterministic.
export const compactOrderToken = (key) =>
  Buffer.from(hash(`order:${key}`), 'hex')
    .subarray(0, 16)
    .toString('base64url');

export function acceptsOrderToken(order, token) {
  if (!order || typeof token !== 'string' || !/^(?:[a-f0-9]{64}|[A-Za-z0-9_-]{22})$/.test(token))
    return false;
  if (safeEqual(hash(token), order.access_hash)) return true;
  // Older receipts stored the hash of a 64-character token. Accept its compact
  // representation only when the original receipt hash matches this order.
  const legacy = hash(`order:${order.idempotency_key}`);
  return (
    safeEqual(hash(legacy), order.access_hash) &&
    safeEqual(compactOrderToken(order.idempotency_key), token)
  );
}
