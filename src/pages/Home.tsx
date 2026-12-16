import { useState } from 'react';
import { ChevronRight, LibraryBig } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApi } from '../lib/useApi';
import type { Book, BookPage, Category } from '../types';
import BookShelf from '../components/BookShelf';
import BookCard from '../components/BookCard';
import { RecommendationGrid, RecommendationShelf } from '../components/ProductRecommendations';
import { Empty, ErrorState, Loading } from '../components/ui';
import Merchandising from '../components/Merchandising';
import { bookCategories } from '../lib/categories';

const shelfIds = [
  '8935235247376',
  '8935244843545',
  '8935235249219',
  '8936203365672',
  '8935235246782',
  '8936230474040',
  '8935086860267',
  '8932000133766',
  '8935235249257',
  '8934974182375',
  '8935235248984',
  '8935086855348',
  '9786044062532',
  '8934974165569',
  '8935244827972',
  '9786045193327',
  '8935380702508',
  '8935235246645',
  '9786042253741',
  '9786044833835',
];
const shelfQuery = new URLSearchParams({ ids: shelfIds.join(','), limit: '20' });
const categoryCovers = [
  'thieu-nhi',
  'van-hoc',
  'giao-khoa',
  'manga',
  'tam-ly',
  'ngoai-ngu',
  'kinh-te',
  'lich-su',
];

type Collection = {
  id: string;
  title: string;
  tabs: { name: string; query: Record<string, string> }[];
};

const collections: Collection[] = [
  {
    id: 'hoc-tap',
    title: 'Sách học tập',
    tabs: [
      { name: 'Ngoại ngữ', query: { category: 'Sách học ngoại ngữ' } },
      { name: 'Giáo trình', query: { category: 'Giáo trình' } },
      { name: 'Giáo khoa – Tham khảo', query: { category: 'Giáo khoa - Tham khảo' } },
    ],
  },
  {
    id: 'truyen-sach',
    title: 'Truyện và sách thiếu nhi',
    tabs: [
      { name: 'Manga – Comic', query: { category: 'Manga - Comic' } },
      { name: 'Thiếu nhi', query: { category: 'Thiếu nhi' } },
      { name: 'Văn học', query: { category: 'Văn học' } },
    ],
  },
  {
    id: 'xu-huong',
    title: 'Xu hướng mua sách',
    tabs: [
      { name: 'Bán chạy', query: { sort: 'bestseller' } },
      { name: 'Ưu đãi nhiều', query: { sort: 'discount' } },
      { name: 'Tuyển chọn', query: { sort: 'featured', featured: 'true' } },
    ],
  },
];

function BookCollection({ collection }: { collection: Collection }) {
  const [selected, selectTab] = useState(0);
  const tab = collection.tabs[selected];
  const query = new URLSearchParams(tab.query);
  const productQuery = new URLSearchParams(query);
  productQuery.set('limit', '5');
  const { data, error, loading, reload } = useApi<BookPage>('/books?' + productQuery);

  return (
    <section
      className="container catalog-market-panel catalog-market-collection"
      aria-labelledby={collection.id + '-title'}
      data-scroll-pending={loading}
    >
      <header className="catalog-market-section-header">
        <h2 id={collection.id + '-title'}>{collection.title}</h2>
      </header>
      <div
        className="catalog-market-tabs"
        role="group"
        aria-label={'Chọn nhóm ' + collection.title.toLocaleLowerCase('vi')}
      >
        {collection.tabs.map(({ name }, index) => (
          <button
            key={name}
            type="button"
            aria-pressed={selected === index}
            onClick={() => selectTab(index)}
          >
            {name}
          </button>
        ))}
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={reload} />
      ) : data?.items.length ? (
        <div className="catalog-market-home-grid">
          {data.items.map((book) => (
            <BookCard key={book.id} book={book} layout="market" />
          ))}
        </div>
      ) : (
        <Empty title="Chưa có sách trong nhóm này" />
      )}
      <div className="catalog-market-section-footer">
        <Link className="catalog-market-more" to={'/sach?' + query}>
          Xem thêm <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

function HomeRecommendations({ books }: { books: Book[] }) {
  const byCategory = new Map<string, Book>();
  for (const book of books) {
    if (book.stock > 0 && !byCategory.has(book.category)) byCategory.set(book.category, book);
  }
  const suggestions = [
    ...new Set([...byCategory.values(), ...books.filter((book) => book.stock > 0)]),
  ].slice(0, 10);
  if (!suggestions.length) return null;

  return (
    <RecommendationShelf id="home-recommendations-title" to="/sach" home>
      <RecommendationGrid books={suggestions} />
    </RecommendationShelf>
  );
}

export default function Home() {
  const { data: categories } = useApi<Category[]>('/categories');
  const categoryName = (original: string) => {
    if (!categories) return original;
    return (
      categories.find((item) => item.defaultName === original) ??
      categories.find((item) => !item.defaultName && item.name === original)
    )?.name;
  };
  const shelf = useApi<BookPage>('/books?' + shelfQuery);
  const bookById = new Map(shelf.data?.items.map((book) => [book.id, book]));
  const shelfBooks = shelfIds
    .map((id) => bookById.get(id))
    .filter((book): book is Book => Boolean(book));

  return (
    <div className="catalog-market-home">
      <h1 className="catalog-market-visually-hidden">Nhà sách Hồn Việt</h1>
      <div className="catalog-market-shelf" data-scroll-pending={shelf.loading}>
        {shelf.loading ? (
          <Loading />
        ) : shelf.error ? (
          <ErrorState message={shelf.error} retry={shelf.reload} />
        ) : shelfBooks.length ? (
          <BookShelf books={shelfBooks} />
        ) : (
          <Empty title="Chưa có sách trên kệ tuyển chọn" />
        )}
      </div>
      <Merchandising />
      <section
        className="container catalog-market-panel catalog-market-categories"
        aria-labelledby="catalog-market-category-title"
      >
        <header className="catalog-market-section-header">
          <h2 id="catalog-market-category-title">
            <LibraryBig size={20} aria-hidden="true" /> Danh mục sách
          </h2>
          <Link className="catalog-market-more" to="/sach">
            Tất cả thể loại <ChevronRight size={16} aria-hidden="true" />
          </Link>
        </header>
        <ul className="catalog-market-category-list">
          {bookCategories.slice(0, categoryCovers.length).map((item, index) => {
            const name = categoryName(item.name);
            if (!name) return null;
            const query = new URLSearchParams({ category: name });
            return (
              <li key={name}>
                <Link to={'/sach?' + query}>
                  <span className="catalog-market-category-cover">
                    <img
                      src={`/categories/${categoryCovers[index]}.webp`}
                      alt=""
                      loading="lazy"
                      width="146"
                      height="190"
                    />
                  </span>
                  <strong>{name}</strong>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      {collections.map((collection) => {
        const tabs = collection.tabs.flatMap((tab) => {
          if (!tab.query.category) return [tab];
          const name = categoryName(tab.query.category);
          if (!name) return [];
          return [name === tab.query.category ? tab : { name, query: { category: name } }];
        });
        return tabs.length ? (
          <BookCollection
            key={collection.id + tabs.map((tab) => tab.name).join('|')}
            collection={{ ...collection, tabs }}
          />
        ) : null;
      })}
      <HomeRecommendations books={shelfBooks} />
      <div className="catalog-view-all">
        <Link to="/sach">
          Xem tất cả <ChevronRight size={19} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
