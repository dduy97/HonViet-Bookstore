import { useState, useCallback, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, Eye, Download, PackageCheck, LoaderCircle, Copy } from 'lucide-react';
import { useApi } from '../lib/useApi';
import { api, money, dateTime } from '../lib/api';
import { useStore } from '../context/StoreContext';
import { allowsAdmin } from '../lib/adminAccess';
import { Loading, ErrorState, Empty, Modal } from '../components/ui';
import type { Order } from '../types';
import { statusNames, statusSteps } from '../types';
import { OrderItems } from '../pages/Orders';
import { exportCsv } from './export';
import AfterSales, { returnLabels } from '../components/AfterSales';
import { orderLabels } from '../lib/order-labels';
export default function AdminOrders() {
  const [task, setTask] = useState('');
  const [demo, setDemo] = useState(false);
  const [page, setPage] = useState(1);
  const [query, search] = useState('');
  type OrderPage = { items: Order[]; counts: Record<string, number>; pages: number; total: number };

  const { toast, user } = useStore();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const statusParam = params.get('status');
  const status = statusParam && Object.hasOwn(statusNames, statusParam) ? statusParam : 'all';
  useEffect(() => {
    const timer = setTimeout(() => {
      search(q.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);
  const url =
    '/admin/orders?' + new URLSearchParams({ status, q: query, demo: String(demo), task });
  const { data: result, loading, error, reload } = useApi<OrderPage>(url + '&page=' + page);
  const data = result?.items;
  useEffect(() => {
    if (result && page > Math.max(1, result.pages)) setPage(Math.max(1, result.pages));
  }, [result, page]);
  const [selected, setSelected] = useState<Order | null>(null);
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const labels = orderLabels([
    ...(data || []).map((order) => order.id),
    ...(selected ? [selected.id] : []),
  ]);
  const labelFor = (id: string) => labels.get(id) || id;
  const copyReference = async () => {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(selected.id);
      toast('Đã sao chép mã tra cứu đơn hàng.');
    } catch {
      toast('Không thể sao chép tự động. Vui lòng chọn và sao chép mã tra cứu.');
    }
  };
  useEffect(() => {
    const id = params.get('order');
    if (id && data) {
      const order = data.find((o) => o.id === id);
      if (order) setSelected(order);
      else
        api<Order>('/orders/' + encodeURIComponent(id))
          .then(setSelected)
          .catch((e) => toast(e.message));
      const next = new URLSearchParams(params);
      next.delete('order');
      setParams(next, { replace: true });
    }
  }, [data, params, setParams]);
  const setStatus = (value: string) => {
    setPage(1);
    const next = new URLSearchParams(params);
    if (value === 'all') next.delete('status');
    else next.set('status', value);
    setParams(next);
  };
  const close = useCallback(() => {
    if (!busy) {
      setSelected(null);
      setActionError('');
      setTarget('');
      setReason('');
    }
  }, [busy]);
  const filtered = data || [];
  const changeStatus = async () => {
    if (!selected || !target || busy || (target === 'cancelled' && reason.trim().length < 3))
      return;
    setBusy(true);
    setActionError('');
    try {
      const updated = await api<Order>(`/admin/orders/${selected.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: target,
          ...(target === 'cancelled' && { reason: reason.trim() }),
        }),
      });
      setSelected(updated);
      setTarget('');
      setReason('');
      reload();
      toast('Đã cập nhật trạng thái đơn hàng.');
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const confirmMoney = async () => {
    if (!selected) return;
    setBusy(true);
    setActionError('');
    try {
      const updated = await api<Order>(`/admin/orders/${selected.id}/payment`, {
        method: 'PATCH',
        body: JSON.stringify({ confirmed: true }),
      });
      setSelected(updated);
      reload();
      toast('Đã xác nhận nhận tiền QR.');
    } catch (failure) {
      setActionError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="admin-page-heading">
        <div>
          <h1>Đơn hàng</h1>
          <p>Quản lý đơn hàng, cập nhật trạng thái xử lý và theo dõi giao hàng.</p>
        </div>
        <button
          className="button secondary"
          onClick={async () => {
            try {
              const rows: Order[] = [];
              for (let p = 1; p <= (result?.pages || 0); p++)
                rows.push(...(await api<OrderPage>(url + '&page=' + p)).items);
              const csvLabels = orderLabels(rows.map((o) => o.id));
              exportCsv('don-hang', [
                [
                  'Mã hiển thị',
                  'Mã tra cứu',
                  'Khách hàng',
                  'Điện thoại',
                  'Thời gian',
                  'Tổng tiền',
                  'Trạng thái',
                ],
                ...rows.map((o) => [
                  csvLabels.get(o.id) || o.id,
                  o.id,
                  o.customer.name,
                  o.customer.phone,
                  dateTime(o.created_at),
                  o.total,
                  statusNames[o.status],
                ]),
              ]);
            } catch (e) {
              toast((e as Error).message);
            }
          }}
        >
          <Download size={17} />
          Xuất CSV
        </button>
      </div>
      <div className="admin-status-tabs">
        <button className={status === 'all' ? 'active' : ''} onClick={() => setStatus('all')}>
          Tất cả <span>{Object.values(result?.counts || {}).reduce((a, b) => a + b, 0)}</span>
        </button>
        {Object.entries(statusNames).map(([value, label]) => (
          <button
            key={value}
            className={status === value ? 'active' : ''}
            onClick={() => setStatus(value)}
          >
            {label}
            <span>{result?.counts[value] || 0}</span>
          </button>
        ))}
      </div>
      <section className="admin-panel">
        <div className="admin-table-toolbar">
          <div className="admin-search">
            <Search size={18} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Tìm đơn hàng"
              placeholder="Mã đơn, tên khách hàng hoặc số điện thoại…"
            />
          </div>
          <select
            aria-label="Việc cần xử lý"
            style={{ maxWidth: 210 }}
            value={task}
            onChange={(e) => {
              setTask(e.target.value);
              setStatus('all');
            }}
          >
            <option value="">Mọi nghiệp vụ</option>
            <option value="returns">Chờ xử lý đổi trả</option>
            <option value="refunds">Chờ hoàn tiền</option>
            <option value="reports">Chờ đối soát QR</option>
          </select>
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={demo}
              onChange={(e) => {
                setDemo(e.target.checked);
                setPage(1);
              }}
            />
            Bao gồm đơn mẫu
          </label>
          <button className="button secondary" onClick={reload}>
            Làm mới
          </button>
        </div>
        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorState message={error} retry={reload} />
        ) : !filtered.length ? (
          <Empty
            title="Chưa có đơn hàng trong danh sách này."
            description="Đơn mới sẽ xuất hiện khi khách đặt sách tại cửa hàng."
          />
        ) : (
          <div className="table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Khách hàng</th>
                  <th>Số lượng</th>
                  <th>Ngày đặt</th>
                  <th>Thanh toán</th>
                  <th>Trạng thái</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filtered.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <button
                        className="table-link text-button order-code-link"
                        onClick={() => setSelected(o)}
                      >
                        {labelFor(o.id)}
                      </button>
                      {o.id.startsWith('DEMO-') && <small>Dữ liệu mẫu</small>}
                    </td>
                    <td>
                      <b>{o.customer.name}</b>
                      <small>{o.customer.phone}</small>
                    </td>
                    <td>{o.items.reduce((s, i) => s + i.quantity, 0)} cuốn</td>
                    <td>{dateTime(o.created_at)}</td>
                    <td>
                      <b>{money(o.total)}</b>
                      <small>
                        {o.payment?.method === 'free'
                          ? 'Miễn phí'
                          : o.payment?.method === 'qr'
                            ? 'QR'
                            : 'COD'}{' '}
                        ·{' '}
                        {o.payment?.method === 'free'
                          ? 'Không cần thu tiền'
                          : o.payment?.status === 'refunded'
                            ? 'Đã hoàn tiền'
                            : o.payment?.status === 'paid'
                              ? 'Đã nhận tiền'
                              : o.payment?.status === 'refund_required'
                                ? 'Cần hoàn tiền'
                                : o.payment?.status === 'reported'
                                  ? 'Khách báo đã chuyển'
                                  : 'Chưa ghi nhận thu tiền'}
                      </small>
                    </td>
                    <td>
                      <span className={`status-pill ${o.status}`}>{statusNames[o.status]}</span>
                      {o.afterSale && <small>Đổi trả · {returnLabels[o.afterSale.state]}</small>}
                    </td>
                    <td>
                      <button
                        className="icon-button"
                        aria-label={`Xem đơn ${labelFor(o.id)}`}
                        onClick={() => setSelected(o)}
                      >
                        <Eye size={18} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {result && result.pages > 1 && (
        <nav className="workflow-actions" aria-label="Trang đơn hàng">
          <button
            className="button secondary"
            disabled={page <= 1 || loading}
            onClick={() => setPage(page - 1)}
          >
            Trang trước
          </button>
          <span>
            Trang {page} / {result.pages} · {result.total} đơn
          </span>
          <button
            className="button secondary"
            disabled={page >= result.pages || loading}
            onClick={() => setPage(page + 1)}
          >
            Trang sau
          </button>
        </nav>
      )}
      {selected && (
        <Modal
          title={`Đơn hàng ${labelFor(selected.id)}`}
          onClose={close}
          wide
          className="order-inspector"
        >
          <div className="admin-order-detail">
            <div className="admin-order-meta">
              <div>
                <p>
                  Đặt lúc <b>{dateTime(selected.created_at)}</b>
                </p>
                <small>Cập nhật gần nhất: {dateTime(selected.updated_at)}</small>
                <details className="order-reference">
                  <summary>Mã tra cứu đầy đủ</summary>
                  <div>
                    <code>{selected.id}</code>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Sao chép mã tra cứu"
                      onClick={copyReference}
                    >
                      <Copy size={15} />
                    </button>
                  </div>
                </details>
              </div>
              <span className={`status-pill ${selected.status}`}>
                {statusNames[selected.status]}
              </span>
            </div>
            <div className="admin-order-columns">
              <section className="order-products-panel">
                <h3>
                  Sản phẩm{' '}
                  <span>{selected.items.reduce((sum, item) => sum + item.quantity, 0)} cuốn</span>
                </h3>
                <OrderItems order={selected} />
                <div className="order-costs">
                  <p>
                    Tạm tính <b>{money(selected.subtotal)}</b>
                  </p>
                  <p>
                    {selected.delivery?.label || 'Giao hàng'} <b>{money(selected.shipping)}</b>
                  </p>
                  {selected.couponCode && (
                    <p>
                      Mã {selected.couponCode}{' '}
                      <b>
                        {selected.discount ? '−' + money(selected.discount) : 'Miễn phí giao hàng'}
                      </b>
                    </p>
                  )}
                  <p>
                    Tổng cộng <strong>{money(selected.total)}</strong>
                  </p>
                </div>
              </section>
              <section className="admin-order-address">
                <h3>Thông tin người nhận</h3>
                <b className="order-recipient-name">{selected.customer.name}</b>
                <p>
                  <a href={`tel:${selected.customer.phone}`}>{selected.customer.phone}</a>
                </p>
                {selected.customer.email && (
                  <p>
                    <a href={`mailto:${selected.customer.email}`}>{selected.customer.email}</a>
                  </p>
                )}
                <p>
                  {selected.customer.address}, {selected.customer.city}
                </p>
                <h4>Ghi chú</h4>
                <p>{selected.note || 'Không có ghi chú'}</p>
                {selected.cancellation && (
                  <>
                    <h3>
                      {selected.cancellation.by === 'system'
                        ? 'Hết thời gian thanh toán'
                        : selected.cancellation.by === 'store'
                          ? 'Lý do cửa hàng hủy đơn'
                          : 'Lý do khách hủy đơn'}
                    </h3>
                    <p>{selected.cancellation.reason}</p>
                    <small>{dateTime(selected.cancellation.at)}</small>
                  </>
                )}
                <h4 className="order-payment-heading">Thanh toán</h4>
                <p>
                  {selected.payment?.method === 'free'
                    ? 'Không cần thanh toán'
                    : selected.payment?.method === 'qr'
                      ? 'Chuyển khoản VietQR'
                      : 'Thanh toán khi nhận hàng (COD)'}
                </p>
                {selected.payment?.method === 'qr' && (
                  <div className="payment-admin-review">
                    <p>
                      Nội dung: <b>{selected.payment.reference}</b>
                    </p>
                    <p>
                      Tài khoản: {selected.payment.bank} · {selected.payment.account}
                    </p>
                    <p>
                      {selected.payment.status === 'refunded'
                        ? 'Đã hoàn tiền'
                        : selected.payment.status === 'paid'
                          ? 'Đã xác nhận nhận tiền'
                          : selected.payment.status === 'refund_required'
                            ? 'Cần xử lý hoàn tiền'
                            : selected.payment.status === 'reported'
                              ? 'Khách đã báo chuyển khoản'
                              : 'Chưa ghi nhận chuyển khoản'}
                    </p>
                    {allowsAdmin(user, 'payments') &&
                      !['paid', 'refund_required', 'refunded'].includes(selected.payment.status) &&
                      selected.status !== 'cancelled' && (
                        <details>
                          <summary>Đối soát giao dịch QR</summary>
                          <p>
                            Kiểm tra ngân hàng đã nhận đúng {money(selected.total)} với nội dung{' '}
                            {selected.payment.reference} trước khi xác nhận.
                          </p>
                          <button className="button primary" disabled={busy} onClick={confirmMoney}>
                            Xác nhận đã nhận đủ tiền
                          </button>
                        </details>
                      )}
                  </div>
                )}
              </section>
            </div>
            <div className="admin-order-workflow">
              <h3>
                <PackageCheck size={19} />
                Xử lý đơn hàng
              </h3>
              {selected.status !== 'cancelled' && (
                <ol className="order-progress" aria-label="Tiến trình đơn hàng">
                  {['pending', 'confirmed', 'shipping', 'completed'].map((step, index, steps) => (
                    <li
                      key={step}
                      className={index <= steps.indexOf(selected.status) ? 'is-reached' : ''}
                      aria-current={step === selected.status ? 'step' : undefined}
                    >
                      <span>{index + 1}</span>
                      {statusNames[step]}
                    </li>
                  ))}
                </ol>
              )}
              {statusSteps[selected.status]?.length ? (
                <>
                  <div className="workflow-actions">
                    {statusSteps[selected.status].map((next) => (
                      <button
                        className={`button ${target === next ? 'primary' : 'secondary'}`}
                        key={next}
                        onClick={() => setTarget(next)}
                        disabled={busy}
                      >
                        {next === 'cancelled' ? 'Hủy đơn' : statusNames[next]}
                      </button>
                    ))}
                  </div>
                  {target && (
                    <div className="workflow-confirm">
                      <p>
                        {target === 'cancelled'
                          ? 'Hủy đơn sẽ hoàn lại toàn bộ số lượng sách vào kho. Đơn đã hủy không thể mở lại.'
                          : `Bạn đang chuyển đơn sang “${statusNames[target]}”. Vui lòng kiểm tra trước khi xác nhận.`}
                      </p>
                      {target === 'cancelled' && (
                        <label className="cancellation-reason-field">
                          Lý do hủy đơn gửi khách hàng
                          <textarea
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            rows={3}
                            minLength={3}
                            maxLength={500}
                            required
                            disabled={busy}
                            placeholder="Ví dụ: Cửa hàng không còn đủ số lượng sách để giao."
                          />
                        </label>
                      )}
                      <button
                        className="button primary"
                        onClick={changeStatus}
                        disabled={busy || (target === 'cancelled' && reason.trim().length < 3)}
                      >
                        {busy ? (
                          <LoaderCircle size={16} className="spin" />
                        ) : target === 'cancelled' ? (
                          'Xác nhận hủy đơn'
                        ) : (
                          'Xác nhận cập nhật'
                        )}
                      </button>
                    </div>
                  )}
                </>
              ) : selected.status === 'cancelled' ? (
                <p className="muted">Đơn hàng đã hủy.</p>
              ) : null}
              {actionError && (
                <p className="form-error" role="alert">
                  {actionError}
                </p>
              )}
            </div>
            <AfterSales
              admin
              key={selected.id}
              order={selected}
              onUpdate={(updated) => {
                setSelected(updated);
                reload();
              }}
            />
          </div>
        </Modal>
      )}
    </>
  );
}
