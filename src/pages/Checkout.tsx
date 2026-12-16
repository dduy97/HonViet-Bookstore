import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Truck, Wallet, LoaderCircle, TicketPercent, MapPin, Zap } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { api, money, purchaseLimit } from '../lib/api';
import { saveReceipt } from '../lib/shop-storage';
import { readDestination } from '../lib/delivery-destination';
import type {
  Book,
  CartItem,
  OrderReceipt,
  PriceQuote,
  SavedAddress,
  DeliveryOption,
} from '../types';
import { Empty, ErrorState, Loading } from '../components/ui';
import { useApi } from '../lib/useApi';
import type { PaymentConfig } from '../components/PaymentPanel';
import { QrCode, ShieldCheck } from 'lucide-react';
import { normalizePhone, validPhone } from '../../server/phone.ts';
import AddressEditor, { type AddressDraft } from '../components/AddressEditor';
export default function Checkout() {
  const { cart, user, removePurchased, authLoading } = useStore();
  const navigate = useNavigate();
  const selected = useMemo(() => cart.filter((item) => item.selected !== false), [cart]);
  const [verified, setVerified] = useState<{
    selection: CartItem[];
    revision: number;
    items: CartItem[];
    error?: string;
  }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  const [quoteRevision, refreshQuote] = useState(0);
  const [addressId, setAddressId] = useState(() => readDestination(user?.id)?.addressId || '');
  const [draft, setDraft] = useState<AddressDraft>();
  const [addressOpen, setAddressOpen] = useState(false);
  const [method, setMethod] = useState<DeliveryOption['id']>('standard');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'qr'>('cod');
  const { data: paymentConfig } = useApi<PaymentConfig>('/payment-config');
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState('');
  const [quoteFailure, setQuoteFailure] = useState<{ key: string; message: string }>();
  const [priced, setPriced] = useState<{ key: string; data: PriceQuote } | null>(null);
  const { data: addresses } = useApi<SavedAddress[]>(user ? '/account/addresses' : null);
  const { data: promotions } =
    useApi<{ code: string; kind: string; value: number; minimum: number }[]>('/promotions');
  const savedAddress = addresses?.find((entry) => entry.id === addressId);
  const selectedDestination = readDestination(user?.id);
  const selectedAddress =
    draft || (savedAddress ? { ...savedAddress, email: user?.email } : undefined);
  const invalidPhone = !!selectedAddress && !validPhone(normalizePhone(selectedAddress.phone));
  const city = selectedAddress?.city || selectedDestination?.city || '';
  const request = useRef({ body: '', key: crypto.randomUUID() });
  const addressOwner = useRef(user?.id);
  useEffect(() => {
    if (addressOwner.current === user?.id) return;
    addressOwner.current = user?.id;
    const destination = readDestination(user?.id);
    setAddressId(destination?.addressId || '');
    setDraft(undefined);
    setAddressOpen(false);
  }, [user?.id]);
  useEffect(() => {
    if (authLoading || !selected.length || selected.length > 50) return;
    const controller = new AbortController();
    Promise.all(
      selected.map(async (x) => ({
        ...x,
        book: await api<Book>(`/books/${encodeURIComponent(x.book.id)}`, {
          signal: controller.signal,
        }),
      })),
    )
      .then((items) => {
        if (!controller.signal.aborted) setVerified({ selection: selected, revision, items });
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setVerified({ selection: selected, revision, items: [], error: e.message });
      });
    return () => controller.abort();
  }, [selected, authLoading, revision]);
  const checked =
    verified?.selection === selected && verified.revision === revision ? verified : null;
  const items = checked?.items ?? [];
  const unavailable = items.some((x) => x.quantity > purchaseLimit(x.book));
  const lineItems = items.map((x) => ({
    bookId: x.book.id,
    quantity: x.quantity,
    expectedPrice: x.book.price,
  }));
  const quoteBody = JSON.stringify({
    items: lineItems,
    city,
    deliveryMethod: method,
    couponCode: coupon || undefined,
  });
  const quoteKey = `${revision}:${quoteRevision}:${quoteBody}`;
  const matchingQuote = items.length && priced?.key === quoteKey ? priced.data : null;
  const quoteError = quoteFailure?.key === quoteKey ? quoteFailure.message : '';
  const subtotal =
    matchingQuote?.subtotal ?? items.reduce((sum, x) => sum + x.book.price * x.quantity, 0);
  useEffect(() => {
    if (!items.length || unavailable) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<PriceQuote>('/orders/quote', {
        method: 'POST',
        body: quoteBody,
        signal: controller.signal,
      })
        .then((data) => {
          if (!controller.signal.aborted) {
            setPriced({ key: quoteKey, data });
            setQuoteFailure(undefined);
          }
        })
        .catch((failure) => {
          if (!controller.signal.aborted)
            setQuoteFailure({ key: quoteKey, message: failure.message });
        });
    }, 210);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [quoteBody, quoteKey, items.length, unavailable]);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || !matchingQuote || quoteError || unavailable || !selectedAddress || invalidPhone)
      return;
    setError('');
    setBusy(true);
    const form = new FormData(e.currentTarget);
    const body = JSON.stringify({
      customer: Object.fromEntries(
        ['name', 'phone', 'email', 'address', 'city'].map((k) => [
          k,
          String(form.get(k) || '').trim(),
        ]),
      ),
      items: lineItems,
      couponCode: matchingQuote.couponCode || undefined,
      deliveryMethod: method,
      expectedTotal: matchingQuote.total,
      paymentMethod,
      note: String(form.get('note') || ''),
    });
    if (request.current.body !== body) request.current = { body, key: crypto.randomUUID() };
    try {
      const receipt = await api<OrderReceipt>('/orders', {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': request.current.key },
      });
      saveReceipt(user, { id: receipt.order.id, token: receipt.accessToken });
      removePurchased(receipt.order.items);
      navigate(
        receipt.order.payment?.method === 'qr'
          ? `/thanh-toan-qr/${receipt.order.id}`
          : `/don-hang/${receipt.order.id}`,
        {
          state: { receipt, justPlaced: true },
          replace: true,
        },
      );
    } catch (e) {
      setError((e as Error).message);
      refresh((value) => value + 1);
    } finally {
      setBusy(false);
    }
  };
  if (authLoading) return <Loading />;
  if (selected.length > 50)
    return (
      <Empty
        title="Mỗi đơn tối đa 50 đầu sách"
        description="Vui lòng chia giỏ hàng thành nhiều đơn."
      >
        <Link to="/gio-hang">Quay lại giỏ hàng</Link>
      </Empty>
    );
  if (!selected.length)
    return (
      <div className="container commerce-page">
        <Empty
          title={
            cart.length ? 'Bạn chưa chọn sách để thanh toán.' : 'Chọn một cuốn sách để bắt đầu.'
          }
        >
          <Link className="button primary" to={cart.length ? '/gio-hang' : '/sach'}>
            {cart.length ? 'Quay lại giỏ hàng' : 'Khám phá sách'}
          </Link>
        </Empty>
      </div>
    );
  return (
    <div className="container commerce-page">
      <div className="breadcrumbs">
        <Link to="/gio-hang">Giỏ hàng</Link>
        <span>/</span>
        <span>Đặt hàng</span>
      </div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">THÊM MỘT BƯỚC ĐỂ SÁCH ĐẾN TAY BẠN</p>
          <h1>Đặt sách</h1>
        </div>
      </div>
      {!checked ? (
        <Loading />
      ) : checked.error ? (
        <>
          <ErrorState message={checked.error} retry={() => refresh((value) => value + 1)} />
          <Link className="underlined-link" to="/gio-hang">
            Quay lại giỏ hàng
          </Link>
        </>
      ) : (
        <form className="commerce-layout" onSubmit={submit}>
          <div className="checkout-form">
            <section className="form-section">
              <h2>
                <span>1</span>Thông tin nhận sách
              </h2>
              {!user && (
                <p className="muted">
                  Đặt hàng không cần tài khoản.{' '}
                  <Link className="underlined-link" to="/tai-khoan">
                    Đăng nhập
                  </Link>{' '}
                  để quản lý đơn thuận tiện hơn.
                </p>
              )}
              {!!addresses?.length && (
                <label className="checkout-saved">
                  <MapPin size={16} /> Địa chỉ đã lưu
                  <select
                    value={addressId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setAddressId(id);
                      setDraft(undefined);
                      if (!id) setAddressOpen(true);
                      setMethod('standard');
                    }}
                  >
                    <option value="">Nhập địa chỉ khác</option>
                    {addresses.map((entry) => (
                      <option value={entry.id} key={entry.id}>
                        {entry.label} · {entry.city}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="checkout-address-card">
                <MapPin size={21} aria-hidden="true" />
                <div>
                  {selectedAddress ? (
                    <>
                      <b>
                        {selectedAddress.recipient} · {selectedAddress.phone}
                      </b>
                      <p>
                        {selectedAddress.address}, {selectedAddress.city}
                      </p>
                      {invalidPhone && (
                        <p className="error-text" role="alert">
                          Số điện thoại chưa hợp lệ. Chọn “Thay đổi” để nhập lại số gồm 10 chữ số.
                        </p>
                      )}
                      {selectedAddress.email && <small>{selectedAddress.email}</small>}
                    </>
                  ) : (
                    <p>Thêm địa chỉ để chọn phương thức giao hàng.</p>
                  )}
                </div>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setAddressOpen(true)}
                >
                  {selectedAddress ? 'Thay đổi' : 'Thêm địa chỉ'}
                </button>
              </div>
              {selectedAddress && (
                <>
                  <input type="hidden" name="name" value={selectedAddress.recipient} />
                  <input type="hidden" name="phone" value={selectedAddress.phone} />
                  <input type="hidden" name="email" value={selectedAddress.email || ''} />
                  <input type="hidden" name="city" value={selectedAddress.city} />
                  <input type="hidden" name="address" value={selectedAddress.address} />
                </>
              )}
              <label className="checkout-note">
                Ghi chú cho đơn hàng
                <textarea
                  name="note"
                  maxLength={500}
                  rows={3}
                  placeholder="Ví dụ: Giao trong giờ hành chính"
                />
              </label>
            </section>
            <section className="form-section">
              <h2>
                <span>2</span>Giao hàng & thanh toán
              </h2>
              <fieldset className="delivery-options">
                <legend>Phương thức vận chuyển</legend>
                {(matchingQuote?.deliveries || priced?.data.deliveries || []).map((delivery) => (
                  <label className="checkout-method shipping-option" key={delivery.id}>
                    <input
                      type="radio"
                      name="shipping-option"
                      checked={method === delivery.id}
                      onChange={() => setMethod(delivery.id)}
                    />
                    {delivery.id === 'express' ? <Zap size={20} /> : <Truck size={20} />}
                    <span>
                      <b>{delivery.label}</b>
                      <span className="context-note">
                        Đơn dự kiến được giao trong {delivery.eta}.
                      </span>
                    </span>
                    <strong>{delivery.price ? money(delivery.price) : 'Miễn phí'}</strong>
                  </label>
                ))}
              </fieldset>
              {matchingQuote?.total === 0 ? (
                <p className="payment-state">
                  Đơn hàng đã được giảm toàn bộ. Bạn không cần thanh toán.
                </p>
              ) : (
                <fieldset className="delivery-options payment-options">
                  <legend>Phương thức thanh toán</legend>
                  <label className="checkout-method">
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={paymentMethod === 'cod'}
                      onChange={() => setPaymentMethod('cod')}
                    />
                    <Wallet size={23} />
                    <span>
                      <b>Thanh toán khi nhận hàng (COD)</b>
                      <span className="context-note">
                        Bạn thanh toán cho nhân viên giao hàng khi nhận sách.
                      </span>
                    </span>
                    {paymentMethod === 'cod' && <Check size={18} />}
                  </label>
                  <label
                    className={`checkout-method ${!paymentConfig?.enabled ? 'unavailable-method' : ''}`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={paymentMethod === 'qr'}
                      disabled={!paymentConfig?.enabled}
                      onChange={() => setPaymentMethod('qr')}
                    />
                    <QrCode size={24} />
                    <span>
                      <b>Chuyển khoản VietQR</b>
                      <span className="context-note">
                        {paymentConfig?.enabled
                          ? 'Sau khi đặt hàng, bạn sẽ nhận mã QR có sẵn số tiền và nội dung chuyển khoản.'
                          : 'Cửa hàng chưa mở thanh toán chuyển khoản.'}
                      </span>
                    </span>
                    {paymentMethod === 'qr' && <Check size={18} />}
                  </label>
                </fieldset>
              )}
              <p className="payment-state">
                <ShieldCheck size={18} />
                Vui lòng kiểm tra thông tin nhận sách và tổng tiền trước khi đặt hàng.
              </p>
              <p className="context-note checkout-estimate-note">
                Phí vận chuyển và thời gian giao hàng là thông tin ước tính.
              </p>
            </section>
          </div>
          <aside className="order-summary">
            <h2>Những cuốn sách của bạn</h2>
            <div className="checkout-items">
              {items.map((x) => (
                <div key={x.book.id}>
                  <img src={x.book.displayImage || x.book.image} alt="" />
                  <span>
                    {x.book.title}
                    <small>Số lượng: {x.quantity}</small>
                    {x.quantity > purchaseLimit(x.book) && (
                      <small className="error-text">
                        Bạn có thể đặt tối đa {purchaseLimit(x.book)} cuốn sách này.
                      </small>
                    )}
                  </span>
                  <b>{money(x.book.price * x.quantity)}</b>
                </div>
              ))}
            </div>
            <section className="coupon-box">
              <label htmlFor="coupon">
                <TicketPercent size={18} /> Mã giảm giá
              </label>
              <div>
                <input
                  id="coupon"
                  value={couponInput}
                  autoComplete="off"
                  maxLength={32}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (!busy && couponInput.trim()) {
                        setCoupon(couponInput.trim());
                        refreshQuote((value) => value + 1);
                      }
                    }
                  }}
                  placeholder="Nhập mã"
                />
                <button
                  type="button"
                  className="button secondary"
                  disabled={!couponInput.trim() || busy}
                  onClick={() => {
                    setCoupon(couponInput.trim());
                    refreshQuote((value) => value + 1);
                  }}
                >
                  Áp dụng
                </button>
              </div>
              {coupon && (
                <p>
                  {matchingQuote?.couponCode
                    ? `Đã áp dụng ${matchingQuote.couponCode}`
                    : quoteError
                      ? `Mã ${coupon} chưa được áp dụng`
                      : `Đang kiểm tra ${coupon}`}
                  {' · '}
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setCoupon('');
                      setCouponInput('');
                    }}
                  >
                    Bỏ mã
                  </button>
                </p>
              )}
              {quoteError && (
                <p className="error-text" role="alert">
                  {quoteError}
                </p>
              )}
              {!coupon &&
                promotions?.map((promotion) => (
                  <button
                    className="coupon-suggestion"
                    type="button"
                    key={promotion.code}
                    onClick={() => {
                      setCouponInput(promotion.code);
                      setCoupon(promotion.code);
                    }}
                  >
                    {promotion.code} ·{' '}
                    {promotion.kind === 'shipping'
                      ? 'Miễn phí giao hàng'
                      : promotion.kind === 'fixed'
                        ? `Giảm ${money(promotion.value)}`
                        : `Giảm ${promotion.value}%`}{' '}
                    từ {money(promotion.minimum)}
                  </button>
                ))}
            </section>
            <div>
              <span>Tạm tính</span>
              <b>{money(subtotal)}</b>
            </div>
            <div>
              <span>Giao hàng</span>
              <b>
                {matchingQuote
                  ? matchingQuote.shipping
                    ? money(matchingQuote.shipping)
                    : 'Miễn phí'
                  : '—'}
              </b>
            </div>
            {!!matchingQuote?.discount && (
              <div>
                <span>Giảm giá</span>
                <b>−{money(matchingQuote.discount)}</b>
              </div>
            )}
            <div className="summary-total">
              <span>Tổng thanh toán</span>
              <strong>{matchingQuote ? money(matchingQuote.total) : '—'}</strong>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {unavailable && (
              <p className="form-error">
                Một số sách không đủ tồn kho. Vui lòng điều chỉnh trong giỏ hàng.
              </p>
            )}
            <button
              className="button primary"
              disabled={
                busy ||
                unavailable ||
                !matchingQuote ||
                !selectedAddress ||
                invalidPhone ||
                !!quoteError ||
                items.length !== selected.length
              }
            >
              {busy ? (
                <>
                  <LoaderCircle size={17} className="spin" />
                  Đang tạo đơn…
                </>
              ) : (
                'Xác nhận đặt hàng'
              )}
            </button>
            <Link className="text-button" to="/gio-hang">
              Quay lại giỏ hàng
            </Link>
          </aside>
        </form>
      )}
      {addressOpen && (
        <AddressEditor
          title={selectedAddress ? 'Sửa địa chỉ nhận sách' : 'Thêm địa chỉ nhận sách'}
          checkout
          initial={
            selectedAddress || {
              recipient: user?.role === 'customer' ? user.name : '',
              email: user?.role === 'customer' ? user.email : '',
              city,
              address: selectedDestination?.locality,
            }
          }
          onClose={() => setAddressOpen(false)}
          onSave={(value) => {
            setDraft(value);
            setAddressId('');
            setMethod('standard');
            setAddressOpen(false);
          }}
        />
      )}
    </div>
  );
}
