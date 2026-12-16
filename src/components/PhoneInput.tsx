import { useId, useState } from 'react';
import { normalizePhone, phoneMessage, phonePattern, validPhone } from '../../server/phone.ts';

export default function PhoneInput({
  initial = '',
  required = false,
  autoComplete = 'tel',
}: {
  initial?: string;
  required?: boolean;
  autoComplete?: 'tel' | 'off';
}) {
  const [value, setValue] = useState(() => normalizePhone(initial));
  const [touched, setTouched] = useState(!!initial);
  const [rejected, setRejected] = useState(false);
  const help = useId();
  const invalid = (value !== '' || required) && !validPhone(value);
  const message = rejected
    ? 'Số vừa nhập không hợp lệ. Hãy nhập lại đủ 10 chữ số, bắt đầu bằng 0.'
    : touched && invalid
      ? phoneMessage
      : '';
  return (
    <>
      <input
        name="phone"
        type="tel"
        autoComplete={autoComplete}
        placeholder="0901234567"
        required={required}
        pattern={phonePattern}
        title={phoneMessage}
        value={value}
        aria-invalid={!!message}
        aria-describedby={message ? help : undefined}
        onInvalid={() => setTouched(true)}
        onBlur={() => setTouched(true)}
        onKeyDown={(event) => {
          if (rejected && ['Backspace', 'Delete'].includes(event.key)) {
            event.currentTarget.setCustomValidity('');
            setRejected(false);
          }
        }}
        onChange={(event) => {
          const input = event.currentTarget;
          const next = normalizePhone(input.value);
          // Reject the entire edit instead of silently shortening a pasted number.
          const reject = !/^(?:[0-9]{0,10}|\+8?)$/.test(next);
          input.setCustomValidity(reject ? phoneMessage : '');
          setRejected(reject);
          if (!reject) setValue(next);
        }}
      />
      {message && (
        <small className="error-text" id={help} role="alert">
          {message}
        </small>
      )}
    </>
  );
}
