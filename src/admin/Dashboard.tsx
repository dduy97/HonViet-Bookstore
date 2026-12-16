import { orderLabels } from '../lib/order-labels';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import {
  Banknote,
  BookOpen,
  Boxes,
  CalendarDays,
  ChevronRight,
  Inbox,
  Plus,
  ShoppingBag,
} from 'lucide-react';
import { useApi } from '../lib/useApi';
import { money, dateTime } from '../lib/api';
import type { Category, Overview } from '../types';
import { statusNames } from '../types';
import { Loading, ErrorState } from '../components/ui';
import { allowsAdmin } from '../lib/adminAccess';
import { useStore } from '../context/StoreContext';

const integer = new Intl.NumberFormat('vi-VN');
const compactMoney = new Intl.NumberFormat('vi-VN', {
  notation: 'compact',
  maximumFractionDigits: 1,
});
const calendar = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Bangkok',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function shortDate(date: string) {
  return date.slice(5).split('-').reverse().join('/');
}

function RevenueChart({ days }: { days: Overview['days'] }) {
  const max = Math.max(...days.map(({ revenue }) => revenue), 0);
  const roundedUnit = max > 0 ? 10 ** Math.floor(Math.log10(max / 3)) : 1;
  const step = Math.ceil(max / (3 * roundedUnit)) * roundedUnit;
  const limit = step * 3 || 1;
  const periodTotal = days.reduce((sum, day) => sum + day.revenue, 0);

  return (
    <section className="admin-panel revenue-panel">
      <div className="panel-heading admin-revenue-heading">
        <div>
          <h2>Doanh thu theo ngày</h2>
          <p>
            Đơn hoàn thành từ {shortDate(days[0]?.date || '')} đến{' '}
            {shortDate(days.at(-1)?.date || '')}
          </p>
        </div>
        <span className="admin-chart-total">{money(periodTotal)}</span>
      </div>
      <div
        className="revenue-chart"
        role="img"
        aria-label={`Doanh thu theo ngày: ${days.map((day) => `${shortDate(day.date)}: ${money(day.revenue)}`).join(', ')}`}
      >
        <div className="chart-grid-lines" aria-hidden="true">
          {[3, 2, 1, 0].map((tick) => (
            <span key={tick}>
              {max || tick === 0 ? `${compactMoney.format(step * tick)} ₫` : ''}
            </span>
          ))}
        </div>
        <div className={`chart-bars${days.length > 7 ? ' dense-chart' : ''}`} aria-hidden="true">
          {days.map((day, index) => (
            <div className="chart-bar-column" key={day.date}>
              <div
                className="chart-bar-track"
                title={`${shortDate(day.date)} · ${money(day.revenue)}`}
              >
                {day.revenue > 0 && (
                  <span
                    style={{ height: `${(day.revenue / limit) * 100}%` }}
                    className={day.revenue === max ? 'chart-bar-peak' : undefined}
                  />
                )}
              </div>
              {(days.length <= 7 || index % 6 === 0 || index === days.length - 1) && (
                <small>{shortDate(day.date)}</small>
              )}
            </div>
          ))}
        </div>
        {!periodTotal && (
          <span className="zero-chart-label">
            Chưa có đơn hoàn thành trong khoảng thời gian này.
          </span>
        )}
      </div>
    </section>
  );
}

function CategoryItems({ categories, total }: { categories: Category[]; total: number }) {
  return (
    <ul className="admin-category-list">
      {categories.map(({ name, count }) => {
        const share = Math.round((count / total) * 100);
        return (
          <li className="category-stat" key={name}>
            <div>
              <span>{name}</span>
              <b>{integer.format(count)}</b>
            </div>
            <div className="category-stat-track" aria-hidden="true">
              <span style={{ width: `${share}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default function Dashboard() {
  const { user } = useStore();
  const canEditBooks = allowsAdmin(user, 'catalog');
  const canReadOrders = allowsAdmin(user, 'orders');
  const [period, setPeriod] = useState('month');
  const [month, setMonth] = useState(() =>
    new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }).slice(0, 7),
  );
  const [demo, setDemo] = useState(false);
  const { data, loading, error, reload } = useApi<Overview>(
    `/admin/overview?${period === 'month' ? `month=${month}` : `days=${period}`}&demo=${demo}`,
  );
  const labels = orderLabels((data?.recentOrders ?? []).map((order) => order.id));
  const categories = data
    ? [...data.categoryCounts].sort(
        (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'vi'),
      )
    : [];
  const listedBooks = categories.reduce((count, category) => count + category.count, 0);
  const metrics = data
    ? [
        {
          label: 'Doanh thu hoàn thành',
          value: money(data.revenue),
          note: 'Tổng tiền đơn hoàn thành trong kỳ, sau giảm giá và gồm phí giao hàng.',
          icon: Banknote,
          color: 'metric-ruby',
        },
        {
          label: 'Đơn hàng toàn thời gian',
          value: integer.format(data.orders),
          note: `Có ${integer.format(data.pending)} đơn đang chờ xác nhận.`,
          icon: ShoppingBag,
          color: 'metric-amber',
        },
        {
          label: 'Đầu sách trong kho',
          value: integer.format(data.books),
          note: `Có ${integer.format(listedBooks)} đầu sách đang được bán.`,
          icon: BookOpen,
          color: 'metric-blue',
        },
        {
          label: 'Số sách tồn kho',
          value: integer.format(data.units),
          note: `Có ${integer.format(data.lowStock || 0)} đầu sách dưới ngưỡng tồn kho.`,
          icon: Boxes,
          color: 'metric-teal',
        },
      ]
    : [];

  return (
    <div className="admin-dashboard">
      <div className="admin-page-heading dashboard-heading">
        <div>
          <h1>Tổng quan cửa hàng</h1>
          <p>Theo dõi doanh thu, đơn hàng và tình trạng tồn kho.</p>
        </div>
        {canEditBooks && (
          <Link className="button primary" to="/admin/sach?new=true">
            <Plus size={17} aria-hidden="true" />
            Thêm sách
          </Link>
        )}
      </div>

      <div className="dashboard-filters">
        <span className="admin-date">
          <CalendarDays size={16} aria-hidden="true" />
          {calendar.format(new Date())}
        </span>
        <div className="dashboard-controls">
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={demo}
              onChange={(event) => setDemo(event.target.checked)}
            />
            Đơn hàng mẫu {data?.demoOrders ? `(${integer.format(data.demoOrders)})` : ''}
          </label>
          <label className="report-month-picker">
            Tháng báo cáo
            <input
              type="month"
              aria-label="Tháng báo cáo"
              min="1900-01"
              max="2199-12"
              value={month}
              onChange={(event) => {
                if (event.target.value) {
                  setMonth(event.target.value);
                  setPeriod('month');
                }
              }}
            />
          </label>
          <div className="dashboard-period" role="group" aria-label="Khoảng thời gian biểu đồ">
            {['7', '30', 'month'].map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={period === value}
                onClick={() => setPeriod(value)}
              >
                {value === 'month' ? 'Theo tháng' : `${value} ngày`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={reload} />
      ) : (
        data && (
          <>
            <p className="report-period-note">
              Kỳ báo cáo: {data.periodStart.split('-').reverse().join('/')} –{' '}
              {data.periodEnd.split('-').reverse().join('/')} (giờ Việt Nam).{' '}
              {demo ? 'Bao gồm đơn hàng mẫu.' : 'Đã loại đơn hàng mẫu.'}
            </p>
            <div className="admin-metrics">
              {metrics.map(({ label, value, note, icon: Icon, color }) => (
                <article className="metric-card" key={label}>
                  <div>
                    <span className={`metric-icon ${color}`}>
                      <Icon size={18} aria-hidden="true" />
                    </span>
                    <span className="metric-label">{label}</span>
                  </div>
                  <strong>{value}</strong>
                  <p className="context-note">{note}</p>
                </article>
              ))}
            </div>

            <section className="admin-panel">
              <h2>Lợi nhuận gộp từ sách</h2>
              <strong>
                {data.completedOrders > data.missingCosts
                  ? money(data.grossProfit)
                  : 'Chưa có đơn đủ giá vốn'}
              </strong>
              <p className="context-note">
                Tiền sách sau giảm giá trừ giá nhập tại thời điểm đặt, không gồm phí giao hàng.{' '}
                {data.missingCosts > 0 && <>Chưa tính {data.missingCosts} đơn thiếu giá nhập.</>}
              </p>
            </section>
            <div className="dashboard-middle">
              <RevenueChart days={data.days} />
              <section className="admin-panel dashboard-categories">
                <div className="panel-heading">
                  <div>
                    <h2>Danh mục được mua nhiều nhất</h2>
                    <p>
                      {integer.format(data.soldUnits)} cuốn từ{' '}
                      {integer.format(data.completedOrders)} đơn hoàn thành trong kỳ
                    </p>
                  </div>
                </div>
                {data.categorySales.length ? (
                  <CategoryItems categories={data.categorySales} total={data.soldUnits} />
                ) : (
                  <p className="admin-categories-empty">
                    Chưa có sách bán trong khoảng thời gian này.
                  </p>
                )}
              </section>
            </div>
            <section className="admin-panel report-bestsellers">
              <div className="panel-heading">
                <div>
                  <h2>Sách bán chạy trong kỳ</h2>
                  <p>
                    Xếp hạng theo số cuốn trong đơn hoàn thành. Giá trị sách chưa trừ mã giảm giá và
                    không gồm phí giao hàng.
                  </p>
                </div>
              </div>
              {data.topBooks.length ? (
                <div className="table-scroll">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Hạng</th>
                        <th>Tên sách</th>
                        <th>Danh mục</th>
                        <th className="align-right">Số cuốn</th>
                        <th className="align-right">Giá trị sách</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.topBooks.map((book, index) => (
                        <tr key={book.id}>
                          <td>
                            <span className="report-rank">{index + 1}</span>
                          </td>
                          <td>
                            <strong>{book.title}</strong>
                          </td>
                          <td>{book.category}</td>
                          <td className="align-right">{integer.format(book.quantity)}</td>
                          <td className="align-right">{money(book.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="admin-empty">
                  <BookOpen size={28} />
                  <p>Chưa có đơn hoàn thành trong kỳ đã chọn.</p>
                </div>
              )}
            </section>

            {canReadOrders && (
              <section className="admin-panel dashboard-orders">
                <div className="panel-heading">
                  <div>
                    <h2>Đơn hàng gần đây</h2>
                    <p>Xem chi tiết đơn mới và trạng thái xử lý.</p>
                  </div>
                  <Link className="button secondary" to="/admin/don-hang">
                    Tất cả đơn hàng <ChevronRight size={15} aria-hidden="true" />
                  </Link>
                </div>
                {data.recentOrders.length ? (
                  <div
                    className="table-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Bảng đơn hàng gần đây"
                  >
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th scope="col">Mã đơn hàng</th>
                          <th scope="col">Khách hàng</th>
                          <th scope="col">Thời gian</th>
                          <th scope="col" className="align-right">
                            Tổng tiền
                          </th>
                          <th scope="col">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.recentOrders.map((order) => (
                          <tr key={order.id}>
                            <td>
                              <Link
                                to={`/admin/don-hang?order=${encodeURIComponent(order.id)}`}
                                className="table-link"
                              >
                                {labels.get(order.id)}
                              </Link>
                              {order.id.startsWith('DEMO-') && <small>Dữ liệu mẫu</small>}
                            </td>
                            <td>
                              <b>{order.customer.name}</b>
                              <small>{order.customer.phone}</small>
                            </td>
                            <td>{dateTime(order.created_at)}</td>
                            <td className="align-right">
                              <b>{money(order.total)}</b>
                            </td>
                            <td>
                              <span className={`status-pill ${order.status}`}>
                                {statusNames[order.status]}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="admin-empty">
                    <Inbox size={28} aria-hidden="true" />
                    <h3>Chưa có đơn hàng</h3>
                    <p>Đơn mới sẽ xuất hiện tại đây.</p>
                  </div>
                )}
              </section>
            )}

            <div className="admin-quick-actions">
              {allowsAdmin(user, 'inventory') && (
                <Link to="/admin/kho">
                  <Boxes size={17} aria-hidden="true" />
                  Kiểm tra tồn kho <ChevronRight size={15} aria-hidden="true" />
                </Link>
              )}
              {canReadOrders && (
                <Link to="/admin/don-hang?status=pending">
                  <ShoppingBag size={17} aria-hidden="true" />
                  {integer.format(data.pending)} đơn chờ xác nhận{' '}
                  <ChevronRight size={15} aria-hidden="true" />
                </Link>
              )}
            </div>
          </>
        )
      )}
    </div>
  );
}
