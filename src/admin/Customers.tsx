import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import { useApi } from '../lib/useApi';
import { api, money, dateTime } from '../lib/api';
import { Loading, ErrorState, Empty, Modal } from '../components/ui';
import { useStore } from '../context/StoreContext';
import RecoveryInbox from './RecoveryInbox';
import { allowsAdmin } from '../lib/adminAccess';
interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  created_at: string;
  orderCount: number;
  spent: number;
}
type CustomerAction = { type: 'create' } | { type: 'edit' | 'delete'; customer: Customer };

export default function Customers() {
  const { data, loading, error, reload } = useApi<Customer[]>('/admin/customers');
  const { user, toast } = useStore();
  const [q, setQ] = useState('');
  const [action, setAction] = useState<CustomerAction>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const open = (action: CustomerAction) => {
    setAction(action);
    setFailure('');
  };
  const close = () => {
    if (!busy) setAction(undefined);
  };
  const selected = action && action.type !== 'create' ? action.customer : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || busy) return;
    const removing = action.type === 'delete';
    const body = removing
      ? undefined
      : JSON.stringify(Object.fromEntries(new FormData(event.currentTarget)));
    setBusy(true);
    setFailure('');
    try {
      await api('/admin/customers' + (selected ? '/' + encodeURIComponent(selected.id) : ''), {
        method: removing ? 'DELETE' : selected ? 'PATCH' : 'POST',
        body,
      });
      setAction(undefined);
      reload();
      toast(
        removing
          ? 'Đã xóa tài khoản khách hàng.'
          : selected
            ? 'Đã lưu hồ sơ khách hàng.'
            : 'Đã tạo tài khoản khách hàng.',
      );
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const filtered =
    data?.filter((c) =>
      `${c.name} ${c.email} ${c.phone}`
        .toLocaleLowerCase('vi')
        .includes(q.trim().toLocaleLowerCase('vi')),
    ) || [];
  return (
    <>
      <div className="admin-page-heading">
        <div>
          <h1>Khách hàng</h1>
          <p>Tìm kiếm và cập nhật hồ sơ khách hàng của nhà sách.</p>
        </div>
        <button className="button primary" onClick={() => open({ type: 'create' })}>
          <Plus size={17} /> Thêm khách hàng
        </button>
      </div>
      {user?.adminOwner && <RecoveryInbox />}
      <section className="admin-panel">
        <div className="admin-table-toolbar">
          <div className="admin-search">
            <Search size={18} />
            <input
              aria-label="Tìm khách hàng"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Tìm theo tên, email hoặc số điện thoại…"
            />
          </div>
          <span className="admin-count-badge">
            <Users size={17} /> {data?.length || 0} khách hàng
          </span>
        </div>
        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorState message={error} retry={reload} />
        ) : !filtered.length ? (
          <Empty
            title="Chưa có khách hàng phù hợp."
            description="Khách hàng sẽ xuất hiện khi đăng ký tài khoản. Đơn khách không đăng ký có thể xem trong mục Đơn hàng."
          />
        ) : (
          <div className="table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Khách hàng</th>
                  <th>Email</th>
                  <th>Ngày tham gia</th>
                  <th>Tổng số đơn</th>
                  <th>Chi tiêu hoàn thành</th>
                  <th className="align-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div className="customer-cell">
                        <span className="customer-avatar">{c.name[0]}</span>
                        <b>{c.name}</b>
                      </div>
                    </td>
                    <td>
                      {c.email}
                      {c.phone && <small>{c.phone}</small>}
                    </td>
                    <td>{dateTime(c.created_at)}</td>
                    <td>{c.orderCount} đơn</td>
                    <td>
                      <b>{money(c.spent)}</b>
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          className="icon-button"
                          type="button"
                          aria-label={`Sửa ${c.name}`}
                          title="Sửa khách hàng"
                          onClick={() => open({ type: 'edit', customer: c })}
                        >
                          <Pencil size={16} />
                        </button>
                        {allowsAdmin(user, 'owner') && (
                          <button
                            className="icon-button"
                            type="button"
                            aria-label={`Xóa ${c.name}`}
                            title="Xóa khách hàng"
                            onClick={() => open({ type: 'delete', customer: c })}
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {action && (
        <Modal
          title={
            action.type === 'delete'
              ? 'Xóa tài khoản khách hàng?'
              : selected
                ? 'Sửa khách hàng'
                : 'Thêm khách hàng'
          }
          onClose={close}
        >
          <form className="stack-form confirm-body" onSubmit={submit}>
            {action.type === 'delete' ? (
              <p>
                Tài khoản <strong>{selected?.name}</strong> sẽ bị xóa cùng địa chỉ đã lưu và đánh
                giá. Các đơn đã đặt vẫn được giữ để xử lý và đối soát.
              </p>
            ) : (
              <>
                <label>
                  Họ và tên
                  <input
                    name="name"
                    required
                    minLength={2}
                    maxLength={80}
                    defaultValue={selected?.name}
                    autoComplete="off"
                  />
                </label>
                {selected ? (
                  <label>
                    Email đăng nhập
                    <input type="email" value={selected.email} readOnly />
                    <small className="context-note">
                      Email gắn với thông tin đăng nhập của khách hàng.
                    </small>
                  </label>
                ) : (
                  <>
                    <label>
                      Email đăng nhập
                      <input
                        name="email"
                        type="email"
                        required
                        maxLength={254}
                        autoComplete="off"
                      />
                    </label>
                    <label>
                      Mật khẩu ban đầu
                      <input
                        name="password"
                        type="password"
                        required
                        minLength={8}
                        maxLength={72}
                        autoComplete="new-password"
                      />
                    </label>
                  </>
                )}
                <label>
                  Số điện thoại
                  <input
                    name="phone"
                    type="tel"
                    maxLength={14}
                    defaultValue={selected?.phone}
                    autoComplete="off"
                  />
                </label>
              </>
            )}
            {failure && (
              <p className="form-error" role="alert">
                {failure}
              </p>
            )}
            <div className="modal-actions">
              <button type="button" className="button secondary" onClick={close} disabled={busy}>
                Quay lại
              </button>
              <button className="button primary" disabled={busy}>
                {busy
                  ? 'Đang xử lý…'
                  : action.type === 'delete'
                    ? 'Xác nhận xóa'
                    : selected
                      ? 'Lưu thay đổi'
                      : 'Tạo tài khoản'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
