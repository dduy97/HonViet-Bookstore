import { useState, type FormEvent } from 'react';
import { ArrowLeft, MailCheck } from 'lucide-react';
import { api } from '../lib/api';

export default function EmailChange({ onBack }: { onBack?: () => void }) {
  const support = !!onBack;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ address: string; receipt?: string }>();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const newEmail = String(form.get('newEmail')).trim().toLowerCase();
    if (newEmail !== String(form.get('repeat')).trim().toLowerCase()) {
      setError('Hai địa chỉ email mới chưa khớp.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await api<{ receipt?: string }>(
        support ? '/auth/recovery-support' : '/auth/email-change/request',
        {
          method: 'POST',
          body: JSON.stringify(
            support
              ? { email: form.get('email'), newEmail }
              : { password: form.get('password'), newEmail },
          ),
        },
      );
      setResult({ address: newEmail, receipt: response.receipt });
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={support ? 'auth-form account-form' : 'account-section'}>
      {support ? (
        <>
          <h1>Hỗ trợ khôi phục</h1>
          <p className="muted">
            Dành cho khách dùng mật khẩu Hồn Việt đã mất cả email và mã khôi phục. Nếu đăng nhập
            bằng Google, hãy khôi phục tài khoản Google.
          </p>
        </>
      ) : (
        <div className="account-section-heading">
          <h2>Đổi email đăng nhập</h2>
          <p>
            Chúng tôi sẽ gửi liên kết xác nhận đến email mới. Email hiện tại vẫn dùng được cho đến
            khi bạn xác nhận.
          </p>
        </div>
      )}
      {result ? (
        <div role="status" className="auth-notice" style={{ overflowWrap: 'anywhere' }}>
          {support ? (
            <>
              <strong>Mã yêu cầu của bạn</strong>
              <div className="recovery-code-result">
                <code>{result.receipt}</code>
              </div>
              <p>
                Lưu mã này và liên hệ trực tiếp với nhà sách trong 72 giờ để xác minh quyền sở hữu.
                Mã chỉ dùng để đối chiếu yêu cầu.
              </p>
              <p>
                Nếu tài khoản đủ điều kiện và được duyệt, liên kết đặt mật khẩu sẽ gửi tới{' '}
                <strong>{result.address}</strong> và có hiệu lực trong 20 phút.
              </p>
              <p>
                Vui lòng chuẩn bị chứng từ mua hàng gốc. Nếu không thể xác minh, nhà sách sẽ giữ
                nguyên tài khoản. Không cung cấp mật khẩu, OTP hoặc mã khôi phục cho bất kỳ ai.
              </p>
            </>
          ) : (
            <>
              <strong>Kiểm tra {result.address}</strong>
              <p>
                Mở liên kết trong 20 phút và nhập mật khẩu hiện tại để xác nhận. Sau khi đổi email,
                hãy đăng nhập lại và tạo mã khôi phục mới.
              </p>
              <button className="text-button" onClick={() => setResult(undefined)}>
                Gửi lại hoặc sửa email
              </button>
            </>
          )}
        </div>
      ) : (
        <form onSubmit={submit} className={support ? 'stack-form' : 'stack-form security-form'}>
          {support && (
            <label>
              Email đăng ký trước đây
              <input type="email" autoComplete="username" name="email" required maxLength={254} />
            </label>
          )}
          <label>
            Email mới chưa đăng ký
            <input type="email" autoComplete="off" name="newEmail" required maxLength={254} />
          </label>
          <label>
            Nhập lại email mới
            <input type="email" autoComplete="off" name="repeat" required maxLength={254} />
          </label>
          {!support && (
            <label>
              Mật khẩu hiện tại
              <input
                type="password"
                name="password"
                required
                maxLength={128}
                autoComplete="current-password"
              />
            </label>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy}>
            <MailCheck size={17} />
            {busy ? 'Đang gửi…' : support ? 'Gửi yêu cầu hỗ trợ' : 'Gửi liên kết xác nhận'}
          </button>
        </form>
      )}
      {onBack && (
        <button type="button" disabled={busy} className="auth-return" onClick={onBack}>
          <ArrowLeft size={16} />
          Quay lại
        </button>
      )}
    </section>
  );
}
