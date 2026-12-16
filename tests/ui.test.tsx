import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React from 'react';
import type { Book, Order } from '../src/types';

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});
Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true });
Object.defineProperty(globalThis, 'document', { value: dom.window.document, configurable: true });
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
Object.defineProperty(globalThis, 'localStorage', {
  value: dom.window.localStorage,
  configurable: true,
});
for (const name of [
  'HTMLElement',
  'Element',
  'Node',
  'Event',
  'MouseEvent',
  'KeyboardEvent',
  'MutationObserver',
  'FormData',
])
  Object.defineProperty(globalThis, name, {
    value: (dom.window as unknown as Record<string, unknown>)[name],
    configurable: true,
  });
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
Object.defineProperty(dom.window, 'matchMedia', {
  value: () => ({
    matches: false,
    media: '',
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }),
  configurable: true,
});
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { act, render, fireEvent, cleanup, waitFor, within } = await import('@testing-library/react');
const { MemoryRouter, Routes, Route } = await import('react-router-dom');
const { default: BookDetail } = await import('../src/pages/BookDetail');
const { default: BookCard } = await import('../src/components/BookCard');
const { SalesCount } = await import('../src/components/SalesCount');
const { default: BookShelf } = await import('../src/components/BookShelf');
const { StoreProvider, useStore } = await import('../src/context/StoreContext');
const { Modal } = await import('../src/components/ui');
const { default: ProductGallery } = await import('../src/components/ProductGallery');
const { default: Checkout } = await import('../src/pages/Checkout');
const { default: Cart } = await import('../src/pages/Cart');
const { default: ScrollToTop } = await import('../src/components/ScrollToTop');
const { default: AccountAddresses } = await import('../src/components/AccountAddresses');
const { AccountNotifications, ProfileForm } = await import('../src/components/AccountWorkspace');
const { StoreHeader } = await import('../src/components/Layout');
const { default: CancelOrder } = await import('../src/components/CancelOrder');
const { default: Activity } = await import('../src/admin/Activity');
const { default: FlashSaleEditor } = await import('../src/admin/FlashSaleEditor');
const { default: ProductReviews } = await import('../src/components/ProductReviews');
const { default: ForgotPassword } = await import('../src/components/ForgotPassword');
const { default: AdminLayout } = await import('../src/admin/AdminLayout');
const { default: Account } = await import('../src/pages/Account');
const { default: Categories } = await import('../src/admin/Categories');
const { default: CategoryDirectory } = await import('../src/components/CategoryDirectory');
const { default: BookCategoryPicker } = await import('../src/admin/BookCategoryPicker');
const { default: AdminOrders } = await import('../src/admin/AdminOrders');
const { default: AdminReviews } = await import('../src/admin/Reviews');
const { default: CustomerOrders, OrderDetail } = await import('../src/pages/Orders');
const { cleanOrderToken, compactReceiptToken } = await import('../src/lib/shop-storage');
const { orderLabels } = await import('../src/lib/order-labels');
const { qrDestination } = await import('../src/lib/qr');
import type { ReviewSummary } from '../src/components/ProductReviews';
const { shopStorageKey } = await import('../src/lib/shop-storage');
const books: Book[] = Array.from({ length: 12 }, (_, i) => ({
  id: String(i),
  sku: String(i),
  slug: `book-${i}`,
  title: `Cuốn sách ${i + 1}`,
  category: 'Văn học',
  author: `Tác giả ${i + 1}`,
  translator: '',
  price: 100000,
  originalPrice: 120000,
  stock: 3,
  image: '/covers/test.jpg',
  description: 'Giới thiệu',
  publisher: 'NXB',
  supplier: 'NCC',
  publicationYear: '2026',
  pages: '200',
  weight: '300',
  dimensions: '20 x 14 cm',
  format: 'Bìa mềm',
  language: 'Tiếng Việt',
  rating: null,
  reviewCount: 0,
  featured: true,
  active: true,
  sourceUrl: '',
  scrapedAt: null,
}));
afterEach(() => {
  cleanup();
  dom.window.localStorage.clear();
});

test('book category selection preserves the saved child and clears it when switching parents', () => {
  const categories = [
    { name: 'Văn học', parentName: null },
    { name: 'Kinh tế', parentName: null },
    { name: 'Tiểu thuyết', parentName: 'Văn học' },
    { name: 'Quản trị', parentName: 'Kinh tế' },
  ];
  const view = render(
    <form aria-label="Phân loại sách">
      <BookCategoryPicker categories={categories} initialCategory="Tiểu thuyết" />
    </form>,
  );
  const form = view.getByRole('form') as HTMLFormElement;
  const value = () => new FormData(form).get('category');
  assert.equal(value(), 'Tiểu thuyết');
  fireEvent.change(view.getByRole('listbox', { name: 'Danh mục mẹ' }), {
    target: { value: 'Kinh tế' },
  });
  assert.equal(value(), 'Kinh tế');
  assert.equal(view.queryByRole('option', { name: 'Tiểu thuyết' }), null);
  fireEvent.change(view.getByRole('listbox', { name: 'Danh mục con' }), {
    target: { value: 'Quản trị' },
  });
  assert.equal(value(), 'Quản trị');
});

test('category editor creates a child under the selected parent and the menu nests its links', async () => {
  const originalFetch = globalThis.fetch;
  const categories = [
    { name: 'Văn học', parentName: null as string | null, count: 0, totalCount: 0 },
    { name: 'Kinh tế', parentName: null as string | null, count: 0, totalCount: 0 },
  ];
  globalThis.fetch = async (url, init) => {
    if (String(url) === '/api/auth/me') return Response.json(null);
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body));
      assert.deepEqual(body, { name: 'Tiểu thuyết', parentName: 'Văn học' });
      categories.push({ ...body, count: 0, totalCount: 0 });
      return Response.json(categories.at(-1), { status: 201 });
    }
    return Response.json(categories);
  };
  try {
    const view = render(
      <MemoryRouter>
        <StoreProvider>
          <Categories />
        </StoreProvider>
      </MemoryRouter>,
    );
    const parent = await view.findByRole('combobox', { name: 'Danh mục mẹ' });
    await waitFor(() => assert.equal(parent.hasAttribute('disabled'), false));
    fireEvent.change(view.getByRole('textbox', { name: 'Tên danh mục' }), {
      target: { value: 'Tiểu thuyết' },
    });
    fireEvent.change(parent, { target: { value: 'Văn học' } });
    fireEvent.submit(view.getByRole('button', { name: 'Thêm danh mục con' }).closest('form')!);
    await view.findByText('Tiểu thuyết');
    assert.ok(view.getByText(/Danh mục con của Văn học/));
    cleanup();
    const menu = render(
      <MemoryRouter>
        <CategoryDirectory categories={categories} onNavigate={() => {}} />
      </MemoryRouter>,
    );
    const literary = menu.getByRole('heading', { name: 'Văn học' }).closest('section')!;
    assert.equal(
      within(literary).getByRole('link', { name: 'Tiểu thuyết' }).getAttribute('href'),
      '/sach?' + new URLSearchParams({ category: 'Tiểu thuyết' }),
    );
    assert.equal(menu.queryByRole('heading', { name: 'Tiểu thuyết' }), null);
    assert.equal(
      within(literary).getByRole('link', { name: 'Xem tất cả' }).getAttribute('href'),
      '/sach?' + new URLSearchParams({ category: 'Văn học' }),
    );
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('admin logout uses the shared login and staff return to their permitted workspace', async () => {
  const originalFetch = globalThis.fetch;
  const staff = {
    id: 'staff-test',
    name: 'Nhân viên thử nghiệm',
    email: 'staff@example.test',
    role: 'admin',
    adminOwner: false,
    permissions: ['catalog'],
  };
  let current: typeof staff | null = staff;
  globalThis.fetch = async (url, init) => {
    if (String(url) === '/api/auth/me') return Response.json(current);
    if (String(url) === '/api/auth/options') return Response.json({ google: false });
    if (String(url) === '/api/auth/logout') current = null;
    if (String(url) === '/api/auth/login') {
      assert.equal(JSON.parse(String(init?.body)).adminOnly, undefined);
      current = staff;
    }
    return Response.json({});
  };
  try {
    const view = render(
      <MemoryRouter initialEntries={['/admin']}>
        <StoreProvider>
          <Routes>
            <Route path="/tai-khoan" element={<Account />} />
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<p>Trang tổng quan thử nghiệm</p>} />
              <Route path="sach" element={<p>Trang sách thử nghiệm</p>} />
            </Route>
          </Routes>
        </StoreProvider>
      </MemoryRouter>,
    );
    await view.findByText('Trang sách thử nghiệm');
    fireEvent.click(view.getByRole('button', { name: 'Đăng xuất' }));
    await view.findByRole('heading', { name: 'Đăng nhập', exact: true });
    assert.ok(view.getByText('Mở một cuốn sách.'));
    assert.equal(view.queryByText('Đăng nhập quản trị'), null);
    fireEvent.change(view.getByRole('textbox', { name: 'Email' }), {
      target: { value: staff.email },
    });
    fireEvent.change(view.getByLabelText('Mật khẩu', { exact: true }), {
      target: { value: 'Test-password-only' },
    });
    fireEvent.submit(view.getByRole('button', { name: 'Đăng nhập', exact: true }).closest('form')!);
    await view.findByText('Trang sách thử nghiệm');
    assert.equal(view.queryByRole('link', { name: 'Nhân viên và quyền' }), null);
    assert.equal(view.queryByText('Trang tổng quan thử nghiệm'), null);
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('password recovery: enables email when SMTP becomes available without reopening the page', async () => {
  const originalFetch = globalThis.fetch;
  let available = false;
  const requests: string[] = [];
  globalThis.fetch = async (input) => {
    requests.push(String(input));
    return Response.json({ available });
  };
  try {
    const view = render(
      <MemoryRouter>
        <ForgotPassword onBack={() => {}} />
      </MemoryRouter>,
    );
    await view.findByText(/Gửi email khôi phục hiện chưa khả dụng/);
    assert.equal(view.queryByRole('textbox', { name: 'Email' }), null);
    available = true;
    fireEvent(window, new Event('focus'));
    await view.findByRole('textbox', { name: 'Email' });
    assert.ok(view.getByRole('button', { name: 'Gửi liên kết' }));
    assert.equal(view.queryByText(/Gửi email khôi phục hiện chưa khả dụng/), null);
    assert.ok(requests.length >= 2);
    assert.ok(requests.every((url) => url.endsWith('/auth/password-reset/options')));
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('review editor requires purchase eligibility and publishes a clean customer review without an approval step', async (t) => {
  const summary: ReviewSummary = {
    bookId: '0',
    average: 0,
    count: 0,
    distribution: {},
    mine: null,
    items: [],
    canReview: false,
    photoEnabled: false,
  };
  let saved: ReviewSummary | null = null;
  let sent: { rating: number; body: string } | undefined;
  t.mock.method(globalThis, 'fetch', async (url: unknown, init?: RequestInit) => {
    if (String(url) === '/api/auth/me')
      return Response.json({
        id: 'reader',
        name: 'Reader',
        email: 'reader@test.local',
        role: 'customer',
      });
    if (String(url) === '/api/books/0/reviews' && init?.method === 'PUT') {
      sent = JSON.parse(String(init.body));
      return Response.json({
        ...summary,
        canReview: true,
        mine: { ...sent, status: 'published' },
        count: 1,
        average: sent!.rating,
      });
    }
    return Response.json([]);
  });
  const page = (data: ReviewSummary) => (
    <MemoryRouter>
      <StoreProvider>
        <ProductReviews
          bookId="0"
          data={data}
          loading={false}
          error=""
          reload={() => {}}
          onChange={(result) => {
            saved = result;
          }}
        />
      </StoreProvider>
    </MemoryRouter>
  );
  const view = render(page(summary));
  await view.findByRole('link', { name: 'Xem đơn hàng' });
  assert.equal(view.queryByRole('button', { name: 'Viết đánh giá' }), null);
  view.rerender(page({ ...summary, canReview: true }));
  fireEvent.click(view.getByRole('button', { name: 'Viết đánh giá' }));
  assert.equal(view.container.querySelector('input[type=file]'), null);
  const reviewText = 'Sách giao chậm nhưng nội dung hay.';
  assert.ok(view.getByText('0/1400 ký tự'));
  assert.equal(view.getByLabelText('Nhận xét').getAttribute('maxlength'), '1400');
  fireEvent.change(view.getByLabelText('Nhận xét'), {
    target: { value: reviewText },
  });
  assert.ok(view.getByText(reviewText.length + '/1400 ký tự'));
  fireEvent.click(view.getByRole('button', { name: 'Lưu đánh giá' }));
  await waitFor(() => assert.equal(saved?.mine?.status, 'published'));
  assert.equal(sent?.body, reviewText);
  view.rerender(page(saved!));
  fireEvent.click(view.getByRole('button', { name: 'Sửa đánh giá của bạn' }));
  assert.ok(view.getByText(reviewText.length + '/1400 ký tự'));
  fireEvent.change(view.getByLabelText('Nhận xét'), { target: { value: '' } });
  assert.ok(view.getByText('0/1400 ký tự'));
  assert.equal(view.queryByText('Đánh giá của bạn đang chờ duyệt.'), null);
});

test('product details show specifications and description together, with related books after the reading area', async () => {
  const originalFetch = globalThis.fetch;
  const freshCover = '/covers/recommendation.jpg';
  const nextBook = { ...books[1], image: freshCover };
  const description = [
    books[0].title,
    'First paragraph',
    '## Contents',
    '- First **item**',
    '- Second item',
    'Second paragraph',
  ].join('\n');
  let resolveDetails!: (response: Response) => void;
  const pendingDetails = new Promise<Response>((resolve) => {
    resolveDetails = resolve;
  });
  globalThis.fetch = async (url) => {
    const route = String(url);
    if (route === '/api/books/1') return pendingDetails;
    const data =
      route === '/api/auth/me'
        ? null
        : route.includes('/recommendations?')
          ? { related: [books[2]], discover: [nextBook] }
          : { ...books[0], description };
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const view = render(
      <MemoryRouter initialEntries={['/sach/0']}>
        <StoreProvider>
          <Routes>
            <Route path="/sach/:id" element={<BookDetail />} />
          </Routes>
        </StoreProvider>
      </MemoryRouter>,
    );
    await view.findByRole('heading', { level: 1, name: books[0].title });
    assert.ok(view.getByRole('heading', { name: 'Thông tin chi tiết' }));
    assert.ok(view.getByText('First paragraph'));
    assert.ok(view.getByText('Second paragraph'));
    const reading = within(view.getByRole('region', { name: 'Mô tả sản phẩm' }));
    assert.equal(reading.getAllByText(books[0].title).length, 1);
    assert.ok(reading.getByRole('heading', { name: 'Contents', level: 3 }));
    assert.equal(reading.getAllByRole('listitem').length, 2);
    assert.equal(reading.getByText('item').tagName, 'STRONG');
    const suppliers = view.getAllByRole('link', { name: books[0].supplier });
    assert.equal(suppliers.length, 2);
    for (const link of suppliers) {
      const to = new URL(link.getAttribute('href')!, 'https://honviet.test');
      assert.equal(to.pathname, '/sach');
      assert.equal(to.searchParams.get('supplier'), books[0].supplier);
    }
    assert.equal(view.queryByRole('tablist'), null);
    const recommendations = await view.findByRole('region', {
      name: 'Gợi ý cho bạn',
    });
    const grid = view.container.querySelector('.product-reading-grid')!;
    const review = view.getByRole('region', { name: 'Đánh giá sản phẩm' });
    const related = view.getByRole('region', { name: 'Hồn Việt giới thiệu' });
    assert.ok(grid.querySelector('.product-media-sticky .product-gallery'));
    assert.equal(grid.contains(recommendations), false);
    assert.ok(grid.compareDocumentPosition(recommendations) & 4);
    assert.ok(grid.compareDocumentPosition(review) & 4);
    assert.ok(review.compareDocumentPosition(related) & 4);
    assert.ok(related.compareDocumentPosition(recommendations) & 4);
    fireEvent.click(view.getByRole('button', { name: 'Tăng số lượng' }));
    fireEvent.click(view.getByRole('link', { name: 'Xem ' + books[1].title }));
    assert.ok(view.getByRole('heading', { level: 1, name: books[1].title }));
    assert.equal(view.queryByRole('heading', { level: 1, name: books[0].title }), null);
    const cover = view.getByRole('img', { name: 'Bìa sách ' + nextBook.title });
    assert.equal(cover.getAttribute('src'), freshCover);
    const buy = view.getByRole('button', { name: 'Mua ngay' }) as HTMLButtonElement;
    assert.equal(buy.disabled, true);
    resolveDetails(Response.json(nextBook));
    await waitFor(() => assert.equal(buy.disabled, false));
    assert.equal(view.getByRole('img', { name: 'Bìa sách ' + nextBook.title }), cover);
    assert.equal(view.queryByRole('dialog'), null);
    assert.equal(
      view.getByRole('button', { name: 'Tăng số lượng' }).parentElement?.querySelector('span')
        ?.textContent,
      '1',
    );
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('catalog cards show book details immediately and disable purchase until the price is checked', async () => {
  const originalFetch = globalThis.fetch;
  const book = { ...books[4], price: 105000, rating: 4.5, reviewCount: 7 };
  let resolveDetails!: (response: Response) => void;
  const pendingDetails = new Promise<Response>((resolve) => {
    resolveDetails = resolve;
  });
  globalThis.fetch = async (url) =>
    String(url) === `/api/books/${book.id}` ? pendingDetails : Response.json(null);
  try {
    const view = render(
      <MemoryRouter initialEntries={['/sach']}>
        <StoreProvider>
          <Routes>
            <Route path="/sach" element={<BookCard book={book} layout="market" />} />
            <Route path="/sach/:id" element={<BookDetail />} />
          </Routes>
        </StoreProvider>
      </MemoryRouter>,
    );
    assert.equal(view.container.querySelector('.book-rating'), null);
    fireEvent.click(view.getByRole('link', { name: 'Xem ' + book.title }));
    const heading = view.getByRole('heading', { level: 1, name: book.title });
    const buy = view.getByRole('button', { name: 'Mua ngay' }) as HTMLButtonElement;
    assert.equal(buy.disabled, true);
    resolveDetails(Response.json({ ...book, price: 99000 }));
    await waitFor(() => assert.equal(buy.disabled, false));
    assert.equal(view.getByRole('heading', { level: 1, name: book.title }), heading);
    assert.match(
      view.container.querySelector('.detail-price strong')?.textContent ?? '',
      /99\.000/,
    );
    fireEvent.click(view.getByRole('link', { name: 'Quay lại danh sách' }));
    assert.ok(view.getByRole('link', { name: 'Xem ' + book.title }));
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('sales labels use completed sales and distinguish low stock and sold-out books', () => {
  const book = { ...books[0], stock: 18, sold: 42 };
  const { container, rerender } = render(<SalesCount book={book} bar />);
  const bar = () => container.querySelector<HTMLElement>('.book-sales-bar')!;
  assert.equal(bar().title, 'Đã bán 42');
  assert.equal(bar().style.getPropertyValue('--book-sales-fill'), '70%');

  rerender(
    <SalesCount
      book={{
        ...book,
        flashSale: { id: 'sale', endsAt: '2026-12-07', quota: 50, used: 43, remaining: 7 },
      }}
      bar
    />,
  );
  assert.equal(bar().title, 'Sắp hết · Đã bán 42');
  assert.equal(bar().style.getPropertyValue('--book-sales-fill'), '86%');

  rerender(<SalesCount book={{ ...book, stock: 0 }} bar />);
  assert.equal(bar().title, 'Hết hàng · Đã bán 42');
});

test('Flash Sale editor preserves selected books across searches and submits one schedule', async () => {
  const originalFetch = globalThis.fetch;
  const selection = books.slice(0, 3);
  let saved: { books: { bookId: string; price: number; quota: number }[] } | undefined;
  globalThis.fetch = async (request, options) => {
    if (request === '/api/admin/books') return Response.json(selection);
    if (request === '/api/admin/flash-sales') {
      saved = JSON.parse(String(options?.body));
      return Response.json({ ids: ['sale-a', 'sale-b'] });
    }
    return Response.json(null);
  };
  try {
    const view = render(
      <MemoryRouter initialEntries={['/admin/flash-sale/them']}>
        <StoreProvider>
          <Routes>
            <Route path="/admin/flash-sale/them" element={<FlashSaleEditor onSaved={() => {}} />} />
            <Route path="/admin/flash-sale" element={<h1>Danh sách ưu đãi</h1>} />
          </Routes>
        </StoreProvider>
      </MemoryRouter>,
    );
    fireEvent.click(await view.findByRole('checkbox', { name: /Cuốn sách 1/ }));
    fireEvent.change(view.getByRole('searchbox'), { target: { value: 'cuon sach 2' } });
    fireEvent.click(view.getByRole('button', { name: 'Tìm sách' }));
    assert.equal(view.queryByRole('checkbox', { name: /Cuốn sách 1/ }), null);
    fireEvent.click(view.getByRole('checkbox', { name: /Cuốn sách 2/ }));
    const fields = view.getAllByRole('spinbutton', { name: 'Giá ưu đãi (đ)' });
    fireEvent.change(fields[1], { target: { value: '60000' } });
    await act(async () => fireEvent.click(view.getByRole('button', { name: 'Lưu lịch' })));
    assert.ok(await view.findByRole('heading', { name: 'Danh sách ưu đãi' }));
    assert.deepEqual(saved?.books, [
      { bookId: '0', price: 80000, quota: 3 },
      { bookId: '1', price: 60000, quota: 3 },
    ]);
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('the review panel renders published rating percentages and both member entry links', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json(null));
  const view = await act(async () =>
    render(
      <MemoryRouter>
        <StoreProvider>
          <ProductReviews
            bookId="1"
            data={{
              bookId: '1',
              average: 4.5,
              count: 4,
              distribution: { 5: 3, 3: 1 },
              items: [],
              mine: null,
            }}
            error=""
            loading={false}
            onChange={() => {}}
            reload={() => {}}
          />
        </StoreProvider>
      </MemoryRouter>,
    ),
  );
  assert.equal(view.getByRole('progressbar', { name: 'Tỷ lệ 5 sao' }).getAttribute('value'), '75');
  assert.equal(view.getByRole('progressbar', { name: 'Tỷ lệ 3 sao' }).getAttribute('value'), '25');
  assert.ok(
    view.getByRole('link', { name: 'đăng ký' }).getAttribute('href')?.includes('mode=register'),
  );
  assert.ok(view.getByRole('link', { name: 'đăng nhập' }).getAttribute('href')?.includes('next='));
  const login = new URL(
    view.getByRole('link', { name: 'đăng nhập' }).getAttribute('href')!,
    'https://honviet.test',
  );
  assert.equal(login.searchParams.get('mode'), 'login');
  assert.equal(login.searchParams.get('next'), '/sach/1#danh-gia-san-pham');
});

test('gallery switches thumbnails, opens a large image and closes its dialog', () => {
  const product = {
    ...books[0],
    sourceImage: 'https://example.com/front.jpg',
    gallery: [
      { image: '/book-images/front.webp', source: 'https://example.com/front.jpg' },
      { image: '/book-images/back.webp', source: 'https://example.com/back.jpg' },
    ],
  };
  const view = render(<ProductGallery book={product} />);
  fireEvent.click(view.getByRole('button', { name: 'Ảnh 2' }));
  assert.equal(
    view.getByRole('button', { name: 'Xem ảnh lớn' }).querySelector('img')?.getAttribute('src'),
    '/book-images/back.webp',
  );
  fireEvent.click(view.getByRole('button', { name: 'Xem ảnh lớn' }));
  assert.ok(view.getByRole('dialog', { name: 'Album ảnh sản phẩm' }));
  fireEvent.keyDown(document, { key: 'Escape' });
  assert.equal(view.queryByRole('dialog'), null);
});

test('checkout buys only selected books, validates coupons and retains the rest of the cart', async () => {
  const originalFetch = globalThis.fetch;
  localStorage.setItem(
    shopStorageKey('cart', null),
    JSON.stringify([
      { book: books[0], quantity: 2 },
      { book: books[1], quantity: 1 },
    ]),
  );
  const selectedLines = [{ bookId: books[0].id, quantity: 2, expectedPrice: books[0].price }];
  const checkedBooks: string[] = [];
  const quotes: unknown[] = [];
  const submissions: unknown[] = [];
  globalThis.fetch = async (url, init) => {
    const route = String(url);
    let data: unknown = null;
    let status = 200;
    if (route.startsWith('/api/books/')) {
      checkedBooks.push(route);
      data = books.find((book) => route === '/api/books/' + book.id);
    }
    if (route === '/address/vietnam.json')
      data = {
        legacy: [],
        current: [
          { code: 79, name: 'Thành phố Hồ Chí Minh', wards: [{ code: 1, name: 'Phường Sài Gòn' }] },
        ],
      };
    if (route === '/api/promotions')
      data = [{ code: 'HONVIET10', kind: 'percent', value: 10, minimum: 150000 }];
    if (route === '/api/orders/quote') {
      const input = JSON.parse(String(init?.body));
      quotes.push(input.items);
      if (input.couponCode === 'WRONG') {
        status = 409;
        data = { message: 'Mã không hợp lệ.' };
      } else
        data = {
          subtotal: 200000,
          shipping: 30000,
          discount: input.couponCode ? 20000 : 0,
          total: input.couponCode ? 210000 : 230000,
          couponCode: input.couponCode || null,
          delivery: { id: 'standard', label: 'Giao tiêu chuẩn', price: 30000, eta: '3–5 ngày' },
          deliveries: [{ id: 'standard', label: 'Giao tiêu chuẩn', price: 30000, eta: '3–5 ngày' }],
        };
    }
    if (route === '/api/orders' && init?.method === 'POST') {
      submissions.push(JSON.parse(String(init.body)).items);
      data = {
        order: { id: 'HV-TEST-SELECTED', items: selectedLines, user_id: null },
        accessToken: 'a'.repeat(64),
      };
    }
    return new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const view = render(
      <MemoryRouter initialEntries={['/gio-hang']}>
        <StoreProvider>
          <Routes>
            <Route path="/gio-hang" element={<Cart />} />
            <Route path="/thanh-toan" element={<Checkout />} />
            <Route path="/don-hang/:id" element={<h1>Đã đặt đơn thử</h1>} />
          </Routes>
        </StoreProvider>
      </MemoryRouter>,
    );
    const selectAll = (await view.findByRole('checkbox', {
      name: 'Chọn tất cả',
    })) as HTMLInputElement;
    assert.equal(selectAll.checked, true);
    fireEvent.click(selectAll);
    assert.equal(
      view.getByRole('button', { name: 'Chọn sách để đặt hàng' }).hasAttribute('disabled'),
      true,
    );
    fireEvent.click(
      view.getByRole('checkbox', { name: 'Chọn ' + books[0].title + ' để thanh toán' }),
    );
    assert.equal(selectAll.indeterminate, true);
    fireEvent.click(view.getByRole('link', { name: 'Tiến hành đặt hàng' }));
    const submit = await view.findByRole('button', { name: 'Xác nhận đặt hàng' });
    assert.equal(
      view.getByRole('button', { name: 'Xác nhận đặt hàng' }).hasAttribute('disabled'),
      true,
    );
    fireEvent.click(view.getByRole('button', { name: 'Thêm địa chỉ' }));
    const addressDialog = view.getByRole('dialog');
    assert.ok(addressDialog.classList.contains('checkout-address-dialog'));
    assert.equal(addressDialog.classList.contains('side-drawer'), false);
    await waitFor(() =>
      assert.equal(
        (view.getByLabelText('Tỉnh / Thành phố') as HTMLSelectElement).options.length,
        2,
      ),
    );
    fireEvent.change(view.getByLabelText('Người nhận'), { target: { value: 'Nguyễn Văn An' } });
    fireEvent.change(view.getByLabelText('Số điện thoại'), { target: { value: '0901234567' } });
    fireEvent.change(view.getByLabelText('Tỉnh / Thành phố'), { target: { value: '79' } });
    fireEvent.change(view.getByLabelText('Phường / Xã'), { target: { value: '1' } });
    fireEvent.change(view.getByLabelText('Số nhà, tên đường'), {
      target: { value: '12 Đường Minh Họa' },
    });
    fireEvent.click(view.getByRole('button', { name: 'Dùng địa chỉ này' }));
    await waitFor(() => assert.equal(submit.hasAttribute('disabled'), false));
    fireEvent.change(view.getByLabelText('Mã giảm giá'), { target: { value: 'HONVIET10' } });
    fireEvent.click(view.getByRole('button', { name: 'Áp dụng' }));
    await view.findByText('Đã áp dụng HONVIET10', { exact: false });
    await waitFor(() => assert.equal(submit.hasAttribute('disabled'), false));
    fireEvent.change(view.getByLabelText('Mã giảm giá'), { target: { value: 'WRONG' } });
    fireEvent.click(view.getByRole('button', { name: 'Áp dụng' }));
    await view.findByText('Mã không hợp lệ.');
    assert.equal(submit.hasAttribute('disabled'), true);
    fireEvent.change(view.getByLabelText('Mã giảm giá'), { target: { value: 'HONVIET10' } });
    fireEvent.click(view.getByRole('button', { name: 'Áp dụng' }));
    await waitFor(() => assert.equal(submit.hasAttribute('disabled'), false));
    fireEvent.click(submit);
    await view.findByRole('heading', { name: 'Đã đặt đơn thử' });
    assert.deepEqual(checkedBooks, ['/api/books/0']);
    assert.ok(quotes.length > 0);
    for (const lines of quotes) assert.deepEqual(lines, selectedLines);
    assert.deepEqual(submissions, [selectedLines]);
    await waitFor(() => {
      const remaining = JSON.parse(localStorage.getItem(shopStorageKey('cart', null))!);
      assert.deepEqual(remaining, [{ book: books[1], quantity: 1, selected: false }]);
    });
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('account notifications display the store cancellation reason and link to the order', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) =>
    Response.json(
      String(url).endsWith('/orders')
        ? [
            {
              id: 'HV-NOTICE-ORDER',
              status: 'cancelled',
              updated_at: '2026-11-25T12:00:00Z',
              items: [],
              total: 130000,
              cancellation: { by: 'store', reason: 'Sách không còn đủ trong kho.' },
            },
          ]
        : null,
    );
  try {
    const view = render(
      <MemoryRouter>
        <StoreProvider>
          <AccountNotifications />
        </StoreProvider>
      </MemoryRouter>,
    );
    const reason = await view.findByText('Lý do: Sách không còn đủ trong kho.');
    assert.equal(reason.closest('a')?.getAttribute('href'), '/don-hang/HV-NOTICE-ORDER');
    assert.ok(view.getByText('Cửa hàng đã hủy đơn.'));
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('review notifications show their reason and marking them read updates the header badge', async () => {
  const originalFetch = globalThis.fetch;
  let read = false;
  let readIds: string[] = [];
  globalThis.fetch = async (url, init) => {
    const path = String(url);
    if (path.includes('/notifications/read')) {
      readIds = JSON.parse(String(init?.body)).ids;
      read = true;
      return Response.json({ success: true });
    }
    if (path.includes('/auth/me'))
      return Response.json({ id: 'notice-reader', name: 'Bạn đọc', role: 'customer' });
    if (path.includes('/account/notifications'))
      return Response.json({
        userId: 'notice-reader',
        unread: read ? 0 : 1,
        items: [
          {
            id: 'notice-1',
            kind: 'review.deleted',
            title: 'Đánh giá của bạn đã được xóa',
            body: 'Lý do: Nhận xét sai sản phẩm.',
            href: '/sach/book#danh-gia-san-pham',
            createdAt: '2026-12-08T03:00:00Z',
            readAt: read ? '2026-12-08T04:00:00Z' : null,
          },
        ],
      });
    return Response.json([]);
  };
  try {
    const view = render(
      <MemoryRouter>
        <StoreProvider>
          <StoreHeader />
          <AccountNotifications />
        </StoreProvider>
      </MemoryRouter>,
    );
    assert.ok(await view.findByRole('link', { name: 'Thông báo, 1 chưa đọc' }));
    const reason = await view.findByText('Lý do: Nhận xét sai sản phẩm.');
    assert.equal(reason.closest('a')?.getAttribute('href'), '/sach/book#danh-gia-san-pham');
    fireEvent.click(view.getByRole('button', { name: 'Đánh dấu các mục hiển thị đã đọc' }));
    await waitFor(() => assert.ok(view.getByRole('link', { name: 'Thông báo' })));
    assert.deepEqual(readIds, ['notice-1']);
    assert.ok(view.getByText('0 thông báo chưa đọc'));
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('back-to-top button appears after scrolling and returns keyboard focus to the main page', (t) => {
  let scrollPosition = 0;
  t.mock.getter(window, 'scrollY', () => scrollPosition);
  const scrollTo = t.mock.method(window, 'scrollTo', () => {});
  const view = render(
    <main id="main" tabIndex={-1}>
      <ScrollToTop />
    </main>,
  );
  assert.equal(view.queryByRole('button', { name: 'Về đầu trang' }), null);
  scrollPosition = 700;
  fireEvent.scroll(window);
  fireEvent.click(view.getByRole('button', { name: 'Về đầu trang' }));
  assert.deepEqual(scrollTo.mock.calls[0].arguments, [{ top: 0, behavior: 'smooth' }]);
  assert.equal(document.activeElement, view.getByRole('main'));
  scrollPosition = 0;
  fireEvent.scroll(window);
  assert.equal(view.queryByRole('button', { name: 'Về đầu trang' }), null);
});

test('phone field rejects overlong edits without clipping pasted numbers and normalizes +84', async () => {
  const { default: PhoneInput } = await import('../src/components/PhoneInput');
  const view = render(<PhoneInput />);
  const input = view.getByRole('textbox') as HTMLInputElement;
  const enter = (value: string) => fireEvent.change(input, { target: { value } });
  assert.ok(input.validity.valid);
  enter('09012345678');
  assert.equal(input.value, '');
  assert.equal(input.validity.valid, false);
  assert.match(view.getByRole('alert').textContent || '', /10 chữ số/);
  enter('090123456');
  assert.equal(input.validity.valid, false);
  enter('0901234567');
  assert.ok(input.validity.valid);
  enter('09012345678');
  assert.equal(input.value, '0901234567');
  assert.equal(input.validity.valid, false);
  enter('+84 912 345 678');
  assert.equal(input.value, '0912345678');
  assert.ok(input.validity.valid);
  enter('');
  assert.ok(input.validity.valid);
  view.rerender(<PhoneInput required />);
  assert.equal(input.validity.valid, false);
  view.rerender(<PhoneInput key="old" initial="09012345678" />);
  assert.equal((view.getByRole('textbox') as HTMLInputElement).validity.valid, false);
});

test('profile birthday keeps slash separators and caret stable while typing and editing', async () => {
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup({ document });
  const originalFetch = globalThis.fetch;
  const profile = {
    id: 'reader',
    name: 'Nguyễn Minh Anh',
    email: 'reader@example.test',
    role: 'customer',
    phone: '',
    gender: '',
    birthday: '2000-12-17',
  };
  const patches: string[] = [];
  globalThis.fetch = async (url, init) => {
    if (String(url) === '/api/account/profile' && init?.method === 'PATCH')
      patches.push(JSON.parse(String(init.body)).birthday);
    return new Response(JSON.stringify(profile), {
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const view = render(
      <MemoryRouter>
        <StoreProvider>
          <ProfileForm />
        </StoreProvider>
      </MemoryRouter>,
    );
    const input = (await view.findByLabelText('Ngày sinh')) as HTMLInputElement;
    assert.equal(
      view.getByRole('link', { name: 'Đổi email' }).getAttribute('href'),
      '/tai-khoan?tab=security',
    );
    assert.equal(input.value, '17/12/2000');
    await user.clear(input);
    assert.equal(input.value, 'dd/mm/yyyy');
    await user.type(input, '12/30/20');
    assert.equal(input.value, '12/30/20yy');
    assert.equal(input.selectionStart, 8);
    await user.type(input, '00');
    assert.equal(input.value, '12/30/2000');
    await user.tab();
    assert.equal(input.getAttribute('aria-invalid'), 'true');
    assert.equal(input.value, '12/30/2000');
    await user.click(input);
    input.setSelectionRange(3, 5);
    await user.keyboard('12');
    assert.equal(input.value, '12/12/2000');
    assert.equal(input.selectionStart, 5);
    input.setSelectionRange(0, 2);
    await user.keyboard('30');
    assert.equal(input.value, '30/12/2000');
    input.setSelectionRange(10, 10);
    await user.keyboard('{Backspace}');
    assert.equal(input.value, '30/12/200y');
    assert.equal(input.selectionStart, 9);
    await user.keyboard('1');
    assert.equal(input.value, '30/12/2001');
    input.setSelectionRange(3, 5);
    await user.keyboard('{Delete}');
    assert.equal(input.value, '30/mm/2001');
    await user.keyboard('11');
    assert.equal(input.value, '30/11/2001');
    await user.clear(input);
    await user.paste('30/12/1999');
    assert.equal(input.value, '30/12/1999');
    await user.clear(input);
    await user.type(input, '2902');
    assert.equal(input.value, '29/02/yyyy');
    await user.type(input, '2001');
    fireEvent.submit(input.form!);
    assert.equal(input.getAttribute('aria-invalid'), 'true');
    assert.equal(patches.length, 0);
    await user.clear(input);
    await user.type(input, '29022000');
    await user.tab();
    assert.equal(input.value, '29/02/2000');
    fireEvent.submit(input.form!);
    await waitFor(() => assert.deepEqual(patches, ['2000-02-29']));
    await user.clear(input);
    fireEvent.submit(input.form!);
    await waitFor(() => assert.deepEqual(patches, ['2000-02-29', '']));
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('the address editor renders inline and saves selections from collapsible region dropdowns', async () => {
  const originalFetch = globalThis.fetch;
  let saved: Record<string, string> | null = null;
  globalThis.fetch = async (url, init) => {
    if (String(url) === '/address/vietnam.json')
      return new Response(
        JSON.stringify({
          legacy: [],
          current: [
            {
              code: 79,
              name: 'Thành phố Hồ Chí Minh',
              wards: [{ code: 1, name: 'Phường Sài Gòn' }],
            },
          ],
        }),
      );
    if (init?.method === 'POST') saved = { id: 'address-a', ...JSON.parse(String(init.body)) };
    return new Response(JSON.stringify(saved ? [saved] : []), {
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const view = render(<AccountAddresses />);
    await view.findByText(
      'Bạn chưa có địa chỉ giao hàng. Thêm địa chỉ để sử dụng cho những lần mua hàng tiếp theo.',
    );
    fireEvent.click(view.getByRole('button', { name: 'Thêm địa chỉ' }));
    assert.equal(view.queryByRole('dialog'), null);
    assert.ok(view.getByRole('heading', { name: 'Thêm địa chỉ' }).closest('#dia-chi'));
    const province = view.getByRole('combobox', { name: 'Tỉnh / Thành phố' });
    const ward = view.getByRole('combobox', { name: 'Phường / Xã' });
    await waitFor(() => assert.ok((province as HTMLSelectElement).options.length > 1));
    assert.equal(province.hasAttribute('size'), false);
    assert.equal(ward.hasAttribute('size'), false);
    const system = view.getByRole('combobox', { name: 'Định dạng địa chỉ' });
    fireEvent.change(system, { target: { value: 'legacy' } });
    assert.equal(view.getByRole('combobox', { name: 'Quận / Huyện' }).hasAttribute('size'), false);
    fireEvent.change(system, { target: { value: 'current' } });
    fireEvent.change(province, { target: { value: '79' } });
    fireEvent.change(ward, { target: { value: '1' } });
    for (const [label, value] of [
      ['Tên gợi nhớ', 'Nhà riêng'],
      ['Người nhận', 'Nguyễn Minh Anh'],
      ['Số điện thoại', '0901234567'],
      ['Số nhà, tên đường', '12 Đường Minh Họa'],
    ])
      fireEvent.change(view.getByLabelText(label), { target: { value } });
    fireEvent.click(view.getByRole('button', { name: 'Lưu địa chỉ' }));
    assert.ok(await view.findByText('12 Đường Minh Họa, Phường Sài Gòn, Hồ Chí Minh'));
    assert.equal(view.queryByRole('heading', { name: 'Thêm địa chỉ' }), null);
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('shelf opens the correct full product page and restores the selected cover when going back', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) =>
    Response.json(
      String(url) === '/api/books/0'
        ? books[0]
        : String(url).includes('/recommendations?')
          ? []
          : null,
    );
  try {
    const view = render(
      <MemoryRouter initialEntries={[{ pathname: '/', key: 'shelf-return-test' }]}>
        <StoreProvider>
          <Routes>
            <Route path="/" element={<BookShelf books={books} />} />
            <Route path="/sach/:id" element={<BookDetail />} />
          </Routes>
        </StoreProvider>
      </MemoryRouter>,
    );
    assert.ok(view.container.querySelector('.motion-shelf.is-closed'));
    assert.equal(
      view.getByRole('button', { name: 'Mở cuốn sách đang chọn' }).hasAttribute('disabled'),
      true,
    );
    assert.ok(view.getByRole('link', { name: 'Mở thông tin Cuốn sách 4' }));
    fireEvent.click(view.getByRole('button', { name: 'Chọn sách Cuốn sách 1' }));
    const cover = view.getByRole('link', { name: 'Mở thông tin Cuốn sách 1' });
    assert.equal(cover.getAttribute('href'), '/sach/0');
    fireEvent.click(cover);
    await view.findByRole('heading', { name: books[0].title, level: 1 });
    assert.equal(view.queryByRole('dialog'), null);
    assert.equal(view.queryByRole('region', { name: 'Sách tuyển chọn' }), null);
    fireEvent.click(view.getByRole('link', { name: 'Quay lại kệ sách' }));
    assert.ok(view.container.querySelector('.motion-shelf.is-browsing'));
    assert.ok(view.getByRole('link', { name: 'Mở thông tin Cuốn sách 1' }));
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('QR navigation accepts local payment links and rejects product, external or unsafe destinations', () => {
  const payment = '/thanh-toan-qr/HV-ABC-123#token=' + 'a'.repeat(64);
  assert.equal(qrDestination(payment, 'https://honviet.test'), payment);
  for (const value of [
    'https://evil.example/sach/123',
    'https://honviet.test/sach/123',
    'javascript:alert(1)',
    '/admin',
    '//evil.example/sach/123',
    '/sach/../../admin',
    '/thanh-toan-qr/HV-ABC#token=bad',
  ])
    assert.throws(() => qrDestination(value, 'https://honviet.test'));
});
test('shelf: keyboard and next/previous controls select adjacent books', () => {
  const view = render(
    <MemoryRouter>
      <BookShelf books={books} />
    </MemoryRouter>,
  );
  fireEvent.keyDown(view.getByRole('region', { name: 'Sách tuyển chọn' }), { key: 'ArrowRight' });
  assert.ok(view.getByRole('link', { name: 'Mở thông tin Cuốn sách 5' }));
  fireEvent.click(view.getByRole('button', { name: 'Sách trước' }));
  assert.ok(view.getByRole('link', { name: 'Mở thông tin Cuốn sách 4' }));
  fireEvent.click(view.getByRole('button', { name: 'Sách tiếp theo' }));
  assert.ok(view.getByRole('link', { name: 'Mở thông tin Cuốn sách 5' }));
});
test('shelf: swipe navigation and autoplay toggle work', () => {
  const view = render(
    <MemoryRouter>
      <BookShelf books={books} />
    </MemoryRouter>,
  );
  const region = view.getByRole('region', { name: 'Sách tuyển chọn' });
  fireEvent.touchStart(region, { touches: [{ clientX: 200 }] });
  fireEvent.touchEnd(region, { changedTouches: [{ clientX: 100 }] });
  assert.ok(view.getByRole('link', { name: 'Mở thông tin Cuốn sách 5' }));
  fireEvent.click(view.getByRole('button', { name: 'Tự động chuyển' }));
  assert.ok(view.getByRole('button', { name: 'Tạm dừng' }));
  fireEvent.click(view.getByRole('button', { name: 'Tạm dừng' }));
  assert.ok(view.getByRole('button', { name: 'Tự động chuyển' }));
});

function CartControls() {
  const { cart, addToCart, setQuantity, wishlist, toggleWishlist, authLoading, refreshUser } =
    useStore();
  return (
    <>
      <button disabled={authLoading} onClick={() => addToCart(books[0], 2)}>
        Thêm hai cuốn
      </button>
      <button onClick={() => addToCart(books[0], 1)}>Thêm một cuốn</button>
      <button onClick={() => setQuantity(books[0].id, 0)}>Xóa sách</button>
      <button disabled={authLoading} onClick={() => toggleWishlist(books[0].id)}>
        Yêu thích
      </button>
      <button onClick={() => void refreshUser()}>Cập nhật tài khoản thử nghiệm</button>
      <output aria-label="Số lượng giỏ">{cart.reduce((s, x) => s + x.quantity, 0)}</output>
      <output aria-label="Số sách yêu thích">{wishlist.length}</output>
    </>
  );
}
test('cart enforces stock limits, persists changes and dismisses confirmation after three seconds', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response('null', { status: 200, headers: { 'Content-Type': 'application/json' } });
  try {
    const view = render(
      <StoreProvider>
        <CartControls />
      </StoreProvider>,
    );
    await waitFor(() =>
      assert.equal(
        view.getByRole('button', { name: 'Thêm hai cuốn' }).hasAttribute('disabled'),
        false,
      ),
    );
    fireEvent.click(view.getByRole('button', { name: 'Thêm hai cuốn' }));
    assert.equal(view.getByLabelText('Số lượng giỏ').textContent, '2');
    const confirmation = within(view.container.querySelector('.cart-toast')!);
    assert.ok(confirmation.getByText('Đã thêm sách vào giỏ hàng.'));
    assert.ok(confirmation.getByText(books[0].title));
    assert.equal(
      confirmation.getByRole('link', { name: 'Xem giỏ hàng' }).getAttribute('href'),
      '/gio-hang',
    );
    fireEvent.click(confirmation.getByRole('button', { name: 'Đóng thông báo' }));
    assert.equal(view.queryByText('Đã thêm sách vào giỏ hàng.'), null);
    fireEvent.click(view.getByRole('button', { name: 'Thêm hai cuốn' }));
    assert.equal(view.getByLabelText('Số lượng giỏ').textContent, '2');
    assert.ok(view.getByText('Số lượng vượt quá tồn kho hoặc giới hạn 20 cuốn.'));
    t.mock.timers.enable({ apis: ['setTimeout'] });
    try {
      fireEvent.click(view.getByRole('button', { name: 'Thêm một cuốn' }));
      act(() => t.mock.timers.tick(2999));
      assert.ok(view.getByText('Đã thêm sách vào giỏ hàng.'));
      act(() => t.mock.timers.tick(1));
      assert.equal(view.queryByText('Đã thêm sách vào giỏ hàng.'), null);
    } finally {
      t.mock.timers.reset();
    }
    assert.equal(view.getByLabelText('Số lượng giỏ').textContent, '3');
    await waitFor(() =>
      assert.equal(JSON.parse(localStorage.getItem(shopStorageKey('cart', null))!)[0].quantity, 3),
    );
    fireEvent.click(view.getByRole('button', { name: 'Xóa sách' }));
    assert.equal(view.getByLabelText('Số lượng giỏ').textContent, '0');
    await waitFor(() =>
      assert.deepEqual(JSON.parse(localStorage.getItem(shopStorageKey('cart', null))!), []),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
test('wishlist: selecting and unselecting a book updates persistent state', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('null', { status: 200 });
  try {
    const view = render(
      <StoreProvider>
        <CartControls />
      </StoreProvider>,
    );
    await waitFor(() =>
      assert.equal(view.getByRole('button', { name: 'Yêu thích' }).hasAttribute('disabled'), false),
    );
    fireEvent.click(view.getByRole('button', { name: 'Yêu thích' }));
    assert.equal(view.getByLabelText('Số sách yêu thích').textContent, '1');
    await waitFor(() =>
      assert.deepEqual(JSON.parse(localStorage.getItem(shopStorageKey('wishlist', null))!), ['0']),
    );
    fireEvent.click(view.getByRole('button', { name: 'Yêu thích' }));
    assert.equal(view.getByLabelText('Số sách yêu thích').textContent, '0');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('favorites and cart remain separate when switching between a reader and admin', async () => {
  const originalFetch = globalThis.fetch;
  const reader = {
    id: 'reader',
    role: 'customer',
    name: 'Reader',
    email: 'reader@example.test',
  } as const;
  const admin = {
    id: 'operator',
    role: 'admin',
    name: 'Admin',
    email: 'admin@example.test',
  } as const;
  let account: typeof reader | typeof admin | null = reader;
  globalThis.fetch = async () => new Response(JSON.stringify(account), { status: 200 });
  try {
    const view = render(
      <StoreProvider>
        <CartControls />
      </StoreProvider>,
    );
    const favorite = view.getByRole('button', { name: 'Yêu thích' });
    const add = view.getByRole('button', { name: 'Thêm hai cuốn' });
    const refresh = view.getByRole('button', { name: 'Cập nhật tài khoản thử nghiệm' });
    await waitFor(() => assert.equal(favorite.hasAttribute('disabled'), false));
    fireEvent.click(favorite);
    fireEvent.click(add);
    account = admin;
    fireEvent.click(refresh);
    await waitFor(() => {
      assert.equal(view.getByLabelText('Số sách yêu thích').textContent, '0');
      assert.equal(view.getByLabelText('Số lượng giỏ').textContent, '0');
    });
    account = reader;
    fireEvent.click(refresh);
    await waitFor(() => {
      assert.equal(view.getByLabelText('Số sách yêu thích').textContent, '1');
      assert.equal(view.getByLabelText('Số lượng giỏ').textContent, '2');
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
test('customer cancellation asks for confirmation and updates the order only after the API succeeds', async () => {
  const originalFetch = globalThis.fetch;
  const order = {
    id: 'HV-TEST-123',
    status: 'pending',
    user_id: null,
    payment: { method: 'qr', status: 'paid' },
  } as Order;
  let calls = 0;
  let updated: Order | undefined;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/cancel')) {
      calls++;
      assert.equal(init?.method, 'POST');
      assert.equal(new Headers(init?.headers).get('X-Order-Token'), 'a'.repeat(64));
      assert.equal(JSON.parse(String(init?.body)).reason, 'Đặt nhầm hoặc đặt trùng đơn');
      return new Response(JSON.stringify({ ...order, status: 'cancelled' }));
    }
    return new Response('null');
  };
  try {
    const view = render(
      <StoreProvider>
        <CancelOrder
          order={order}
          token={'a'.repeat(64)}
          onCancelled={(value) => {
            updated = value;
          }}
        />
      </StoreProvider>,
    );
    fireEvent.click(view.getByRole('button', { name: 'Hủy đơn hàng' }));
    assert.ok(view.getByRole('dialog'));
    assert.equal(
      view.getByRole('button', { name: 'Xác nhận hủy đơn' }).hasAttribute('disabled'),
      true,
    );
    const selectReason = () =>
      fireEvent.change(view.getByLabelText('Lý do hủy'), {
        target: { value: 'other' },
      });
    selectReason();
    assert.ok(view.getByText('0/500 ký tự'));
    const detail = view.getByLabelText('Chi tiết lý do');
    assert.equal(detail.getAttribute('maxlength'), '500');
    fireEvent.change(detail, { target: { value: 'Đặt nhầm' } });
    assert.ok(view.getByText('8/500 ký tự'));
    fireEvent.change(detail, { target: { value: ' ab ' } });
    fireEvent.click(view.getByRole('button', { name: 'Xác nhận hủy đơn' }));
    assert.ok(view.getByText('Vui lòng nhập lý do hủy ít nhất 3 ký tự.'));
    fireEvent.click(view.getByRole('button', { name: 'Giữ lại đơn' }));
    assert.equal(calls, 0);
    fireEvent.click(view.getByRole('button', { name: 'Hủy đơn hàng' }));
    selectReason();
    assert.ok(view.getByText('0/500 ký tự'));
    fireEvent.change(view.getByLabelText('Lý do hủy'), {
      target: { value: 'Đặt nhầm hoặc đặt trùng đơn' },
    });
    fireEvent.click(view.getByRole('button', { name: 'Xác nhận hủy đơn' }));
    await waitFor(() => assert.equal(updated?.status, 'cancelled'));
    assert.equal(calls, 1);
    assert.equal(view.queryByRole('dialog'), null);
    view.rerender(
      <StoreProvider>
        <CancelOrder
          order={{ ...order, status: 'shipping' }}
          token={'a'.repeat(64)}
          onCancelled={() => {}}
        />
      </StoreProvider>,
    );
    assert.equal(view.queryByRole('button', { name: 'Hủy đơn hàng' }), null);
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('compact order labels distinguish collisions and admin updates keep the original order reference', async () => {
  const id = 'HV-MX98CASG-4E52E1';
  const duplicateSuffix = 'HV-MX98ABCD-4E52E1';
  const collisions = orderLabels([id, duplicateSuffix]);
  assert.notEqual(collisions.get(id), collisions.get(duplicateSuffix));
  const originalFetch = globalThis.fetch;
  let updatedId = '';
  let status = 'pending';
  const order = () => ({
    id,
    status,
    customer: {
      name: 'Khách kiểm thử',
      phone: '0901234567',
      email: '',
      address: '12 Nguyễn Du',
      city: 'Hà Nội',
    },
    items: [{ bookId: '1', title: 'Sách kiểm thử', image: '', price: 100000, quantity: 1 }],
    subtotal: 100000,
    shipping: 30000,
    total: 130000,
    note: '',
    user_id: null,
    created_at: '2026-12-07T03:00:00Z',
    updated_at: '2026-12-07T03:00:00Z',
    payment: { method: 'qr', status: 'pending', reference: 'HVMX98CASG4E52E1' },
  });
  globalThis.fetch = async (url, init) => {
    if (init?.method === 'PATCH') {
      updatedId = String(url);
      status = JSON.parse(String(init.body)).status;
      return Response.json(order());
    }
    return Response.json(
      String(url).startsWith('/api/admin/orders?')
        ? { items: [order()], counts: { [status]: 1 }, total: 1, pages: 1 }
        : null,
    );
  };
  try {
    const view = render(
      <MemoryRouter>
        <StoreProvider>
          <AdminOrders />
        </StoreProvider>
      </MemoryRouter>,
    );
    await view.findByRole('button', { name: 'HV-4E52E1' });
    fireEvent.change(view.getByLabelText('Tìm đơn hàng'), { target: { value: 'HV-4E52E1' } });
    fireEvent.click(view.getByRole('button', { name: 'Xem đơn HV-4E52E1' }));
    const dialog = within(view.getByRole('dialog', { name: 'Đơn hàng HV-4E52E1' }));
    assert.ok(dialog.getByText(id));
    assert.ok(dialog.getByText('HVMX98CASG4E52E1'));
    assert.ok(dialog.getByRole('heading', { name: 'Thông tin người nhận' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Đã xác nhận' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Xác nhận cập nhật' }));
    await waitFor(() => assert.equal(updatedId, `/api/admin/orders/${id}/status`));
    await waitFor(() => assert.ok(dialog.getByRole('button', { name: 'Đang giao hàng' })));
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('admin can review a return separately from the completed order timeline', async (t) => {
  const date = '2026-12-07T03:00:00Z';
  const order = {
    id: 'HV-52FB8F',
    status: 'completed',
    customer: { name: 'Khách thử', phone: '0901234567', address: '12 Nguyễn Du', city: 'Hà Nội' },
    items: [{ bookId: '1', title: 'Sách kiểm thử', price: 100000, quantity: 1 }],
    subtotal: 100000,
    shipping: 30000,
    total: 130000,
    created_at: date,
    updated_at: date,
    afterSale: { kind: 'return', state: 'requested', reason: 'Bìa sách bị rách', updated_at: date },
  };
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    Response.json(
      url.startsWith('/api/admin/orders?')
        ? { items: [order], counts: { completed: 1 }, total: 1, pages: 1 }
        : null,
    ),
  );
  const view = render(
    <MemoryRouter>
      <StoreProvider>
        <AdminOrders />
      </StoreProvider>
    </MemoryRouter>,
  );
  fireEvent.click(await view.findByRole('button', { name: 'Xem đơn HV-52FB8F' }));
  const dialog = view.getByRole('dialog');
  const returns = within(dialog).getByRole('region', { name: 'Đổi trả và hoàn tiền' });
  const timeline = within(dialog).getByRole('list', { name: 'Tiến trình đơn hàng' });
  assert.equal(dialog.querySelectorAll('.admin-order-workflow').length, 1);
  assert.ok(timeline.compareDocumentPosition(returns) & window.Node.DOCUMENT_POSITION_FOLLOWING);
  const form = within(returns);
  assert.ok(form.getByText(/Bìa sách bị rách/));
  const approve = form.getByRole('button', { name: 'Duyệt yêu cầu' });
  assert.ok(approve.hasAttribute('disabled'));
  fireEvent.change(form.getByLabelText('Phản hồi cho khách hàng'), {
    target: { value: 'Cửa hàng đã tiếp nhận yêu cầu.' },
  });
  assert.equal(approve.hasAttribute('disabled'), false);
  assert.equal(form.getByRole('button', { name: 'Từ chối' }).hasAttribute('disabled'), false);
});

test('customer order details show compact legacy access and retain bank payment without order QR', async () => {
  const originalFetch = globalThis.fetch;
  const id = 'HV-MX98CASG-4E52E1';
  const legacy = 'abcdef0123456789'.repeat(4);
  const compact = compactReceiptToken(legacy);
  assert.equal(compact.length, 22);
  assert.equal(cleanOrderToken(`Mã truy cập: ${compact}`), compact);
  assert.equal(cleanOrderToken('a'.repeat(23)), '');
  assert.equal(cleanOrderToken(legacy), legacy);
  const order = {
    id,
    status: 'pending',
    user_id: null,
    customer: {
      name: 'Khách kiểm thử',
      phone: '0901234567',
      address: '12 Nguyễn Du',
      city: 'Hà Nội',
    },
    items: [{ bookId: '1', title: 'Sách kiểm thử', image: '', price: 100000, quantity: 1 }],
    subtotal: 100000,
    shipping: 30000,
    total: 130000,
    note: '',
    created_at: '2026-12-07T03:00:00Z',
    updated_at: '2026-12-07T03:00:00Z',
    timeline: [{ type: 'status', status: 'pending', at: '2026-12-07T03:00:00Z' }],
    payment: {
      method: 'qr',
      status: 'pending',
      bank: '970436',
      account: '0000000000',
      holder: 'TEST',
      reference: 'TESTORDER',
    },
  };
  globalThis.fetch = async (url) => Response.json(String(url).includes('/orders/') ? order : null);
  try {
    const view = render(
      <MemoryRouter initialEntries={[`/don-hang/${id}#token=${legacy}`]}>
        <StoreProvider>
          <Routes>
            <Route path="/don-hang/:id" element={<OrderDetail />} />
          </Routes>
        </StoreProvider>
      </MemoryRouter>,
    );
    await view.findByRole('heading', { name: 'HV-4E52E1' });
    assert.ok(view.getByRole('heading', { name: /Sản phẩm trong đơn/ }));
    assert.ok(view.getByRole('heading', { name: 'Thông tin giao hàng' }));
    assert.ok(view.getByRole('img', { name: /VietQR thanh toán/ }));
    assert.equal(view.queryByText(/Mở đơn này trên điện thoại/), null);
    assert.equal(
      view.container.querySelector('details.order-activity')?.hasAttribute('open'),
      false,
    );
    fireEvent.click(view.getByText('Thông tin tra cứu đơn'));
    assert.ok(view.getByText(compact));
    assert.equal(view.queryByText(legacy), null);
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('order detail returns to the account orders tab or standalone list it was opened from', async () => {
  const originalFetch = globalThis.fetch;
  const order = {
    id: 'HV-MX98CASG-4E52E1',
    status: 'pending',
    user_id: 'return-reader',
    customer: {
      name: 'Khách kiểm thử',
      phone: '0901234567',
      address: '12 Nguyễn Du',
      city: 'Hà Nội',
    },
    items: [],
    subtotal: 100000,
    shipping: 30000,
    total: 130000,
    note: '',
    created_at: '2026-12-08T03:00:00Z',
    updated_at: '2026-12-08T03:00:00Z',
    payment: { method: 'cod', status: 'pending' },
  };
  globalThis.fetch = async (url) =>
    Response.json(
      String(url).endsWith('/auth/me')
        ? {
            id: 'return-reader',
            name: 'Khách kiểm thử',
            email: 'reader@example.test',
            role: 'customer',
          }
        : String(url).endsWith('/orders')
          ? [order]
          : String(url).includes('/orders/')
            ? order
            : null,
    );
  try {
    for (const from of ['/tai-khoan?tab=orders', '/don-hang']) {
      const view = render(
        <MemoryRouter initialEntries={[from]}>
          <StoreProvider>
            <Routes>
              <Route path="/tai-khoan" element={<Account />} />
              <Route path="/don-hang" element={<CustomerOrders />} />
              <Route path="/don-hang/:id" element={<OrderDetail />} />
            </Routes>
          </StoreProvider>
        </MemoryRouter>,
      );
      fireEvent.click(await view.findByRole('link', { name: 'Xem đơn hàng' }));
      await view.findByRole('heading', { name: 'HV-4E52E1' });
      const back = view.getByRole('link', {
        name: from.startsWith('/tai-khoan') ? 'Về đơn hàng trong tài khoản' : 'Đơn hàng của tôi',
      });
      assert.equal(back.getAttribute('href'), from);
      assert.equal(
        view.getByRole('link', { name: 'Tất cả đơn hàng của bạn' }).getAttribute('href'),
        from,
      );
      fireEvent.click(back);
      await view.findByRole('link', { name: 'Xem đơn hàng' });
      if (from.startsWith('/tai-khoan')) {
        assert.equal(
          view.getByRole('button', { name: 'Đơn hàng của tôi' }).getAttribute('aria-current'),
          'page',
        );
        assert.ok(view.getByRole('navigation', { name: 'Tài khoản cá nhân' }));
        assert.equal(view.queryByText('Tra cứu đơn bằng mã truy cập riêng tư'), null);
      } else {
        assert.ok(view.getByText('Tra cứu đơn bằng mã truy cập riêng tư'));
      }
      cleanup();
    }
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('review inspector is centered and requires a reason before confirming deletion', async () => {
  const originalFetch = globalThis.fetch;
  let deletion: Record<string, string> | null = null;
  const review = {
    bookId: 'book',
    userId: 'reader',
    title: 'Một cuốn sách',
    name: 'Bạn đọc',
    body: 'Một nhận xét thử nghiệm.',
    rating: 4,
    status: 'published',
    updatedAt: '2026-12-08T03:00:00Z',
    revision: 'revision-1',
    reasons: [],
    hasPhoto: 0,
  };
  globalThis.fetch = async (url, init) => {
    if (init?.method === 'DELETE') {
      deletion = JSON.parse(String(init.body));
      return Response.json({ success: true });
    }
    return Response.json(
      String(url).includes('/admin/reviews')
        ? { items: deletion ? [] : [review], total: deletion ? 0 : 1, pages: 1 }
        : null,
    );
  };
  try {
    const view = render(
      <MemoryRouter>
        <StoreProvider>
          <AdminReviews />
        </StoreProvider>
      </MemoryRouter>,
    );
    fireEvent.click(await view.findByRole('button', { name: 'Xem đánh giá' }));
    const modal = view.getByRole('dialog', { name: 'Chi tiết đánh giá' });
    assert.equal(modal.classList.contains('side-drawer'), false);
    const detail = within(modal);
    assert.ok(detail.getByText('Nội dung nhận xét'));
    assert.ok(detail.getByText('Bạn đọc'));
    assert.equal(
      detail.getByRole('img', { name: '4 trên 5 sao' }).querySelectorAll('svg').length,
      5,
    );
    fireEvent.click(detail.getByRole('button', { name: 'Xóa đánh giá' }));
    fireEvent.click(detail.getByRole('button', { name: 'Xác nhận xóa' }));
    assert.equal(deletion, null);
    assert.ok(detail.getByRole('alert'));
    fireEvent.change(detail.getByLabelText('Lý do xóa đánh giá'), {
      target: { value: 'Nhận xét sai sản phẩm.' },
    });
    fireEvent.click(detail.getByRole('button', { name: 'Xác nhận xóa' }));
    await waitFor(() => assert.equal(deletion?.reason, 'Nhận xét sai sản phẩm.'));
    assert.equal(deletion?.revision, 'revision-1');
    await waitFor(() => assert.equal(view.queryByRole('dialog'), null));
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('activity pages are limited and changing filters resets to the first page', async () => {
  const originalFetch = globalThis.fetch;
  const queries: URLSearchParams[] = [];
  globalThis.fetch = async (url) => {
    const query = new URL(String(url), 'http://localhost').searchParams;
    queries.push(query);
    const page = Number(query.get('page'));
    return Response.json(
      Array.from({ length: page === 1 ? 16 : 2 }, (_, i) => ({
        id: `p${page}-${i}`,
        actor: 'admin',
        actor_name: `Người thực hiện ${page}-${i}`,
        actor_role: 'owner',
        action: 'book.updated',
        entity_id: 'book',
        details: {},
        created_at: '2026-12-08T03:00:00Z',
      })),
    );
  };
  try {
    const view = render(<Activity />);
    await view.findByText('Người thực hiện 1-0');
    assert.equal(view.queryByText('Người thực hiện 1-15'), null);
    assert.equal(queries.at(-1)?.get('pageSize'), '15');
    fireEvent.click(view.getByRole('button', { name: 'Trang sau' }));
    await view.findByText('Người thực hiện 2-0');
    assert.equal(view.queryByText('Người thực hiện 1-0'), null);
    assert.equal(
      (view.getByRole('button', { name: 'Trang sau' }) as HTMLButtonElement).disabled,
      true,
    );
    fireEvent.change(view.getByLabelText('Nhóm người thực hiện'), { target: { value: 'staff' } });
    await waitFor(() => assert.equal(queries.at(-1)?.get('role'), 'staff'));
    assert.equal(queries.at(-1)?.get('page'), '1');
    fireEvent.change(view.getByLabelText('Số hoạt động mỗi trang'), { target: { value: '30' } });
    await waitFor(() => assert.equal(queries.at(-1)?.get('pageSize'), '30'));
    assert.equal(queries.at(-1)?.get('role'), 'staff');
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('deleted customer activity preserves name and email in its detail dialog', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    Response.json([
      {
        id: 'deleted',
        actor: 'admin',
        actor_name: 'Quản trị viên',
        actor_role: 'owner',
        action: 'customer.deleted',
        entity_id: 'internal-id',
        created_at: '2026-12-08T03:00:00Z',
        details: { name: 'Khách thử nghiệm', email: 'deleted@example.test' },
      },
    ]);
  try {
    const view = render(<Activity />);
    fireEvent.click(
      await view.findByRole('button', { name: 'Xem chi tiết: Xóa tài khoản khách hàng' }),
    );
    const detail = within(view.getByRole('dialog'));
    assert.ok(detail.getByText('Họ và tên: Khách thử nghiệm'));
    assert.ok(detail.getByText('Email: deleted@example.test'));
    assert.equal(view.container.innerHTML.includes('internal-id'), false);
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('activity describes stock and order actions and keeps old book logs readable', async () => {
  const originalFetch = globalThis.fetch;
  const internalId = '93fc656f-5a5f-4cf1-b6eb-c7fb8dbf32fd';
  const common = { actor: 'guest', created_at: '2026-12-03T01:47:00Z' };
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify([
        {
          ...common,
          id: '1',
          action: 'inventory.adjusted',
          entity_id: 'book-1',
          entity_name: 'Tính Bản Ác',
          actor_name: 'Quản trị viên',
          details: { delta: 100, reason: 'Nhập hàng tháng 12' },
        },
        {
          ...common,
          id: '2',
          action: 'order.status',
          entity_id: 'HV-MXO58VW7-7E921E',
          details: {
            from: 'pending',
            to: 'cancelled',
            cancellation: { by: 'customer', reason: 'Đặt nhầm' },
          },
        },
        {
          ...common,
          id: '3',
          action: 'book.updated',
          entity_id: 'book-2',
          details: {
            before: { title: 'Sách cũ', price: 100000 },
            after: { title: 'Sách cũ', price: 100000 },
          },
        },
        {
          ...common,
          id: '4',
          action: 'customer.deleted',
          actor: internalId,
          entity_id: internalId,
          details: {},
        },
        {
          ...common,
          id: '5',
          action: 'book.archived',
          entity_id: internalId,
          details: {},
        },
        {
          ...common,
          id: '6',
          action: 'coupon.updated',
          entity_id: 'HONVIET10',
          details: { active: true },
        },
      ]),
    );
  try {
    const view = render(<Activity />);
    assert.ok(await view.findByText('Nhập kho 100 cuốn'));
    assert.equal(view.queryByText('Tính Bản Ác'), null);
    assert.equal(view.queryByText('Lý do: Đặt nhầm'), null);
    assert.ok(view.getByText('Quản trị viên'));
    assert.ok(view.getByText('Khách hủy đơn hàng'));
    assert.ok(view.getByText('Tài khoản không còn thông tin'));
    assert.equal(view.container.innerHTML.includes(internalId), false);
    for (const [action, expected] of [
      ['Nhập kho 100 cuốn', ['Tính Bản Ác', 'Lý do: Nhập hàng tháng 12']],
      ['Khách hủy đơn hàng', ['Đơn hàng HV-7E921E', 'Chờ xác nhận → Đã hủy', 'Lý do: Đặt nhầm']],
      [
        'Lưu thông tin sách',
        ['Sách cũ', 'Bản ghi cũ chỉ lưu tên và giá bán. Cả hai mục đều giữ nguyên.'],
      ],
      ['Xóa tài khoản khách hàng', ['Tài khoản đã xóa']],
      ['Ẩn sách', ['Sách không còn thông tin']],
      ['Bật mã ưu đãi', ['HONVIET10']],
    ] as const) {
      const trigger = view.getByRole('button', { name: `Xem chi tiết: ${action}` });
      trigger.focus();
      fireEvent.click(trigger);
      const modal = view.getByRole('dialog', { name: 'Chi tiết hoạt động' });
      for (const value of expected) assert.ok(within(modal).getByText(value));
      assert.equal(modal.innerHTML.includes(internalId), false);
      assert.equal(modal.querySelector('time')?.getAttribute('datetime'), common.created_at);
      fireEvent.click(within(modal).getByRole('button', { name: 'Đóng chi tiết' }));
      assert.equal(view.queryByRole('dialog'), null);
      assert.equal(document.activeElement, trigger);
    }
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
  }
});

test('modal: focuses the dialog, closes on Escape and restores page scrolling', () => {
  let closed = 0;
  const view = render(
    <Modal title="Thông tin sách" onClose={() => closed++}>
      <button>Thêm giỏ</button>
    </Modal>,
  );
  assert.equal(document.activeElement, view.getByRole('dialog'));
  assert.equal(document.body.style.overflow, 'hidden');
  fireEvent.keyDown(document, { key: 'Escape' });
  assert.equal(closed, 1);
  view.unmount();
  assert.equal(document.body.style.overflow, '');
});

test('Forgot password accepts a support request without asking for passwords or backup codes', async (t) => {
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string, init?: RequestInit) => {
    requests.push(input);
    if (input.endsWith('/recovery-support')) {
      assert.deepEqual(JSON.parse(String(init?.body)), {
        email: 'old@example.test',
        newEmail: 'new@example.test',
      });
      return Response.json({ receipt: '00123456' }, { status: 202 });
    }
    return Response.json({ available: true });
  });
  const view = render(
    <MemoryRouter>
      <ForgotPassword onBack={() => {}} />
    </MemoryRouter>,
  );
  await view.findByRole('button', { name: 'Gửi liên kết' });
  fireEvent.click(view.getByRole('button', { name: /Mất cả email/ }));
  assert.equal(view.container.querySelector('input[type=password]'), null);
  const form = view.container.querySelector('form')!;
  for (const [name, value] of [
    ['email', 'old@example.test'],
    ['newEmail', 'new@example.test'],
    ['repeat', 'wrong@example.test'],
  ]) {
    fireEvent.change(form.querySelector('[name=' + name + ']')!, { target: { value } });
  }
  fireEvent.submit(form);
  assert.ok(view.getByRole('alert').textContent?.includes('chưa khớp'));
  assert.equal(requests.length, 1);
  fireEvent.change(form.querySelector('[name=repeat]')!, { target: { value: 'new@example.test' } });
  fireEvent.submit(form);
  assert.ok(await view.findByText('00123456'));
  cleanup();
});

test('Email verification and assisted recovery links render different confirmation forms', async (t) => {
  const { default: ResetPassword } = await import('../src/pages/ResetPassword');
  const token = 'a'.repeat(64);
  const confirmations: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string, init?: RequestInit) => {
    if (input.endsWith('/auth/me')) return Response.json(null);
    if (input.endsWith('/email-change/validate'))
      return Response.json({ valid: true, minLength: 8 });
    if (input.endsWith('/email-change/confirm')) confirmations.push(JSON.parse(String(init?.body)));
    return Response.json({ success: true });
  });
  for (const kind of ['email', 'support']) {
    const view = render(
      <MemoryRouter initialEntries={['/dat-lai-mat-khau?method=' + kind + '#token=' + token]}>
        <StoreProvider>
          <ResetPassword />
        </StoreProvider>
      </MemoryRouter>,
    );
    const button = await view.findByRole('button', {
      name: kind === 'email' ? 'Xác nhận đổi email' : 'Đổi email và đặt mật khẩu',
    });
    const inputs = view.container.querySelectorAll('input[type=password]');
    assert.equal(inputs.length, kind === 'email' ? 1 : 2);
    for (const input of inputs) fireEvent.change(input, { target: { value: 'ReaderNew123' } });
    fireEvent.click(button);
    await view.findByText(/Đã đổi email đăng nhập/);
    assert.deepEqual(confirmations.at(-1), { kind, token, password: 'ReaderNew123' });
    cleanup();
  }
});

test('Owner review shows the requested email, requires a receipt for approval and separates rejection', async (t) => {
  const { default: RecoveryInbox } = await import('../src/admin/RecoveryInbox');
  const actions: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string, init?: RequestInit) => {
    if (input.endsWith('/auth/me')) return Response.json(null);
    if (input.endsWith('/recovery-support/test')) {
      actions.push(JSON.parse(String(init?.body)));
      return Response.json({ success: true });
    }
    return Response.json({
      items: actions.length
        ? []
        : [
            {
              name: 'An',
              email: 'old@example.test',
              newEmail: 'destination@example.test',
              id: 'test',
              createdAt: Date.now(),
              contact: null,
            },
          ],
      more: false,
      available: true,
    });
  });
  const view = render(
    <MemoryRouter>
      <StoreProvider>
        <RecoveryInbox />
      </StoreProvider>
    </MemoryRouter>,
  );
  fireEvent.click(await view.findByRole('button', { name: 'Xem yêu cầu' }));
  const dialog = within(view.getByRole('dialog'));
  assert.ok(dialog.getByText('destination@example.test'));
  assert.ok(dialog.getByLabelText('Mã yêu cầu của khách').hasAttribute('required'));
  assert.equal(dialog.queryByRole('option', { name: /liên hệ cũ/ }), null);
  fireEvent.click(dialog.getByRole('button', { name: 'Từ chối' }));
  assert.equal(actions.length, 0);
  fireEvent.click(dialog.getByRole('button', { name: 'Xác nhận từ chối' }));
  await view.findByText('Không có yêu cầu chờ xác minh.');
  assert.deepEqual(actions, [{ action: 'reject' }]);
  cleanup();
});

test('Signed-in reader requests a confirmation link and can correct the recipient', async (t) => {
  const { default: EmailChange } = await import('../src/components/EmailChange');
  const requests: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string, init?: RequestInit) => {
    requests.push([input, JSON.parse(String(init?.body))]);
    return Response.json({ sent: true });
  });
  const view = render(<EmailChange />);
  const form = view.container.querySelector('form')!;
  for (const input of form.querySelectorAll('input[type=email]'))
    fireEvent.change(input, { target: { value: 'New@example.test' } });
  fireEvent.change(view.getByLabelText('Mật khẩu hiện tại'), { target: { value: 'reader-test' } });
  fireEvent.submit(form);
  await view.findByText('Kiểm tra new@example.test');
  assert.deepEqual(requests, [
    ['/api/auth/email-change/request', { newEmail: 'new@example.test', password: 'reader-test' }],
  ]);
  fireEvent.click(view.getByRole('button', { name: 'Gửi lại hoặc sửa email' }));
  assert.equal((view.getByLabelText('Mật khẩu hiện tại') as HTMLInputElement).value, '');
  cleanup();
});
