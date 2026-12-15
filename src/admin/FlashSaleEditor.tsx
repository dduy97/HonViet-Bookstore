import { useState, type FormEvent } from 'react';
import { ArrowLeft, Flame, Search, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api, money } from '../lib/api';
import { useApi } from '../lib/useApi';
import { useStore } from '../context/StoreContext';
import { Empty, ErrorState, Loading } from '../components/ui';
import type { Book } from '../types';

const dateInput = (time: number) =>
  new Date(time)
    .toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' })
    .replace(' ', 'T')
    .slice(0, 16);

export const normalizeSaleSearch = (value: string) =>
  value.toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();

export default function FlashSaleEditor({ onSaved }: { onSaved: () => void }) {
  const { data, loading, error, reload } = useApi<Book[]>('/admin/books');
  const [selected, setSelected] = useState<Book[]>([]);
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [dates] = useState(() => {
    const now = Date.now();
    return { start: dateInput(now), end: dateInput(now + 86400000) };
  });
  const { toast } = useStore();
  const navigate = useNavigate();
  const results =
    data?.filter(
      (book) =>
        book.active &&
        book.price > 1 &&
        normalizeSaleSearch(`${book.title} ${book.author} ${book.sku} ${book.id}`).includes(
          submittedQuery,
        ),
    ) ?? [];
  const toggle = (book: Book) =>
    setSelected((items) =>
      items.some(({ id }) => id === book.id)
        ? items.filter(({ id }) => id !== book.id)
        : [...items, book],
    );

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected.length || busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setFailure('');
    try {
      await api('/admin/flash-sales', {
        method: 'POST',
        body: JSON.stringify({
          startsAt: new Date(`${form.get('start')}:00+07:00`).toISOString(),
          endsAt: new Date(`${form.get('end')}:00+07:00`).toISOString(),
          books: selected.map(({ id }) => ({
            bookId: id,
            price: Number(form.get(`price-${id}`)),
            quota: Number(form.get(`quota-${id}`)),
          })),
        }),
      });
      toast(`Đã lưu lịch Flash Sale cho ${selected.length} đầu sách.`);
      onSaved();
      navigate('/admin/flash-sale');
    } catch (reason) {
      setFailure((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Link className="admin-editor-back" to="/admin/flash-sale">
        <ArrowLeft size={16} /> Danh sách ưu đãi
      </Link>
      <header className="admin-page-heading">
        <div>
          <h1>Tạo lịch Flash Sale</h1>
          <p>
            Chọn nhiều sách dùng chung một lịch. Bạn có thể đặt giá và số suất riêng cho từng đầu
            sách.
          </p>
        </div>
      </header>
      <div className="admin-flash-editor">
        <section className="admin-panel admin-editor-form" aria-labelledby="flash-picker-heading">
          <h2 id="flash-picker-heading">Chọn sách</h2>
          <form
            className="admin-flash-search"
            onSubmit={(event) => {
              event.preventDefault();
              setSubmittedQuery(normalizeSaleSearch(query));
            }}
          >
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                if (!event.target.value) setSubmittedQuery('');
              }}
              placeholder="Tên sách, tác giả hoặc ISBN"
              aria-label="Tìm sách trong kho"
            />
            <button className="button secondary" type="submit">
              <Search size={16} /> Tìm sách
            </button>
          </form>
          {loading ? (
            <Loading />
          ) : error ? (
            <ErrorState message={error} retry={reload} />
          ) : !results.length ? (
            <Empty title="Không tìm thấy sách phù hợp" />
          ) : (
            <ul className="admin-flash-picker">
              {results.map((book) => {
                const checked = selected.some(({ id }) => id === book.id);
                return (
                  <li key={book.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={busy || (!checked && selected.length >= 50)}
                        onChange={() => toggle(book)}
                      />
                      <img src={book.displayImage || book.image} alt="" loading="lazy" />
                      <span>
                        <strong>{book.title}</strong>
                        <small>
                          {money(book.price)} · Tồn kho {book.stock}
                        </small>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <form className="admin-panel admin-editor-form stack-form" onSubmit={submit}>
          <h2>Thời gian áp dụng</h2>
          <div className="admin-editor-columns">
            <label>
              Bắt đầu (UTC+7)
              <input
                name="start"
                type="datetime-local"
                defaultValue={dates.start}
                disabled={busy}
                required
              />
            </label>
            <label>
              Kết thúc (UTC+7)
              <input
                name="end"
                type="datetime-local"
                defaultValue={dates.end}
                disabled={busy}
                required
              />
            </label>
          </div>
          <h2>
            Sách đã chọn{' '}
            <span className="admin-count" aria-live="polite">
              {selected.length}/50
            </span>
          </h2>
          {!selected.length && (
            <p className="context-note">Chọn sách từ danh sách để đặt giá ưu đãi và số suất.</p>
          )}
          <ul className="admin-flash-selected">
            {selected.map((book) => (
              <li key={book.id}>
                <div>
                  <strong>{book.title}</strong>
                  <button
                    className="icon-button"
                    type="button"
                    disabled={busy}
                    aria-label={`Bỏ chọn ${book.title}`}
                    onClick={() => toggle(book)}
                  >
                    <X size={16} />
                  </button>
                </div>
                <div className="admin-editor-columns">
                  <label>
                    Giá ưu đãi (đ)
                    <input
                      name={`price-${book.id}`}
                      type="number"
                      min="1"
                      max={book.price - 1}
                      defaultValue={Math.max(1, Math.floor(book.price * 0.8))}
                      disabled={busy}
                      required
                    />
                  </label>
                  <label>
                    Số suất
                    <input
                      name={`quota-${book.id}`}
                      type="number"
                      min="1"
                      max="100000"
                      defaultValue={Math.max(1, Math.min(20, book.stock))}
                      disabled={busy}
                      required
                    />
                  </label>
                </div>
              </li>
            ))}
          </ul>
          {failure && (
            <p className="form-error" role="alert">
              {failure}
            </p>
          )}
          <div className="editor-actions">
            <button
              className="button secondary"
              type="button"
              disabled={busy}
              onClick={() => navigate('/admin/flash-sale')}
            >
              Hủy
            </button>
            <button className="button primary" disabled={busy || !selected.length}>
              <Flame size={17} /> {busy ? 'Đang lưu…' : 'Lưu lịch'}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
