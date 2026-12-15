import { useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, X, Search, ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import { useApi } from '../lib/useApi';
import { useStore } from '../context/StoreContext';
import { money } from '../lib/api';
import type { BookPage, Category } from '../types';
import BookCard from '../components/BookCard';
import { Empty, Loading, ErrorState } from '../components/ui';
import { bookCategories } from '../lib/categories';

const priceOptions = [
  { min: '', max: '', label: 'Tất cả mức giá' },
  { min: '', max: '150000', label: 'Đến 150.000 ₫' },
  { min: '150001', max: '300000', label: '150.001 – 300.000 ₫' },
  { min: '300001', max: '500000', label: '300.001 – 500.000 ₫' },
  { min: '500001', max: '700000', label: '500.001 – 700.000 ₫' },
  { min: '700001', max: '', label: 'Trên 700.000 ₫' },
];
const filterKeys = ['category', 'min', 'max', 'available', 'flash', 'featured'] as const;
const facetGroups = [
  ['genre', 'Thể loại chi tiết'],
  ['brand', 'Thương hiệu'],
  ['supplier', 'Nhà cung cấp'],
  ['madeIn', 'Nơi gia công và sản xuất'],
  ['origin', 'Xuất xứ thương hiệu'],
  ['age', 'Độ tuổi'],
  ['school', 'Cấp học'],
  ['grade', 'Lớp'],
  ['publisher', 'Nhà xuất bản'],
  ['format', 'Hình thức bìa'],
] as const;
type FacetKey = (typeof facetGroups)[number][0];
type CatalogPage = BookPage & { facets?: Partial<Record<FacetKey, string[]>> };
type BrowseKey = (typeof filterKeys)[number] | 'q' | 'sort' | 'limit' | 'page';
const pageSizes = [12, 24, 48];
const collapsedCategoryCount = 8;
const collapsedFacetCount = 6;

function CatalogFacet({
  label,
  options,
  selected,
  toggle,
  showEmpty,
}: {
  label: string;
  options: string[];
  selected: string[];
  toggle: (value: string) => void;
  showEmpty: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const rowsId = useId();
  const terms = [...new Set([...options, ...selected])];
  if (!terms.length && !showEmpty) return null;
  const shown = expanded
    ? terms
    : terms.filter((value, index) => index < collapsedFacetCount || selected.includes(value));

  return (
    <fieldset>
      <legend>{label}</legend>
      {!terms.length && <p className="catalog-market-unavailable">Chưa có dữ liệu</p>}
      <div id={rowsId}>
        {shown.map((value) => (
          <label className="catalog-market-choice" key={value}>
            <input
              type="checkbox"
              checked={selected.includes(value)}
              onChange={() => toggle(value)}
            />
            <span>{value}</span>
          </label>
        ))}
      </div>
      {terms.length > collapsedFacetCount && (
        <button
          type="button"
          className="catalog-market-expand"
          aria-expanded={expanded}
          aria-controls={rowsId}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Thu gọn' : 'Xem thêm'} <ChevronDown size={15} aria-hidden="true" />
        </button>
      )}
    </fieldset>
  );
}

export default function Catalog({ wishlistOnly = false }: { wishlistOnly?: boolean }) {
  const [params, setParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [categoriesExpanded, setCategoriesExpanded] = useState(false);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const filtersId = useId();
  const categoryRowsId = useId();
  const { wishlist } = useStore();
  const limit = pageSizes.includes(Number(params.get('limit'))) ? Number(params.get('limit')) : 24;
  const category = params.get('category') || '';
  const q = params.get('q') || '';
  const min = params.get('min') || '';
  const max = params.get('max') || '';
  const query = new URLSearchParams(params);
  query.set('limit', String(limit));
  query.set('facets', 'true');
  if (wishlistOnly) query.set('ids', wishlist.join(','));
  const { data, loading, error, reload } = useApi<CatalogPage>(
    wishlistOnly && !wishlist.length ? null : '/books?' + query,
  );
  const categoryStats = useApi<Category[]>('/categories');

  const activeCategories = new Set(categoryStats.data?.map(({ name }) => name));
  const knownNames = bookCategories.map(({ name }) => name);
  const additionalNames = (categoryStats.data || [])
    .map(({ name }) => name)
    .filter((name) => !knownNames.includes(name));
  const availableCategoryNames = [...knownNames, ...additionalNames].filter(
    (name) => !categoryStats.data || activeCategories.has(name) || name === category,
  );
  const parentByName = new Map(categoryStats.data?.map((item) => [item.name, item.parentName]));
  const orderedCategories = availableCategoryNames
    .filter((name) => !parentByName.get(name))
    .flatMap((name) => [
      name,
      ...availableCategoryNames.filter((child) => parentByName.get(child) === name),
    ]);
  const shownCategories = categoriesExpanded
    ? orderedCategories
    : orderedCategories.filter(
        (name, index) =>
          index < collapsedCategoryCount ||
          name === category ||
          name === parentByName.get(category) ||
          parentByName.get(name) === category,
      );
  const books = wishlistOnly && !wishlist.length ? [] : data?.items || [];
  const pageLabel = wishlistOnly ? 'Sách yêu thích' : 'Sách tiếng Việt';
  const title = wishlistOnly ? pageLabel : category || (q ? 'Kết quả tìm kiếm' : pageLabel);

  function showResults(next: URLSearchParams) {
    setParams(next);
    setFiltersOpen(false);
    requestAnimationFrame(() => resultsHeading.current?.scrollIntoView?.({ block: 'start' }));
  }

  function update(changes: Partial<Record<BrowseKey, string>>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!changes.page) next.delete('page');
    showResults(next);
  }

  function reset(includeSearch = false) {
    const next = new URLSearchParams(params);
    for (const key of filterKeys) next.delete(key);
    for (const [key] of facetGroups) next.delete(key);
    if (includeSearch) next.delete('q');
    next.delete('page');
    showResults(next);
  }

  function toggleFacet(key: FacetKey, value: string) {
    const next = new URLSearchParams(params);
    if (next.getAll(key).includes(value)) next.delete(key, value);
    else next.append(key, value);
    next.delete('page');
    showResults(next);
  }

  function navigatePage(page: number) {
    update({ page: String(page) });
  }

  const chips = [
    { label: q && '“' + q + '”', remove: () => update({ q: '' }) },
    { label: category, remove: () => update({ category: '' }) },
    {
      label:
        min && max
          ? money(Number(min)) + ' – ' + money(Number(max))
          : min
            ? 'Từ ' + money(Number(min))
            : max
              ? 'Đến ' + money(Number(max))
              : '',
      remove: () => update({ min: '', max: '' }),
    },
    {
      label: params.get('available') === 'true' && 'Còn hàng',
      remove: () => update({ available: '' }),
    },
    { label: params.get('flash') === 'true' && 'Flash Sale', remove: () => update({ flash: '' }) },
    {
      label: params.get('featured') === 'true' && 'Tuyển chọn',
      remove: () => update({ featured: '' }),
    },
    ...facetGroups.flatMap(([key]) =>
      params.getAll(key).map((value) => ({ label: value, remove: () => toggleFacet(key, value) })),
    ),
  ].filter(({ label }) => label);
  const anyFilters =
    filterKeys.some((key) => params.has(key)) || facetGroups.some(([key]) => params.has(key));
  const listedPages = data
    ? [...new Set([1, data.page - 1, data.page, data.page + 1, data.pages])]
        .filter((page) => page > 0 && page <= data.pages)
        .sort((left, right) => left - right)
    : [];

  return (
    <div className="catalog-market-page" data-scroll-pending={loading || categoryStats.loading}>
      <div className="container">
        <nav className="catalog-market-breadcrumbs" aria-label="Đường dẫn">
          <Link to="/">Trang chủ</Link>
          <ChevronRight size={13} aria-hidden="true" />
          {category && !wishlistOnly ? (
            <>
              <Link to="/sach">{pageLabel}</Link>
              <ChevronRight size={13} aria-hidden="true" />
              <span aria-current="page">{category}</span>
            </>
          ) : (
            <span aria-current="page">{pageLabel}</span>
          )}
        </nav>

        <div className="catalog-market-layout">
          <header className="catalog-market-toolbar">
            <div className="catalog-market-results-heading">
              <h1 ref={resultsHeading}>{title}</h1>
              {!loading && !error && data && (
                <span aria-live="polite" style={{ fontSize: '14px', color: '#666' }}>
                  {data.total.toLocaleString('vi-VN')} kết quả
                </span>
              )}
            </div>
            <div className="catalog-market-controls">
              <form
                className="catalog-market-search"
                role="search"
                aria-label="Tìm trong danh mục"
                key={q}
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  update({ q: String(form.get('q') || '').trim() });
                }}
              >
                <input
                  type="search"
                  name="q"
                  defaultValue={q}
                  placeholder="Tên sách, tác giả, mã sách"
                  aria-label="Tìm sách trong danh mục"
                  maxLength={160}
                />
                <button type="submit" aria-label="Tìm sách">
                  <Search size={17} aria-hidden="true" />
                </button>
              </form>
              <button
                type="button"
                className="catalog-market-mobile-filter"
                aria-expanded={filtersOpen}
                aria-controls={filtersId}
                onClick={() => setFiltersOpen(!filtersOpen)}
              >
                <SlidersHorizontal size={17} aria-hidden="true" /> Bộ lọc
              </button>
              <label className="catalog-market-sort">
                <span>Sắp xếp</span>
                <select
                  aria-label="Sắp xếp sách"
                  value={params.get('sort') || 'featured'}
                  onChange={(event) => update({ sort: event.target.value })}
                >
                  <option value="featured">Nổi bật</option>
                  <option value="bestseller">Bán chạy nhất</option>
                  <option value="price-asc">Giá tăng dần</option>
                  <option value="price-desc">Giá giảm dần</option>
                  <option value="discount">Chiết khấu nhiều nhất</option>
                  <option value="title">Tên A – Z</option>
                </select>
              </label>
            </div>
            {chips.length > 0 && (
              <ul className="catalog-market-chips" aria-label="Bộ lọc đang áp dụng">
                {chips.map(({ label, remove }, index) => (
                  <li key={index}>
                    <button onClick={remove} type="button" aria-label={'Bỏ lọc ' + label}>
                      {label} <X size={13} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </header>

          <aside
            id={filtersId}
            className={'catalog-market-sidebar' + (filtersOpen ? ' filters-open' : '')}
            aria-label="Bộ lọc sách"
          >
            <fieldset className="catalog-market-category-tree">
              <legend>Nhóm sản phẩm</legend>
              <div className="catalog-market-category-root">Sách tiếng Việt</div>
              <div className="catalog-market-category-rows" id={categoryRowsId}>
                <label className="catalog-market-choice">
                  <input
                    type="radio"
                    name="category"
                    checked={!category}
                    onChange={() => update({ category: '' })}
                  />
                  <span>Tất cả sách</span>
                </label>
                {shownCategories.map((name) => (
                  <label
                    className={
                      'catalog-market-choice' +
                      (parentByName.get(name) ? ' category-filter-child' : '')
                    }
                    key={name}
                    title={parentByName.get(name) ? `${parentByName.get(name)} → ${name}` : name}
                  >
                    <input
                      type="radio"
                      name="category"
                      checked={category === name}
                      onChange={() => update({ category: name })}
                    />
                    <span>{name}</span>
                  </label>
                ))}
              </div>
              {orderedCategories.length > collapsedCategoryCount && (
                <button
                  type="button"
                  className="catalog-market-expand"
                  aria-expanded={categoriesExpanded}
                  aria-controls={categoryRowsId}
                  onClick={() => setCategoriesExpanded(!categoriesExpanded)}
                >
                  {categoriesExpanded ? 'Thu gọn' : 'Xem thêm thể loại'}
                  <ChevronDown size={15} aria-hidden="true" />
                </button>
              )}
            </fieldset>

            <fieldset>
              <legend>Khoảng giá</legend>
              {priceOptions.map((range) => (
                <label className="catalog-market-choice" key={range.label}>
                  <input
                    type="radio"
                    name="price"
                    checked={min === range.min && max === range.max}
                    onChange={() => update({ min: range.min, max: range.max })}
                  />
                  <span>{range.label}</span>
                </label>
              ))}
            </fieldset>

            {facetGroups.map(([key, label]) => (
              <CatalogFacet
                key={key}
                label={label}
                options={data?.facets?.[key] || []}
                selected={params.getAll(key)}
                toggle={(value) => toggleFacet(key, value)}
                showEmpty={!!data && !wishlistOnly && ['brand', 'madeIn', 'origin'].includes(key)}
              />
            ))}

            <fieldset>
              <legend>Tình trạng và ưu đãi</legend>
              <label className="catalog-market-choice">
                <input
                  type="checkbox"
                  checked={params.get('available') === 'true'}
                  onChange={(event) => update({ available: event.target.checked ? 'true' : '' })}
                />
                <span>Chỉ sách còn hàng</span>
              </label>
              <label className="catalog-market-choice">
                <input
                  type="checkbox"
                  checked={params.get('flash') === 'true'}
                  onChange={(event) => update({ flash: event.target.checked ? 'true' : '' })}
                />
                <span>Chỉ sách trong Flash Sale</span>
              </label>
            </fieldset>

            {anyFilters && (
              <button className="catalog-market-reset" type="button" onClick={() => reset()}>
                <X size={15} aria-hidden="true" /> Xóa bộ lọc
              </button>
            )}
          </aside>

          <section className="catalog-market-results" aria-label="Danh sách sách">
            {loading ? (
              <Loading />
            ) : error ? (
              <ErrorState message={error} retry={reload} />
            ) : books.length ? (
              <>
                <div className="catalog-market-results-grid">
                  {books.map((book) => (
                    <BookCard key={book.id} book={book} layout="market" />
                  ))}
                </div>
                {data && data.pages > 1 && (
                  <nav className="catalog-market-pagination" aria-label="Phân trang">
                    <button
                      type="button"
                      aria-label="Trang trước"
                      disabled={data.page <= 1}
                      onClick={() => navigatePage(data.page - 1)}
                    >
                      <ChevronLeft size={17} aria-hidden="true" />
                    </button>
                    {listedPages.map((page, index) => (
                      <span className="catalog-market-page-choice" key={page}>
                        {index > 0 && page - listedPages[index - 1] > 1 && (
                          <span aria-hidden="true">…</span>
                        )}
                        <button
                          type="button"
                          aria-label={'Trang ' + page}
                          aria-current={page === data.page ? 'page' : undefined}
                          onClick={() => navigatePage(page)}
                        >
                          {page}
                        </button>
                      </span>
                    ))}
                    <button
                      type="button"
                      aria-label="Trang tiếp"
                      disabled={data.page >= data.pages}
                      onClick={() => navigatePage(data.page + 1)}
                    >
                      <ChevronRight size={17} aria-hidden="true" />
                    </button>
                  </nav>
                )}
              </>
            ) : (
              <Empty
                title={
                  wishlistOnly && !wishlist.length
                    ? 'Chưa có sách yêu thích'
                    : 'Không tìm thấy sách phù hợp'
                }
                description={
                  wishlistOnly && !wishlist.length
                    ? 'Chọn biểu tượng trái tim để lưu sách.'
                    : 'Thử tìm từ khóa khác hoặc thay đổi bộ lọc.'
                }
              >
                {chips.length > 0 ? (
                  <button type="button" className="button secondary" onClick={() => reset(true)}>
                    Xóa tìm kiếm và bộ lọc
                  </button>
                ) : (
                  <Link className="button secondary" to="/sach">
                    Xem tất cả sách
                  </Link>
                )}
              </Empty>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
