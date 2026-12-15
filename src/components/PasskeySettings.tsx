import { useState } from 'react';
import {
  browserSupportsWebAuthn,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
} from '@simplewebauthn/browser';
import { Fingerprint } from 'lucide-react';
import { api, dateTime } from '../lib/api';
import { useApi } from '../lib/useApi';
import { ErrorState, Loading } from './ui';

interface Passkey {
  id: string;
  createdAt: string;
}

export default function PasskeySettings() {
  const { data } = useApi<{ passkey: boolean }>('/auth/options');
  return data?.passkey && browserSupportsWebAuthn() ? <PasskeyList /> : null;
}

function PasskeyList() {
  const { data, error: loadError, loading, reload } = useApi<Passkey[]>('/auth/passkey/keys');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const updateKeys = async (operation: () => Promise<void>, success: string) => {
    setPending(true);
    setError('');
    setStatus('');
    try {
      await operation();
      setStatus(success);
      reload();
    } catch (failure) {
      const issue = failure as Error & { code?: string };
      setError(issue.code ? 'Thiết bị chưa hoàn tất xác thực. Hãy thử lại.' : issue.message);
    } finally {
      setPending(false);
    }
  };

  const addKey = () =>
    updateKeys(async () => {
      const { options: optionsJSON, flow } = await api<{
        options: PublicKeyCredentialCreationOptionsJSON;
        flow: string;
      }>('/auth/passkey/enroll-options', { method: 'POST' });
      const credential = await startRegistration({ optionsJSON });
      await api('/auth/passkey/enroll', {
        method: 'POST',
        body: JSON.stringify({ credential, flow }),
      });
    }, 'Đã thêm khóa truy cập.');

  return (
    <section className="account-section account-passkeys">
      <div className="account-section-heading">
        <h2>Khóa truy cập</h2>
        <p>Dùng vân tay, khuôn mặt hoặc mã PIN của thiết bị để đăng nhập.</p>
      </div>
      {loading && <Loading />}
      {loadError && <ErrorState message={loadError} retry={reload} />}
      {data?.length ? (
        <ul>
          {data.map((key) => (
            <li key={key.id}>
              <span>
                <Fingerprint size={18} aria-hidden="true" />
                Đã tạo {dateTime(key.createdAt)}
              </span>
              <button
                className="button outline"
                type="button"
                disabled={pending || loading}
                onClick={() =>
                  void updateKeys(async () => {
                    await api(`/auth/passkey/keys/${encodeURIComponent(key.id)}`, {
                      method: 'DELETE',
                    });
                  }, 'Đã xóa khóa truy cập.')
                }
              >
                Xóa khóa
              </button>
            </li>
          ))}
        </ul>
      ) : data ? (
        <p>Bạn chưa lưu khóa truy cập nào.</p>
      ) : null}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {status && <p role="status">{status}</p>}
      <button
        className="button primary"
        type="button"
        disabled={pending || loading}
        onClick={addKey}
      >
        <Fingerprint size={18} aria-hidden="true" />
        Thêm khóa truy cập
      </button>
    </section>
  );
}
