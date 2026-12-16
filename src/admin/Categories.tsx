import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Save, Trash2 } from 'lucide-react';
import { useApi } from '../lib/useApi';
import { api } from '../lib/api';
import { useStore } from '../context/StoreContext';
import { Loading, ErrorState, Modal } from '../components/ui';
import type { Category } from '../types';

export default function Categories() {
  const { data, loading, error, reload } = useApi<Category[]>('/admin/categories');
  const { toast } = useStore();
  const [name, setName] = useState('');
  const [parentName, setParentName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Category | null>(null);
  const [removeError, setRemoveError] = useState('');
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
      cancelEdit();
      setQuery('');
      reload();
      toast(
        editing
          ? 'Đã cập nhật danh mục.'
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
  const hasChildren = (name: string) => data?.some((child) => child.parentName === name);
  const blocked = removing && (hasChildren(removing.name) || removing.count > 0);
  const remove = async () => {
    if (busy || !removing || blocked) return;
    setBusy(true);
    try {
      await api('/admin/categories/' + encodeURIComponent(removing.name), { method: 'DELETE' });
      if (editing === removing.name || parentName === removing.name) cancelEdit();
      setRemoving(null);
      reload();
      toast('Đã xóa danh mục.');
    } catch (err) {
      setRemoveError((err as Error).message);
    } finally {
      setBusy(false);
    }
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
        <h2>{editing ? 'Chỉnh sửa danh mục' : 'Thêm danh mục mới'}</h2>
        <form className="category-create-form" onSubmit={submit}>
          <label>
            Tên danh mục
            <input
              required
              minLength={2}
              maxLength={80}
              placeholder="Ví dụ: Sách kỹ năng nghề nghiệp"
              value={name}
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            Danh mục mẹ
            <select
              value={parentName}
              disabled={busy || loading || (!!editing && hasChildren(editing))}
              onChange={(event) => setParentName(event.target.value)}
            >
              <option value="">Không có (danh mục mẹ)</option>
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
            {editing ? <Save size={17} /> : <Plus size={17} />}
            {busy
              ? 'Đang lưu…'
              : editing
                ? 'Lưu thay đổi'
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
                    formPanel.current?.querySelector('input')?.focus({ preventScroll: true });
                    formPanel.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  Chỉnh sửa
                </button>
                <Link
                  className="button secondary"
                  to={'/sach?' + new URLSearchParams({ category: category.name })}
                >
                  Xem sách
                </Link>
                <button
                  type="button"
                  className="button secondary"
                  aria-label={'Xóa danh mục ' + category.name}
                  title="Xóa danh mục"
                  disabled={busy}
                  onClick={() => {
                    setRemoving(category);
                    setRemoveError('');
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
            {!filtered.length && <li>Không tìm thấy danh mục phù hợp.</li>}
          </ul>
        )}
      </section>
      {removing && (
        <Modal
          title={blocked ? 'Chưa thể xóa danh mục' : 'Xóa danh mục'}
          onClose={() => !busy && setRemoving(null)}
        >
          <div className="confirm-body">
            <p>
              {blocked ? (
                <>
                  Danh mục <strong>{removing.name}</strong> vẫn còn{' '}
                  {hasChildren(removing.name) ? 'danh mục con' : 'sách'}. Hãy{' '}
                  {hasChildren(removing.name)
                    ? 'chuyển hoặc xóa các danh mục con'
                    : 'chuyển toàn bộ sách, kể cả sách đang ẩn, sang danh mục khác'}{' '}
                  trước khi xóa.
                </>
              ) : (
                <>
                  Bạn muốn xóa danh mục <strong>{removing.name}</strong> khỏi cửa hàng?
                </>
              )}
            </p>
            {removeError && (
              <p className="form-error" role="alert">
                {removeError}
              </p>
            )}
            <div className="modal-actions">
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => setRemoving(null)}
              >
                {blocked ? 'Đóng' : 'Hủy'}
              </button>
              {!blocked && (
                <button className="button primary" disabled={busy} onClick={remove}>
                  Xóa danh mục
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
