import { useCallback, useRef, useState } from 'react';
import { MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import type { SavedAddress } from '../types';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';
import { ErrorState, Loading, Modal } from './ui';
import AddressEditor, { type AddressDraft } from './AddressEditor';

export default function AccountAddresses() {
  const { data, loading, error, reload } = useApi<SavedAddress[]>('/account/addresses');
  const [editing, edit] = useState<SavedAddress | null | undefined>();
  const [removing, remove] = useState<SavedAddress | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const addButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement | null>(null);
  const editorOpen = editing !== undefined;
  const closeEditor = (saved = false) => {
    edit(undefined);
    requestAnimationFrame(() => {
      const button = editButton.current;
      if (!saved && button?.isConnected && !button.disabled) button.focus();
      else addButton.current?.focus();
    });
  };
  const close = useCallback(() => {
    if (!busy) {
      edit(undefined);
      remove(null);
      setMessage('');
    }
  }, [busy]);
  const save = async (entry: AddressDraft) => {
    await api('/account/addresses' + (editing ? '/' + editing.id : ''), {
      method: editing ? 'PUT' : 'POST',
      body: JSON.stringify(entry),
    });
    closeEditor(true);
    reload();
  };
  const deleteAddress = async () => {
    if (!removing) return;
    setBusy(true);
    setMessage('');
    try {
      await api('/account/addresses/' + removing.id, { method: 'DELETE' });
      remove(null);
      reload();
    } catch (failure) {
      setMessage((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel address-panel" id="dia-chi">
      <header>
        <h2>
          <MapPin size={20} /> Sổ địa chỉ
        </h2>
        <button
          ref={addButton}
          className="button secondary"
          onClick={(event) => {
            editButton.current = event.currentTarget;
            edit(null);
          }}
          disabled={loading || editorOpen || (data?.length || 0) >= 10}
        >
          <Plus size={17} /> Thêm địa chỉ
        </button>
      </header>
      {editorOpen && (
        <AddressEditor
          key={editing?.id ?? 'new'}
          inline
          title={editing ? 'Sửa địa chỉ' : 'Thêm địa chỉ'}
          initial={editing || undefined}
          onClose={() => closeEditor()}
          onSave={save}
        />
      )}
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={reload} />
      ) : data?.length ? (
        <div className="addresses-grid">
          {data.map((entry) => (
            <article key={entry.id} className="address-card">
              <div>
                <b>{entry.label}</b>
                <p>
                  {entry.recipient} · {entry.phone}
                </p>
                <p>
                  {entry.address}, {entry.city}
                </p>
              </div>
              <div className="address-actions">
                <button
                  className="icon-button"
                  aria-label={`Sửa địa chỉ ${entry.label}`}
                  disabled={editorOpen}
                  onClick={(event) => {
                    editButton.current = event.currentTarget;
                    edit(entry);
                  }}
                >
                  <Pencil size={17} />
                </button>
                <button
                  className="icon-button"
                  aria-label={`Xóa địa chỉ ${entry.label}`}
                  disabled={editorOpen}
                  onClick={() => remove(entry)}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : !editorOpen ? (
        <p className="address-empty">
          Bạn chưa có địa chỉ giao hàng. Thêm địa chỉ để sử dụng cho những lần mua hàng tiếp theo.
        </p>
      ) : null}
      {removing && (
        <Modal title="Xóa địa chỉ đã lưu" onClose={close}>
          <div className="confirm-body">
            <p>
              Bỏ địa chỉ <strong>{removing.label}</strong> khỏi sổ địa chỉ của bạn?
            </p>
            {message && (
              <p className="form-error" role="alert">
                {message}
              </p>
            )}
            <div className="modal-actions">
              <button className="button secondary" disabled={busy} onClick={close}>
                Quay lại
              </button>
              <button className="button primary" disabled={busy} onClick={deleteAddress}>
                {busy ? 'Đang xử lý…' : 'Xóa địa chỉ'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
