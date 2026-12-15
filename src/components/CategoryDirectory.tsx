import { Link } from 'react-router-dom';
import type { Category } from '../types';
const categoryUrl = (name: string) => `/sach?${new URLSearchParams({ category: name })}`;
const primaryNames = [
  'Văn học',
  'Kinh tế',
  'Tâm lý & Kỹ năng sống',
  'Nuôi dạy con',
  'Thiếu nhi',
  'Tiểu sử & Hồi ký',
  'Giáo khoa - Tham khảo',
  'Sách học ngoại ngữ',
];

export default function CategoryDirectory({
  categories,
  onNavigate,
}: {
  categories: Pick<Category, 'name' | 'parentName'>[];
  onNavigate: () => void;
}) {
  const roots = categories.filter((item) => !item.parentName);
  const featured = roots
    .filter(
      (item) =>
        primaryNames.includes(item.name) ||
        categories.some((child) => child.parentName === item.name),
    )
    .sort(
      (a, b) =>
        (primaryNames.indexOf(a.name) < 0 ? 99 : primaryNames.indexOf(a.name)) -
        (primaryNames.indexOf(b.name) < 0 ? 99 : primaryNames.indexOf(b.name)),
    );
  const other = roots.filter((item) => !featured.includes(item));
  return (
    <>
      <div className="hv-category-directory">
        {featured.map((parent) => (
          <section className="hv-category-column" key={parent.name}>
            <h3>
              <Link to={categoryUrl(parent.name)} onClick={onNavigate}>
                {parent.name}
              </Link>
            </h3>
            <ul>
              {categories
                .filter((item) => item.parentName === parent.name)
                .map(({ name }) => (
                  <li key={name}>
                    <Link to={categoryUrl(name)} onClick={onNavigate}>
                      {name}
                    </Link>
                  </li>
                ))}
            </ul>
            <Link className="hv-category-all" to={categoryUrl(parent.name)} onClick={onNavigate}>
              Xem tất cả
            </Link>
          </section>
        ))}
      </div>
      {!!other.length && (
        <details className="hv-category-other">
          <summary>Các danh mục khác</summary>
          <ul>
            {other.map(({ name }) => (
              <li key={name}>
                <Link to={categoryUrl(name)} onClick={onNavigate}>
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
