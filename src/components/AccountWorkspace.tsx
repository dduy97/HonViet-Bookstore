import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { IMaskInput } from 'react-imask';
import {
  Save,
  LockKeyhole,
  TicketPercent,
  Copy,
  Bell,
  Package,
  ShieldCheck,
  ImagePlus,
  Trash2,
} from 'lucide-react';
import { useApi } from '../lib/useApi';
import { api, dateTime, money } from '../lib/api';
import { useStore } from '../context/StoreContext';
import { Loading, ErrorState, Empty } from './ui';
import UserAvatar from './UserAvatar';
import OrderCancellationNotice from './OrderCancellationNotice';
import { statusNames, type Order, type User } from '../types';
import { useNotifications, markNotificationsRead } from '../lib/useNotifications';

interface Profile extends User {
  phone: string;
  gender: string;
  birthday: string;
}
export function ProfileForm() {
  const { data, error, loading, reload } = useApi<Profile>('/account/profile');
  return loading ? (
    <Loading />
  ) : error ? (
    <ErrorState message={error} retry={reload} />
  ) : data ? (
    <EditProfile key={data.id} profile={data} />
  ) : null;
}

const avatarFileTypes = ['image/jpeg', 'image/png', 'image/webp'];

function AvatarSettings({ profile }: { profile: Profile }) {
  const { user, refreshUser, toast } = useStore();
  const current = user?.id === profile.id ? user : profile;
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function updateAvatar(file?: File) {
    setError('');
    if (file && !avatarFileTypes.includes(file.type)) {
      setError('Hãy chọn ảnh JPG, PNG hoặc WebP.');
      return;
    }
    if (file && file.size > 4 * 1024 ** 2) {
      setError('Ảnh đại diện chỉ được tối đa 4 MB.');
      return;
    }
    setBusy(true);
    try {
      await api(
        '/account/avatar',
        file
          ? { method: 'PUT', headers: { 'Content-Type': file.type }, body: file }
          : { method: 'DELETE' },
      );
      await refreshUser();
      toast(file ? 'Đã cập nhật ảnh đại diện.' : 'Đã xóa ảnh đại diện.');
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) void updateAvatar(file);
  }

  return (
    <div className="account-avatar-settings" aria-busy={busy}>
      <UserAvatar user={current} size={76} />
      <div className="account-avatar-controls">
        <strong>Ảnh đại diện</strong>
        <p>Chọn ảnh định dạng JPG, PNG hoặc WebP có dung lượng tối đa 4 MB.</p>
        <input
          type="file"
          hidden
          accept={avatarFileTypes.join(',')}
          ref={picker}
          onChange={choosePhoto}
        />
        <div className="account-avatar-actions">
          <button type="button" disabled={busy} onClick={() => picker.current?.click()}>
            <ImagePlus size={16} />{' '}
            {busy ? 'Đang cập nhật…' : current.avatar ? 'Đổi ảnh' : 'Chọn ảnh'}
          </button>
          {current.avatar && (
            <button type="button" disabled={busy} onClick={() => void updateAvatar()}>
              <Trash2 size={16} /> Xóa ảnh
            </button>
          )}
        </div>
        {error && (
          <p className="account-avatar-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function parseBirthday(value: string) {
  const text = value.trim();
  if (!text) return '';
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const local =
    /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text) || /^(\d{2})(\d{2})(\d{4})$/.exec(text);
  if (!iso && !local) return null;
  const [year, month, day] = iso
    ? iso.slice(1)
    : [local![3], local![2].padStart(2, '0'), local![1].padStart(2, '0')];
  const date = [year, month, day].join('-');
  const timestamp = Date.parse(date + 'T00:00:00Z');
  return Number(year) > 0 &&
    Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 10) === date
    ? date
    : null;
}

const displayBirthday = (iso: string) => iso.split('-').reverse().join('/');
// Use a pattern rather than a Date mask: validate only on blur/save, and keep
// month/year behind stop markers so deleting a segment cannot pull the next one back.
const birthdayBlocks = {
  d: { mask: '00', placeholderChar: 'd', overwrite: true },
  m: { mask: '00', placeholderChar: 'm', overwrite: true },
  y: { mask: '0000', placeholderChar: 'y', overwrite: true },
};

function EditProfile({ profile }: { profile: Profile }) {
  const { user, refreshUser, toast } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [birthday, setBirthday] = useState(() => displayBirthday(profile.birthday));
  const [birthdayError, setBirthdayError] = useState('');
  const birthdayInput = useRef<HTMLInputElement>(null);
  const birthdayHelp = useId();
  const checkBirthday = () => {
    const iso = parseBirthday(birthday);
    const error =
      iso === null
        ? 'Nhập ngày sinh hợp lệ theo dạng ngày/tháng/năm.'
        : iso > new Date().toISOString().slice(0, 10)
          ? 'Ngày sinh không thể ở tương lai.'
          : '';
    setBirthdayError(error);
    if (error) return null;
    setBirthday(displayBirthday(iso || ''));
    return iso;
  };
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const iso = checkBirthday();
    if (iso === null) {
      birthdayInput.current?.focus();
      return;
    }
    const body = Object.fromEntries(new FormData(event.currentTarget));
    body.birthday = iso;
    setBusy(true);
    setError('');
    try {
      await api('/account/profile', { method: 'PATCH', body: JSON.stringify(body) });
      await refreshUser();
      toast('Đã lưu hồ sơ cá nhân.');
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="account-section">
      <div className="account-section-heading">
        <p className="eyebrow">THÔNG TIN CỦA BẠN</p>
        <h2>Hồ sơ cá nhân</h2>
        <p>Cập nhật thông tin cá nhân để thuận tiện khi mua hàng và nhận hỗ trợ.</p>
      </div>
      <AvatarSettings profile={profile} />
      <form className="form-grid account-profile-form" onSubmit={save}>
        <label className="full-width">
          Họ và tên
          <input
            name="name"
            required
            minLength={2}
            maxLength={80}
            autoComplete="name"
            defaultValue={profile.name}
          />
        </label>
        <div>
          <label>
            Email
            <input type="email" value={profile.email} readOnly autoComplete="email" />
          </label>
          <small className="context-note">
            Email được sử dụng để đăng nhập và khôi phục mật khẩu.{' '}
            {user?.role === 'customer' && user.hasPassword !== false && (
              <Link className="text-button" to="/tai-khoan?tab=security">
                Đổi email
              </Link>
            )}
          </small>
        </div>
        <label>
          Số điện thoại
          <input
            type="tel"
            name="phone"
            pattern="(0|\+84)[0-9]{9,10}"
            autoComplete="tel"
            defaultValue={profile.phone}
            placeholder="0901234567"
          />
        </label>
        <div className="birthday-field">
          <label>
            Ngày sinh
            <IMaskInput
              type="text"
              name="birthday"
              inputRef={birthdayInput}
              mask="d{/}`m{/}`y"
              blocks={birthdayBlocks}
              lazy={false}
              overwrite={true}
              value={birthday}
              onAccept={(value, mask) => {
                setBirthday(mask.unmaskedValue.replace(/\D/g, '') ? value : '');
                if (birthdayError) setBirthdayError('');
              }}
              onBlur={checkBirthday}
              inputMode="numeric"
              placeholder="dd/mm/yyyy"
              aria-invalid={!!birthdayError}
              aria-describedby={birthdayHelp}
              autoComplete="bday"
            />
          </label>
          <small
            id={birthdayHelp}
            className={birthdayError ? 'birthday-error' : 'context-note'}
            aria-live="polite"
          >
            {birthdayError || 'Nhập ngày sinh theo định dạng dd/mm/yyyy.'}
          </small>
        </div>
        <label>
          Giới tính
          <select name="gender" defaultValue={profile.gender}>
            <option value="">Không cung cấp</option>
            <option value="female">Nữ</option>
            <option value="male">Nam</option>
            <option value="other">Khác</option>
          </select>
        </label>
        <div className="full-width">
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy}>
            <Save size={17} />
            {busy ? 'Đang lưu…' : 'Lưu thay đổi'}
          </button>
        </div>
      </form>
    </section>
  );
}
export function PasswordForm() {
  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError('');
    if (data.get('newPassword') !== data.get('confirmPassword')) {
      setError('Hai mật khẩu mới chưa trùng nhau.');
      return;
    }
    setBusy(true);
    try {
      await api('/account/password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: data.get('currentPassword'),
          newPassword: data.get('newPassword'),
        }),
      });
      form.reset();
      toast('Đã đổi mật khẩu và đăng xuất các thiết bị khác.');
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="account-section">
      <div className="account-section-heading">
        <p className="eyebrow">AN TOÀN TÀI KHOẢN</p>
        <h2>Đổi mật khẩu</h2>
        <p>Sử dụng ít nhất 8 ký tự và một mật khẩu riêng cho Hồn Việt.</p>
      </div>
      <form className="stack-form security-form" onSubmit={save}>
        <label>
          Mật khẩu hiện tại
          <input
            name="currentPassword"
            type="password"
            required
            maxLength={128}
            autoComplete="current-password"
          />
        </label>
        <label>
          Mật khẩu mới
          <input
            name="newPassword"
            type="password"
            required
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
          />
        </label>
        <label>
          Nhập lại mật khẩu mới
          <input
            name="confirmPassword"
            type="password"
            required
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
          />
        </label>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <button className="button primary" disabled={busy}>
          <LockKeyhole size={17} />
          {busy ? 'Đang cập nhật…' : 'Cập nhật mật khẩu'}
        </button>
        <p className="security-note">
          <ShieldCheck size={20} />
          Các phiên đăng nhập trên thiết bị khác sẽ kết thúc sau khi bạn đổi mật khẩu.
        </p>
      </form>
    </section>
  );
}
export function VoucherWallet() {
  const { data, error, loading, reload } =
    useApi<{ code: string; kind: string; value: number; minimum: number; endsAt: string | null }[]>(
      '/promotions',
    );
  const { toast } = useStore();
  return (
    <section className="account-section">
      <div className="account-section-heading">
        <p className="eyebrow">DÀNH CHO LẦN ĐỌC TỚI</p>
        <h2>Ví ưu đãi</h2>
        <p>Chọn mã ưu đãi phù hợp và áp dụng khi thanh toán đơn hàng.</p>
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={reload} />
      ) : !data?.length ? (
        <Empty title="Chưa có mã ưu đãi đang mở." />
      ) : (
        <div className="voucher-wallet">
          {data.map((coupon) => (
            <article className="voucher-ticket" key={coupon.code}>
              <div className="voucher-mark">
                <TicketPercent size={32} />
                <b>
                  {coupon.kind === 'shipping'
                    ? 'FREESHIP'
                    : coupon.kind === 'percent'
                      ? `${coupon.value}%`
                      : money(coupon.value)}
                </b>
              </div>
              <div>
                <h3>{coupon.code}</h3>
                <p>Đơn từ {money(coupon.minimum)}</p>
                <small>
                  {coupon.endsAt
                    ? `Bạn có thể dùng mã đến ${dateTime(coupon.endsAt)}.`
                    : 'Bạn có thể dùng mã trong thời gian chương trình còn hiệu lực.'}
                </small>
                <button
                  className="text-button"
                  onClick={() =>
                    navigator.clipboard
                      .writeText(coupon.code)
                      .then(() => toast('Đã sao chép ' + coupon.code))
                      .catch(() => toast('Bạn có thể nhập mã trực tiếp ở bước thanh toán.'))
                  }
                >
                  <Copy size={14} />
                  Sao chép mã
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
export function AccountNotifications() {
  const notices = useNotifications();
  const { toast } = useStore();
  const [marking, setMarking] = useState(false);
  const { data, error, loading, reload } = useApi<Order[]>('/orders');
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) reload();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const interval = window.setInterval(refresh, 30_000);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(interval);
    };
  }, [reload]);
  const recent =
    data &&
    [...data]
      .filter(
        (order) =>
          !notices.data?.items.some(
            (notice) => notice.href === `/don-hang/${encodeURIComponent(order.id)}`,
          ),
      )
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const mark = async (ids: string[]) => {
    setMarking(true);
    try {
      await markNotificationsRead(ids);
      notices.reload();
    } catch (failure) {
      toast((failure as Error).message);
    } finally {
      setMarking(false);
    }
  };
  return (
    <section className="account-section">
      <div className="account-section-heading">
        <p className="eyebrow">CẬP NHẬT TỪ HỒN VIỆT</p>
        <h2>Thông báo của bạn</h2>
        <p>Cập nhật về đơn hàng, đánh giá và các thông tin liên quan đến tài khoản.</p>
      </div>
      {notices.error && <ErrorState message={notices.error} retry={notices.reload} />}
      {!!notices.data?.items.length && (
        <>
          <div className="notification-toolbar">
            <span>{notices.data.unread} thông báo chưa đọc</span>
            <button
              className="text-button"
              disabled={marking || !notices.data.items.some((item) => !item.readAt)}
              onClick={() =>
                void mark(notices.data!.items.filter((item) => !item.readAt).map((item) => item.id))
              }
            >
              Đánh dấu các mục hiển thị đã đọc
            </button>
          </div>
          <div className="account-notifications notification-feed">
            {notices.data.items.map((notice) => (
              <Link
                key={notice.id}
                to={notice.href}
                className={notice.readAt ? '' : 'unread'}
                onClick={() => {
                  if (!notice.readAt) void mark([notice.id]);
                }}
              >
                <span>
                  <Bell size={20} />
                </span>
                <div>
                  <h3>
                    {notice.title}
                    {!notice.readAt && <i aria-label="Chưa đọc" />}
                  </h3>
                  <p>{notice.body}</p>
                  <small>{dateTime(notice.createdAt)}</small>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}
      {loading && !recent ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={reload} />
      ) : !recent?.length ? (
        !notices.data?.items.length && !notices.loading && <Empty title="Bạn chưa có thông báo." />
      ) : (
        <div className="account-notifications">
          {recent.map((order) => (
            <Link to={`/don-hang/${order.id}`} key={order.id}>
              <span>
                <Package size={22} />
              </span>
              <div>
                <h3>
                  {statusNames[order.status]} · {order.id}
                </h3>
                <p>
                  {order.items.length} đầu sách · {money(order.total)}
                </p>
                <OrderCancellationNotice order={order} compact />
                <small>{dateTime(order.updated_at)}</small>
              </div>
              <Bell size={17} />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
