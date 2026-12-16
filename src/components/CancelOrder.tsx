import { useState, type FormEvent } from 'react';
import { Ban } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { api } from '../lib/api';
import { readReceipts } from '../lib/shop-storage';
import type { Order } from '../types';
import CountedTextarea from './CountedTextarea';
import { shortOrderLabel } from '../lib/order-labels';
import { Modal } from './ui';

export default function CancelOrder({
  order,
  token,
  onCancelled,
}: {
  order: Order;
  token?: string;
  onCancelled: (order: Order) => void;
}) {
  const { user, toast } = useStore();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const receipt = token || readReceipts(user).find((item) => item.id === order.id)?.token;
  if (!['pending', 'confirmed'].includes(order.status) || !(user?.id === order.user_id || receipt))
    return null;

  async function cancel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const detail = reason === 'other' ? String(form.get('detail') || '').trim() : reason;
    if (detail.length < 3) {
      setError('Vui lòng nhập lý do hủy ít nhất 3 ký tự.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = await api<Order>(`/orders/${encodeURIComponent(order.id)}/cancel`, {
        method: 'POST',
        headers: receipt ? { 'X-Order-Token': receipt } : {},
        body: JSON.stringify({ reason: detail }),
      });
      setOpen(false);
      onCancelled(updated);
      toast('Đã hủy đơn hàng.');
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="button secondary cancel-order-button"
        onClick={() => {
          setOpen(true);
          setReason('');
          setError('');
        }}
      >
        <Ban size={17} /> Hủy đơn hàng
      </button>
      {open && (
        <Modal
          title="Hủy đơn hàng"
          onClose={() => {
            if (!busy) setOpen(false);
          }}
        >
          <form className="cancel-order-form" onSubmit={cancel} aria-busy={busy}>
            <p>
              Bạn muốn hủy đơn <strong>{shortOrderLabel(order.id)}</strong>? Thao tác này không thể
              khôi phục.
            </p>
            <label>
              Lý do hủy
              <select
                required
                value={reason}
                disabled={busy}
                onChange={(event) => setReason(event.target.value)}
              >
                <option value="">Chọn lý do</option>
                <option>Muốn thay đổi sách hoặc số lượng</option>
                <option>Muốn thay đổi địa chỉ nhận hàng</option>
                <option>Đặt nhầm hoặc đặt trùng đơn</option>
                <option>Không còn nhu cầu mua</option>
                <option value="other">Lý do khác</option>
              </select>
            </label>
            {reason === 'other' && (
              <CountedTextarea
                label="Chi tiết lý do"
                name="detail"
                minLength={3}
                maxLength={500}
                rows={3}
                disabled={busy}
              />
            )}
            {order.payment?.method === 'qr' && (
              <p className="cancel-order-notice">
                Nếu bạn đã chuyển khoản, cửa hàng sẽ đối soát và liên hệ xử lý hoàn tiền. Hủy đơn
                không tự động hoàn tiền vào tài khoản ngân hàng.
              </p>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="cancel-order-actions">
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Giữ lại đơn
              </button>
              <button className="button primary" disabled={busy || !reason}>
                {busy ? 'Đang hủy…' : 'Xác nhận hủy đơn'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
