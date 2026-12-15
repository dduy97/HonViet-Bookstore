import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { loadAddressData, type DeliveryDestination } from '../lib/delivery-destination';
import { Modal } from './ui';

export default function DeliveryAddressDialog({
  destination,
  onClose,
  onChoose,
}: {
  destination: DeliveryDestination | null;
  onClose: () => void;
  onChoose: (destination: DeliveryDestination) => void;
}) {
  const [different, setDifferent] = useState(!destination);
  const [system, setSystem] = useState<'legacy' | 'current'>('legacy');
  const [provinceCode, setProvinceCode] = useState('');
  const [districtCode, setDistrictCode] = useState('');
  const [wardCode, setWardCode] = useState('');
  const [entries, setEntries] = useState<Awaited<ReturnType<typeof loadAddressData>>>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    loadAddressData()
      .then((data) => {
        if (active) setEntries(data);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [retry]);

  const provinces = entries?.[system] || [];
  const province = provinces.find((entry) => String(entry.code) === provinceCode);
  const district = province?.districts?.find((entry) => String(entry.code) === districtCode);
  const wards = system === 'legacy' ? district?.wards : province?.wards;
  const ward = wards?.find((entry) => String(entry.code) === wardCode);
  const canConfirm = different
    ? !!province && (system === 'current' || !!district) && (!wards?.length || !!ward)
    : !!destination;

  return (
    <Modal
      title="Chọn địa chỉ giao hàng của bạn"
      className="delivery-address-dialog"
      onClose={onClose}
    >
      <form
        className="delivery-picker-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!canConfirm) return;
          if (!different && destination) onChoose(destination);
          else if (province) {
            const city = province.name.replace(/^(?:Thành phố|Tỉnh)\s+/i, '');
            const locality = [ward?.name, district?.name].filter(Boolean).join(', ');
            onChoose({ city, locality, label: [locality, city].filter(Boolean).join(', ') });
          }
        }}
      >
        <fieldset className="delivery-address-choice" aria-label="Địa chỉ nhận sách">
          {destination && (
            <label>
              <input
                type="radio"
                name="address-mode"
                checked={!different}
                onChange={() => setDifferent(false)}
              />
              <span>
                Giao hàng đến <strong>{destination.label}</strong>
              </span>
            </label>
          )}
          <label>
            <input
              type="radio"
              name="address-mode"
              checked={different}
              onChange={() => setDifferent(true)}
            />
            <span>{destination ? 'Giao hàng đến địa chỉ khác' : 'Chọn khu vực giao hàng'}</span>
          </label>
        </fieldset>
        <fieldset
          className="delivery-address-fields"
          disabled={!different || !entries}
          aria-label="Khu vực giao hàng"
        >
          <label htmlFor="delivery-province">Tỉnh/Thành phố</label>
          <div className="delivery-select-wrap">
            <select
              id="delivery-province"
              value={provinceCode}
              onChange={(event) => {
                setProvinceCode(event.target.value);
                setDistrictCode('');
                setWardCode('');
              }}
            >
              <option value="">Chọn tỉnh/thành phố</option>
              {provinces.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </div>
          {system === 'legacy' && (
            <>
              <label htmlFor="delivery-district">Quận/Huyện</label>
              <div className="delivery-select-wrap">
                <select
                  id="delivery-district"
                  disabled={!province}
                  value={districtCode}
                  onChange={(event) => {
                    setDistrictCode(event.target.value);
                    setWardCode('');
                  }}
                >
                  <option value="">Chọn quận/huyện</option>
                  {province?.districts?.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={15} aria-hidden="true" />
              </div>
            </>
          )}
          <label htmlFor="delivery-ward">Phường/Xã</label>
          <div className="delivery-select-wrap">
            <select
              id="delivery-ward"
              disabled={!wards?.length}
              value={wardCode}
              onChange={(event) => setWardCode(event.target.value)}
            >
              <option value="">Chọn phường/xã</option>
              {wards?.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </div>
          <button
            type="button"
            className="detail-text-action delivery-address-system"
            onClick={() => {
              setSystem(system === 'legacy' ? 'current' : 'legacy');
              setProvinceCode('');
              setDistrictCode('');
              setWardCode('');
            }}
          >
            {system === 'legacy'
              ? 'Dùng địa chỉ theo địa giới hiện hành'
              : 'Dùng địa chỉ có quận/huyện'}
          </button>
        </fieldset>
        {error && (
          <p className="delivery-address-status" role="alert">
            Không thể tải danh sách địa chỉ.{' '}
            <button
              type="button"
              className="detail-text-action"
              onClick={() => {
                setError(false);
                setRetry(retry + 1);
              }}
            >
              Thử lại
            </button>
          </p>
        )}
        {!entries && !error && (
          <p className="delivery-address-status" role="status">
            Đang tải địa chỉ…
          </p>
        )}
        <div className="delivery-address-actions">
          <button type="button" onClick={onClose}>
            Hủy
          </button>
          <button type="submit" className="button delivery-confirm" disabled={!canConfirm}>
            Xác nhận
          </button>
        </div>
      </form>
    </Modal>
  );
}
