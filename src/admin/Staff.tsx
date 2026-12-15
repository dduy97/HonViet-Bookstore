import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, ShieldCheck, UserRoundCog } from 'lucide-react';
import { api, dateTime } from '../lib/api';
import { useApi } from '../lib/useApi';
import { adminSections } from '../lib/adminAccess';
import { useStore } from '../context/StoreContext';
import { Empty, ErrorState, Loading } from '../components/ui';

type StaffAccount = {
  id: string;
  name: string;
  email: string;
  created_at: string;
  active: boolean;
  permissions: string[];
};

export default function Staff() {
  const { data, error, loading, reload } = useApi<StaffAccount[]>('/admin/staff');
  const { accountId } = useParams();
  const account = data?.find(({ id }) => id === accountId);

  if (accountId === 'them' || account) {
    return <StaffEditor key={accountId} account={account} onSaved={reload} />;
  }

  if (accountId) {
    return loading ? (
      <Loading />
    ) : error ? (
      <ErrorState message={error} retry={reload} />
    ) : (
      <section className="admin-panel staff-page-missing">
        <Empty title="Không tìm thấy tài khoản nhân viên" />
        <Link className="button secondary" to="/admin/nhan-vien">
          Về danh sách nhân viên
        </Link>
      </section>
    );
  }

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <h1>Nhân viên và quyền</h1>
          <p>Quản lý tài khoản nhân viên và cấp quyền theo nhiệm vụ của từng người.</p>
        </div>
        <Link className="button primary" to="/admin/nhan-vien/them">
          <Plus size={18} /> Thêm nhân viên
        </Link>
      </div>
      <section className="admin-panel staff-panel" aria-label="Danh sách nhân viên">
        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorState message={error} retry={reload} />
        ) : data?.length ? (
          <ul className="staff-list">
            {data.map((member) => (
              <li key={member.id}>
                <div className="staff-person">
                  <span className="staff-icon" aria-hidden="true">
                    <UserRoundCog size={22} />
                  </span>
                  <div className="staff-identity">
                    <strong>{member.name}</strong>
                    <span>{member.email}</span>
                    <time dateTime={member.created_at}>Tạo ngày {dateTime(member.created_at)}</time>
                  </div>
                </div>
                <div className="staff-scopes" aria-label="Quyền được cấp">
                  {adminSections
                    .filter(([id]) => member.permissions.includes(id))
                    .map(([id, label]) => (
                      <span key={id}>{label}</span>
                    ))}
                </div>
                <div className="staff-row-actions">
                  <span className={`status-pill ${member.active ? 'confirmed' : 'cancelled'}`}>
                    {member.active ? 'Đang hoạt động' : 'Đã khóa'}
                  </span>
                  <Link
                    className="button secondary"
                    to={`/admin/nhan-vien/${encodeURIComponent(member.id)}`}
                  >
                    Sửa quyền
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title="Chưa có tài khoản nhân viên"
            description="Tạo tài khoản và chọn những mục nhân viên cần để làm việc."
          />
        )}
      </section>
    </>
  );
}

function StaffEditor({ account, onSaved }: { account?: StaffAccount; onSaved: () => void }) {
  const navigate = useNavigate();
  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const permissions = form.getAll('permissions');
    if (
      !permissions.length ||
      (permissions.includes('payments') && !permissions.includes('orders'))
    ) {
      setFailure(
        permissions.length
          ? 'Cấp thêm quyền quản lý đơn hàng để nhân viên đối soát QR.'
          : 'Chọn ít nhất một quyền làm việc.',
      );
      return;
    }
    setFailure('');
    setBusy(true);
    try {
      await api(`/admin/staff${account ? `/${encodeURIComponent(account.id)}` : ''}`, {
        method: account ? 'PATCH' : 'POST',
        body: JSON.stringify(
          account
            ? { active: form.has('active'), permissions }
            : {
                name: form.get('name'),
                email: form.get('email'),
                password: form.get('password'),
                permissions,
              },
        ),
      });
      toast(account ? 'Đã lưu quyền nhân viên.' : 'Đã tạo tài khoản nhân viên.');
      onSaved();
      navigate('/admin/nhan-vien');
    } catch (error) {
      setFailure((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Link className="admin-editor-back" to="/admin/nhan-vien">
        <ArrowLeft size={16} /> Danh sách nhân viên
      </Link>
      <header className="admin-page-heading">
        <div>
          <h1>{account ? `Quyền của ${account.name}` : 'Thêm nhân viên'}</h1>
          <p>{account?.email ?? 'Tạo thông tin đăng nhập và chọn quyền làm việc cho nhân viên.'}</p>
        </div>
      </header>
      <form className="admin-panel admin-editor-form stack-form staff-editor" onSubmit={submit}>
        {!account && (
          <div className="staff-credentials">
            <label>
              Họ và tên
              <input
                name="name"
                minLength={2}
                maxLength={100}
                autoComplete="name"
                placeholder="Nguyễn Văn An"
                required
              />
            </label>
            <label>
              Email đăng nhập
              <input
                type="email"
                name="email"
                maxLength={160}
                autoComplete="off"
                placeholder="ten@vidu.vn"
                required
              />
            </label>
            <label>
              Mật khẩu ban đầu
              <input
                type="password"
                name="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={72}
                required
              />
              <small className="context-note">Mật khẩu cần có ít nhất 12 ký tự.</small>
            </label>
          </div>
        )}
        <fieldset>
          <legend>
            <ShieldCheck size={17} /> Quyền làm việc
          </legend>
          <div className="staff-permissions">
            {adminSections.map(([id, label]) => (
              <label key={id}>
                <input
                  type="checkbox"
                  name="permissions"
                  value={id}
                  defaultChecked={account?.permissions.includes(id)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        {account && (
          <label className="staff-active">
            <input type="checkbox" name="active" defaultChecked={account.active} /> Cho phép đăng
            nhập
          </label>
        )}
        {failure && (
          <p className="form-error" role="alert">
            {failure}
          </p>
        )}
        <div className="editor-actions">
          <button
            className="button secondary"
            type="button"
            onClick={() => navigate('/admin/nhan-vien')}
            disabled={busy}
          >
            Hủy
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? 'Đang lưu…' : account ? 'Lưu quyền' : 'Tạo tài khoản'}
          </button>
        </div>
      </form>
    </>
  );
}
