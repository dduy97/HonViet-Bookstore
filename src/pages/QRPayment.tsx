import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, money } from '../lib/api';
import type { Order, OrderReceipt } from '../types';
import { useStore } from '../context/StoreContext';
import { claimLegacyReceipt, cleanOrderToken, readReceipts } from '../lib/shop-storage';
import { Loading, ErrorState } from '../components/ui';
import PaymentPanel from '../components/PaymentPanel';
import OrderAccess from '../components/OrderAccess';
import OrderCancellationNotice from '../components/OrderCancellationNotice';
export default function QRPayment() {
  const { id } = useParams();
  const location = useLocation();
  const { user, authLoading } = useStore();
  const state = location.state as { receipt?: OrderReceipt } | null;
  const receipt = state?.receipt?.order.user_id === (user?.id ?? null) ? state.receipt : undefined;
  const saved = readReceipts(user);
  const token =
    cleanOrderToken(
      receipt?.accessToken || new URLSearchParams(location.hash.slice(1)).get('token') || '',
    ) || saved.find((item) => item.id === id)?.token;
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState('');
  const [version, reload] = useState(0);
  useEffect(() => {
    if (authLoading) return;
    const controller = new AbortController();
    setOrder(null);
    setError('');
    api<Order>(`/orders/${encodeURIComponent(id || '')}`, {
      headers: token ? { 'X-Order-Token': token } : {},
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) {
          claimLegacyReceipt(user, data);
          setOrder(data);
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [id, token, version, authLoading, user]);
  return (
    <div className="container commerce-page qr-payment-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">HỒN VIỆT · THANH TOÁN</p>
          <h1>Hoàn tất đơn sách</h1>
          <p>
            {id}
            {order && ` · ${money(order.total)}`}
          </p>
        </div>
      </div>
      {error ? (
        <ErrorState message={error} retry={() => reload((v) => v + 1)} />
      ) : !order ? (
        <Loading />
      ) : (
        <>
          <OrderCancellationNotice order={order} />
          <PaymentPanel order={order} token={token || undefined} onUpdate={setOrder} />
        </>
      )}
      {order && token && <OrderAccess id={order.id} token={token} />}
      <Link
        to={
          order
            ? `/don-hang/${encodeURIComponent(order.id)}${token ? `#${new URLSearchParams({ token })}` : ''}`
            : '/don-hang'
        }
        className="underlined-link"
      >
        {order ? 'Xem lịch sử đơn hàng' : 'Đơn hàng của tôi'}
      </Link>
    </div>
  );
}
