import { useState, type FormEvent } from 'react';
import { LoaderCircle } from 'lucide-react';
import { api } from '../lib/api';
import { Modal } from '../components/ui';
import type { Book } from '../types';
export default function StockEditor({
  book,
  onClose,
  onSaved,
}: {
  book: Book;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [kind, setKind] = useState('in');
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const delta = kind === 'in' ? quantity : -quantity;
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(e.currentTarget);
    try {
      await api(`/admin/books/${book.id}/stock`, {
        method: 'POST',
        body: JSON.stringify({ delta, reason: String(form.get('reason')) }),
      });
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Điều chỉnh tồn kho" onClose={onClose}>
      <form className="stock-form stack-form" onSubmit={submit}>
        <div className="stock-book-summary">
          <img src={book.image} alt="" />
          <div>
            <b>{book.title}</b>
            <p>
              Tồn hiện tại: <strong>{book.stock} cuốn</strong>
            </p>
          </div>
        </div>
        <label>
          Loại điều chỉnh
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="in">Nhập thêm sách</option>
            <option value="out">Xuất / điều chỉnh giảm</option>
          </select>
        </label>
        <label>
          Số lượng
          <input
            type="number"
            min={1}
            max={kind === 'in' ? 100000 : book.stock}
            required
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
          />
        </label>
        <label>
          Lý do điều chỉnh
          <textarea
            name="reason"
            required
            minLength={5}
            maxLength={300}
            rows={3}
            placeholder="Ví dụ: Nhập hàng theo phiếu NK-001"
          />
        </label>
        <div className="stock-result">
          <span>Tồn sau điều chỉnh</span>
          <strong>{book.stock + delta} cuốn</strong>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
            Hủy
          </button>
          <button
            className="button primary"
            disabled={busy || book.stock + delta < 0 || quantity < 1}
          >
            {busy ? <LoaderCircle size={17} className="spin" /> : 'Xác nhận điều chỉnh'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
