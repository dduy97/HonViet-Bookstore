import { useState } from 'react';
import { Check, ChevronRight, Minus, Plus, Tag, Truck } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useApi } from '../lib/useApi';
import { money, purchaseLimit } from '../lib/api';
import {
  readDestination,
  saveDestination,
  type DeliveryDestination,
} from '../lib/delivery-destination';
import type { Book, BookPage, DeliveryOption, SavedAddress } from '../types';
import DeliveryAddressDialog from './DeliveryAddressDialog';
import { Modal } from './ui';
import BookLink from './BookLink';

type Promotion = {
  code: string;
  kind: 'shipping' | 'fixed' | 'percent';
  value: number;
  minimum: number;
};

function seriesLabel(title: string) {
  const level = /\bNew HSK\s+([1-6])\b/i.exec(title)?.[1];
  if (!level) return '';
  if (/^combo/i.test(title)) return `Bộ HSK ${level}`;
  if (/luyện tập/i.test(title)) return `HSK ${level} · Luyện tập`;
  if (/giáo trình/i.test(title)) return `HSK ${level} · Bài học`;
  return '';
}

function SeriesOptions({ book }: { book: Book }) {
  const isSeries = !!seriesLabel(book.title);
  const query = new URLSearchParams({ q: 'New HSK', category: book.category, limit: '24' });
  const { data } = useApi<BookPage>(isSeries ? '/books?' + query : null);
  const editions = data?.items?.filter((item) => seriesLabel(item.title)) || [];
  if (editions.length < 2) return null;
  return (
    <div className="detail-choice-row">
      <strong>Ấn bản cùng bộ</strong>
      <ul className="detail-series">
        {editions.map((item) => (
          <li key={item.id}>
            <BookLink
              book={item}
              source="detail"
              aria-current={item.id === book.id ? 'page' : undefined}
            >
              {seriesLabel(item.title)}
              {item.id === book.id && <Check size={13} aria-hidden="true" />}
            </BookLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ProductPurchase({
  book,
  quantity,
  setQuantity,
  verifying,
}: {
  book: Book;
  quantity: number;
  setQuantity: (quantity: number) => void;
  verifying: boolean;
}) {
  const { user, toast } = useStore();
  const { data: addresses } = useApi<SavedAddress[]>(user ? '/account/addresses' : null);
  const { data: coupons } = useApi<Promotion[]>('/promotions');
  const [selection, setSelection] = useState<{ userId?: string; value: DeliveryDestination }>();
  const [chooseCity, setChooseCity] = useState(false);
  const [showOffers, setShowOffers] = useState(false);
  const address = Array.isArray(addresses) ? addresses[0] : undefined;
  const destination =
    (selection?.userId === user?.id ? selection?.value : null) ??
    readDestination(user?.id) ??
    (address
      ? {
          city: address.city,
          label: [address.address, address.city].join(', '),
          addressId: address.id,
        }
      : null);
  const city = destination?.city || '';
  const search = new URLSearchParams({ city, quantity: String(quantity) });
  const { data: delivery, loading: loadingDelivery } = useApi<DeliveryOption[]>(
    book.stock ? `/books/${encodeURIComponent(book.id)}/delivery?${search}` : null,
  );
  const standard = Array.isArray(delivery) ? delivery[0] : undefined;
  const promotions = Array.isArray(coupons) ? coupons : [];
  const savings = (coupon: Promotion) =>
    coupon.kind === 'shipping'
      ? 'Miễn phí giao hàng'
      : coupon.kind === 'percent'
        ? `Giảm ${coupon.value}%`
        : `Giảm ${money(coupon.value)}`;

  return (
    <section
      className="product-reading-panel detail-purchase-panel"
      aria-label="Vận chuyển và mua sách"
    >
      <h2>Thông tin vận chuyển</h2>
      <div className="detail-destination">
        <span>
          Giao hàng đến <strong>{destination?.label || 'địa chỉ của bạn'}</strong>
        </span>
        <button className="detail-text-action" type="button" onClick={() => setChooseCity(true)}>
          {destination ? 'Thay đổi' : 'Chọn địa chỉ'}
        </button>
      </div>
      <div className="detail-estimate">
        <Truck size={19} aria-hidden="true" />
        <div>
          <b>Giao hàng tiêu chuẩn</b>
          <small className="context-note">
            {!book.stock ? (
              'Sách đang tạm hết hàng.'
            ) : loadingDelivery ? (
              'Hệ thống đang tính thời gian giao hàng.'
            ) : standard ? (
              <>
                Đơn dự kiến được giao trong <strong>{standard.eta}</strong>.
                <span className="detail-shipping-fee">
                  {' '}
                  {standard.price
                    ? `Phí giao hàng là ${money(standard.price)}.`
                    : 'Đơn được miễn phí giao hàng.'}
                </span>
              </>
            ) : (
              'Phí và thời gian giao được xác nhận khi thanh toán.'
            )}
          </small>
        </div>
      </div>
      {!!promotions.length && (
        <div className="detail-offers">
          <div className="detail-offers-title">
            <h3>Ưu đãi liên quan</h3>
            <button
              type="button"
              className="detail-text-action"
              onClick={() => setShowOffers(true)}
            >
              Xem thêm <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="detail-coupons">
            {promotions.map((coupon) => (
              <button type="button" key={coupon.code} onClick={() => setShowOffers(true)}>
                <span className="detail-coupon-icon">
                  <Tag size={17} aria-hidden="true" />
                </span>
                <span>
                  <strong>{savings(coupon)}</strong>
                  <small>{coupon.code}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="detail-purchase-options">
        <SeriesOptions book={book} />
        <div className="detail-choice-row">
          <strong>Số lượng</strong>
          <div className="quantity-control">
            <button
              type="button"
              aria-label="Giảm số lượng"
              disabled={verifying || quantity <= 1}
              onClick={() => setQuantity(quantity - 1)}
            >
              <Minus size={15} aria-hidden="true" />
            </button>
            <span aria-live="polite">{quantity}</span>
            <button
              type="button"
              aria-label="Tăng số lượng"
              disabled={verifying || quantity >= purchaseLimit(book)}
              onClick={() => setQuantity(quantity + 1)}
            >
              <Plus size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      {chooseCity && (
        <DeliveryAddressDialog
          destination={destination}
          onClose={() => setChooseCity(false)}
          onChoose={(value) => {
            saveDestination(value, user?.id);
            setSelection({ userId: user?.id, value });
            setChooseCity(false);
          }}
        />
      )}
      {showOffers && (
        <Modal title="Ưu đãi của Hồn Việt" onClose={() => setShowOffers(false)}>
          <ul className="detail-offer-list">
            {promotions.map((coupon) => (
              <li key={coupon.code}>
                <strong>
                  {coupon.code} · {savings(coupon)}
                </strong>
                <p>Tiền sách từ {money(coupon.minimum)}. Nhập mã khi thanh toán.</p>
                <button
                  type="button"
                  className="detail-text-action"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(coupon.code);
                      toast('Đã sao chép mã ' + coupon.code);
                    } catch {
                      toast('Mã ưu đãi ' + coupon.code);
                    }
                  }}
                >
                  Sao chép mã
                </button>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </section>
  );
}
