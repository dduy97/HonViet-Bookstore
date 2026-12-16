import { useState, useCallback, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Search,
  Pencil,
  ArchiveRestore,
  Archive,
  Boxes,
  ChevronLeft,
  ChevronRight,
  Download,
  Trash2,
} from 'lucide-react';
import { useApi } from '../lib/useApi';
import { api, money, discount } from '../lib/api';
import { useStore } from '../context/StoreContext';
import { Loading, ErrorState, Empty, Modal } from '../components/ui';
import type { Book } from '../types';
import BookEditor from './BookEditor';
import StockEditor from './StockEditor';
import { exportCsv } from './export';
import { allowsAdmin } from '../lib/adminAccess';
export default function Books() {
  const { data, loading, error, reload } = useApi<Book[]>('/admin/books');
  const { toast, user } = useStore();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [visibility, setVisibility] = useState('all');
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<Book | null | undefined>(undefined);
  const [stockBook, setStockBook] = useState<Book | null>(null);
  const [bookAction, setBookAction] = useState<{
    book: Book;
    type: 'visibility' | 'delete';
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  useEffect(() => {
    if (params.get('new') === 'true') {
      setEditor(null);
      setParams({}, { replace: true });
    }
  }, [params, setParams]);
  useEffect(() => setPage(1), [q, category, visibility]);
  const closeEditor = useCallback(() => setEditor(undefined), []);
  const closeStock = useCallback(() => setStockBook(null), []);
  const closeBookAction = useCallback(() => {
    if (!busy) {
      setBookAction(null);
      setActionError('');
    }
  }, [busy]);
  const filtered = (data || []).filter(
    (b) =>
      (!q ||
        `${b.title} ${b.author} ${b.sku}`
          .toLocaleLowerCase('vi')
          .includes(q.toLocaleLowerCase('vi'))) &&
      (!category || b.category === category) &&
      (visibility === 'all' || (visibility === 'active' ? b.active : !b.active)),
  );
  const pages = Math.ceil(filtered.length / 12);
  useEffect(() => setPage((current) => Math.min(current, Math.max(1, pages))), [pages]);
  const rows = filtered.slice((page - 1) * 12, page * 12);
  const confirmBookAction = async () => {
    if (!bookAction || busy) return;
    const { book, type } = bookAction;
    const path = `/admin/books/${encodeURIComponent(book.id)}`;
    setBusy(true);
    setActionError('');
    try {
      if (type === 'delete') {
        await api(path, { method: 'DELETE' });
        toast('Đã xóa sách khỏi danh mục.');
      } else {
        await api(`${path}/visibility`, {
          method: 'PATCH',
          body: JSON.stringify({ active: !book.active }),
        });
        toast(book.active ? 'Đã ẩn sách khỏi cửa hàng.' : 'Đã khôi phục sách.');
      }
      setBookAction(null);
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="admin-page-heading">
        <div>
          <h1>Quản lý sách</h1>
          <p>Chăm chút từng đầu sách, từ thông tin đến giá bán.</p>
        </div>
        <div className="heading-actions">
          <button
            className="button secondary"
            onClick={() =>
              exportCsv('danh-sach-sach', [
                ['Mã sách', 'Tên sách', 'Danh mục', 'Giá bán', 'Giá bìa', 'Tồn kho', 'Trạng thái'],
                ...filtered.map((b) => [
                  b.sku,
                  b.title,
                  b.category,
                  b.price,
                  b.originalPrice,
                  b.stock,
                  b.active ? 'Đang bán' : 'Đã ẩn',
                ]),
              ])
            }
          >
            <Download size={16} />
            Xuất CSV
          </button>
          <button className="button primary" onClick={() => setEditor(null)}>
            <Plus size={17} />
            Thêm sách
          </button>
        </div>
      </div>
      <div className="admin-panel">
        <div className="admin-table-toolbar">
          <div className="admin-search">
            <Search size={18} />
            <input
              aria-label="Tìm sách quản trị"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Tìm tên sách, tác giả hoặc mã sách…"
            />
          </div>
          <select
            aria-label="Danh mục"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">Tất cả danh mục</option>
            {[...new Set(data?.map((b) => b.category))].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select
            aria-label="Trạng thái hiển thị"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang bán</option>
            <option value="archived">Đã ẩn</option>
          </select>
        </div>
        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorState message={error} retry={reload} />
        ) : !filtered.length ? (
          <Empty title="Chưa có sách phù hợp." />
        ) : (
          <>
            <div className="table-scroll">
              <table className="admin-table books-table">
                <thead>
                  <tr>
                    <th>Sản phẩm</th>
                    <th>Danh mục</th>
                    <th>Giá bán</th>
                    <th>Tồn kho</th>
                    <th>Trạng thái</th>
                    <th className="align-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <div className="table-book">
                          <img src={b.image} alt="" />
                          <div>
                            <b>{b.title}</b>
                            <small>
                              {b.sku || 'Chưa có mã sách'}
                              {b.featured && <span className="featured-tag">Tuyển chọn</span>}
                            </small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="table-category">{b.category}</span>
                      </td>
                      <td>
                        <b>{money(b.price)}</b>
                        <small>{discount(b) > 0 ? `Giảm ${discount(b)}%` : 'Giá niêm yết'}</small>
                      </td>
                      <td>
                        <span
                          className={`stock-badge ${b.stock < (b.threshold ?? 10) ? 'low' : ''}`}
                        >
                          {b.stock} cuốn
                        </span>
                      </td>
                      <td>
                        <span className={`status-pill ${b.active ? 'completed' : 'cancelled'}`}>
                          {b.active ? 'Đang bán' : 'Đã ẩn'}
                        </span>
                      </td>
                      <td>
                        <div className="table-actions">
                          <button
                            className="icon-button"
                            title="Chỉnh sửa"
                            aria-label={`Sửa ${b.title}`}
                            onClick={() => setEditor(b)}
                          >
                            <Pencil size={16} />
                          </button>
                          {allowsAdmin(user, 'inventory') && (
                            <button
                              className="icon-button"
                              title="Nhập / xuất kho"
                              aria-label={`Điều chỉnh kho ${b.title}`}
                              onClick={() => setStockBook(b)}
                            >
                              <Boxes size={17} />
                            </button>
                          )}
                          <button
                            className="icon-button"
                            title={b.active ? 'Ẩn sách' : 'Khôi phục'}
                            aria-label={b.active ? 'Ẩn sách' : 'Khôi phục sách'}
                            onClick={() => setBookAction({ book: b, type: 'visibility' })}
                          >
                            {b.active ? <Archive size={16} /> : <ArchiveRestore size={16} />}
                          </button>
                          {allowsAdmin(user, 'owner') && (
                            <button
                              className="icon-button"
                              title="Xóa sách"
                              aria-label={`Xóa ${b.title}`}
                              onClick={() => setBookAction({ book: b, type: 'delete' })}
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>
                Hiển thị {(page - 1) * 12 + 1}–{Math.min(page * 12, filtered.length)} /{' '}
                {filtered.length} đầu sách
              </span>
              <div>
                <button
                  className="icon-button"
                  disabled={page === 1}
                  aria-label="Trang trước"
                  onClick={() => setPage(page - 1)}
                >
                  <ChevronLeft size={17} />
                </button>
                <span>
                  Trang {page} / {pages}
                </span>
                <button
                  className="icon-button"
                  disabled={page >= pages}
                  aria-label="Trang sau"
                  onClick={() => setPage(page + 1)}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
      {editor !== undefined && (
        <BookEditor
          book={editor}
          onClose={closeEditor}
          onSaved={() => {
            setEditor(undefined);
            reload();
            toast('Đã lưu thông tin sách.');
          }}
        />
      )}
      {stockBook && (
        <StockEditor
          book={stockBook}
          onClose={closeStock}
          onSaved={() => {
            setStockBook(null);
            reload();
            toast('Đã cập nhật tồn kho.');
          }}
        />
      )}
      {bookAction && (
        <Modal
          title={
            bookAction.type === 'delete'
              ? 'Xóa sách khỏi danh mục?'
              : bookAction.book.active
                ? 'Ẩn sách khỏi cửa hàng?'
                : 'Khôi phục sách?'
          }
          onClose={closeBookAction}
        >
          <div className="confirm-body">
            <p>
              <b>{bookAction.book.title}</b>
            </p>
            <p>
              {bookAction.type === 'delete'
                ? 'Sách sẽ được gỡ khỏi danh mục và dừng các đợt flash sale đang áp dụng. Lịch sử đơn hàng và xuất nhập kho vẫn được giữ.'
                : bookAction.book.active
                  ? 'Sách sẽ ngừng hiển thị và không thể đặt mới. Lịch sử đơn hàng và tồn kho vẫn được giữ; bạn có thể khôi phục sau.'
                  : 'Sách sẽ xuất hiện lại trong cửa hàng và có thể đặt mua khi còn tồn kho.'}
            </p>
            {actionError && <p className="form-error">{actionError}</p>}
            <div className="modal-actions">
              <button className="button secondary" onClick={closeBookAction} disabled={busy}>
                Quay lại
              </button>
              <button className="button primary" onClick={confirmBookAction} disabled={busy}>
                {busy
                  ? 'Đang xử lý…'
                  : bookAction.type === 'delete'
                    ? 'Xác nhận xóa'
                    : bookAction.book.active
                      ? 'Xác nhận ẩn'
                      : 'Khôi phục sách'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
