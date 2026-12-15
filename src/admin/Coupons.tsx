import { useCallback, useState, type FormEvent } from 'react';
import { Plus, TicketPercent } from 'lucide-react';
import { api, dateTime, money } from '../lib/api';
import { useApi } from '../lib/useApi';
import { useStore } from '../context/StoreContext';
import { Empty, ErrorState, Loading, Modal } from '../components/ui';

interface Coupon {
  code: string;
  scope: string;
  per_user?: number;
  kind: 'percent' | 'fixed' | 'shipping';
  value: number;
  minimum: number;
  usage_limit: number;
  used: number;
  ends_at: string | null;
  active: number;
}
const benefit = (item: Coupon) =>
  item.kind === 'shipping'
    ? 'Miễn phí giao hàng'
    : item.kind === 'percent'
      ? 'Giảm ' + item.value + '%'
      : 'Giảm ' + money(item.value);

export default function Coupons() {
  const entries = useApi<Coupon[]>('/admin/coupons');
  const { toast } = useStore();
  const [editing, setEditing] = useState(false);
  const [scope, setScope] = useState('public');
  const [kind, setKind] = useState('percent');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = useCallback(() => {
    if (!busy) {
      setEditing(false);
      setError('');
    }
  }, [busy]);
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    const end = String(form.get('end') || '');
    try {
      await api('/admin/coupons', {
        method: 'POST',
        body: JSON.stringify({
          code: form.get('code'),
          scope,
          email: scope === 'personal' ? String(form.get('email')).trim() : undefined,
          perUser: Number(form.get('perUser')) || null,
          kind,
          value: Number(form.get('value')),
          minimum: Number(form.get('minimum')),
          limit: Number(form.get('limit')),
          endsAt: end ? new Date(end + ':00+07:00').toISOString() : null,
        }),
      });
      setEditing(false);
      entries.reload();
      toast('Đã tạo mã giảm giá.');
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const toggle = async (entry: Coupon) => {
    setBusy(true);
    try {
      await api('/admin/coupons/' + entry.code, {
        method: 'PATCH',
        body: JSON.stringify({ active: !entry.active }),
      });
      entries.reload();
      toast(entry.active ? 'Đã tắt mã.' : 'Đã bật mã.');
    } catch (failure) {
      toast((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <header className="admin-page-heading">
        <div>
          <h1>Mã giảm giá</h1>
          <p>Đặt điều kiện đơn tối thiểu, thời hạn và lượt sử dụng.</p>
        </div>
        <button
          className="button primary"
          onClick={() => {
            setScope('public');
            setKind('percent');
            setError('');
            setEditing(true);
          }}
        >
          <Plus size={18} /> Tạo mã
        </button>
      </header>
      <section className="admin-panel">
        {entries.loading ? (
          <Loading />
        ) : entries.error ? (
          <ErrorState message={entries.error} retry={entries.reload} />
        ) : !entries.data?.length ? (
          <Empty title="Chưa có mã giảm giá" />
        ) : (
          <div className="table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Mã</th>
                  <th>Ưu đãi</th>
                  <th>Đơn tối thiểu</th>
                  <th>Đã dùng</th>
                  <th>Hết hạn</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {entries.data.map((entry) => {
                  const expired = entry.ends_at && entry.ends_at <= new Date().toISOString();
                  const available = entry.active && !expired && entry.used < entry.usage_limit;
                  return (
                    <tr key={entry.code}>
                      <td>
                        <strong>{entry.code}</strong>
                        <small>
                          {entry.scope === 'public'
                            ? 'Công khai'
                            : entry.scope === 'personal'
                              ? 'Đích danh'
                              : 'Riêng tư'}
                          {entry.per_user ? ' · ' + entry.per_user + ' lượt/tài khoản' : ''}
                        </small>
                      </td>
                      <td>{benefit(entry)}</td>
                      <td>{money(entry.minimum)}</td>
                      <td>
                        {entry.used} / {entry.usage_limit}
                      </td>
                      <td>{entry.ends_at ? dateTime(entry.ends_at) : 'Không giới hạn'}</td>
                      <td>
                        <span className={`status-pill ${available ? 'completed' : 'cancelled'}`}>
                          {!entry.active
                            ? 'Đã tắt'
                            : expired
                              ? 'Hết hạn'
                              : available
                                ? 'Đang bật'
                                : 'Hết lượt'}
                        </span>
                      </td>
                      <td>
                        <button
                          className="button secondary small-button"
                          disabled={busy || (!entry.active && !!expired)}
                          onClick={() => toggle(entry)}
                        >
                          {entry.active ? 'Tắt' : 'Bật'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {editing && (
        <Modal title="Tạo mã giảm giá" onClose={close}>
          <form className="stock-form stack-form" onSubmit={save}>
            <label>
              Mã
              <input name="code" required minLength={3} maxLength={32} placeholder="HONVIET10" />
            </label>
            <label>
              Loại ưu đãi
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="percent">Giảm theo phần trăm</option>
                <option value="fixed">Giảm số tiền cố định</option>
                <option value="shipping">Miễn phí giao hàng</option>
              </select>
            </label>
            <label>
              Phạm vi
              <select value={scope} onChange={(e) => setScope(e.target.value)}>
                <option value="public">Công khai</option>
                <option value="private">Riêng tư · nhập mã</option>
                <option value="personal">Chỉ một khách hàng</option>
              </select>
            </label>
            {scope === 'personal' && (
              <label>
                Email khách hàng
                <input type="email" required name="email" />
              </label>
            )}
            <label>
              Lượt mỗi tài khoản
              <input
                name="perUser"
                type="number"
                min={1}
                max={1000000}
                placeholder="Bỏ trống để không giới hạn"
              />
            </label>
            {kind !== 'shipping' && (
              <label>
                {kind === 'percent' ? 'Mức giảm (%)' : 'Mức giảm (₫)'}
                <input
                  name="value"
                  type="number"
                  required
                  min={1}
                  max={kind === 'percent' ? 100 : 100000000}
                />
              </label>
            )}
            <div className="form-grid">
              <label>
                Đơn tối thiểu (₫)
                <input name="minimum" type="number" min={0} required defaultValue={150000} />
              </label>
              <label>
                Giới hạn lượt
                <input name="limit" type="number" min={1} required defaultValue={200} />
              </label>
            </div>
            <label>
              Kết thúc (giờ Việt Nam)
              <input name="end" type="datetime-local" />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="button primary" disabled={busy}>
              <TicketPercent size={18} /> {busy ? 'Đang lưu…' : 'Lưu mã'}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
