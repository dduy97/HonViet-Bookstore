import type { Book } from '../types';

export async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${url}`, {
    ...options,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  const data = await response
    .json()
    .catch(() => ({ message: 'Máy chủ trả về phản hồi không hợp lệ.' }));
  if (!response.ok) throw new Error(data.message || 'Không thể kết nối. Vui lòng thử lại.');
  return data as T;
}
export const money = (value: number) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(value);
export const dateTime = (value: string) =>
  new Date(value).toLocaleString('vi-VN', {
    timeZone: 'Asia/Bangkok',
    dateStyle: 'short',
    timeStyle: 'short',
  });
export const discount = (book: { price: number; originalPrice: number }) =>
  Math.max(0, Math.round((1 - book.price / book.originalPrice) * 100));
export const purchaseLimit = (book: Book) =>
  Math.min(20, book.stock, book.flashSale?.remaining ?? 20);
export function readStorage<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}
export function writeStorage(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* App still works when browser storage is disabled. */
  }
}
