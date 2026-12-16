import { orderLabels } from '../lib/order-labels';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { QrCode, ShieldCheck, Save } from 'lucide-react';
import { useApi } from '../lib/useApi';
import { api, money, dateTime } from '../lib/api';
import { useStore } from '../context/StoreContext';
import { Loading, ErrorState } from '../components/ui';
import type { PaymentConfig } from '../components/PaymentPanel';
import banks from '../../data/banks.json';
type Transfer = {
  id: string;
  order_id: string | null;
  amount: number;
  received_at: string;
  outcome: string;
};
const outcomes: Record<string, string> = {
  matched: 'Khớp đơn',
  unmatched: 'Cần đối soát',
  refund_required: 'Cần hoàn tiền',
  extra_transfer: 'Chuyển thêm',
};
export default function Payments() {
  const { data, error, loading, reload } = useApi<PaymentConfig>('/payment-config');
  const transactions = useApi<Transfer[]>('/admin/payment-transactions');
  const labels = orderLabels(
    (transactions.data ?? []).flatMap((item) => (item.order_id ? [item.order_id] : [])),
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const { toast } = useStore();
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setFailure('');
    try {
      await api('/admin/payment-config', { method: 'PUT', body: JSON.stringify(body) });
      reload();
      toast('Đã cập nhật tài khoản nhận thanh toán QR.');
    } catch (error) {
      setFailure((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="admin-page-heading">
        <div>
          <h1>Thanh toán QR</h1>
          <p>Cấu hình tài khoản nhận tiền và quy trình đối soát.</p>
        </div>
        <QrCode size={30} />
      </div>
      <section className="admin-panel payment-settings">
        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorState message={error} retry={reload} />
        ) : (
          data && (
            <form className="stack-form" onSubmit={save}>
              <h2>Tài khoản ngân hàng</h2>
              <p>Hệ thống dùng tài khoản này để tạo mã VietQR cho các đơn đặt sau khi lưu.</p>
              <label>
                Ngân hàng
                <select
                  name="bank"
                  required
                  defaultValue={
                    banks.find((bank) => [bank.bin, bank.code, bank.shortName].includes(data.bank))
                      ?.bin || ''
                  }
                >
                  <option value="">Chọn ngân hàng nhận tiền</option>
                  {banks.map((bank) => (
                    <option key={bank.bin} value={bank.bin}>
                      {bank.shortName} · {bank.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Số tài khoản
                <input
                  name="account"
                  required
                  pattern="[0-9]{6,30}"
                  maxLength={30}
                  inputMode="numeric"
                  defaultValue={data.account}
                />
              </label>
              <label>
                Tên chủ tài khoản
                <input
                  name="holder"
                  required
                  minLength={2}
                  maxLength={100}
                  defaultValue={data.holder}
                  placeholder="Tên người hoặc đơn vị nhận tiền"
                />
              </label>
              {failure && (
                <p className="form-error" role="alert">
                  {failure}
                </p>
              )}
              <button className="button primary" disabled={busy}>
                <Save size={17} />
                {busy ? 'Đang lưu…' : 'Lưu tài khoản nhận tiền'}
              </button>
              <p className="security-note">
                <ShieldCheck size={20} />
                {data.automaticConfirmation
                  ? 'Máy chủ đã có khóa nhận webhook SePay. Khi SePay gửi giao dịch khớp đơn, hệ thống sẽ tự xác nhận.'
                  : 'Chủ cửa hàng hoặc nhân viên được cấp quyền có thể xác nhận sau khi đối chiếu giao dịch trong ứng dụng ngân hàng.'}
              </p>
            </form>
          )
        )}
      </section>
      <section className="admin-panel payment-transactions">
        <div className="admin-page-heading">
          <div>
            <h2>Giao dịch ngân hàng</h2>
            <p>Danh sách hiển thị tối đa 50 giao dịch gần nhất do SePay gửi.</p>
          </div>
          <button className="button secondary" onClick={transactions.reload}>
            Cập nhật
          </button>
        </div>
        {transactions.loading ? (
          <Loading />
        ) : transactions.error ? (
          <ErrorState message={transactions.error} retry={transactions.reload} />
        ) : transactions.data?.length ? (
          <ul className="bank-transfer-list">
            {transactions.data.map((item) => (
              <li key={item.id}>
                <span>
                  <strong>{item.id}</strong>
                  <small>{dateTime(item.received_at)}</small>
                </span>
                <b>{money(item.amount)}</b>
                <span>{outcomes[item.outcome] || item.outcome}</span>
                {item.order_id && (
                  <Link to={`/admin/don-hang?order=${encodeURIComponent(item.order_id)}`}>
                    {labels.get(item.order_id)}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="payment-transactions-empty">
            <ShieldCheck size={22} aria-hidden="true" />
            <div>
              <b>
                {data?.automaticConfirmation
                  ? 'Chưa có giao dịch từ SePay'
                  : 'Chưa bật đối soát tự động'}
              </b>
              <p>
                {data?.automaticConfirmation
                  ? 'Giao dịch sẽ xuất hiện khi máy chủ nhận thông báo từ SePay.'
                  : 'Đối chiếu chuyển khoản trong mục Đơn hàng.'}
              </p>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
