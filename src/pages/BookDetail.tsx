import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  BadgeCheck,
  ArrowLeft,
  ChevronRight,
  Heart,
  PackageCheck,
  RotateCcw,
  ShoppingCart,
  Truck,
} from 'lucide-react';
import { useApi } from '../lib/useApi';
import { discount, money, purchaseLimit } from '../lib/api';
import { useStore } from '../context/StoreContext';
import type { Book } from '../types';
import { ErrorState } from '../components/ui';
import { SalesCount } from '../components/SalesCount';
import ProductGallery from '../components/ProductGallery';
import ProductPurchase from '../components/ProductPurchase';
import ProductReading from '../components/ProductReading';
import SupplierLink from '../components/SupplierLink';
import ProductRecommendations from '../components/ProductRecommendations';
import ProductReviews, { ProductStars, type ReviewSummary } from '../components/ProductReviews';
import {
  forgetBookPreview,
  readBookPreview,
  rememberBookPreview,
  type BookNavigationState,
} from '../lib/book-navigation';
import { closeBookPage } from '../lib/book-cover-transition';

const purchasePolicies = [
  {
    to: '/thong-tin#van-chuyen',
    label: 'Giao hàng',
    detail: 'Xem thời gian và phí giao',
    icon: Truck,
  },
  {
    to: '/thong-tin#doi-tra',
    label: 'Hủy đơn và hoàn tiền',
    detail: 'Xem điều kiện xử lý',
    icon: RotateCcw,
  },
  {
    to: '/thong-tin#thanh-toan',
    label: 'Thanh toán',
    detail: 'COD và chuyển khoản QR',
    icon: PackageCheck,
  },
];

export default function BookDetail() {
  const { id = '' } = useParams();
  return <BookDetailPage key={id} id={id} />;
}

function BookDetailPage({ id }: { id: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const previous = location.state as BookNavigationState | null;
  const fromShelf = previous?.source === 'shelf';
  const returnLabel = fromShelf
    ? 'Quay lại kệ sách'
    : previous?.source === 'detail'
      ? 'Quay lại sách trước'
      : previous?.source === 'cart'
        ? 'Quay lại giỏ hàng'
        : 'Quay lại danh sách';
  const returnTo = previous?.from || '/sach';
  const returnToPrevious = useCallback(() => {
    if (previous?.from) closeBookPage(previous.from, () => navigate(-1));
    else navigate(-1);
  }, [previous?.from, navigate]);
  useEffect(() => {
    if (!previous?.from) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        document.querySelector('[aria-modal="true"]') ||
        (event.target instanceof HTMLElement &&
          event.target.closest('input, textarea, select, [contenteditable="true"]'))
      )
        return;
      event.preventDefault();
      returnToPrevious();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [previous?.from, returnToPrevious]);
  const {
    data: verifiedBook,
    loading,
    error,
    reload,
  } = useApi<Book>(`/books/${encodeURIComponent(id)}`);
  const [preview] = useState(() => (fromShelf ? undefined : readBookPreview(id)));
  const book = verifiedBook ?? preview;
  const canPurchase = !loading && !!verifiedBook && purchaseLimit(verifiedBook) > 0;
  useEffect(() => {
    if (error) forgetBookPreview(id);
    else if (verifiedBook) rememberBookPreview(verifiedBook);
  }, [id, verifiedBook, error]);
  const reviewRequest = useApi<ReviewSummary>(
    book?.id ? `/books/${encodeURIComponent(book.id)}/reviews` : null,
  );
  const [reviewUpdate, setReviewUpdate] = useState<ReviewSummary | null>(null);
  const reviews =
    [reviewUpdate, reviewRequest.data].find((result) => result?.bookId === book?.id) || null;
  const { addToCart, wishlist, toggleWishlist } = useStore();
  const [quantity, setQuantity] = useState(1);
  const readingGrid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!loading && book?.id && location.hash === '#danh-gia-san-pham')
      readingGrid.current?.parentElement
        ?.querySelector(location.hash)
        ?.scrollIntoView?.({ block: 'start' });
  }, [book?.id, loading, location.hash]);
  const openRating = () =>
    readingGrid.current?.parentElement
      ?.querySelector('#danh-gia-san-pham')
      ?.scrollIntoView?.({ block: 'start' });
  const content = error ? (
    <ErrorState message={error} retry={reload} />
  ) : !book ? (
    <div
      className="product-reading-grid detail-loading"
      role="status"
      aria-label="Đang tải thông tin sách"
    >
      <div className="detail-media-card">
        <div className="detail-loading-cover" />
      </div>
      <div className="product-reading-panel detail-loading-summary">
        <span />
        <span />
        <span />
      </div>
    </div>
  ) : (
    book && (
      <>
        <div className="product-reading-grid" ref={readingGrid}>
          <aside className="product-media-column" aria-label="Ảnh sách và mua hàng">
            <div className="product-media-sticky detail-media-card">
              <ProductGallery book={book} />
              <div className="detail-buy-actions">
                <button
                  type="button"
                  className="button detail-add"
                  disabled={!canPurchase}
                  onClick={() => addToCart(book, quantity)}
                >
                  <ShoppingCart size={19} aria-hidden="true" /> Thêm vào giỏ hàng
                </button>
                <button
                  type="button"
                  className="button detail-buy"
                  disabled={!canPurchase}
                  onClick={() => {
                    if (addToCart(book, quantity)) navigate('/gio-hang');
                  }}
                >
                  Mua ngay
                </button>
              </div>
              <div className="detail-policy">
                <h2>Chính sách Hồn Việt</h2>
                {purchasePolicies.map(({ to, label, detail, icon: Icon }) => (
                  <Link key={to} to={to}>
                    <Icon size={17} aria-hidden="true" />
                    <span>
                      <b>{label}</b> <small>{detail}</small>
                    </span>
                    <ChevronRight size={15} aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </div>
          </aside>
          <div className="product-reading-column">
            <section className="product-info detail-primary">
              <h1>{book.title}</h1>
              <dl className="detail-meta">
                {[
                  ['Nhà cung cấp', book.supplier],
                  ['Tác giả', book.author],
                  ['Nhà xuất bản', book.publisher],
                  book.extraDetails?.['Độ Tuổi']
                    ? ['Độ tuổi', book.extraDetails['Độ Tuổi']]
                    : ['Hình thức bìa', book.format],
                ]
                  .filter(([, value]) => !!value)
                  .map(([key, value]) => (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd>{key === 'Nhà cung cấp' ? <SupplierLink name={value} /> : value}</dd>
                    </div>
                  ))}
              </dl>
              <div className="detail-social">
                <button
                  type="button"
                  className="detail-review-link"
                  aria-label={
                    reviews ? `Xem ${reviews.count} lượt đánh giá` : 'Xem đánh giá sản phẩm'
                  }
                  onClick={openRating}
                >
                  <ProductStars rating={reviews?.average ?? 0} />
                  <span>{reviews ? `${reviews.count} đánh giá` : 'Đánh giá sản phẩm'}</span>
                </button>
                <SalesCount book={book} />
              </div>
              <div className="detail-price">
                <strong>{money(book.price)}</strong>
                {book.originalPrice > book.price && <del>{money(book.originalPrice)}</del>}
                {discount(book) > 0 && <span className="detail-saving">−{discount(book)}%</span>}
              </div>
              {book.flashSale && (
                <Link to="/sach?flash=true" className="detail-flash">
                  Flash Sale · Còn {book.flashSale.remaining} suất{' '}
                  <ChevronRight size={14} aria-hidden="true" />
                </Link>
              )}
              <div className={`detail-availability${book.stock ? '' : ' is-unavailable'}`}>
                <span>
                  <BadgeCheck size={18} aria-hidden="true" />
                  {loading
                    ? 'Đang kiểm tra tồn kho'
                    : book.stock
                      ? 'Có sẵn tại Hồn Việt'
                      : 'Tạm hết hàng'}
                </span>
                <div className="detail-tools">
                  <button
                    type="button"
                    aria-pressed={wishlist.includes(book.id)}
                    onClick={() => toggleWishlist(book.id)}
                    aria-label="Yêu thích sách"
                  >
                    <Heart
                      size={17}
                      fill={wishlist.includes(book.id) ? 'currentColor' : 'none'}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            </section>
            <ProductPurchase
              key={book.id}
              book={book}
              quantity={quantity}
              setQuantity={setQuantity}
              verifying={loading}
            />
            <ProductReading key={'reading-' + book.id} book={book} />
          </div>
        </div>
        <ProductReviews
          key={book.id}
          bookId={book.id}
          data={reviews}
          error={reviewRequest.error}
          loading={reviewRequest.loading}
          onChange={setReviewUpdate}
          reload={reviewRequest.reload}
        />
        <ProductRecommendations book={book} />
        <Link className="button secondary detail-catalog-link" to="/sach">
          Xem tất cả <ChevronRight size={18} aria-hidden="true" />
        </Link>
      </>
    )
  );
  return (
    <div className="detail-canvas" data-scroll-pending={loading}>
      <div className="container product-page detail-page">
        <div className="detail-path">
          {book && (
            <nav className="breadcrumbs detail-breadcrumb" aria-label="Đường dẫn">
              <Link to="/sach">Sách tiếng Việt</Link>
              <ChevronRight size={13} aria-hidden="true" />
              <Link to={`/sach?category=${encodeURIComponent(book.category)}`}>
                {book.category}
              </Link>
              <ChevronRight size={13} aria-hidden="true" />
              <span aria-current="page">{book.title.split(' - ')[0]}</span>
            </nav>
          )}
          <nav className="detail-return" aria-label="Điều hướng chi tiết sách">
            <Link
              to={returnTo}
              onClick={(event) => {
                if (
                  !previous?.from ||
                  event.button !== 0 ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                )
                  return;
                event.preventDefault();
                returnToPrevious();
              }}
            >
              <ArrowLeft size={17} aria-hidden="true" />
              {returnLabel}
            </Link>
          </nav>
        </div>
        {content}
      </div>
    </div>
  );
}
