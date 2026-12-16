import { Link } from 'react-router-dom';
import { Minus, Plus, Trash2, ShoppingBag, Truck, LockKeyhole } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { money, purchaseLimit } from '../lib/api';
import { Empty } from '../components/ui';
import BookLink from '../components/BookLink';
export default function Cart() {
  const { cart, setQuantity, setCartSelection } = useStore();
  const chosen = cart.filter((item) => item.selected !== false);
  const allSelected = cart.length > 0 && chosen.length === cart.length;
  const selectedQuantity = chosen.reduce((sum, item) => sum + item.quantity, 0);
  const savings = chosen.reduce((sum, { book, quantity }) => {
    const discount = Math.max(0, (book.originalPrice ?? book.price) - book.price);
    return sum + discount * quantity;
  }, 0);
  const subtotal = chosen.reduce((s, x) => s + x.book.price * x.quantity, 0);
  const shipping = subtotal >= 300000 ? 0 : 30000;
  return (
    <div className="container commerce-page">
      <div className="breadcrumbs">
        <Link to="/">Trang chủ</Link>
        <span>/</span>
        <span>Giỏ hàng</span>
      </div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">NHỮNG CÂU CHUYỆN BẠN ĐÃ CHỌN</p>
          <h1>Giỏ sách của bạn.</h1>
          <p>{cart.length} đầu sách, và thật nhiều điều đang chờ được khám phá.</p>
        </div>
        <ShoppingBag size={42} strokeWidth={1} />
      </div>
      {!cart.length ? (
        <Empty
          title="Giỏ sách vẫn còn một chỗ trống."
          description="Một câu chuyện hay đang chờ bạn ở tủ sách."
        >
          <Link className="button primary" to="/sach">
            Chọn cuốn sách đầu tiên
          </Link>
        </Empty>
      ) : (
        <div className="commerce-layout">
          <div>
            <div className="shipping-progress">
              <Truck size={22} />
              <div>
                <p>
                  {!chosen.length ? (
                    'Chọn sách để xem ước tính phí giao hàng.'
                  ) : subtotal >= 300000 ? (
                    'Các sách đã chọn đủ điều kiện miễn phí giao hàng tiêu chuẩn.'
                  ) : (
                    <>
                      Thêm <b>{money(300000 - subtotal)}</b> để được miễn phí giao hàng.
                    </>
                  )}
                </p>
                <div className="progress-track">
                  <span style={{ width: `${Math.min(100, subtotal / 3000)}%` }} />
                </div>
              </div>
            </div>
            <div className="cart-selection-bar">
              <label>
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(input) => {
                    if (input) input.indeterminate = chosen.length > 0 && !allSelected;
                  }}
                  onChange={(event) =>
                    setCartSelection(
                      cart.map(({ book }) => book.id),
                      event.target.checked,
                    )
                  }
                />
                Chọn tất cả
              </label>
              <span>
                {chosen.length} / {cart.length} đầu sách đã chọn
              </span>
            </div>
            <div className="cart-list">
              {cart.map(({ book, quantity, selected }) => (
                <article className="cart-item" key={book.id}>
                  <input
                    className="cart-item-select"
                    type="checkbox"
                    aria-label={`Chọn ${book.title} để thanh toán`}
                    checked={selected !== false}
                    onChange={(event) => setCartSelection([book.id], event.target.checked)}
                  />
                  <BookLink book={book} source="cart">
                    <img src={book.displayImage || book.image} alt={book.title} />
                  </BookLink>
                  <div className="cart-item-copy">
                    <p className="book-category">{book.category}</p>
                    <BookLink book={book} source="cart">
                      <h3>{book.title}</h3>
                    </BookLink>
                    <p>{book.author}</p>
                    <strong>{money(book.price)}</strong>
                  </div>
                  <div className="cart-item-actions">
                    <button
                      className="icon-button"
                      aria-label={`Xóa ${book.title}`}
                      onClick={() => setQuantity(book.id, 0)}
                    >
                      <Trash2 size={17} />
                    </button>
                    <div className="quantity-control">
                      <button
                        aria-label="Giảm số lượng"
                        disabled={quantity <= 1}
                        onClick={() => setQuantity(book.id, quantity - 1)}
                      >
                        <Minus size={14} />
                      </button>
                      <span>{quantity}</span>
                      <button
                        aria-label="Tăng số lượng"
                        disabled={quantity >= purchaseLimit(book)}
                        onClick={() => setQuantity(book.id, quantity + 1)}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <b>{money(book.price * quantity)}</b>
                  </div>
                </article>
              ))}
            </div>
            <Link to="/sach" className="underlined-link continue-shopping">
              Tiếp tục khám phá sách
            </Link>
          </div>
          <aside className="order-summary">
            <h2>Tóm tắt sách đã chọn</h2>
            <div>
              <span>Đã chọn</span>
              <b>
                {chosen.length} đầu sách · {selectedQuantity} cuốn
              </b>
            </div>
            <div>
              <span>Tiết kiệm so với giá bìa</span>
              <b>{money(savings)}</b>
            </div>
            <div>
              <span>Tạm tính</span>
              <b>{money(subtotal)}</b>
            </div>
            <div>
              <span>Phí giao hàng dự kiến</span>
              <b>{!chosen.length ? '—' : shipping ? money(shipping) : 'Miễn phí'}</b>
            </div>
            <div className="summary-total">
              <span>Tổng cộng</span>
              <strong>{money(chosen.length ? subtotal + shipping : 0)}</strong>
            </div>
            {chosen.length > 50 ? (
              <p role="alert" className="form-error">
                Mỗi đơn tối đa 50 đầu sách. Vui lòng bỏ chọn {chosen.length - 50} đầu sách để đặt ở
                đơn tiếp theo.
              </p>
            ) : chosen.length ? (
              <Link className="button primary" to="/thanh-toan">
                Tiến hành đặt hàng
              </Link>
            ) : (
              <button className="button primary" disabled>
                Chọn sách để đặt hàng
              </button>
            )}
            <p className="summary-footnote">
              <LockKeyhole size={14} />
              Bạn sẽ chọn phương thức thanh toán ở bước tiếp theo.
            </p>
            <p className="context-note">
              Hệ thống sẽ kiểm tra lại giá và tồn kho khi bạn đặt hàng.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
