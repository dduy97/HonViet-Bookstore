import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { useApi } from '../lib/useApi';
import { api } from '../lib/api';
import { useStore } from '../context/StoreContext';
import { Loading, ErrorState } from '../components/ui';
import type { Category } from '../types';

export default function Categories() {
  const { data, loading, error, reload } = useApi<Category[]>('/admin/categories');
  const { toast } = useStore();
  const [name, setName] = useState('');
  const [parentName, setParentName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const formPanel = useRef<HTMLElement>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFailure('');
    try {
      await api(
        editing ? `/admin/categories/${encodeURIComponent(editing)}` : '/admin/categories',
        {
          method: editing ? 'PATCH' : 'POST',
          body: JSON.stringify({ name: name.trim(), parentName: parentName || null }),
        },
      );
      setName('');
      setParentName('');
      setEditing(null);
      reload();
      toast(
        editing
          ? 'Đã cập nhật phân cấp danh mục.'
          : 'Đã thêm danh mục. Bạn có thể chọn danh mục này khi thêm hoặc sửa sách.',
      );
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const roots = (data || []).filter((item) => !item.parentName);
  const tree = roots.flatMap((root) => [
    root,
    ...(data || []).filter((child) => child.parentName === root.name),
  ]);
  const searchKey = query.trim().toLocaleLowerCase('vi');
  const matches = (item: Category) => item.name.toLocaleLowerCase('vi').includes(searchKey);
  const filtered = tree.filter(
    (item) =>
      matches(item) ||
      (item.parentName && item.parentName.toLocaleLowerCase('vi').includes(searchKey)) ||
      (data || []).some((child) => child.parentName === item.name && matches(child)),
  );
  const cancelEdit = () => {
    setEditing(null);
    setName('');
    setParentName('');
    setFailure('');
  };
  return (
    <div>
      <div className="admin-page-heading">
        <div>
          <h1>Danh mục sách</h1>
          <p>Tổ chức thể loại để độc giả dễ tìm sách và theo dõi kết quả bán hàng.</p>
        </div>
      </div>
      <section className="admin-panel category-create-panel" ref={formPanel}>
        <h2>{editing ? 'Sửa phân cấp danh mục' : 'Thêm danh mục mới'}</h2>
        <form className="category-create-form" onSubmit={submit}>
          <label>
            Tên danh mục
            <input
              required
              minLength={2}
              maxLength={80}
              placeholder="Ví dụ: Sách kỹ năng nghề nghiệp"
              value={name}
              disabled={!!editing || busy}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            Danh mục mẹ
            <select
              value={parentName}
              disabled={busy || loading}
              onChange={(event) => setParentName(event.target.value)}
            >
              <option value="">Không có — tạo danh mục mẹ</option>
              {roots
                .filter((item) => item.name !== editing)
                .map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
            </select>
          </label>
          <button className="button primary" disabled={busy}>
            <Plus size={17} />
            {busy
              ? 'Đang lưu…'
              : editing
                ? 'Lưu phân cấp'
                : parentName
                  ? 'Thêm danh mục con'
                  : 'Thêm danh mục mẹ'}
          </button>
          {editing && (
            <button className="button secondary" type="button" disabled={busy} onClick={cancelEdit}>
              Hủy
            </button>
          )}
        </form>
        {failure && (
          <p className="form-error" role="alert">
            {failure}
          </p>
        )}
        <p className="context-note">
          Chọn danh mục mẹ để tạo danh mục con, ví dụ Văn học → Tiểu thuyết. Khi xem danh mục mẹ,
          độc giả sẽ thấy cả sách trong các danh mục con.
        </p>
      </section>
      <section className="admin-panel category-list-panel">
        <div className="panel-heading">
          <h2>Danh sách danh mục</h2>
          <label className="category-search">
            <Search size={18} />
            <input
              aria-label="Tìm danh mục"
              placeholder="Tìm tên danh mục"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </div>
        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorState message={error} retry={reload} />
        ) : (
          <ul className="category-manager-list">
            {filtered.map((category) => (
              <li
                key={category.name}
                className={category.parentName ? 'category-child-row' : 'category-parent-row'}
              >
                <div>
                  <strong>{category.name}</strong>
                  <span>
                    {category.parentName
                      ? `Danh mục con của ${category.parentName}`
                      : 'Danh mục mẹ'}{' '}
                    · {category.count} đầu sách
                    {!category.parentName && (category.totalCount ?? 0) > category.count
                      ? ` · ${category.totalCount} gồm danh mục con`
                      : ''}
                  </span>
                </div>
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() => {
                    setEditing(category.name);
                    setName(category.name);
                    setParentName(category.parentName || '');
                    setFailure('');
                    formPanel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  Sửa phân cấp
                </button>
                <Link
                  className="button secondary"
                  to={'/sach?' + new URLSearchParams({ category: category.name })}
                >
                  Xem danh mục
                </Link>
              </li>
            ))}
            {!filtered.length && <li>Không tìm thấy danh mục phù hợp.</li>}
          </ul>
        )}
      </section>
    </div>
  );
}
