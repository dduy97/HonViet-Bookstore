import { Link } from 'react-router-dom';
import { Asterisk, BookOpen, ChevronRight } from 'lucide-react';
import { useApi } from '../lib/useApi';
import type { Book } from '../types';
import type { ReactNode } from 'react';
import BookCard from './BookCard';
import { Loading, ErrorState } from './ui';
export function RecommendationShelf({
  id,
  to,
  children,
  home = false,
}: {
  id: string;
  to: string;
  children: ReactNode;
  home?: boolean;
}) {
  return (
    <section
      className={`product-recommendations${home ? ' container home-recommendations' : ''}`}
      aria-labelledby={id}
    >
      <header className="recommendation-heading">
        <BookOpen className="recommendation-emblem" size={62} aria-hidden="true" />
        <div className="recommendation-heading-title">
          <Asterisk size={26} strokeWidth={1.8} aria-hidden="true" />
          <h2 id={id}>Gợi ý cho bạn</h2>
          <Asterisk size={26} strokeWidth={1.8} aria-hidden="true" />
        </div>
        <Link className="recommendation-topic-link" to={to}>
          Khám phá sách <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </header>
      {children}
    </section>
  );
}

export function RecommendationGrid({ books }: { books: Book[] }) {
  return (
    <div className="book-grid recommendation-grid">
      {books.map((item) => (
        <BookCard key={item.id} book={item} detailPage layout="recommendation" />
      ))}
    </div>
  );
}

export default function ProductRecommendations({ book }: { book: Book }) {
  const { data, loading, error, reload } = useApi<{ related: Book[]; discover: Book[] }>(
    `/books/${encodeURIComponent(book.id)}/recommendations?layout=detail`,
  );
  if (loading)
    return (
      <div data-scroll-pending="true">
        <Loading />
      </div>
    );
  if (error) return <ErrorState message={error} retry={reload} />;

  return (
    <>
      {!!data?.related?.length && (
        <section className="detail-related-books" aria-labelledby="related-books-heading">
          <h2 id="related-books-heading">Hồn Việt giới thiệu</h2>
          <RecommendationGrid books={data.related} />
          <Link
            className="button secondary"
            to={`/sach?category=${encodeURIComponent(book.category)}`}
          >
            Xem thêm sách cùng chủ đề <ChevronRight size={16} aria-hidden="true" />
          </Link>
        </section>
      )}
      {!!data?.discover?.length && (
        <RecommendationShelf id="recommended-books-heading" to="/sach">
          <RecommendationGrid books={data.discover} />
        </RecommendationShelf>
      )}
    </>
  );
}
