import type { Location } from 'react-router-dom';
import type { Book } from '../types';

export type BookSource = 'shelf' | 'list' | 'detail' | 'cart';
export type BookNavigationState = { from: string; source: BookSource };
const previews = new Map<string, { book: Book; savedAt: number }>();
const previewLifetime = 120_000;

export function bookNavigation(location: Location, source: BookSource): BookNavigationState {
  return { from: location.pathname + location.search + location.hash, source };
}

export function rememberBookPreview(book: Book) {
  previews.delete(book.id);
  previews.set(book.id, { book, savedAt: Date.now() });
  if (previews.size > 24) {
    const oldest = previews.keys().next();
    if (!oldest.done) previews.delete(oldest.value);
  }
}

export function readBookPreview(id: string) {
  const preview = previews.get(id);
  if (preview && Date.now() - preview.savedAt < previewLifetime) return preview.book;
}

export function forgetBookPreview(id: string) {
  previews.delete(id);
}

export function reviewReturnPath(value: string | null) {
  return value && /^\/sach\/[a-zA-Z0-9_%.-]+#danh-gia-san-pham$/.test(value) ? value : null;
}
