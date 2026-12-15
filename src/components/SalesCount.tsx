import type { CSSProperties } from 'react';
import type { Book } from '../types';

const format = new Intl.NumberFormat('vi-VN');

export function SalesCount({ book, bar = false }: { book: Book; bar?: boolean }) {
  if (book.sold === undefined) return null;

  const sold = Math.max(0, bar ? (book.flashSale?.sold ?? book.sold) : book.sold);
  const soldLabel = `Đã bán ${format.format(sold)}`;
  const remaining = book.flashSale?.remaining ?? book.stock;
  const used = book.flashSale?.used ?? sold;
  const total = used + remaining;
  const lowStock =
    remaining > 0 && (remaining <= 5 || (book.flashSale && remaining / total <= 0.2));
  const status = book.flashSale?.demo
    ? 'Ưu đãi mẫu'
    : remaining === 0
      ? 'Hết hàng'
      : lowStock
        ? 'Sắp hết'
        : '';

  if (!bar) {
    return (
      <span className="sales-count">
        {soldLabel}
        {status && ` · ${status}`}
      </span>
    );
  }

  const fill = total > 0 ? (100 * used) / total : 0;
  const label = status || soldLabel;
  return (
    <div
      className="book-sales-bar"
      style={{ '--book-sales-fill': `${fill}%` } as CSSProperties}
      title={status ? `${status} · ${soldLabel}` : soldLabel}
    >
      <span>{label}</span>
      {status && <span className="book-sales-bar-sr"> · {soldLabel}</span>}
      <span className="book-sales-bar-highlight" aria-hidden="true">
        {label}
      </span>
    </div>
  );
}
