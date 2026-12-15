import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { MapPin } from 'lucide-react';
import { loadAddressData } from '../lib/delivery-destination';
import { Modal } from './ui';

export type AddressDraft = {
  label: string;
  recipient: string;
  phone: string;
  city: string;
  address: string;
  email?: string;
};

type AddressData = Awaited<ReturnType<typeof loadAddressData>>;
type System = keyof AddressData;
const cityName = (name: string) => name.replace(/^(?:Thành phố|Tỉnh)\s+/i, '');
const comparable = (value: string) =>
  cityName(value)
    .replace(/^TP\.?\s*/i, '')
    .trim()
    .toLowerCase();

export default function AddressEditor({
  title,
  initial,
  checkout = false,
  inline = false,
  onClose,
  onSave,
}: {
  title: string;
  initial?: Partial<AddressDraft>;
  checkout?: boolean;
  inline?: boolean;
  onClose: () => void;
  onSave: (value: AddressDraft) => void | Promise<void>;
}) {
  const [entries, setEntries] = useState<AddressData>();
  const [loadError, setLoadError] = useState(false);
  const [attempt, reload] = useState(0);
  const [system, setSystem] = useState<System>('current');
  const [provinceCode, setProvince] = useState('');
  const [districtCode, setDistrict] = useState('');
  const [wardCode, setWard] = useState('');
  const [street, setStreet] = useState(initial?.address || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();

  useEffect(() => {
    if (!inline) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'nearest' });
  }, [inline]);

  useEffect(() => {
    let active = true;
    setLoadError(false);
    loadAddressData()
      .then((data) => {
        if (!active) return;
        setEntries(data);
        const existingCity = comparable(initial?.city || '');
        const address = initial?.address || '';
        const parts = address.split(',').map((p) => p.trim());
        const local = data.legacy.find((p) => comparable(p.name) === existingCity);
        const oldDistrict = local?.districts?.find((d) => parts.includes(d.name));
        const oldWard = oldDistrict?.wards.find((w) => parts.includes(w.name));
        const current = data.current.find((p) => comparable(p.name) === existingCity);
        const ward = current?.wards?.find((w) => parts.includes(w.name));
        const matched = oldDistrict ? local : current || local;
        if (matched) {
          const useLegacy = !!oldDistrict || !current;
          setSystem(useLegacy ? 'legacy' : 'current');
          setProvince(String(matched.code));
          setDistrict(String(oldDistrict?.code || ''));
          setWard(String((useLegacy ? oldWard : ward)?.code || ''));
          if (oldWard || oldDistrict || ward) {
            setStreet(
              parts
                .filter((part) => ![oldDistrict?.name, oldWard?.name, ward?.name].includes(part))
                .join(', '),
            );
          }
        }
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [attempt, initial?.address, initial?.city]);

  const provinces = entries?.[system] || [];
  const province = provinces.find((p) => String(p.code) === provinceCode);
  const district = province?.districts?.find((d) => String(d.code) === districtCode);
  const wards = system === 'legacy' ? district?.wards : province?.wards;
  const ward = wards?.find((w) => String(w.code) === wardCode);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (busy || !province || (system === 'legacy' && !district) || (wards?.length && !ward)) {
      setError('Hãy chọn đầy đủ tỉnh, thành phố và phường hoặc xã.');
      return;
    }
    const fields = new FormData(event.currentTarget);
    const phone = String(fields.get('phone') || '').replace(/[\s.-]/g, '');
    if (!/^(0|\+84)[0-9]{9,10}$/.test(phone)) {
      setError('Số điện thoại chưa đúng. Hãy dùng số bắt đầu bằng 0 hoặc +84.');
      return;
    }
    const address = [street.trim(), ward?.name, district?.name].filter(Boolean).join(', ');
    if (street.trim().length < 4 || address.length < 10 || address.length > 300) {
      setError('Vui lòng ghi rõ số nhà, tên đường và khu vực nhận sách.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave({
        label: String(fields.get('label') || '').trim(),
        recipient: String(fields.get('recipient') || '').trim(),
        phone,
        city: cityName(province.name),
        address,
        ...(checkout ? { email: String(fields.get('email') || '').trim() } : {}),
      });
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const form = (
    <form className="address-editor stack-form" onSubmit={submit}>
      {!inline && !checkout && (
        <div className="editor-intro">
          <MapPin size={20} /> Thông tin nhận sách
        </div>
      )}
      {!checkout && (
        <label>
          Tên gợi nhớ
          <input
            name="label"
            defaultValue={initial?.label}
            placeholder="Nhà riêng, văn phòng…"
            required
            minLength={2}
            maxLength={80}
          />
        </label>
      )}
      <div className="editor-columns">
        <label>
          Người nhận
          <input
            name="recipient"
            defaultValue={initial?.recipient}
            autoComplete="name"
            required
            minLength={2}
            maxLength={80}
          />
        </label>
        <label>
          Số điện thoại
          <input
            name="phone"
            defaultValue={initial?.phone}
            type="tel"
            autoComplete="tel"
            required
            maxLength={24}
          />
        </label>
      </div>
      {checkout && (
        <label>
          Email <small>(không bắt buộc)</small>
          <input
            name="email"
            type="email"
            defaultValue={initial?.email}
            autoComplete="email"
            maxLength={254}
          />
        </label>
      )}
      <fieldset className="editor-region" disabled={!entries || busy}>
        <legend>Khu vực giao hàng</legend>
        <label className={inline || checkout ? 'address-region-system' : undefined}>
          Định dạng địa chỉ
          <select
            value={system}
            onChange={(e) => {
              setSystem(e.target.value as System);
              setProvince('');
              setDistrict('');
              setWard('');
            }}
          >
            <option value="current">Địa giới hiện hành</option>
            <option value="legacy">Địa chỉ có quận/huyện</option>
          </select>
        </label>
        <label>
          Tỉnh / Thành phố
          <select
            size={inline ? 5 : undefined}
            required
            value={provinceCode}
            onChange={(e) => {
              setProvince(e.target.value);
              setDistrict('');
              setWard('');
            }}
          >
            <option value="" disabled={inline}>
              Chọn tỉnh hoặc thành phố
            </option>
            {provinces.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {system === 'legacy' && (
          <label>
            Quận / Huyện
            <select
              size={inline ? 5 : undefined}
              required
              value={districtCode}
              disabled={!province}
              onChange={(e) => {
                setDistrict(e.target.value);
                setWard('');
              }}
            >
              <option value="" disabled={inline}>
                Chọn quận hoặc huyện
              </option>
              {province?.districts?.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Phường / Xã
          <select
            size={inline ? 5 : undefined}
            required={!!wards?.length}
            disabled={!wards?.length}
            value={wardCode}
            onChange={(e) => setWard(e.target.value)}
          >
            <option value="" disabled={inline}>
              {inline && !wards?.length ? 'Chọn khu vực phía trước' : 'Chọn phường hoặc xã'}
            </option>
            {wards?.map((w) => (
              <option key={w.code} value={w.code}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      {loadError && (
        <p className="form-error" role="alert">
          Chưa tải được danh sách địa chỉ.{' '}
          <button type="button" onClick={() => reload((v) => v + 1)}>
            Thử lại
          </button>
        </p>
      )}
      <label>
        Số nhà, tên đường
        <input
          value={street}
          onChange={(e) => setStreet(e.target.value)}
          required
          minLength={4}
          maxLength={220}
          autoComplete="street-address"
        />
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="editor-actions">
        <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
          Hủy
        </button>
        <button type="submit" className="button primary" disabled={!entries || busy}>
          {busy ? 'Đang lưu…' : checkout ? 'Dùng địa chỉ này' : 'Lưu địa chỉ'}
        </button>
      </div>
    </form>
  );

  if (inline) {
    return (
      <section className="address-inline-editor" aria-labelledby={headingId}>
        <h3 ref={heading} id={headingId} tabIndex={-1}>
          {title}
        </h3>
        {form}
      </section>
    );
  }

  return (
    <Modal
      title={title}
      drawer={!checkout}
      className={checkout ? 'checkout-address-dialog' : ''}
      onClose={() => !busy && onClose()}
    >
      {form}
    </Modal>
  );
}
