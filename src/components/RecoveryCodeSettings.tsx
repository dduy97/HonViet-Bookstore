import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';

export default function RecoveryCodeSettings() {
  const { data, error, reload } = useApi<{ configured: boolean }>('/account/recovery-code');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const hasCode = !!code || !!data?.configured;

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setFailure('');
    try {
      const { code } = await api<{ code: string }>('/account/recovery-code', {
        method: 'POST',
        body: JSON.stringify({ password: new FormData(form).get('password') }),
      });
      setCode(code);
      form.reset();
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="account-section">
      <div className="account-section-heading">
        <h2>Mã khôi phục mật khẩu</h2>
        <p>
          Tạo mã ngẫu nhiên gồm 6 chữ số để khôi phục mật khẩu khi bạn không thể truy cập email.
        </p>
      </div>
      <form className="stack-form security-form" onSubmit={generate}>
        <label>
          Mật khẩu hiện tại
          <input
            name="password"
            type="password"
            required
            autoComplete="current-password"
            maxLength={128}
          />
        </label>
        {hasCode && <p className="context-note">Tạo mã mới sẽ thay thế mã đã lưu trước đó.</p>}
        {(failure || error) && (
          <p className="form-error" role="alert">
            {failure || error}
            {error && (
              <button type="button" className="text-button" onClick={reload}>
                Thử lại
              </button>
            )}
          </p>
        )}
        <button className="button primary" disabled={busy || !data}>
          {busy ? 'Đang tạo…' : hasCode ? 'Tạo mã mới' : 'Tạo mã khôi phục'}
        </button>
      </form>
      {code && (
        <div className="recovery-code-result" role="status">
          <p>Sao chép và cất mã ở nơi riêng tư. Mã chỉ hiển thị lần này và dùng được một lần.</p>
          <code>{code}</code>
          <p>Mã tự hết hiệu lực sau 5 lần nhập sai. Không chia sẻ mã với người khác.</p>
        </div>
      )}
    </section>
  );
}
