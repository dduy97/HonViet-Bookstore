import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import { api, purchaseLimit, readStorage, writeStorage } from '../lib/api';
import type { Book, CartItem, User } from '../types';
import { shopStorageKey } from '../lib/shop-storage';
interface Store {
  user: User | null;
  authLoading: boolean;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
  cart: CartItem[];
  addToCart: (book: Book, quantity?: number) => boolean;
  setQuantity: (id: string, quantity: number) => void;
  setCartSelection: (ids: string[], selected: boolean) => void;
  removePurchased: (lines: { bookId: string; quantity: number }[]) => void;
  wishlist: string[];
  toggleWishlist: (id: string) => void;
  toast: (message: string) => void;
}
const StoreContext = createContext<Store | null>(null);

function useScopedList<T>(key: string, valid: (item: T) => boolean) {
  const [entry, setEntry] = useState<{ key: string; value: T[] }>();
  const read = () => {
    const saved = readStorage<T[]>(key, []);
    return Array.isArray(saved) ? saved.filter(valid) : [];
  };
  const stored = useMemo(read, [key, valid]);
  const value = entry?.key === key ? entry.value : stored;
  const update = (change: (items: T[]) => T[]) =>
    setEntry((previous) => ({
      key,
      value: change(previous?.key === key ? previous.value : read()),
    }));
  useEffect(() => {
    if (entry?.key === key) writeStorage(key, entry.value);
  }, [entry, key]);
  return [value, update] as const;
}

const validCartItem = (item: CartItem) =>
  !!item?.book?.id && Number.isInteger(item.quantity) && item.quantity > 0;
const validBookId = (item: string) => typeof item === 'string';
const CART_TOAST_DURATION_MS = 3000;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [cart, setCart] = useScopedList<CartItem>(shopStorageKey('cart', user), validCartItem);
  const [wishlist, setWishlist] = useScopedList<string>(
    shopStorageKey('wishlist', user),
    validBookId,
  );
  const [message, setMessage] = useState<{
    text: string;
    cart?: { bookTitle: string; id: number };
  } | null>(null);
  const cartToastId = useRef(0);
  const toast = useCallback((text: string) => setMessage({ text }), []);
  const refreshUser = useCallback(async () => {
    try {
      setUser(await api<User | null>('/auth/me'));
    } finally {
      setAuthLoading(false);
    }
  }, []);
  useEffect(() => {
    refreshUser().catch(() => {});
  }, [refreshUser]);
  useEffect(() => {
    if (message) {
      const timer = setTimeout(
        () => setMessage(null),
        message.cart ? CART_TOAST_DURATION_MS : 3500,
      );
      return () => clearTimeout(timer);
    }
  }, [message]);
  const addToCart = (book: Book, quantity = 1) => {
    if (authLoading) return false;
    if (book.stock <= 0) {
      toast('Sách tạm hết hàng.');
      return false;
    }
    const current = cart.find((x) => x.book.id === book.id)?.quantity || 0;
    if (current + quantity > purchaseLimit(book)) {
      toast('Số lượng vượt quá tồn kho hoặc giới hạn 20 cuốn.');
      return false;
    }
    setCart((prev) =>
      prev.some((x) => x.book.id === book.id)
        ? prev.map((x) =>
            x.book.id === book.id ? { ...x, book, quantity: x.quantity + quantity } : x,
          )
        : [...prev, { book, quantity }],
    );
    setMessage({
      text: 'Đã thêm sách vào giỏ hàng.',
      cart: { bookTitle: book.title, id: ++cartToastId.current },
    });
    return true;
  };
  const setQuantity = (id: string, quantity: number) =>
    setCart((prev) =>
      quantity <= 0
        ? prev.filter((x) => x.book.id !== id)
        : prev.map((x) => (x.book.id === id ? { ...x, quantity: Math.min(20, quantity) } : x)),
    );
  const setCartSelection = (ids: string[], selected: boolean) => {
    const chosen = new Set(ids);
    setCart((items) =>
      items.map((item) => (chosen.has(item.book.id) ? { ...item, selected } : item)),
    );
  };
  const removePurchased: Store['removePurchased'] = (lines) => {
    const quantities = new Map(lines.map(({ bookId, quantity }) => [bookId, quantity]));
    setCart((items) =>
      items.flatMap((item) => {
        const quantity = item.quantity - (quantities.get(item.book.id) ?? 0);
        return quantity > 0 ? [quantity === item.quantity ? item : { ...item, quantity }] : [];
      }),
    );
  };
  const toggleWishlist = (id: string) =>
    !authLoading &&
    setWishlist((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const logout = async () => {
    await api('/auth/logout', { method: 'POST' });
    setUser(null);
  };
  return (
    <StoreContext.Provider
      value={{
        user,
        authLoading,
        refreshUser,
        logout,
        cart: authLoading ? [] : cart,
        addToCart,
        setQuantity,
        setCartSelection,
        removePurchased,
        wishlist: authLoading ? [] : wishlist,
        toggleWishlist,
        toast,
      }}
    >
      {children}
      {message?.cart ? (
        <div className="cart-toast" key={message.cart.id}>
          <span className="cart-toast-mark" aria-hidden="true">
            <Check size={19} strokeWidth={2.5} />
          </span>
          <div className="cart-toast-copy" role="status">
            <strong>{message.text}</strong>
            <span>{message.cart.bookTitle}</span>
          </div>
          <a className="cart-toast-link" href="/gio-hang">
            Xem giỏ hàng <ArrowRight size={15} aria-hidden="true" />
          </a>
          <button
            className="cart-toast-close"
            type="button"
            onClick={() => setMessage(null)}
            aria-label="Đóng thông báo"
          >
            <X size={17} aria-hidden="true" />
          </button>
          <span
            className="cart-toast-progress"
            style={{ animationDuration: `${CART_TOAST_DURATION_MS}ms` }}
            aria-hidden="true"
          />
        </div>
      ) : (
        message && (
          <div className="toast" role="status">
            {message.text}
          </div>
        )
      )}
    </StoreContext.Provider>
  );
}
export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error('Missing StoreProvider');
  return store;
}
