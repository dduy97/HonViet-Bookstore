import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Star, Trash2, EyeOff, Eye } from 'lucide-react';
import { useApi } from '../lib/useApi';
import { api, dateTime } from '../lib/api';
import { useStore } from '../context/StoreContext';
import { Empty, ErrorState, Loading, Modal } from '../components/ui';

type ReviewStatus = 'pending' | 'published' | 'hidden';
type Review = {
  bookId: string;
  userId: string;
  title: string;
  name: string;
  body: string;
  rating: number;
  status: ReviewStatus;
  updatedAt: string;
  revision: string | null;
  reasons: string[];
  hasPhoto: number;
};
const labels: Record<ReviewStatus, string> = {
  pending: 'Đánh giá cũ chưa hiển thị',
  published: 'Đang hiển thị',
  hidden: 'Đã ẩn',
};
const endpoint = (review: Review) =>
  '/admin/reviews/' + encodeURIComponent(review.bookId) + '/' + encodeURIComponent(review.userId);

function ReviewStars({ rating }: { rating: number }) {
  return (
    <span className="admin-review-stars" role="img" aria-label={`${rating} trên 5 sao`}>
      {Array.from({ length: 5 }, (_, index) => (
        <Star
          key={index}
          size={14}
          aria-hidden="true"
          className={index < rating ? 'filled' : ''}
          fill={index < rating ? 'currentColor' : 'none'}
        />
      ))}
    </span>
  );
}

export default function Reviews() {
  const [status, setStatus] = useState<ReviewStatus>('published');
  const [page, setPage] = useState(1);
  const [active, select] = useState<Review>();
  const [photo, setPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [action, setAction] = useState<'hidden' | 'deleted' | null>(null);
  const [reason, setReason] = useState('');
  const { toast } = useStore();
  const {
    data,
    loading,
    error: loadError,
    reload,
  } = useApi<{ items: Review[]; pages: number; total: number }>(
    '/admin/reviews?status=' + status + '&page=' + page,
  );
  const open = (review: Review) => {
    setPhoto(false);
    setError('');
    setAction(null);
    setReason('');
    select(review);
  };
  const decide = async (next: 'published' | 'hidden' | 'deleted') => {
    if (!active || busy) return;
    if (next !== 'published' && reason.trim().length < 4) {
      setError('Vui lòng nhập lý do từ 4 đến 500 ký tự để thông báo cho khách hàng.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api(endpoint(active), {
        method: next === 'deleted' ? 'DELETE' : 'PATCH',
        body: JSON.stringify({
          status: next,
          revision: active.revision ?? active.updatedAt,
          ...(next !== 'published' ? { reason: reason.trim() } : {}),
        }),
      });
      select(undefined);
      reload();
      toast(
        next === 'published'
          ? 'Đã hiển thị lại đánh giá.'
          : next === 'deleted'
            ? 'Đã xóa đánh giá và gửi thông báo cho khách hàng.'
            : 'Đã ẩn đánh giá và gửi thông báo cho khách hàng.',
      );
      if (data?.items.length === 1 && page > 1) setPage(page - 1);
    } catch (failure) {
      setError((failure as Error).message);
      reload();
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="admin-page-heading review-page-heading">
        <div>
          <h1>Đánh giá sản phẩm</h1>
          <p>Quản lý nhận xét của khách hàng và xử lý nội dung không phù hợp.</p>
        </div>
      </div>
      <section className="admin-panel review-admin-panel" aria-label="Danh sách đánh giá">
        <nav className="review-admin-tabs" aria-label="Trạng thái đánh giá">
          {(Object.entries(labels) as [ReviewStatus, string][]).map(([key, label]) => (
            <button
              type="button"
              key={key}
              className="button secondary"
              aria-pressed={status === key}
              onClick={() => {
                setStatus(key);
                setPage(1);
              }}
            >
              {label}
            </button>
          ))}
        </nav>
        {loading ? (
          <Loading />
        ) : loadError ? (
          <ErrorState message={loadError} retry={reload} />
        ) : !data?.items.length ? (
          <Empty title="Chưa có đánh giá trong mục này" />
        ) : (
          <>
            <ul className="review-admin-list">
              {data.items.map((review) => (
                <li key={review.bookId + ':' + review.userId}>
                  <div className="review-row-content">
                    <Link
                      className="review-row-title"
                      to={'/sach/' + encodeURIComponent(review.bookId)}
                    >
                      {review.title}
                    </Link>
                    <div className="review-row-meta">
                      <span className="review-row-customer">{review.name}</span>
                      <ReviewStars rating={review.rating} />
                      <time dateTime={review.updatedAt}>{dateTime(review.updatedAt)}</time>
                    </div>
                    <p className="review-row-excerpt">{review.body}</p>
                    {!!review.reasons.length && (
                      <small className="context-note review-flag">
                        Lý do cần xem xét: {review.reasons.join('; ')}.
                      </small>
                    )}
                  </div>
                  <button
                    type="button"
                    className="button secondary review-row-open"
                    aria-label="Xem đánh giá"
                    onClick={() => open(review)}
                  >
                    <Eye size={16} aria-hidden="true" /> Xem chi tiết
                  </button>
                </li>
              ))}
            </ul>
            {data.pages > 1 && (
              <div className="editor-actions">
                <button
                  type="button"
                  className="button secondary"
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  Trang trước
                </button>
                <span>
                  {page} / {data.pages}
                </span>
                <button
                  type="button"
                  className="button secondary"
                  disabled={page >= data.pages}
                  onClick={() => setPage(page + 1)}
                >
                  Trang sau
                </button>
              </div>
            )}
          </>
        )}
      </section>
      {active && (
        <Modal
          title="Chi tiết đánh giá"
          className="review-inspector"
          onClose={() => !busy && select(undefined)}
        >
          <div className="review-inspector-content">
            <div className="review-inspector-book">
              <small>Sản phẩm được đánh giá</small>
              <Link to={'/sach/' + encodeURIComponent(active.bookId)}>{active.title}</Link>
            </div>
            <dl className="review-inspector-facts">
              <div>
                <dt>Khách hàng</dt>
                <dd>{active.name}</dd>
              </div>
              <div>
                <dt>Cập nhật lúc</dt>
                <dd>{dateTime(active.updatedAt)}</dd>
              </div>
              <div>
                <dt>Điểm đánh giá</dt>
                <dd className="review-inspector-rating">
                  <ReviewStars rating={active.rating} />
                </dd>
              </div>
              <div>
                <dt>Trạng thái</dt>
                <dd>
                  <span className={`review-inspector-status ${active.status}`}>
                    {labels[active.status]}
                  </span>
                </dd>
              </div>
            </dl>
            <section className="review-inspector-comment">
              <h3>Nội dung nhận xét</h3>
              <p className="review-admin-body">{active.body}</p>
            </section>
            {!!active.reasons.length && <p className="auth-notice">{active.reasons.join(' · ')}</p>}
            {!!active.hasPhoto &&
              (photo ? (
                <img
                  className="review-photo"
                  src={
                    '/api' +
                    endpoint(active) +
                    '/photo?revision=' +
                    encodeURIComponent(active.revision || '')
                  }
                  alt="Ảnh độc giả gửi để kiểm duyệt"
                />
              ) : (
                <button type="button" className="button secondary" onClick={() => setPhoto(true)}>
                  Mở ảnh đính kèm
                </button>
              ))}
            {action && (
              <div className="review-inspector-confirm">
                <h3>{action === 'deleted' ? 'Xóa đánh giá này?' : 'Ẩn đánh giá này?'}</h3>
                <p>
                  {action === 'deleted'
                    ? 'Nội dung và ảnh đính kèm sẽ bị xóa. Khách hàng sẽ nhận được lý do bên dưới.'
                    : 'Đánh giá sẽ ngừng hiển thị công khai. Khách hàng sẽ nhận được lý do bên dưới.'}
                </p>
                <label>
                  Lý do {action === 'deleted' ? 'xóa' : 'ẩn'} đánh giá
                  <textarea
                    autoFocus
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    minLength={4}
                    maxLength={500}
                    rows={3}
                    placeholder="Nhập lý do cụ thể gửi đến khách hàng…"
                  />
                </label>
                <div className="review-inspector-actions">
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={() => {
                      setAction(null);
                      setError('');
                    }}
                  >
                    Quay lại
                  </button>
                  <button
                    className="button primary"
                    disabled={busy}
                    onClick={() => void decide(action)}
                  >
                    {busy ? 'Đang xử lý…' : action === 'deleted' ? 'Xác nhận xóa' : 'Xác nhận ẩn'}
                  </button>
                </div>
              </div>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {!action && (
              <div className="review-inspector-actions">
                <button
                  type="button"
                  className="button secondary review-delete"
                  disabled={busy}
                  onClick={() => setAction('deleted')}
                >
                  <Trash2 size={16} /> Xóa đánh giá
                </button>
                {active.status !== 'hidden' && (
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() => setAction('hidden')}
                  >
                    <EyeOff size={16} /> Ẩn đánh giá
                  </button>
                )}
                {active.status !== 'published' && (
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy}
                    onClick={() => void decide('published')}
                  >
                    Kiểm tra và hiển thị lại
                  </button>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
