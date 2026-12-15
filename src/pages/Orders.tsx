import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams, useNavigate } from 'react-router-dom';
import { Check, PackageCheck, Truck, ClipboardList, CheckCircle2, ArrowLeft } from 'lucide-react';
import { api, dateTime, money } from '../lib/api';
import {
  claimLegacyReceipt,
  cleanOrderId,
  cleanOrderToken,
  readReceipts,
  saveReceipt,
} from '../lib/shop-storage';
import { useStore } from '../context/StoreContext';
import type { Order, OrderReceipt } from '../types';
import { statusNames } from '../types';
import { Loading, Empty, ErrorState } from '../components/ui';
import PaymentPanel from '../components/PaymentPanel';
import AfterSales from '../components/AfterSales';
import OrderAccess from '../components/OrderAccess';
import CancelOrder from '../components/CancelOrder';
import OrderCancellationNotice from '../components/OrderCancellationNotice';
import { orderLabels } from '../lib/order-labels';
export function OrderItems({ order, limit }: { order: Order; limit?: number }) {
  return (
    <div className="order-items">
      {order.items.slice(0, limit).map((item) => (
        <div key={item.bookId}>
          {item.image && <img src={item.image} alt="" />}
          <div>
            <Link to={`/sach/${item.bookId}`}>{item.title}</Link>
            <p>
              {money(item.price)} × {item.quantity}
            </p>
          </div>
          <b>{money(item.price * item.quantity)}</b>
        </div>
      ))}
    </div>
  );
}
export default function Orders({ accountOnly = false }: { accountOnly?: boolean }) {
  const navigate = useNavigate();
  const [lookupError, setLookupError] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const { user, authLoading } = useStore();
  const lookup = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLookupError('');
    const form = new FormData(e.currentTarget);
    let id = cleanOrderId(String(form.get('id') || ''));
    const token = cleanOrderToken(String(form.get('token') || ''));
    if (!id || !token) {
      setLookupError(
        !id
          ? 'Vui lòng nhập mã đơn bắt đầu bằng HV-.'
          : 'Vui lòng sao chép mã truy cập từ phần Thông tin tra cứu đơn. Mã mới gồm 22 ký tự; mã cũ vẫn được hỗ trợ.',
      );
      return;
    }
    setLookupBusy(true);
    try {
      const found = await api<Order>(
        '/orders/' +
          (id.length === 9 && id.split('-').length === 2 ? 'lookup/' : '') +
          encodeURIComponent(id),
        {
          headers: { 'X-Order-Token': token },
        },
      );
      id = found.id;
      saveReceipt(user, { id, token });
      navigate(`/don-hang/${encodeURIComponent(id)}`);
    } catch (e) {
      setLookupError((e as Error).message);
    } finally {
      setLookupBusy(false);
    }
  };
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersScope, setOrdersScope] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [filter, setFilter] = useState('all');
  const scope = user?.id ?? 'guest';
  const visibleOrders = !authLoading && ordersScope === scope ? orders : [];
  const labels = orderLabels(visibleOrders.map((order) => order.id));
  const filteredOrders = visibleOrders.filter(
    (order) => filter === 'all' || order.status === filter,
  );
  useEffect(() => {
    if (authLoading) return;
    let alive = true;
    setLoading(true);
    setError('');
    const local = accountOnly ? [] : readReceipts(user);
    Promise.all([
      user ? api<Order[]>('/orders') : Promise.resolve([]),
      Promise.allSettled(
        (Array.isArray(local) ? local : []).map((r) =>
          api<Order>(`/orders/${r.id}`, { headers: { 'X-Order-Token': r.token } }),
        ),
      ),
    ])
      .then(([account, localOrders]) => {
        const merged = new Map(account.map((o) => [o.id, o]));
        for (const result of localOrders)
          if (result.status === 'fulfilled') merged.set(result.value.id, result.value);
        if (alive) {
          setOrders([...merged.values()].sort((a, b) => b.created_at.localeCompare(a.created_at)));
          setOrdersScope(scope);
          if (
            localOrders.length > 0 &&
            localOrders.every((r) => r.status === 'rejected') &&
            !account.length
          )
            setError('Không tải được các đơn đã lưu. Vui lòng thử lại.');
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [user, authLoading, version, accountOnly, scope]);
  return (
    <div className="container commerce-page customer-orders-page">
      <div className="page-heading">
        <div>
          <h1>Đơn hàng của tôi</h1>
          <p>
            {accountOnly
              ? 'Theo dõi các đơn thuộc tài khoản của bạn.'
              : 'Theo dõi tiến độ và quản lý các đơn hàng đã đặt.'}
          </p>
        </div>
        <button className="button secondary" onClick={() => setVersion((v) => v + 1)}>
          Cập nhật trạng thái
        </button>
      </div>
      {!accountOnly && (
        <details className="order-lookup">
          <summary>Tra cứu đơn bằng mã truy cập riêng tư</summary>
          <form onSubmit={lookup}>
            <label>
              Mã đơn hàng
              <input name="id" required maxLength={80} placeholder="HV-…" autoComplete="off" />
            </label>
            <label>
              Mã truy cập
              <input
                name="token"
                required
                maxLength={240}
                placeholder="Mã đã sao chép sau khi đặt hàng"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <button className="button secondary" disabled={lookupBusy}>
              {lookupBusy ? 'Đang tra cứu…' : 'Tra cứu đơn'}
            </button>
            {lookupError && (
              <p className="form-error" role="alert">
                {lookupError}
              </p>
            )}
          </form>
        </details>
      )}
      <div className="customer-order-tabs" role="group" aria-label="Lọc trạng thái đơn hàng">
        {[['all', 'Tất cả'], ...Object.entries(statusNames)].map(([value, label]) => (
          <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {label}
            <span>
              {value === 'all'
                ? visibleOrders.length
                : visibleOrders.filter((order) => order.status === value).length}
            </span>
          </button>
        ))}
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={() => setVersion((v) => v + 1)} />
      ) : filteredOrders.length ? (
        <div className="orders-list">
          {filteredOrders.map((order) => (
            <article className="order-card" key={order.id}>
              <div className="order-card-head">
                <div>
                  <b>{labels.get(order.id) || order.id}</b>
                  <span>{dateTime(order.created_at)}</span>
                </div>
                <span className={`status-pill ${order.status}`}>{statusNames[order.status]}</span>
              </div>
              <OrderCancellationNotice order={order} compact />
              <OrderItems order={order} limit={2} />
              {order.items.length > 2 && (
                <p className="order-more-items">
                  Còn {order.items.length - 2} sản phẩm trong đơn. Chọn “Xem đơn hàng” để xem đầy
                  đủ.
                </p>
              )}
              <div className="order-card-foot">
                <span>
                  Tổng cộng: <strong>{money(order.total)}</strong>
                </span>
                <Link
                  className="button secondary"
                  to={`/don-hang/${order.id}`}
                  state={{ returnTo: accountOnly ? '/tai-khoan?tab=orders' : '/don-hang' }}
                >
                  Xem đơn hàng
                </Link>
                <CancelOrder
                  order={order}
                  onCancelled={(updated) =>
                    setOrders((current) =>
                      current.map((item) => (item.id === updated.id ? updated : item)),
                    )
                  }
                />
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty
          title={
            visibleOrders.length ? 'Chưa có đơn trong trạng thái này.' : 'Bạn chưa có đơn hàng.'
          }
          description={
            visibleOrders.length
              ? 'Chọn trạng thái khác để tiếp tục xem.'
              : 'Khi bạn đặt hàng, mọi thông tin sẽ được lưu ở đây.'
          }
        >
          <Link to="/sach" className="button primary">
            Khám phá sách
          </Link>
        </Empty>
      )}
    </div>
  );
}
export function OrderDetail() {
  const { id } = useParams();
  const location = useLocation();
  const { user, authLoading } = useStore();
  const state = location.state as {
    receipt?: OrderReceipt;
    justPlaced?: boolean;
    returnTo?: string;
  } | null;
  const returnTo =
    state?.returnTo === '/don-hang' || state?.returnTo === '/tai-khoan?tab=orders'
      ? state.returnTo
      : user
        ? '/tai-khoan?tab=orders'
        : '/don-hang';
  const [order, setOrder] = useState<Order | null>(state?.receipt?.order || null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const local = readReceipts(user);
  const receipt = state?.receipt?.order.user_id === (user?.id ?? null) ? state.receipt : undefined;
  const token =
    cleanOrderToken(
      receipt?.accessToken || new URLSearchParams(location.hash.slice(1)).get('token') || '',
    ) || local.find((r) => r.id === id)?.token;
  useEffect(() => {
    if (authLoading) return;
    let alive = true;
    setLoading(true);
    setError('');
    api<Order>(`/orders/${id}`, { headers: token ? { 'X-Order-Token': token } : {} })
      .then((data) => {
        if (alive) {
          claimLegacyReceipt(user, data);
          setOrder(data);
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id, token, user, authLoading, version]);
  const steps = ['pending', 'confirmed', 'shipping', 'completed'];
  const icons = [ClipboardList, CheckCircle2, Truck, PackageCheck];
  const activityNames = {
    payment_reported: 'Khách đã báo chuyển khoản',
    payment_received: 'Đã xác nhận nhận tiền',
    refund_required: 'Cửa hàng cần xử lý hoàn tiền',
    refunded: 'Cửa hàng đã xác nhận hoàn tiền',
  };
  return (
    <div className="container commerce-page customer-order-detail">
      <Link className="customer-orders-back" to={returnTo}>
        <ArrowLeft size={16} />{' '}
        {returnTo.startsWith('/tai-khoan') ? 'Về đơn hàng trong tài khoản' : 'Đơn hàng của tôi'}
      </Link>
      {state?.justPlaced && order?.status !== 'cancelled' && (
        <div className="order-success">
          <span>
            <Check size={32} />
          </span>
          <p className="eyebrow">ĐẶT HÀNG THÀNH CÔNG</p>
          <h1>Cảm ơn bạn đã đặt hàng!</h1>
          <p>Đơn hàng đã được ghi nhận. Bạn có thể theo dõi tiến độ xử lý bên dưới.</p>
        </div>
      )}
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={() => setVersion((v) => v + 1)} />
      ) : (
        order && (
          <>
            <div className="page-heading order-detail-heading">
              <div>
                <p className="eyebrow">CHI TIẾT ĐƠN HÀNG</p>
                <h2>{orderLabels([order.id]).get(order.id)}</h2>
                <p>Đặt lúc {dateTime(order.created_at)}</p>
              </div>
              <div>
                <span className={`status-pill ${order.status}`}>{statusNames[order.status]}</span>
                <button className="text-button" onClick={() => setVersion((v) => v + 1)}>
                  Cập nhật
                </button>
              </div>
            </div>
            {order.status !== 'cancelled' && (
              <div className="order-timeline">
                {steps.map((step, i) => {
                  const Icon = icons[i];
                  const at = order.timeline?.find((event) => event.status === step)?.at;
                  return (
                    <div className={steps.indexOf(order.status) >= i ? 'done' : ''} key={step}>
                      <span>
                        <Icon size={23} />
                      </span>
                      <p>{statusNames[step]}</p>
                      {at && <time dateTime={at}>{dateTime(at)}</time>}
                    </div>
                  );
                })}
              </div>
            )}
            <OrderCancellationNotice order={order} />
            <div className="customer-order-body">
              <div className="customer-order-main">
                <section className="panel customer-order-products">
                  <h2>
                    Sản phẩm trong đơn{' '}
                    <span>{order.items.reduce((sum, item) => sum + item.quantity, 0)} cuốn</span>
                  </h2>
                  <OrderItems order={order} />
                </section>
                <section className="panel delivery-address">
                  <h2>Thông tin giao hàng</h2>
                  <b>{order.customer.name}</b>
                  <p>{order.customer.phone}</p>
                  <p>
                    {order.customer.address}, {order.customer.city}
                  </p>
                  {order.note && <p>Ghi chú: {order.note}</p>}
                </section>
                <AfterSales key={order.id} order={order} token={token} onUpdate={setOrder} />{' '}
                <section className="panel customer-payment-card">
                  <PaymentPanel order={order} token={token} onUpdate={setOrder} />
                </section>
                {!!order.timeline?.length && (
                  <details className="panel order-activity">
                    <summary>
                      Lịch sử đơn hàng <span>{order.timeline.length} cập nhật</span>
                    </summary>
                    <ol>
                      {order.timeline.map((event, index) => (
                        <li key={`${event.at}-${index}`}>
                          <span>
                            {event.type === 'status'
                              ? statusNames[event.status || 'pending']
                              : activityNames[event.type]}
                          </span>
                          <time dateTime={event.at}>{dateTime(event.at)}</time>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </div>
              <aside className="order-summary">
                <h2>Thông tin thanh toán</h2>
                <div>
                  <span>Tạm tính</span>
                  <b>{money(order.subtotal)}</b>
                </div>
                <div>
                  <span>{order.delivery?.label || 'Giao hàng'}</span>
                  <b>{order.shipping ? money(order.shipping) : 'Miễn phí'}</b>
                </div>
                {order.delivery && <p>Thời gian dự kiến {order.delivery.eta}</p>}
                {order.couponCode && (
                  <div>
                    <span>Mã {order.couponCode}</span>
                    <b>{order.discount ? '−' + money(order.discount) : 'Miễn phí giao hàng'}</b>
                  </div>
                )}
                <div className="summary-total">
                  <span>Tổng cộng</span>
                  <strong>{money(order.total)}</strong>
                </div>
                <div className="customer-order-actions">
                  <CancelOrder order={order} token={token} onCancelled={setOrder} />
                  <Link className="button primary" to="/sach">
                    Tiếp tục mua sắm
                  </Link>
                </div>
                {token && <OrderAccess id={order.id} token={token} />}
              </aside>
            </div>
            <Link className="underlined-link continue-shopping" to={returnTo}>
              Tất cả đơn hàng của bạn
            </Link>
          </>
        )
      )}
    </div>
  );
}
