import { useState, useCallback } from 'react';
import { Search, Boxes, PackagePlus, History, Download } from 'lucide-react';
import { useApi } from '../lib/useApi';
import { dateTime } from '../lib/api';
import { useStore } from '../context/StoreContext';
import { Loading, ErrorState, Empty } from '../components/ui';
import type { Book } from '../types';
import StockEditor from './StockEditor';
import { shortOrderLabel } from '../lib/order-labels';
import { activityActor } from './activityText';
import { exportCsv } from './export';
interface Movement {
  id: string;
  book_id: string;
  title: string;
  delta: number;
  reason: string;
  actor: string;
  actor_name?: string | null;
  created_at: string;
}
function isOutOfStock(book: Book) {
  return book.active && book.stock === 0;
}

export default function Inventory() {
  const { data: books, loading, error, reload } = useApi<Book[]>('/admin/books');
  const movements = useApi<Movement[]>('/admin/inventory');
  const [tab, setTab] = useState('stock');
  const [q, setQ] = useState('');
  const [low, setLow] = useState(false);
  const [onlyOut, setOnlyOut] = useState(false);
  const outCount = books?.filter(isOutOfStock).length ?? 0;
  const [selected, setSelected] = useState<Book | null>(null);
  const { toast } = useStore();
  const close = useCallback(() => setSelected(null), []);
  const filtered = (books || []).filter(
    (b) =>
      (!onlyOut || isOutOfStock(b)) &&
      (!low || (b.active && b.stock < (b.threshold ?? 10))) &&
      `${b.title} ${b.sku}`.toLocaleLowerCase('vi').includes(q.toLocaleLowerCase('vi')),
  );
  return (
    <>
      <div className="admin-page-heading">
        <div>
          <h1>Kho sách</h1>
          <p>Quản lý số lượng tồn kho, cập nhật nhập xuất và tra cứu lịch sử giao dịch.</p>
        </div>
        <button
          className="button secondary"
          onClick={() =>
            exportCsv('ton-kho', [
              ['Mã sách', 'Tên sách', 'Tồn kho'],
              ...filtered.map((b) => [b.sku, b.title, b.stock]),
            ])
          }
        >
          <Download size={16} />
          Xuất tồn kho
        </button>
      </div>
      <div className="inventory-summary">
        <div>
          <Boxes size={22} />
          <span>
            Tổng số lượng<strong>{books?.reduce((s, b) => s + b.stock, 0) || 0} cuốn</strong>
          </span>
        </div>
        <div>
          <PackagePlus size={22} />
          <span>
            Đầu sách còn hàng
            <strong>{books?.filter((b) => b.stock > 0).length || 0} đầu sách</strong>
          </span>
        </div>
        <div>
          <History size={22} />
          <span>
            Cần bổ sung
            <strong>
              {books?.filter((b) => b.stock < (b.threshold ?? 10) && b.active).length || 0} đầu sách
            </strong>
          </span>
        </div>
      </div>
      {books?.some((b) => b.active && b.stock < (b.threshold ?? 10)) && (
        <div role="status" className="admin-panel">
          Một số sách đang dưới ngưỡng tồn kho.{' '}
          <button
            className="text-button"
            onClick={() => {
              setTab('stock');
              setLow(true);
              setOnlyOut(false);
              setQ('');
            }}
          >
            Xem sách cần nhập
          </button>
        </div>
      )}
      <div className="admin-status-tabs">
        <button className={tab === 'stock' ? 'active' : ''} onClick={() => setTab('stock')}>
          Tồn kho hiện tại
        </button>
        <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>
          Lịch sử nhập / xuất
        </button>
      </div>
      <section className="admin-panel">
        {tab === 'stock' ? (
          <>
            <div className="admin-table-toolbar">
              <div className="admin-search">
                <Search size={18} />
                <input
                  placeholder="Tìm sách trong kho…"
                  aria-label="Tìm sách trong kho"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>
              <label className="checkbox-field">
                <input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} />
                Dưới ngưỡng cảnh báo
              </label>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={onlyOut}
                  onChange={(e) => setOnlyOut(e.target.checked)}
                />
                Hết hàng ({outCount})
              </label>
            </div>
            {loading ? (
              <Loading />
            ) : error ? (
              <ErrorState message={error} retry={reload} />
            ) : !filtered.length ? (
              <Empty title="Không có sách phù hợp." />
            ) : (
              <div className="table-scroll">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Sách</th>
                      <th>Danh mục</th>
                      <th>Hiển thị</th>
                      <th>Tồn hiện tại</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((b) => (
                      <tr key={b.id}>
                        <td>
                          <div className="table-book">
                            <img src={b.image} alt="" />
                            <div>
                              <b>{b.title}</b>
                              <small>{b.sku}</small>
                            </div>
                          </div>
                        </td>
                        <td>{b.category}</td>
                        <td>{b.active ? 'Đang bán' : 'Đã ẩn'}</td>
                        <td>
                          <span
                            className={`stock-badge ${b.stock < (b.threshold ?? 10) ? 'low' : ''}`}
                          >
                            {b.stock} cuốn
                          </span>
                        </td>
                        <td>
                          <button
                            className="button small-button secondary"
                            onClick={() => setSelected(b)}
                          >
                            Nhập / Xuất
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="panel-heading">
              <div>
                <h2>Lịch sử biến động kho</h2>
                <p>
                  Hiển thị 300 giao dịch gần nhất, bao gồm xuất kho theo đơn hàng và hoàn kho khi
                  hủy đơn.
                </p>
              </div>
              <button className="button secondary" onClick={movements.reload}>
                Làm mới
              </button>
            </div>
            {movements.loading ? (
              <Loading />
            ) : movements.error ? (
              <ErrorState message={movements.error} retry={movements.reload} />
            ) : !movements.data?.length ? (
              <Empty title="Chưa có biến động kho." />
            ) : (
              <div className="table-scroll">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Thời gian</th>
                      <th>Sách</th>
                      <th>Biến động</th>
                      <th>Lý do</th>
                      <th>Người thực hiện</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.data.map((m) => (
                      <tr key={m.id}>
                        <td>{dateTime(m.created_at)}</td>
                        <td className="inventory-title">{m.title}</td>
                        <td>
                          <b className={m.delta > 0 ? 'positive-text' : 'negative-text'}>
                            {m.delta > 0 ? '+' : ''}
                            {m.delta}
                          </b>
                        </td>
                        <td>
                          {m.reason.replace(/\bHV-[A-Z0-9]+-[A-Z0-9]{6}\b/gi, shortOrderLabel)}
                        </td>
                        <td>{activityActor(m)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>
      {selected && (
        <StockEditor
          book={selected}
          onClose={close}
          onSaved={() => {
            setSelected(null);
            reload();
            movements.reload();
            toast('Đã ghi nhận biến động kho.');
          }}
        />
      )}
    </>
  );
}
