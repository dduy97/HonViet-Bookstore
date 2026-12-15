import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Copy, ShieldCheck, RefreshCw } from 'lucide-react';
import { api, money, dateTime } from '../lib/api';
import { useStore } from '../context/StoreContext';
import type { Order } from '../types';
import banks from '../../data/banks.json';
export interface PaymentConfig {
  enabled: boolean;
  bank: string;
  account: string;
  holder: string;
  automaticConfirmation?: boolean;
}
export default function PaymentPanel({
  order,
  token,
  onUpdate,
}: {
  order: Order;
  token?: string;
  onUpdate: (order: Order) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [failed, setFailed] = useState(false);
  const { toast } = useStore();
  const payment = order.payment;
  const latestUpdate = useRef(onUpdate);
  latestUpdate.current = onUpdate;
  useEffect(() => {
    if (
      payment?.method !== 'qr' ||
      order.status === 'cancelled' ||
      ['paid', 'refund_required', 'refunded'].includes(payment.status) ||
      busy
    )
      return;
    let request: AbortController | null = null;
    const poll = async () => {
      if (document.visibilityState !== 'visible' || request) return;
      const controller = new AbortController();
      request = controller;
      try {
        const result = await api<Order>(`/orders/${encodeURIComponent(order.id)}`, {
          headers: token ? { 'X-Order-Token': token } : {},
          signal: controller.signal,
        });
        if (
          !controller.signal.aborted &&
          (result.payment?.status !== payment.status || result.status !== order.status)
        )
          latestUpdate.current(result);
      } catch {
        // Keep the manual refresh available when the background request cannot connect.
      } finally {
        request = null;
      }
    };
    const timer = window.setInterval(() => void poll(), 8000);
    return () => {
      window.clearInterval(timer);
      request?.abort();
    };
  }, [payment?.method, payment?.status, order.id, order.status, token, busy]);
  if (payment?.status === 'refunded')
    return (
      <p className="payment-state">
        Đã hoàn {money(order.total)} {order.refundedAt && dateTime(order.refundedAt)}
      </p>
    );
  if (payment?.status === 'refund_required')
    return (
      <p className="payment-state">
        Đang chờ hoàn {money(order.total)}. Cửa hàng sẽ liên hệ để đối soát.
      </p>
    );
  if (payment?.method === 'free')
    return <p className="payment-state">Đơn hàng không cần thanh toán.</p>;
  if (payment?.method !== 'qr')
    return (
      <p className="payment-state">
        <ShieldCheck size={20} />
        Thanh toán khi nhận hàng (COD)
      </p>
    );
  const headers: Record<string, string> = token ? { 'X-Order-Token': token } : {};
  const refresh = async (report = false) => {
    setBusy(true);
    setError('');
    try {
      onUpdate(
        await api<Order>(`/orders/${order.id}${report ? '/payment-report' : ''}`, {
          method: report ? 'POST' : 'GET',
          headers,
        }),
      );
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const copy = (value: string) =>
    navigator.clipboard
      .writeText(value)
      .then(() => toast('Đã sao chép.'))
      .catch(() => setError('Chưa sao chép được. Bạn có thể chọn trực tiếp thông tin bên dưới.'));
  const image = `https://img.vietqr.io/image/${encodeURIComponent(payment.bank!)}-${encodeURIComponent(payment.account!)}-compact2.png?${new URLSearchParams({ amount: String(order.total), addInfo: payment.reference!, accountName: payment.holder! })}`;
  return (
    <section className="payment-panel">
      {order.expiresAt && (
        <p className="context-note">
          Giữ hàng đến {dateTime(order.expiresAt)} (giờ Việt Nam). Nếu đã chuyển, hãy báo để cửa
          hàng đối soát.
        </p>
      )}
      <div className="payment-panel-heading">
        <ShieldCheck size={24} />
        <div>
          <p className="eyebrow">THANH TOÁN CHUYỂN KHOẢN</p>
          <h3>
            {order.status === 'cancelled'
              ? 'Thanh toán đã đóng'
              : payment.status === 'paid'
                ? 'Đã xác nhận nhận tiền'
                : payment.status === 'reported'
                  ? 'Đang chờ đối soát'
                  : 'Quét mã để thanh toán'}
          </h3>
        </div>
      </div>
      {order.status === 'cancelled' ? (
        <p>Đơn đã hủy. Không chuyển tiền cho đơn này.</p>
      ) : payment.status === 'paid' ? (
        <p className="payment-state">
          <CheckCircle2 />
          Cửa hàng đã xác nhận {money(order.total)}.
        </p>
      ) : (
        <>
          <p>
            Mở ứng dụng ngân hàng, quét VietQR và kiểm tra người nhận cùng số tiền trước khi xác
            nhận.
          </p>
          {failed ? (
            <p className="form-error">
              Chưa tải được VietQR. Dùng thông tin chuyển khoản bên dưới hoặc{' '}
              <button className="text-button" onClick={() => setFailed(false)}>
                thử lại
              </button>
              .
            </p>
          ) : (
            <img
              className="vietqr-image"
              src={image}
              alt={`VietQR thanh toán ${money(order.total)}`}
              onError={() => setFailed(true)}
              referrerPolicy="no-referrer"
            />
          )}
          <dl className="bank-details">
            <dt>Ngân hàng</dt>
            <dd>
              {banks.find((bank) => [bank.bin, bank.code, bank.shortName].includes(payment.bank!))
                ?.shortName || payment.bank}
            </dd>
            <dt>Chủ tài khoản</dt>
            <dd>{payment.holder}</dd>
            <dt>Số tài khoản</dt>
            <dd>
              {payment.account}
              <button
                type="button"
                aria-label="Sao chép số tài khoản"
                onClick={() => copy(payment.account!)}
              >
                <Copy size={15} />
              </button>
            </dd>
            <dt>Số tiền</dt>
            <dd>{money(order.total)}</dd>
            <dt>Nội dung</dt>
            <dd>
              {payment.reference}
              <button
                type="button"
                aria-label="Sao chép nội dung"
                onClick={() => copy(payment.reference!)}
              >
                <Copy size={15} />
              </button>
            </dd>
          </dl>
          <button
            className="button primary"
            type="button"
            disabled={busy || payment.status === 'reported'}
            onClick={() => refresh(true)}
          >
            {payment.status === 'reported'
              ? 'Đã gửi thông báo chuyển khoản'
              : 'Tôi đã chuyển khoản'}
          </button>
          <p className="context-note">
            Trạng thái thanh toán sẽ cập nhật sau khi giao dịch được đối soát.
          </p>
        </>
      )}
      <button className="button secondary" type="button" disabled={busy} onClick={() => refresh()}>
        <RefreshCw size={16} />
        Kiểm tra trạng thái
      </button>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </section>
  );
}
