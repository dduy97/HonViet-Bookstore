import { useId, useState } from 'react';

interface CountedTextareaProps {
  label: string;
  name: string;
  minLength: number;
  maxLength: number;
  rows: number;
  initialValue?: string;
  disabled?: boolean;
}

export default function CountedTextarea({
  label,
  initialValue = '',
  ...props
}: CountedTextareaProps) {
  const [value, setValue] = useState(initialValue);
  const counterId = useId();
  return (
    <>
      <label>
        {label}
        <textarea
          {...props}
          required
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-describedby={counterId}
        />
      </label>
      <small id={counterId} className="context-note" style={{ textAlign: 'right' }}>
        {value.length}/{props.maxLength} ký tự
      </small>
    </>
  );
}
