import { useCallback, useState } from 'react';
import { Plus, RefreshCw, Search } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { api, dateTime, money } from '../lib/api';
import { useApi } from '../lib/useApi';
import { useStore } from '../context/StoreContext';
import { Empty, ErrorState, Loading, Modal } from '../components/ui';
import FlashSaleEditor, { normalizeSaleSearch } from './FlashSaleEditor';

interface Sale {
  id: string;
  book_id: string;
  title: string;
  base_price: number;
  price: number;
  quota: number;
  starts_at: string;
  ends_at: string;
  used: number;
  active: number;
  stock: number;
  book_active: number;
}
function saleStatus(sale: Sale, now: string) {
  if (!sale.active) return ['cancelled', 'Đã dừng'];
  if (sale.ends_at <= now) return ['cancelled', 'Đã kết thúc'];
  if (sale.starts_at > now) return ['pending', 'Đã lên lịch'];
  if (sale.used >= sale.quota) return ['cancelled', 'Hết suất'];
  if (!sale.book_active || !sale.stock || sale.price >= sale.base_price)
    return ['pending', 'Tạm không hiển thị'];
  return ['completed', 'Đang diễn ra'];
}

export default function FlashSales() {
  const { action } = useParams();
  const sales = useApi<Sale[]>('/admin/flash-sales');
  const { toast } = useStore();
  const [stopping, setStopping] = useState<Sale | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = useCallback(() => {
    if (busy) return;
    setStopping(null);
    setError('');
  }, [busy]);
  const now = new Date().toISOString();
  const stop = async () => {
    if (!stopping) return;
    setError('');
    setBusy(true);
    try {
      await api('/admin/flash-sales/' + stopping.id + '/stop', { method: 'PATCH' });
      setStopping(null);
      sales.reload();
      toast('Đã dừng flash sale.');
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (action === 'them') return <FlashSaleEditor onSaved={sales.reload} />;
  const query = normalizeSaleSearch(search);
  const results =
    sales.data?.filter((sale) => {
      const [status] = saleStatus(sale, now);
      return (
        (filter === 'all' || filter === status) &&
        normalizeSaleSearch(`${sale.title} ${sale.book_id}`).includes(query)
      );
    }) ?? [];
  return (
    <>
      <header className="admin-page-heading">
        <div>
          <h1>Flash Sale</h1>
          <p>Lên lịch giảm giá theo đầu sách và giới hạn số suất.</p>
        </div>
        <Link className="button primary" to="/admin/flash-sale/them">
          <Plus size={18} /> Tạo ưu đãi
        </Link>
      </header>
      <div className="admin-panel admin-flash-table">
        <div className="admin-table-toolbar">
          <label className="admin-table-search">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              aria-label="Tìm flash sale theo tên sách"
              placeholder="Tìm theo tên sách"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <select
            aria-label="Lọc trạng thái Flash Sale"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="all">Mọi trạng thái</option>
            <option value="completed">Đang diễn ra</option>
            <option value="pending">Đã lên lịch hoặc tạm ẩn</option>
            <option value="cancelled">Đã kết thúc, đã dừng hoặc hết suất</option>
          </select>
          <button className="button secondary" onClick={sales.reload}>
            <RefreshCw size={15} /> Làm mới
          </button>
        </div>
        {sales.loading ? (
          <Loading />
        ) : sales.error ? (
          <ErrorState message={sales.error} retry={sales.reload} />
        ) : results.length ? (
          <div className="table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Sách</th>
                  <th>Giá ưu đãi</th>
                  <th>Lịch (UTC+7)</th>
                  <th>Đã giữ suất</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {results.map((sale) => {
                  const [status, label] = saleStatus(sale, now);
                  return (
                    <tr key={sale.id}>
                      <td>
                        <b>{sale.title}</b>
                        {sale.id.startsWith('demo-sale-') && <small>Mẫu</small>}
                      </td>
                      <td>
                        <strong className="admin-flash-price">{money(sale.price)}</strong>
                        <del>{money(sale.base_price)}</del>
                      </td>
                      <td>
                        {dateTime(sale.starts_at)}
                        <small>Đến {dateTime(sale.ends_at)}</small>
                      </td>
                      <td>
                        <span className="admin-flash-usage">
                          {sale.used} / {sale.quota}
                        </span>
                        <progress
                          max={sale.quota}
                          value={sale.used}
                          aria-label={`Số suất đã giữ của ${sale.title}`}
                        />
                      </td>
                      <td>
                        <span className={'status-pill ' + status}>{label}</span>
                      </td>
                      <td>
                        {!!sale.active && sale.ends_at > now && (
                          <button
                            className="button secondary small-button"
                            onClick={() => {
                              setError('');
                              setStopping(sale);
                            }}
                          >
                            Dừng
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="Chưa có ưu đãi phù hợp" />
        )}
      </div>
      {stopping && (
        <Modal title="Dừng ưu đãi" onClose={close}>
          <div className="confirm-body">
            <p>
              Giá của <strong>{stopping.title}</strong> sẽ trở về giá bán thông thường cho các đơn
              mới.
            </p>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="modal-actions">
              <button className="button secondary" disabled={busy} onClick={close}>
                Giữ ưu đãi
              </button>
              <button className="button primary" disabled={busy} onClick={stop}>
                {busy ? 'Đang xử lý…' : 'Xác nhận dừng'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
