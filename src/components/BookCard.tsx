import { Heart, Plus } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { money, discount } from '../lib/api';
import type { Book } from '../types';
import { SalesCount } from './SalesCount';
import BookLink from './BookLink';
export default function BookCard({
  book,
  detailPage = false,
  layout = 'default',
}: {
  book: Book;
  detailPage?: boolean;
  layout?: 'default' | 'market' | 'recommendation' | 'flash';
}) {
  const { addToCart, wishlist, toggleWishlist } = useStore();
  const source = detailPage ? 'detail' : 'list';
  const market = layout !== 'default';
  const flash = layout === 'flash';
  const compact = flash || layout === 'recommendation';
  const percentage = discount(book);
  const addButton = (
    <button
      className={market ? 'market-card-add' : 'quick-add'}
      type="button"
      disabled={book.stock === 0}
      onClick={() => addToCart(book)}
    >
      <Plus size={16} aria-hidden="true" />
      {book.stock ? 'Thêm vào giỏ' : 'Tạm hết hàng'}
    </button>
  );
  return (
    <article
      className={`book-card${market ? ' market-book-card' : ''}${flash ? ' flash-book-card' : ''}`}
    >
      <div className="book-card-image">
        <BookLink book={book} source={source} aria-label={`Xem ${book.title}`}>
          <img src={book.displayImage || book.image} alt={book.title} loading="lazy" />
        </BookLink>
        {!market && percentage > 0 && <span className="discount-badge">−{percentage}%</span>}
        {!flash && (
          <button
            className={`wishlist-button ${wishlist.includes(book.id) ? 'saved' : ''}`}
            aria-label={wishlist.includes(book.id) ? 'Bỏ yêu thích' : 'Thêm yêu thích'}
            aria-pressed={wishlist.includes(book.id)}
            type="button"
            onClick={() => toggleWishlist(book.id)}
          >
            <Heart size={17} fill={wishlist.includes(book.id) ? 'currentColor' : 'none'} />
          </button>
        )}
        {!market && addButton}
      </div>
      <div className="book-card-info">
        {!compact && <p className="book-category">{book.category}</p>}
        <BookLink className="book-card-title" book={book} source={source}>
          {book.title}
        </BookLink>
        {!compact && <p className="book-author">{book.author || 'Đang cập nhật tác giả'}</p>}
        <div className="book-price">
          <strong>{money(book.price)}</strong>
          {market && percentage > 0 && <span className="market-card-saving">−{percentage}%</span>}
          {book.originalPrice > book.price && <del>{money(book.originalPrice)}</del>}
        </div>
        <SalesCount book={book} bar />
      </div>
      {market && !compact && addButton}
    </article>
  );
}
