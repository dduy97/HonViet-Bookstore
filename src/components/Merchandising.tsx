import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { BookPage } from '../types';
import BookCard from './BookCard';
import { useApi } from '../lib/useApi';
import { ErrorState, Loading } from './ui';

export default function Merchandising() {
  const { data, error, loading, reload } = useApi<BookPage>('/books?flash=true&limit=12');
  const [now, setNow] = useState(Date.now);
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ previous: false, next: false });
  const catalogOffers = (data?.items || [])
    .filter((book) => book.flashSale)
    .sort((a, b) => a.flashSale!.endsAt.localeCompare(b.flashSale!.endsAt));
  const offers = catalogOffers.filter((book) => Date.parse(book.flashSale!.endsAt) > now);
  const upcomingExpiry = offers[0]?.flashSale?.endsAt;
  const catalogExpiry = catalogOffers[0]?.flashSale?.endsAt;
  const offerCount = offers.length;
  useEffect(() => {
    const carousel = track.current;
    if (!carousel) return;
    const sync = () => {
      const previous = carousel.scrollLeft > 2;
      const next = carousel.scrollWidth - carousel.scrollLeft - carousel.clientWidth > 2;
      setEdges((current) =>
        current.previous === previous && current.next === next ? current : { previous, next },
      );
    };
    const observer = new ResizeObserver(sync);
    observer.observe(carousel);
    carousel.addEventListener('scroll', sync, { passive: true });
    sync();
    return () => {
      observer.disconnect();
      carousel.removeEventListener('scroll', sync);
    };
  }, [offerCount]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!catalogExpiry) return;
    const timer = setTimeout(
      reload,
      Math.min(2147483647, Math.max(0, Date.parse(catalogExpiry) - Date.now() + 150)),
    );
    return () => clearTimeout(timer);
  }, [catalogExpiry, reload]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) reload();
    }, 30000);
    return () => clearInterval(timer);
  }, [reload]);
  const seconds = upcomingExpiry
    ? Math.max(0, Math.ceil((Date.parse(upcomingExpiry) - now) / 1000))
    : 0;
  const days = Math.floor(seconds / 86400);
  const clock = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60].map(
    (part) => String(part).padStart(2, '0'),
  );
  const move = (direction: number) => {
    const carousel = track.current;
    carousel?.scrollBy({
      left: direction * carousel.clientWidth,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    });
  };
  return (
    <section
      className="catalog-market-flash"
      aria-labelledby="flash-heading"
      data-scroll-pending={loading}
    >
      <div className="container">
        <header className="catalog-market-flash-header">
          <h2 id="flash-heading" aria-label="Flash Sale">
            <span className="flash-title" aria-hidden="true">
              Fla
              <Zap />h Sale
            </span>
          </h2>
          {offers.length > 0 && (
            <div
              className="catalog-market-countdown"
              aria-label="Thời gian còn lại của ưu đãi kết thúc sớm nhất"
            >
              <span>Kết thúc trong</span>
              <time
                dateTime={`PT${seconds}S`}
                aria-label={`${days} ngày ${clock[0]} giờ ${clock[1]} phút ${clock[2]} giây`}
              >
                {days > 0 && <span className="flash-clock-days">{days} ngày</span>}
                {clock.map((part, index) => (
                  <span className="flash-clock-unit" key={index}>
                    {part}
                  </span>
                ))}
              </time>
            </div>
          )}
          <Link className="catalog-market-more" to="/sach?flash=true">
            Xem tất cả <ChevronRight size={17} aria-hidden="true" />
          </Link>
        </header>
        {offers.length ? (
          <div className="catalog-market-flash-carousel">
            <div className="catalog-market-flash-grid" ref={track}>
              {offers.map((book) => (
                <BookCard key={book.id} book={book} layout="flash" />
              ))}
            </div>
            {edges.previous && (
              <button
                className="flash-carousel-button previous"
                type="button"
                onClick={() => move(-1)}
                aria-label="Xem ưu đãi trước"
              >
                <ChevronLeft size={20} />
              </button>
            )}
            {edges.next && (
              <button
                className="flash-carousel-button next"
                type="button"
                onClick={() => move(1)}
                aria-label="Xem thêm ưu đãi Flash Sale"
              >
                <ChevronRight size={20} />
              </button>
            )}
          </div>
        ) : loading ? (
          <Loading />
        ) : error ? (
          <ErrorState message={error} retry={reload} />
        ) : (
          <p className="catalog-market-flash-empty">Hiện chưa có Flash Sale đang diễn ra.</p>
        )}
      </div>
    </section>
  );
}
