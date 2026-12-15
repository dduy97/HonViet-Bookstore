import { lazy, Suspense, useLayoutEffect, useRef } from 'react';
import { Routes, Route, useLocation, useNavigationType } from 'react-router-dom';
import Layout from './components/Layout';
import Home from './pages/Home';
import Catalog from './pages/Catalog';
import BookDetail from './pages/BookDetail';
import Cart from './pages/Cart';
import Checkout from './pages/Checkout';
import QRPayment from './pages/QRPayment';
import Orders, { OrderDetail } from './pages/Orders';
import Info from './pages/Info';
import NotFound from './pages/NotFound';
import ResetPassword from './pages/ResetPassword';
import { Loading } from './components/ui';
const AdminLayout = lazy(() => import('./admin/AdminLayout'));
const Dashboard = lazy(() => import('./admin/Dashboard'));
const Books = lazy(() => import('./admin/Books'));
const Categories = lazy(() => import('./admin/Categories'));
const AdminOrders = lazy(() => import('./admin/AdminOrders'));
const Inventory = lazy(() => import('./admin/Inventory'));
const Customers = lazy(() => import('./admin/Customers'));
const Activity = lazy(() => import('./admin/Activity'));
const FlashSales = lazy(() => import('./admin/FlashSales'));
const Coupons = lazy(() => import('./admin/Coupons'));
const Payments = lazy(() => import('./admin/Payments'));
const Staff = lazy(() => import('./admin/Staff'));
const Reviews = lazy(() => import('./admin/Reviews'));
const Account = lazy(() => import('./pages/Account'));
export default function App() {
  const { key, pathname, hash } = useLocation();
  const navigation = useNavigationType();
  const scrollPositions = useRef(new Map<string, number>());
  const previousPage = useRef('');

  useLayoutEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => {
      window.history.scrollRestoration = previous;
    };
  }, []);

  useLayoutEffect(() => {
    const positions = scrollPositions.current;
    const saved = navigation === 'POP' ? positions.get(key) : undefined;
    const changedPage = previousPage.current !== pathname + hash;
    previousPage.current = pathname + hash;
    const main = document.getElementById('main');
    let observer: MutationObserver | undefined;
    let restoring = false;
    const restore = () => {
      if (saved === undefined) {
        const anchor = hash && document.getElementById(hash.slice(1));
        if (anchor) anchor.scrollIntoView();
        else if (changedPage) window.scrollTo({ top: 0, behavior: 'instant' });
        return;
      }
      // Wait for the product content so the browser cannot anchor the offset to the footer.
      restoring = Boolean(main?.querySelector('[data-scroll-pending="true"]'));
      if (restoring) return;
      window.scrollTo({ top: saved, behavior: 'instant' });
      observer?.disconnect();
    };
    const record = () => {
      if (restoring) return;
      positions.set(key, window.scrollY);
      if (positions.size > 80) positions.delete(positions.keys().next().value!);
    };
    restore();
    if (restoring && main) {
      observer = new MutationObserver(restore);
      observer.observe(main, {
        subtree: true,
        childList: true,
        attributeFilter: ['data-scroll-pending'],
      });
    }
    record();
    window.addEventListener('scroll', record, { passive: true });
    const stopRestoring = () => {
      observer?.disconnect();
      restoring = false;
    };
    window.addEventListener('wheel', stopRestoring, { passive: true, once: true });
    window.addEventListener('touchstart', stopRestoring, { passive: true, once: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', record);
      window.removeEventListener('wheel', stopRestoring);
      window.removeEventListener('touchstart', stopRestoring);
    };
  }, [key, pathname, hash, navigation]);
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="dat-lai-mat-khau" element={<ResetPassword />} />
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="sach" element={<Catalog />} />
          <Route path="sach/:id" element={<BookDetail />} />
          <Route path="yeu-thich" element={<Catalog wishlistOnly />} />
          <Route path="gio-hang" element={<Cart />} />
          <Route path="thanh-toan" element={<Checkout />} />
          <Route path="thanh-toan-qr/:id" element={<QRPayment />} />
          <Route path="tai-khoan" element={<Account />} />
          <Route path="don-hang" element={<Orders />} />
          <Route path="don-hang/:id" element={<OrderDetail />} />
          <Route path="thong-tin" element={<Info />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="admin" element={<AdminLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="sach" element={<Books />} />
          <Route path="danh-muc" element={<Categories />} />
          <Route path="don-hang" element={<AdminOrders />} />
          <Route path="kho" element={<Inventory />} />
          <Route path="khach-hang" element={<Customers />} />
          <Route path="nhat-ky" element={<Activity />} />
          <Route path="flash-sale/:action?" element={<FlashSales />} />
          <Route path="ma-giam-gia" element={<Coupons />} />
          <Route path="thanh-toan" element={<Payments />} />
          <Route path="nhan-vien/:accountId?" element={<Staff />} />
          <Route path="danh-gia" element={<Reviews />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
