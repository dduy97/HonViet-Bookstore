import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useState } from 'react';
import {
  UserRound,
  ShoppingBag,
  Heart,
  LogOut,
  LayoutDashboard,
  MapPin,
  LockKeyhole,
  Bell,
  TicketPercent,
  BookOpen,
  ArrowLeft,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import AuthForm from '../components/AuthForm';
import AuthAside from '../components/AuthAside';
import UserAvatar from '../components/UserAvatar';
import { Loading } from '../components/ui';
import AccountAddresses from '../components/AccountAddresses';
import EmailChange from '../components/EmailChange';
import PasskeySettings from '../components/PasskeySettings';
import RecoveryCodeSettings from '../components/RecoveryCodeSettings';
import {
  ProfileForm,
  PasswordForm,
  VoucherWallet,
  AccountNotifications,
} from '../components/AccountWorkspace';
import Orders from './Orders';
import { reviewReturnPath } from '../lib/book-navigation';
const tabs = [
  { id: 'profile', label: 'Hồ sơ cá nhân', icon: UserRound },
  { id: 'addresses', label: 'Sổ địa chỉ', icon: MapPin },
  { id: 'security', label: 'Bảo mật tài khoản', icon: LockKeyhole },
  { id: 'orders', label: 'Đơn hàng của tôi', icon: ShoppingBag },
  { id: 'notifications', label: 'Thông báo', icon: Bell },
  { id: 'vouchers', label: 'Ví ưu đãi', icon: TicketPercent },
];
export default function Account() {
  const { user, authLoading, logout, wishlist, toast } = useStore();
  const [params, setParams] = useSearchParams();
  const [signedIn, setSignedIn] = useState(false);
  const active = tabs.find((tab) => tab.id === params.get('tab'))?.id || 'profile';
  const authError = params.get('authError');
  const next = reviewReturnPath(params.get('next'));
  const requestedAdminPage = params.get('next');
  const adminNext =
    requestedAdminPage && /^\/admin(?:\/[a-z0-9-]+)*(?:\?[^#\\]*)?$/.test(requestedAdminPage)
      ? requestedAdminPage
      : null;
  if (authLoading) return <Loading />;
  if (user?.role === 'admin' && !next && (signedIn || adminNext))
    return <Navigate to={adminNext || '/admin'} replace />;
  if (user?.role === 'customer' && next) return <Navigate to={next} replace />;
  if (!user || next)
    return (
      <div className="reader-auth">
        <AuthAside />
        <section className="reader-auth-form-panel" aria-label="Tài khoản độc giả">
          <Link className="reader-auth-back" to={next || '/'}>
            <ArrowLeft size={17} /> {next ? 'Quay lại đánh giá' : 'Về nhà sách'}
          </Link>
          <AuthForm
            key={params.get('mode') ?? 'login'}
            initialRegister={params.get('mode') === 'register'}
            readerOnly={Boolean(next)}
            onSuccess={() => setSignedIn(true)}
            initialError={
              authError === 'email'
                ? 'Email này đã có tài khoản Hồn Việt. Hãy đăng nhập bằng mật khẩu.'
                : authError === 'google'
                  ? 'Chưa thể đăng nhập bằng Google. Hãy thử lại.'
                  : ''
            }
          />
          <nav className="reader-auth-links" aria-label="Hỗ trợ mua sách">
            <Link to="/don-hang">Theo dõi đơn hàng</Link>
            <Link to="/thong-tin">Giao hàng và thanh toán</Link>
          </nav>
        </section>
      </div>
    );
  return (
    <div className="container account-shell">
      <div className="breadcrumbs">
        <Link to="/">Trang chủ</Link>
        <span>/</span>
        <span>Tài khoản cá nhân</span>
      </div>
      <div className="account-welcome">
        <div>
          <p className="eyebrow">TÀI KHOẢN HỒN VIỆT</p>
          <h1>Xin chào, {user.name}</h1>
          <p>Quản lý thông tin cá nhân, địa chỉ giao hàng và theo dõi đơn hàng của bạn.</p>
        </div>
        <BookOpen size={54} strokeWidth={1} />
      </div>
      <div className="account-layout">
        <aside className="account-sidebar">
          <div className="account-identity">
            <UserAvatar user={user} size={52} />
            <b>{user.name}</b>
            <small>Thành viên Hồn Việt</small>
          </div>
          <nav aria-label="Tài khoản cá nhân">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                aria-current={active === tab.id ? 'page' : undefined}
                onClick={() => setParams({ tab: tab.id })}
              >
                <tab.icon size={18} />
                {tab.label}
              </button>
            ))}
            <Link to="/yeu-thich">
              <Heart size={18} />
              Yêu thích <small>{wishlist.length}</small>
            </Link>
            {user.role === 'admin' && (
              <Link to="/admin">
                <LayoutDashboard size={18} />
                Quản trị cửa hàng
              </Link>
            )}
            <button onClick={() => logout().catch((failure) => toast(failure.message))}>
              <LogOut size={18} />
              Đăng xuất
            </button>
          </nav>
        </aside>
        <div className="account-content" key={active}>
          {active === 'profile' ? (
            <ProfileForm />
          ) : active === 'addresses' ? (
            <AccountAddresses />
          ) : active === 'security' ? (
            <>
              {user.hasPassword === false ? (
                <section className="account-section">
                  <div className="account-section-heading">
                    <h2>Đăng nhập bằng Google</h2>
                    <p>Tài khoản của bạn sử dụng Google để đăng nhập Hồn Việt.</p>
                  </div>
                </section>
              ) : (
                <>
                  <PasswordForm />
                  {user.role === 'customer' && <EmailChange />}
                  <RecoveryCodeSettings />
                </>
              )}
              {user.role === 'customer' && <PasskeySettings />}
            </>
          ) : active === 'orders' ? (
            <Orders accountOnly />
          ) : active === 'notifications' ? (
            <AccountNotifications />
          ) : (
            <VoucherWallet />
          )}
        </div>
      </div>
    </div>
  );
}
