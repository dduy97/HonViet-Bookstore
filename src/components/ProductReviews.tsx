import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { api, dateTime } from '../lib/api';
import CountedTextarea from './CountedTextarea';
import { Modal } from './ui';

export interface ReviewSummary {
  bookId: string;
  canReview?: boolean;
  photoEnabled?: boolean;
  average: number;
  count: number;
  distribution?: Partial<Record<number, number>>;
  mine: {
    rating: number;
    body: string;
    status?: 'published' | 'pending' | 'hidden';
    hasPhoto?: boolean;
  } | null;
  items: {
    key: number;
    name: string;
    rating: number;
    body: string;
    updatedAt: string;
    own: boolean;
    photo?: string | null;
  }[];
}

const photoDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Không thể đọc ảnh.'));
    reader.readAsDataURL(file);
  });

export function ProductStars({ rating }: { rating: number }) {
  return (
    <span className="detail-stars" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((level) => (
        <Star key={level} size={15} className={level <= Math.round(rating) ? 'star-filled' : ''} />
      ))}
    </span>
  );
}

export default function ProductReviews({
  bookId,
  data,
  error,
  loading,
  onChange,
  reload,
}: {
  bookId: string;
  data: ReviewSummary | null;
  error: string;
  loading: boolean;
  onChange: (data: ReviewSummary) => void;
  reload: () => void;
}) {
  const { user, toast } = useStore();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [page, setPage] = useState(1);
  const [slice, setSlice] = useState<ReviewSummary | null>(null);
  const [pageError, setPageError] = useState('');
  useEffect(() => {
    setPage(1);
    setSlice(null);
  }, [data]);
  useEffect(() => {
    setPageError('');
    setSlice(null);
    if (page === 1) return;
    const controller = new AbortController();
    api<ReviewSummary>('/books/' + encodeURIComponent(bookId) + '/reviews?page=' + page, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) setSlice(res);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setPageError(err.message);
      });
    return () => controller.abort();
  }, [bookId, page]);
  const average = data?.average || 0;
  const count = data?.count || 0;
  const isReader = user?.role === 'customer';
  const canWrite = isReader && data?.canReview === true;
  const next = `/sach/${encodeURIComponent(bookId)}#danh-gia-san-pham`;
  const accountLink = (mode: 'login' | 'register') =>
    `/tai-khoan?${new URLSearchParams({ mode, next })}`;
  const update = async (method: 'PUT' | 'DELETE', form?: HTMLFormElement) => {
    const body = form ? new FormData(form) : null;
    setBusy(true);
    setFailure('');
    try {
      const file = body?.get('photo');
      let photo: string | undefined;
      if (file instanceof File && file.size) {
        if (
          file.size > 2 * 1024 * 1024 ||
          !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
        )
          throw new Error('Chọn ảnh JPG, PNG hoặc WebP tối đa 2 MB.');
        photo = await photoDataUrl(file);
      }
      const result = await api<ReviewSummary>(`/books/${encodeURIComponent(bookId)}/reviews`, {
        method,
        body: body
          ? JSON.stringify({
              rating: Number(body.get('rating')),
              body: body.get('body'),
              photo,
              removePhoto: body.get('removePhoto') === 'on',
            })
          : undefined,
      });
      onChange(result);
      setEditing(false);
      setRemoving(false);
      toast(method === 'DELETE' ? 'Đã xóa đánh giá của bạn.' : 'Đánh giá đã được hiển thị.');
    } catch (error) {
      setFailure((error as Error).message);
      window.dispatchEvent(new Event('honviet:notifications'));
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void update('PUT', event.currentTarget);
  };

  return (
    <section
      className="product-reading-panel detail-reviews"
      id="danh-gia-san-pham"
      aria-labelledby="detail-rating-heading"
    >
      <h2 id="detail-rating-heading">Đánh giá sản phẩm</h2>
      {error && (
        <p role="alert">
          {error}{' '}
          <button className="text-button" onClick={reload}>
            Thử lại
          </button>
        </p>
      )}
      <div className="detail-review-content">
        <div className="detail-rating-score">
          <div>
            <strong>{average.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}</strong>
            <span>/5</span>
          </div>
          <ProductStars rating={average} />
          <small>({count.toLocaleString('vi-VN')} đánh giá)</small>
        </div>
        <ul className="detail-rating-distribution" aria-label="Phân bố số sao">
          {[5, 4, 3, 2, 1].map((rating) => {
            const percent = count
              ? Math.round(((data?.distribution?.[rating] ?? 0) / count) * 100)
              : 0;
            return (
              <li key={rating}>
                <span>{rating} sao</span>
                <progress value={percent} max={100} aria-label={`Tỷ lệ ${rating} sao`} />
                <span>{percent}%</span>
              </li>
            );
          })}
        </ul>
        <div className="reader-review-actions">
          {loading && !data && <p role="status">Đang tải đánh giá…</p>}
          {!isReader && (
            <p className="detail-review-invite">
              {user
                ? 'Dùng tài khoản độc giả để viết nhận xét.'
                : 'Chỉ thành viên mới có thể viết nhận xét.'}{' '}
              Vui lòng{' '}
              <Link className="detail-link" to={accountLink('login')}>
                đăng nhập
              </Link>{' '}
              hoặc{' '}
              <Link className="detail-link" to={accountLink('register')}>
                đăng ký
              </Link>
              .
            </p>
          )}
          {isReader && !loading && data && !canWrite && (
            <p className="detail-review-invite">
              Bạn có thể đánh giá sau khi đơn mua sách này hoàn thành.{' '}
              <Link className="detail-link" to="/don-hang">
                Xem đơn hàng
              </Link>
            </p>
          )}
          {canWrite && !editing && (
            <button
              className="button secondary"
              onClick={() => {
                setFailure('');
                setEditing(true);
              }}
            >
              {data?.mine ? 'Sửa đánh giá của bạn' : 'Viết đánh giá'}
            </button>
          )}
          {isReader && data?.mine && !editing && (
            <button
              className="text-button"
              onClick={() => {
                setFailure('');
                setRemoving(true);
              }}
            >
              Xóa đánh giá
            </button>
          )}
        </div>
      </div>
      {canWrite && data?.mine?.status === 'pending' && (
        <p className="auth-notice" role="status">
          Đánh giá cũ chưa hiển thị. Hãy sửa và gửi lại để hệ thống kiểm tra tự động.
        </p>
      )}
      {canWrite && data?.mine?.status === 'hidden' && (
        <p className="auth-notice" role="status">
          Đánh giá của bạn đã được ẩn. Bạn có thể chỉnh sửa và gửi lại để kiểm tra tự động.
        </p>
      )}
      {canWrite && editing && (
        <form className="reader-review-form" onSubmit={submit}>
          <fieldset>
            <legend>Chấm điểm</legend>
            <div className="reader-review-stars">
              {[1, 2, 3, 4, 5].map((rating) => (
                <label key={rating}>
                  <input
                    type="radio"
                    name="rating"
                    value={rating}
                    defaultChecked={rating === (data?.mine?.rating || 5)}
                    required
                  />
                  {rating} <Star size={14} aria-label="sao" />
                </label>
              ))}
            </div>
          </fieldset>
          <CountedTextarea
            label="Nhận xét"
            name="body"
            minLength={1}
            maxLength={1400}
            rows={4}
            initialValue={data?.mine?.body}
          />
          <p className="context-note">
            Nhận xét phù hợp sẽ hiển thị ngay sau khi hệ thống kiểm tra từ ngữ.
          </p>
          {data?.photoEnabled ? (
            <label className="review-photo-field">
              Ảnh đánh giá{' '}
              <small className="context-note">
                Bạn có thể đính kèm một ảnh JPG, PNG hoặc WebP tối đa 2 MB.
              </small>
              <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" />
            </label>
          ) : (
            <p className="context-note">
              Hiện nhà sách nhận đánh giá bằng chữ. Đính kèm ảnh sẽ mở khi dịch vụ kiểm tra ảnh sẵn
              sàng.
            </p>
          )}
          {!!data?.mine?.hasPhoto && (
            <label className="review-remove-photo">
              <input type="checkbox" name="removePhoto" /> Gỡ ảnh đã đính kèm
            </label>
          )}
          {failure && (
            <p role="alert" className="form-error">
              {failure}
            </p>
          )}
          <div className="reader-review-actions">
            <button className="button primary" disabled={busy}>
              Lưu đánh giá
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => setEditing(false)}
            >
              Hủy
            </button>
          </div>
        </form>
      )}
      {count > 20 && (
        <nav
          aria-label="Trang đánh giá"
          style={{ display: 'flex', gap: 16, alignItems: 'center', justifyContent: 'center' }}
        >
          <button className="text-button" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Trang trước
          </button>
          Trang {page} / {Math.ceil(count / 20)}
          <button
            className="text-button"
            disabled={page * 20 >= count}
            onClick={() => setPage(page + 1)}
          >
            Trang sau
          </button>
        </nav>
      )}
      {pageError && <p role="alert">{pageError}</p>}
      {(page === 1 ? data : slice)?.items?.map((review) => (
        <article className="reader-review-item" key={review.key}>
          <header>
            <strong>
              {review.name}
              {review.own && <small> · Bạn</small>}
            </strong>
            <time dateTime={review.updatedAt}>{dateTime(review.updatedAt)}</time>
          </header>
          <div aria-label={`${review.rating} trên 5 sao`} role="img">
            <ProductStars rating={review.rating} />
          </div>
          <p>{review.body}</p>
          {review.photo && (
            <img
              className="review-photo"
              src={review.photo}
              alt="Ảnh đánh giá của độc giả"
              loading="lazy"
            />
          )}
        </article>
      ))}
      {removing && (
        <Modal title="Xóa đánh giá của bạn" onClose={() => !busy && setRemoving(false)}>
          <div className="confirm-body">
            <p>Bạn có chắc muốn xóa đánh giá này? Thao tác này không thể hoàn tác.</p>
            {failure && (
              <p role="alert" className="form-error">
                {failure}
              </p>
            )}
            <div className="modal-actions">
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => setRemoving(false)}
              >
                Hủy
              </button>
              <button
                className="button primary"
                disabled={busy}
                onClick={() => void update('DELETE')}
              >
                Xóa đánh giá
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
