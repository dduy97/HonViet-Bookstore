import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ArrowUpRight,
  BookOpen,
  Boxes,
  ChevronRight,
  Flame,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  TicketPercent,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { Loading } from '../components/ui';
import { allowsAdmin } from '../lib/adminAccess';

const navigation = [
  {
    group: 'Gian hàng',
    items: [
      { to: '/admin', label: 'Tổng quan', icon: LayoutDashboard, end: true, scope: 'overview' },
      { to: '/admin/sach', label: 'Quản lý sách', icon: BookOpen, scope: 'catalog' },
      { to: '/admin/danh-muc', label: 'Danh mục sách', icon: Boxes, scope: 'catalog' },
      { to: '/admin/kho', label: 'Kho sách', icon: Boxes, scope: 'inventory' },
    ],
  },
  {
    group: 'Bán hàng',
    items: [
      { to: '/admin/don-hang', label: 'Đơn hàng', icon: ShoppingBag, scope: 'orders' },
      { to: '/admin/khach-hang', label: 'Khách hàng', icon: Users, scope: 'customers' },
      { to: '/admin/flash-sale', label: 'Flash sale', icon: Flame, scope: 'promotions' },
      { to: '/admin/ma-giam-gia', label: 'Mã giảm giá', icon: TicketPercent, scope: 'promotions' },
      { to: '/admin/danh-gia', label: 'Đánh giá sản phẩm', icon: MessageSquare, scope: 'reviews' },
    ],
  },
  {
    group: 'Vận hành',
    items: [
      { to: '/admin/thanh-toan', label: 'Thanh toán QR', icon: QrCode, scope: 'owner' },
      { to: '/admin/nhat-ky', label: 'Nhật ký hoạt động', icon: History, scope: 'audit' },
      { to: '/admin/nhan-vien', label: 'Nhân viên và quyền', icon: ShieldCheck, scope: 'owner' },
    ],
  },
];

export default function AdminLayout() {
  const { user, authLoading, logout, toast } = useStore();
  const [menu, setMenu] = useState(false);
  const sidebar = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const location = useLocation();

  useEffect(() => {
    if (!menu) return;
    const media = window.matchMedia('(max-width: 880px)');
    const drawer = sidebar.current;
    const trigger = opener.current;
    if (!drawer) return;

    const savedOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    drawer.querySelector<HTMLElement>('.admin-drawer-close')?.focus();

    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (!event.matches) setMenu(false);
    };

    const handleKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(false);
      if (event.key !== 'Tab') return;
      const focusable = drawer.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)');
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };

    document.addEventListener('keydown', handleKeys);
    media.addEventListener('change', closeOnDesktop);
    return () => {
      document.removeEventListener('keydown', handleKeys);
      media.removeEventListener('change', closeOnDesktop);
      document.body.style.overflow = savedOverflow;
      if (media.matches) trigger?.focus();
    };
  }, [menu]);

  if (authLoading) return <Loading />;
  if (!user)
    return (
      <Navigate
        to={`/tai-khoan?mode=login&next=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );

  const signOut = () => logout().catch((error: Error) => toast(error.message));

  if (user.role !== 'admin')
    return (
      <div className="admin-login-page">
        <ShieldCheck size={40} />
        <h1>Không có quyền truy cập.</h1>
        <p>Tài khoản hiện tại không có quyền quản trị cửa hàng.</p>
        <button className="button primary" onClick={signOut}>
          Đổi tài khoản
        </button>
        <Link to="/">Về cửa hàng</Link>
      </div>
    );

  const visibleNavigation = navigation
    .map(({ group, items }) => ({
      group,
      items: items.filter(({ scope }) => allowsAdmin(user, scope)),
    }))
    .filter(({ items }) => items.length);
  const home = visibleNavigation[0]?.items[0]?.to || '/admin';
  const path = location.pathname.toLowerCase().replace(/\/$/, '');
  if (path === '/admin' && home !== '/admin') return <Navigate to={home} replace />;
  const active = navigation
    .flatMap(({ items }) => items)
    .find(({ to }) => to === path || (to !== '/admin' && path.startsWith(to + '/')));
  const title = active?.label || 'Quản trị';
  const blocked = active ? !allowsAdmin(user, active.scope) : false;

  return (
    <div className="admin-app admin-saas">
      <a className="skip-link" href="#admin-main">
        Đến nội dung quản trị
      </a>
      {menu && (
        <button
          className="admin-drawer-backdrop"
          aria-label="Đóng điều hướng quản trị"
          tabIndex={-1}
          onClick={() => setMenu(false)}
        />
      )}
      <aside
        className={'admin-sidebar' + (menu ? ' open' : '')}
        id="admin-sidebar"
        ref={sidebar}
        role={menu ? 'dialog' : undefined}
        aria-modal={menu || undefined}
        aria-label="Điều hướng quản trị"
      >
        <button
          className="icon-button admin-drawer-close"
          aria-label="Đóng menu quản trị"
          onClick={() => setMenu(false)}
        >
          <X size={19} />
        </button>
        <div className="admin-brand">
          <Link className="admin-brand-home" to={home} onClick={() => setMenu(false)}>
            <img className="admin-brand-mark" src="/brand/hon-viet-lotus.webp" alt="" />
            <span>
              <b>Hồn Việt</b>
              <small>Quản trị cửa hàng</small>
            </span>
          </Link>
        </div>
        <nav aria-label="Các mục quản trị">
          {visibleNavigation.map(({ group, items }) => (
            <div className="admin-nav-group" key={group}>
              <p>{group}</p>
              {items.map(({ to, label, icon: Icon, end }) => (
                <NavLink to={to} end={end} key={to} onClick={() => setMenu(false)}>
                  <Icon size={17} aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="admin-sidebar-bottom">
          <Link to="/" className="sidebar-store-link">
            <ArrowUpRight size={17} aria-hidden="true" />
            Xem cửa hàng
          </Link>
          <button onClick={signOut}>
            <LogOut size={17} aria-hidden="true" />
            Đăng xuất
          </button>
        </div>
      </aside>
      <div className="admin-main" inert={menu || undefined}>
        <header className="admin-header">
          <div className="admin-header-navigation">
            <button
              className="icon-button admin-drawer-toggle"
              aria-label="Mở menu quản trị"
              aria-controls="admin-sidebar"
              aria-expanded={menu}
              ref={opener}
              onClick={() => setMenu(true)}
            >
              <Menu size={22} />
            </button>
            <div className="admin-breadcrumb">
              <span>Quản trị</span>
              <ChevronRight size={14} aria-hidden="true" />
              <b>{title}</b>
            </div>
          </div>
          <div className="admin-profile">
            <span className="admin-avatar" aria-hidden="true">
              {user.name.charAt(0).toLocaleUpperCase('vi')}
            </span>
            <span>
              <b>{user.name}</b>
              <small>{allowsAdmin(user, 'owner') ? 'Chủ cửa hàng' : 'Nhân viên'}</small>
            </span>
          </div>
        </header>
        <main className="admin-content" id="admin-main" tabIndex={-1}>
          {blocked ? (
            <section className="admin-panel">
              <h1>Chưa được cấp quyền</h1>
              <p>Liên hệ chủ cửa hàng để được cấp quyền cho mục này.</p>
              <Link className="button secondary" to={home}>
                Về trang quản trị
              </Link>
            </section>
          ) : (
            <Outlet />
          )}
        </main>
        <footer className="admin-footer">
          <span>Nhà sách Hồn Việt</span>
          <span>Dữ liệu cửa hàng nội bộ</span>
        </footer>
      </div>
    </div>
  );
}
