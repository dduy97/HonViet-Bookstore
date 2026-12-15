import { useEffect, useState, type FormEvent } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { api, dateTime } from '../lib/api';
import { useApi } from '../lib/useApi';
import { useStore } from '../context/StoreContext';
import { Modal } from '../components/ui';

interface Ticket {
  id: string;
  name: string;
  email: string;
  newEmail: string;
  createdAt: number;
  contact: string | null;
}
export default function RecoveryInbox() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<{
    items: Ticket[];
    more: boolean;
    available: boolean;
  }>('/auth/recovery-support?page=' + page);
  const { toast } = useStore();
  const [selected, select] = useState<Ticket>();
  const [reject, setReject] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  useEffect(() => {
    if (data && !data.items.length && page > 1 && !loading) setPage(page - 1);
  }, [data, loading, page]);
  async function decide(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected || busy) return;
    const form = new FormData(e.currentTarget);
    setFailure('');
    setBusy(true);
    try {
      await api('/auth/recovery-support/' + selected.id, {
        method: 'POST',
        body: JSON.stringify(
          reject
            ? { action: 'reject' }
            : {
                action: 'approve',
                proof: form.get('proof'),
                receipt: form.get('receipt'),
                password: form.get('password'),
              },
        ),
      });
      toast(reject ? 'Đã từ chối yêu cầu.' : 'Đã gửi liên kết xác nhận tới email mới.');
      select(undefined);
      reload();
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="admin-panel recovery-inbox">
      <header>
        <ShieldCheck size={19} />
        <h2>Hỗ trợ khôi phục tài khoản</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Làm mới yêu cầu"
          disabled={loading}
          onClick={reload}
        >
          <RefreshCw size={16} />
        </button>
      </header>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : loading ? (
        <p>Đang tải yêu cầu…</p>
      ) : data?.items.length ? (
        <>
          {!data.available && (
            <p className="form-error">Cần cấu hình SMTP trước khi gửi thư xác nhận.</p>
          )}
          {data.items.map((row) => (
            <div key={row.id} className="recovery-row">
              <div>
                <strong>{row.name}</strong>
                <small>{row.email}</small>
              </div>
              <time>{dateTime(new Date(row.createdAt).toISOString())}</time>
              <button
                className="button secondary"
                onClick={() => {
                  setFailure('');
                  setReject(false);
                  select(row);
                }}
              >
                Xem yêu cầu
              </button>
            </div>
          ))}
          {(data.more || page > 1) && (
            <footer>
              <button
                className="text-button"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Trang trước
              </button>
              <span>Trang {page}</span>
              <button
                className="text-button"
                disabled={!data.more}
                onClick={() => setPage(page + 1)}
              >
                Trang sau
              </button>
            </footer>
          )}
        </>
      ) : (
        <p>Không có yêu cầu chờ xác minh.</p>
      )}
      {selected && (
        <Modal
          title="Xác minh chủ tài khoản"
          onClose={() => {
            if (!busy) select(undefined);
          }}
        >
          <form className="stack-form recovery-review" onSubmit={decide}>
            <div className="recovery-summary">
              <strong>{selected.name}</strong>
              <small>Email hiện tại</small>
              <span>{selected.email}</span>
              <small>Email đề nghị thay thế</small>
              <span>{selected.newEmail}</span>
              {selected.contact && (
                <>
                  <small>Điện thoại nhận hàng ở đơn đã hoàn thành</small>
                  <span>{selected.contact}</span>
                </>
              )}
            </div>
            {reject ? (
              <p>
                Từ chối yêu cầu này và giữ nguyên thông tin tài khoản? Hãy thông báo kết quả cho
                khách qua kênh đã xác minh.
              </p>
            ) : (
              <>
                <p>
                  Chỉ duyệt khi đã xác minh độc lập chủ tài khoản và email mới. Tên, số điện thoại,
                  mã đơn hoặc mã yêu cầu riêng lẻ đều chưa đủ. Số nhận hàng có thể thuộc người nhận
                  hộ.
                </p>
                <label>
                  Phương thức đã xác minh
                  <select required name="proof" defaultValue="">
                    <option value="" disabled>
                      Chọn phương thức
                    </option>
                    <option value="in_person">
                      Đối chiếu trực tiếp với chứng từ gốc tại nhà sách
                    </option>
                    {selected.contact && (
                      <option value="callback">
                        Đã gọi lại liên hệ cũ và đối chiếu chứng từ gốc
                      </option>
                    )}
                  </select>
                </label>
                <label>
                  Mã yêu cầu của khách
                  <input
                    name="receipt"
                    required
                    pattern="[0-9]{8}"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={8}
                    placeholder="8 chữ số"
                  />
                </label>
                <label>
                  Mật khẩu chủ cửa hàng
                  <input
                    required
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    maxLength={128}
                  />
                </label>
                <small>Khách có 20 phút để mở liên kết gửi tới email mới và tự đặt mật khẩu.</small>
              </>
            )}
            {failure && (
              <p role="alert" className="form-error">
                {failure}
              </p>
            )}
            <footer>
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={() => {
                  setFailure('');
                  setReject(!reject);
                }}
              >
                {reject ? 'Quay lại' : 'Từ chối'}
              </button>
              <button
                type="submit"
                className="button primary"
                disabled={busy || (!reject && !data?.available)}
              >
                {busy ? 'Đang xử lý…' : reject ? 'Xác nhận từ chối' : 'Duyệt và gửi liên kết'}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </section>
  );
}
