import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link, Outlet, useMatch, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  ChevronDown,
  ClipboardList,
  LifeBuoy,
  Search,
  ShoppingBag,
  UserRound,
} from 'lucide-react';
import UserAvatar from './UserAvatar';
import FooterLandscape from './FooterLandscape';
import ScrollToTop from './ScrollToTop';
import { useStore } from '../context/StoreContext';
import { bookCategories } from '../lib/categories';
import CategoryDirectory from './CategoryDirectory';
import type { Category } from '../types';
import { useApi } from '../lib/useApi';
import { reviewReturnPath } from '../lib/book-navigation';
import { useNotifications } from '../lib/useNotifications';

const footerGroups = [
  {
    title: 'Dịch vụ',
    links: [
      { label: 'Giới thiệu Hồn Việt', to: '/thong-tin#gioi-thieu' },
      { label: 'Khám phá tủ sách', to: '/sach' },
      { label: 'Bảo mật tài khoản', to: '/thong-tin#bao-mat' },
      { label: 'Ưu đãi dành cho độc giả', to: '/sach?sort=discount' },
    ],
  },
  {
    title: 'Hỗ trợ',
    links: [
      { label: 'Giao hàng', to: '/thong-tin#van-chuyen' },
      { label: 'Thanh toán và QR', to: '/thong-tin#thanh-toan' },
      { label: 'Hủy đơn và hoàn tiền', to: '/thong-tin#doi-tra' },
      { label: 'Tra cứu đơn hàng', to: '/don-hang' },
    ],
  },
  {
    title: 'Tài khoản của tôi',
    links: [
      { label: 'Đăng nhập hoặc quản lý hồ sơ', to: '/tai-khoan' },
      { label: 'Sổ địa chỉ giao hàng', to: '/tai-khoan?tab=addresses' },
      { label: 'Lịch sử mua hàng', to: '/tai-khoan?tab=orders' },
      { label: 'Mã ưu đãi của tôi', to: '/tai-khoan?tab=vouchers' },
    ],
  },
];

function Logo() {
  const [logoUnavailable, setLogoUnavailable] = useState(false);

  return (
    <Link className="hv-wordmark" to="/" aria-label="Hồn Việt, trang chủ">
      <span className="hv-wordmark-mark" aria-hidden="true">
        {logoUnavailable ? (
          <BookOpen size={24} strokeWidth={1.65} />
        ) : (
          <img src="/brand/hon-viet-lotus.webp" alt="" onError={() => setLogoUnavailable(true)} />
        )}
      </span>
      <span>Hồn Việt</span>
    </Link>
  );
}

export function StoreHeader() {
  const { data: notices } = useNotifications();
  const { data: categoryData } = useApi<Category[]>('/categories');
  const visibleCategories = categoryData || bookCategories;
  const { cart, user, wishlist } = useStore();
  const navigate = useNavigate();
  const categoryId = useId();
  const categories = useRef<HTMLDivElement>(null);
  const categoryButton = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState(false);
  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);

  useEffect(() => {
    if (!menu) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !categories.current?.contains(event.target)) {
        setMenu(false);
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenu(false);
        categoryButton.current?.focus();
      }
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [menu]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = query.trim();
    navigate(term ? `/sach?${new URLSearchParams({ q: term })}` : '/sach');
    setMenu(false);
  }

  function browse() {
    setMenu(false);
  }

  return (
    <header className="hv-header">
      <div className="hv-header-row container">
        <Logo />
        <div className="hv-header-categories" ref={categories}>
          <button
            className="hv-categories-toggle"
            type="button"
            ref={categoryButton}
            aria-expanded={menu}
            aria-controls={categoryId}
            onClick={() => setMenu(!menu)}
          >
            <span>Danh mục</span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>
          <nav
            className="hv-categories-panel"
            id={categoryId}
            aria-label="Danh mục sách"
            hidden={!menu}
          >
            <div className="hv-categories-heading">
              <h2>Sách trong nước</h2>
              <Link to="/sach" onClick={browse}>
                Tất cả sách
              </Link>
            </div>
            <CategoryDirectory categories={visibleCategories} onNavigate={browse} />
            <div className="hv-categories-shortcuts">
              <Link to="/sach?flash=true" onClick={browse}>
                Flash sale
              </Link>
              <Link to="/yeu-thich" onClick={browse}>
                Sách yêu thích
                {wishlist.length > 0 && (
                  <span className="hv-wishlist-count">{wishlist.length}</span>
                )}
              </Link>
              <Link to="/don-hang" onClick={browse}>
                Theo dõi đơn
              </Link>
            </div>
          </nav>
        </div>
        <form className="hv-header-search" role="search" onSubmit={search}>
          <input
            type="search"
            aria-label="Tìm sách, tác giả hoặc mã ISBN"
            placeholder="Tên sách, tác giả, ISBN"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button type="submit" aria-label="Tìm kiếm">
            <Search size={19} strokeWidth={2} aria-hidden="true" />
          </button>
        </form>
        <nav className="hv-header-actions" aria-label="Tiện ích mua sắm">
          <Link
            className="hv-header-action"
            to="/tai-khoan?tab=notifications"
            aria-label={notices?.unread ? `Thông báo, ${notices.unread} chưa đọc` : 'Thông báo'}
          >
            <span className="hv-cart-icon">
              <Bell size={22} strokeWidth={1.7} aria-hidden="true" />
              {!!notices?.unread && (
                <span className="hv-cart-count" aria-hidden="true">
                  {notices.unread > 99 ? '99+' : notices.unread}
                </span>
              )}
            </span>
            <span>Thông báo</span>
          </Link>
          <Link
            className="hv-header-action"
            to="/gio-hang"
            aria-label={cartCount ? `Giỏ hàng, ${cartCount} cuốn` : 'Giỏ hàng'}
          >
            <span className="hv-cart-icon">
              <ShoppingBag size={22} strokeWidth={1.7} aria-hidden="true" />
              {cartCount > 0 && (
                <span className="hv-cart-count" aria-hidden="true">
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              )}
            </span>
            <span>Giỏ hàng</span>
          </Link>
          <Link className="hv-header-action" to="/tai-khoan" aria-label="Tài khoản">
            {user ? (
              <UserAvatar user={user} size={25} />
            ) : (
              <UserRound size={22} strokeWidth={1.7} aria-hidden="true" />
            )}
            <span>Tài khoản</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}

export default function Layout() {
  const { user } = useStore();
  const accountRoute = useMatch('/tai-khoan');
  const [search] = useSearchParams();
  if (accountRoute && (!user || reviewReturnPath(search.get('next')))) {
    return (
      <main id="main">
        <Outlet />
      </main>
    );
  }

  return (
    <>
      <a className="skip-link" href="#main">
        Đến nội dung chính
      </a>
      <StoreHeader />
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <ScrollToTop />
      <footer className="hv-footer">
        <FooterLandscape />
        <div className="container hv-footer-card">
          <div className="hv-footer-columns">
            {footerGroups.map(({ title, links }) => (
              <nav key={title} aria-label={`Chân trang · ${title}`}>
                <h2>{title}</h2>
                <ul>
                  {links.map(({ to, label }) => (
                    <li key={to}>
                      <Link to={to}>{label}</Link>
                    </li>
                  ))}
                  {title === 'Tài khoản của tôi' && user?.role === 'admin' && (
                    <li>
                      <Link to="/admin">Quản trị nhà sách</Link>
                    </li>
                  )}
                </ul>
              </nav>
            ))}
          </div>
          <div className="hv-footer-help">
            <h2>Liên hệ và hỗ trợ</h2>
            <Link to="/thong-tin#lien-he">
              <LifeBuoy size={19} strokeWidth={1.75} aria-hidden="true" />
              Trung tâm hỗ trợ
            </Link>
            <Link to="/don-hang">
              <ClipboardList size={19} strokeWidth={1.75} aria-hidden="true" />
              Trợ giúp đơn hàng
            </Link>
          </div>
          <div className="hv-footer-bottom">
            <Logo />
            <small>© {new Date().getFullYear()} Nhà sách Hồn Việt</small>
          </div>
        </div>
      </footer>
    </>
  );
}
