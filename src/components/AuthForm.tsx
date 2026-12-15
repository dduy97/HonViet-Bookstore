import { useEffect, useId, useState, type FormEvent } from 'react';
import { Eye, EyeOff, LoaderCircle, LockKeyhole, LogIn, Mail } from 'lucide-react';
import ForgotPassword from './ForgotPassword';
import { api } from '../lib/api';
import { useStore } from '../context/StoreContext';

export default function AuthForm({
  initialError = '',
  initialRegister = false,
  readerOnly = false,
  onSuccess,
}: {
  initialError?: string;
  initialRegister?: boolean;
  readerOnly?: boolean;
  onSuccess?: () => void;
}) {
  const [register, setRegister] = useState(initialRegister);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  const [remember, setRemember] = useState(true);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [verify, setVerify] = useState(false);
  const [sent, setSent] = useState('');
  useEffect(() => {
    if (register)
      api<{ required: boolean }>('/auth/signup/options')
        .then((r) => setVerify(r.required))
        .catch(() => setError('Không tải được thông tin xác minh. Vui lòng thử lại.'));
  }, [register]);
  const passwordId = useId();
  const { refreshUser } = useStore();

  useEffect(() => {
    const controller = new AbortController();
    api<{ google: boolean }>('/auth/options', { signal: controller.signal })
      .then(({ google }) => setGoogleEnabled(google))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const finish = async () => {
    await refreshUser();
    onSuccess?.();
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      if (register && data.password !== data.confirmPassword) {
        throw new Error('Mật khẩu nhập lại chưa khớp.');
      }
      delete data.confirmPassword;
      await api(`/auth/${register ? 'register' : 'login'}`, {
        method: 'POST',
        body: JSON.stringify(register ? data : { ...data, remember, readerOnly }),
      });
      await finish();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (forgot) return <ForgotPassword onBack={() => setForgot(false)} />;

  return (
    <div className="auth-form account-form">
      <h1>
        <span>{register ? 'Tạo tài khoản' : 'Đăng nhập'}</span>
      </h1>
      <p className="muted">
        {register
          ? 'Lưu địa chỉ nhận sách và theo dõi đơn hàng từ tài khoản của bạn.'
          : 'Chào bạn trở lại với nhà sách Hồn Việt.'}
      </p>
      <form onSubmit={submit} className="stack-form">
        {register && (
          <label>
            Họ và tên
            <input
              name="name"
              required
              minLength={2}
              maxLength={80}
              autoComplete="name"
              placeholder="Bạn tên là gì?"
            />
          </label>
        )}
        <label className="auth-email-group">
          Email
          <span className="auth-email-field">
            <Mail size={16} aria-hidden="true" />
            <input
              name="email"
              type="email"
              required
              maxLength={254}
              autoComplete={register ? 'email' : 'username'}
              placeholder="ban@example.com"
            />
          </span>
        </label>
        {register && verify && (
          <label>
            Mã xác minh email
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                name="code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                required
                maxLength={6}
                placeholder="6 chữ số"
                autoComplete="one-time-code"
              />
              <button
                type="button"
                className="button secondary"
                style={{ whiteSpace: 'nowrap' }}
                disabled={busy}
                onClick={async (e) => {
                  const email = String(
                    new FormData(e.currentTarget.form!).get('email') || '',
                  ).trim();
                  setBusy(true);
                  setError('');
                  setSent('');
                  try {
                    await api('/auth/signup/code', {
                      method: 'POST',
                      body: JSON.stringify({ email }),
                    });
                    setSent(email);
                  } catch (error) {
                    setError((error as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {sent ? 'Gửi lại' : 'Gửi mã'}
              </button>
            </div>
            {sent && <small role="status">Đã gửi mã đến {sent}. Mã có hiệu lực 10 phút.</small>}
          </label>
        )}
        <div className="auth-password-group">
          <label htmlFor={passwordId}>Mật khẩu</label>
          <div className="password-field">
            <LockKeyhole size={16} aria-hidden="true" />
            <input
              key={register ? 'new' : 'current'}
              id={passwordId}
              name="password"
              type={visible ? 'text' : 'password'}
              required
              minLength={register ? 8 : 1}
              maxLength={128}
              autoComplete={register ? 'new-password' : 'current-password'}
              placeholder={register ? 'Ít nhất 8 ký tự' : 'Nhập mật khẩu của bạn'}
            />
            <button
              type="button"
              className="icon-button"
              aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              aria-pressed={visible}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>
        {register && (
          <label>
            Nhập lại mật khẩu
            <input
              name="confirmPassword"
              type={visible ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
              placeholder="Nhập lại mật khẩu"
            />
          </label>
        )}
        {!register && (
          <div className="reader-auth-options">
            <label className="reader-auth-remember">
              <input
                type="checkbox"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
              />
              Duy trì đăng nhập
            </label>
            <button type="button" className="text-button" onClick={() => setForgot(true)}>
              Quên mật khẩu?
            </button>
          </div>
        )}
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <button type="submit" className="button primary" disabled={busy} aria-busy={busy}>
          {busy ? (
            <>
              <LoaderCircle size={18} className="spin" aria-hidden="true" /> Đang xử lý…
            </>
          ) : register ? (
            'Tạo tài khoản'
          ) : (
            'Đăng nhập'
          )}
        </button>
      </form>
      {googleEnabled && (
        <div className="reader-auth-method reader-auth-provider">
          <p className="reader-auth-divider">Hoặc tiếp tục với</p>
          <a className="button reader-auth-google" href="/api/auth/google/start">
            <LogIn size={16} aria-hidden="true" />
            Tiếp tục với Google
          </a>
        </div>
      )}
      <p className="reader-auth-switch">
        {register ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}{' '}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setRegister((value) => !value);
            setError('');
            setVisible(false);
          }}
        >
          {register ? 'Đăng nhập' : 'Đăng ký'}
        </button>
      </p>
    </div>
  );
}
