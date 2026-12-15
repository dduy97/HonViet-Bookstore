import { useEffect, useState, type FormEvent } from 'react';
import { FileImage, Link2, LoaderCircle, Upload } from 'lucide-react';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';
import { Link } from 'react-router-dom';
import type { Book } from '../types';
import { Modal } from '../components/ui';
import BookCategoryPicker from './BookCategoryPicker';
const fields = [
  ['title', 'Tên sách', 'text'],
  ['author', 'Tác giả', 'text'],
  ['price', 'Giá bán (đ)', 'number'],
  ['originalPrice', 'Giá bìa (đ)', 'number'],
  ['sku', 'Mã sách / ISBN', 'text'],
  ['publisher', 'Nhà xuất bản', 'text'],
  ['supplier', 'Nhà cung cấp', 'text'],
  ['translator', 'Người dịch', 'text'],
  ['publicationYear', 'Năm xuất bản', 'text'],
  ['pages', 'Số trang', 'text'],
  ['weight', 'Trọng lượng (gr)', 'text'],
  ['dimensions', 'Kích thước', 'text'],
  ['format', 'Hình thức', 'text'],
  ['language', 'Ngôn ngữ', 'text'],
] as const;
export default function BookEditor({
  book,
  onClose,
  onSaved,
}: {
  book: Book | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const {
    data: categories,
    loading: categoriesLoading,
    error: categoriesError,
    reload: reloadCategories,
  } = useApi<{ name: string; parentName?: string | null }[]>('/admin/categories');
  const [error, setError] = useState('');
  const [image, setImage] = useState(book?.image || '');
  const [source, setSource] = useState<'file' | 'url'>(book ? 'url' : 'file');
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState('');
  const [previewError, setPreviewError] = useState(false);
  useEffect(() => {
    if (!file) {
      setFilePreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setFilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const preview = source === 'file' ? filePreview : image;
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const form = new FormData(e.currentTarget);
    const data = Object.fromEntries(form);
    const body = {
      ...data,
      cost: data.cost === '' ? null : Number(data.cost),
      threshold: Number(data.threshold),
      price: Number(data.price),
      originalPrice: Number(data.originalPrice),
      featured: form.get('featured') === 'on',
    };
    try {
      if (!categories?.some(({ name }) => name === data.category))
        throw new Error('Vui lòng chọn danh mục sách hợp lệ.');
      if (source === 'file' && !file) throw new Error('Chọn một ảnh bìa trên máy.');
      if (source === 'url' && (!image.trim() || previewError))
        throw new Error('Kiểm tra lại đường dẫn ảnh bìa.');
      if (body.originalPrice < body.price)
        throw new Error('Giá bìa phải lớn hơn hoặc bằng giá bán.');
      const savedImage =
        source === 'file' && file
          ? (
              await api<{ image: string }>('/admin/media', {
                method: 'POST',
                headers: { 'Content-Type': 'application/octet-stream' },
                body: file,
              })
            ).image
          : image.trim();
      setImage(savedImage);
      setSource('url');
      await api(`/admin/books${book ? `/${book.id}` : ''}`, {
        method: book ? 'PUT' : 'POST',
        body: JSON.stringify({ ...body, image: savedImage }),
      });
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={book ? 'Chỉnh sửa thông tin sách' : 'Thêm đầu sách mới'} onClose={onClose} wide>
      <form className="book-editor-form" onSubmit={submit}>
        <section className="cover-editor" aria-label="Ảnh bìa">
          <div className="cover-preview">
            {preview && !previewError ? (
              <img
                key={preview}
                src={preview}
                alt="Xem trước ảnh bìa"
                onError={() => setPreviewError(true)}
              />
            ) : (
              <FileImage size={32} />
            )}
          </div>
          <div className="cover-editor-fields">
            <h3>Ảnh bìa sách</h3>
            <div className="auth-mode cover-mode" aria-label="Nguồn ảnh">
              <button
                type="button"
                aria-pressed={source === 'file'}
                disabled={busy}
                onClick={() => {
                  setSource('file');
                  setPreviewError(false);
                }}
              >
                <Upload size={16} /> Tệp từ máy
              </button>
              <button
                type="button"
                aria-pressed={source === 'url'}
                disabled={busy}
                onClick={() => {
                  setSource('url');
                  setPreviewError(false);
                }}
              >
                <Link2 size={16} /> Đường dẫn
              </button>
            </div>
            {source === 'file' ? (
              <label className="file-picker">
                Chọn ảnh JPG, PNG hoặc WebP
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busy}
                  onChange={(e) => {
                    const picked = e.target.files?.[0] || null;
                    setPreviewError(false);
                    setError('');
                    if (
                      picked &&
                      (!['image/jpeg', 'image/png', 'image/webp'].includes(picked.type) ||
                        picked.size > 5 * 1024 * 1024)
                    ) {
                      e.target.value = '';
                      setFile(null);
                      setError('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB.');
                    } else setFile(picked);
                  }}
                />
                <small className="context-note">
                  {file
                    ? `Đã chọn tệp ${file.name}.`
                    : 'Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB. Hệ thống sẽ tối ưu ảnh khi lưu.'}
                </small>
              </label>
            ) : (
              <label>
                Liên kết ảnh HTTPS
                <input
                  required
                  maxLength={2000}
                  value={image}
                  disabled={busy}
                  placeholder="https://..."
                  onChange={(e) => {
                    setImage(e.target.value);
                    setPreviewError(false);
                  }}
                />
              </label>
            )}
            {previewError && <p className="form-error">Không hiển thị được ảnh này.</p>}
          </div>
        </section>
        <div className="editor-intro">
          <span>THÔNG TIN SẢN PHẨM</span>
          <p>Sau khi tạo sản phẩm, hãy cập nhật số lượng nhập kho để mở bán.</p>
        </div>
        <div className="form-grid">
          {fields.map(([name, label, type]) => (
            <label key={name} className={name === 'title' ? 'full-width' : ''}>
              {label}
              {['title', 'price', 'originalPrice'].includes(name) && <span> *</span>}
              <input
                name={name}
                type={type}
                required={['title', 'price', 'originalPrice'].includes(name)}
                min={type === 'number' ? 1 : undefined}
                max={type === 'number' ? 100000000 : undefined}
                maxLength={name === 'title' ? 300 : 150}
                step={type === 'number' ? 1 : undefined}
                defaultValue={book?.[name] || ''}
              />
            </label>
          ))}
          <label>
            Giá nhập mỗi cuốn (₫)
            <input
              type="number"
              name="cost"
              min={0}
              max={100000000}
              defaultValue={book?.cost ?? ''}
              placeholder="Chưa có giá nhập"
            />
          </label>
          <label>
            Cảnh báo khi tồn dưới (cuốn)
            <input
              type="number"
              min={1}
              max={100000}
              name="threshold"
              required
              defaultValue={book?.threshold ?? 10}
            />
          </label>
          <BookCategoryPicker
            categories={categories || []}
            initialCategory={book?.category || ''}
            disabled={busy || categoriesLoading || !!categoriesError}
          />
          <div className="full-width">
            {categoriesError && (
              <p className="form-error" role="alert">
                Không thể tải danh mục.{' '}
                <button type="button" className="text-button" onClick={reloadCategories}>
                  Thử lại
                </button>
              </p>
            )}
            <Link to="/admin/danh-muc" className="text-button">
              Quản lý danh mục
            </Link>
          </div>
          <label className="checkbox-field">
            <input type="checkbox" name="featured" defaultChecked={book?.featured || false} />
            Đánh dấu sách tuyển chọn
          </label>
          <label className="full-width">
            Giới thiệu sách
            <textarea
              name="description"
              rows={5}
              maxLength={100000}
              defaultValue={book?.description || ''}
            />
          </label>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button className="button secondary" type="button" onClick={onClose} disabled={busy}>
            Hủy thay đổi
          </button>
          <button
            className="button primary"
            disabled={busy || categoriesLoading || !!categoriesError}
          >
            {busy ? (
              <LoaderCircle className="spin" size={17} />
            ) : book ? (
              'Lưu thay đổi'
            ) : (
              'Tạo đầu sách'
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
