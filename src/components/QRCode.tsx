import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
export default function QRImage({
  value,
  label = 'Mã QR Hồn Việt',
}: {
  value: string;
  label?: string;
}) {
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    setSrc('');
    setError('');
    import('qrcode')
      .then(({ default: QRCode }) =>
        QRCode.toDataURL(value, {
          width: 360,
          margin: 4,
          errorCorrectionLevel: 'M',
          color: { dark: '#25232a', light: '#ffffff' },
        }),
      )
      .then((result) => {
        if (alive) setSrc(result);
      })
      .catch(() => {
        if (alive) setError('Không tạo được QR. Hãy tải lại trang.');
      });
    return () => {
      alive = false;
    };
  }, [value]);
  return (
    <div className="qr-image">
      {src ? (
        <>
          <img src={src} alt={label} />
          <a className="button secondary" href={src} download="hon-viet-qr.png">
            <Download size={16} />
            Lưu mã QR
          </a>
        </>
      ) : (
        <p role="status">{error || 'Đang tạo mã QR…'}</p>
      )}
    </div>
  );
}
