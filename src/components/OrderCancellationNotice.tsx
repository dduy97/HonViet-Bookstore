import type { Order } from '../types';

export default function OrderCancellationNotice({
  order,
  compact = false,
}: {
  order: Order;
  compact?: boolean;
}) {
  if (order.status !== 'cancelled') return null;
  const detail = order.cancellation;
  const label =
    detail?.by === 'store'
      ? 'Cửa hàng đã hủy đơn.'
      : detail?.by === 'customer'
        ? 'Khách hàng đã hủy đơn.'
        : 'Đơn hàng đã bị hủy.';
  return (
    <p className={compact ? 'order-cancellation-inline' : 'order-cancellation-note'}>
      <strong>{label}</strong>{' '}
      {detail ? <>Lý do: {detail.reason}</> : 'Chưa có lý do hủy được ghi nhận.'}
    </p>
  );
}
