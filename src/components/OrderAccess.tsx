import { Copy } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { compactReceiptToken } from '../lib/shop-storage';

export default function OrderAccess({ id, token }: { id: string; token: string }) {
  const { toast } = useStore();
  return (
    <details className="order-access">
      <summary>Thông tin tra cứu đơn</summary>
      {[
        ['Mã đơn hàng', id],
        ['Mã truy cập riêng tư', compactReceiptToken(token)],
      ].map(([label, value]) => (
        <div className="order-access-row" key={label}>
          <div>
            <b>{label}</b>
            <code>{value}</code>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label={'Sao chép ' + label.toLowerCase()}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(value);
                toast('Đã sao chép ' + label.toLowerCase() + '.');
              } catch {
                toast('Bạn có thể bôi đen mã để sao chép.');
              }
            }}
          >
            <Copy size={17} />
          </button>
        </div>
      ))}
    </details>
  );
}
