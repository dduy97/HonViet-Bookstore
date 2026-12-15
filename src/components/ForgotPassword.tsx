import { useEffect, useState, type FormEvent } from 'react';
import EmailChange from './EmailChange';
import { ArrowLeft, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';

export default function ForgotPassword({ onBack }: { onBack: () => void }) {
  const {
    data: options,
    loading,
    error: optionsError,
    reload,
  } = useApi<{ available: boolean }>('/auth/password-reset/options');
  useEffect(() => {
    if (options?.available) return;
    const refresh = () => {
      if (!document.hidden) reload();
    };
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 10000);
    return () => {
      window.removeEventListener('focus', refresh);
      window.clearInterval(timer);
    };
  }, [options?.available, reload]);
  const [support, setSupport] = useState(false);
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    if (!remaining) return;
    const timer = window.setTimeout(() => setRemaining((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [remaining]);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || remaining || !options?.available) return;
    const email = new FormData(event.currentTarget).get('email');
    setBusy(true);
    setError('');
    try {
      await api('/auth/password-reset/request', {
        method: 'POST',
        body: JSON.stringify({ email: String(email).trim() }),
      });
      setSent(true);
      setRemaining(60);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (support) return <EmailChange onBack={() => setSupport(false)} />;
  return (
    <div className="auth-form account-form">
      <h1>Quên mật khẩu</h1>
      <p className="muted">Xác minh bằng email đăng ký hoặc mã khôi phục bạn đã lưu.</p>
      {sent && (
        <p role="status" className="auth-notice">
          Nếu email thuộc tài khoản có mật khẩu, liên kết khôi phục sẽ được gửi đến hộp thư. Hãy
          kiểm tra cả thư rác. Liên kết chỉ dùng một lần trong 20 phút; khi yêu cầu lại, chỉ liên
          kết mới nhất có hiệu lực.
        </p>
      )}
      {loading && !options ? (
        <p role="status">Đang kiểm tra phương thức khôi phục…</p>
      ) : optionsError ? (
        <p role="alert">
          {optionsError}{' '}
          <button className="text-button" onClick={reload}>
            Thử lại
          </button>
        </p>
      ) : options?.available ? (
        <form className="stack-form" onSubmit={submit}>
          <label className="auth-email-group">
            Email
            <span className="auth-email-field">
              <Mail size={16} aria-hidden="true" />
              <input name="email" type="email" autoComplete="email" required maxLength={254} />
            </span>
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy || remaining > 0}>
            {busy
              ? 'Đang xử lý…'
              : remaining
                ? `Gửi lại sau ${remaining}s`
                : sent
                  ? 'Gửi lại liên kết'
                  : 'Gửi liên kết'}
          </button>
        </form>
      ) : (
        <p className="auth-notice">
          Gửi email khôi phục hiện chưa khả dụng. Bạn có thể dùng mã khôi phục đã lưu hoặc phương
          thức đăng nhập đã liên kết.
        </p>
      )}
      <p className="context-note">Bạn đã lưu mã dự phòng trong mục Bảo mật tài khoản?</p>
      <Link className="auth-return" to="/dat-lai-mat-khau?method=code">
        Dùng mã khôi phục
      </Link>
      <button type="button" className="auth-return" onClick={() => setSupport(true)}>
        Mất cả email và mã khôi phục? Gửi yêu cầu hỗ trợ
      </button>
      <p className="context-note">
        Nếu đăng ký bằng Google, hãy quay lại và chọn Đăng nhập với Google bằng tài khoản đã liên
        kết.
      </p>
      <button type="button" className="auth-return" onClick={onBack}>
        <ArrowLeft size={16} /> Về trang đăng nhập
      </button>
    </div>
  );
}
