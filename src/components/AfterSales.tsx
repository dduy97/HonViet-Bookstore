import { useState } from 'react';
import type { Order } from '../types';
import { api, money, dateTime } from '../lib/api';
import { useStore } from '../context/StoreContext';
import { allowsAdmin } from '../lib/adminAccess';

export const returnLabels = {
  requested: 'Chờ duyệt',
  approved: 'Chờ nhận lại sách',
  rejected: 'Đã từ chối',
  returned: 'Đã nhận lại sách',
  exchanged: 'Đã đổi sách',
};
export default function AfterSales({
  order,
  admin = false,
  token,
  onUpdate,
}: {
  order: Order;
  admin?: boolean;
  token?: string;
  onUpdate: (o: Order) => void;
}) {
  const { user } = useStore();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [kind, setKind] = useState('return');
  const r = order.afterSale;
  const refund =
    admin && order.payment?.status === 'refund_required' && allowsAdmin(user, 'payments');
  const request = !admin && !r && order.status === 'completed' && !order.id.startsWith('DEMO-');
  if (!request && !r && !refund && !(admin && order.refundedAt)) return null;
  async function send(state: string) {
    if (busy || note.trim().length < 3) return;
    setBusy(true);
    setError('');
    try {
      const result = await api<Order>(
        (admin ? '/admin' : '') +
          '/orders/' +
          encodeURIComponent(order.id) +
          (state === 'refund' ? '/refund' : '/return'),
        {
          method: admin ? 'PATCH' : 'POST',
          headers: token ? { 'X-Order-Token': token } : {},
          body: JSON.stringify(
            state === 'refund'
              ? { reference: note }
              : admin
                ? { state, note }
                : { kind, reason: note },
          ),
        },
      );
      setNote('');
      onUpdate(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const action = (state: string, label: string) => (
    <button
      type="button"
      disabled={busy || note.trim().length < 3}
      className="button secondary"
      onClick={() => send(state)}
    >
      {label}
    </button>
  );
  return (
    <section
      className={admin ? 'after-sales' : 'panel after-sales'}
      aria-label="Đổi trả và hoàn tiền"
    >
      {r && (
        <div className="return-details">
          <h3>
            {r.kind === 'return' ? 'Trả hàng' : 'Đổi sách'} · {returnLabels[r.state]}
          </h3>
          <p>Lý do: {r.reason}</p>
          {r.note && <p>Phản hồi từ cửa hàng: {r.note}</p>}
          <small>{dateTime(r.updated_at)}</small>
        </div>
      )}
      {request && (
        <details>
          <summary>Yêu cầu đổi hoặc trả sách</summary>
          <div className="stack-form">
            <p>
              Yêu cầu áp dụng cho toàn bộ đơn. Vui lòng chờ cửa hàng xác nhận trước khi gửi lại
              sách.
            </p>
            <label>
              Hình thức
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="return">Trả toàn bộ đơn</option>
                <option value="exchange">Đổi sách lỗi lấy cùng ấn bản</option>
              </select>
            </label>
            <label>
              Lý do
              <textarea
                rows={2}
                value={note}
                maxLength={500}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Nhập ít nhất 3 ký tự"
              />
            </label>
            {action('requested', 'Gửi yêu cầu')}
          </div>
        </details>
      )}
      {admin && r && ['requested', 'approved'].includes(r.state) && (
        <div className="return-response">
          <label>
            Phản hồi cho khách hàng
            <textarea
              rows={2}
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Nhập ít nhất 3 ký tự"
            />
          </label>
          <div className="workflow-actions">
            {r.state === 'requested' ? (
              <>
                {action('approved', 'Duyệt yêu cầu')}
                {action('rejected', 'Từ chối')}
              </>
            ) : (
              action(
                'received',
                r.kind === 'return'
                  ? 'Đã kiểm tra và nhập lại toàn bộ sách'
                  : 'Đã nhận sách lỗi và xuất sách thay thế',
              )
            )}
          </div>
        </div>
      )}
      {refund && (
        <>
          <h3>Đối soát hoàn tiền</h3>
          <p>
            Chỉ xác nhận sau khi đã hoàn {money(order.total)} cho khách. Thao tác này không chuyển
            tiền.
          </p>
          <label>
            Mã giao dịch hoặc phiếu chi
            <input maxLength={100} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {action('refund', 'Xác nhận đã hoàn đủ tiền')}
        </>
      )}
      {admin && order.refundedAt && (
        <p>
          Đã hoàn {money(order.total)} lúc {dateTime(order.refundedAt)}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
