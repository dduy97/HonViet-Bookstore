import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, ImagePlus, ScanLine, Square } from 'lucide-react';
import type { IScannerControls } from '@zxing/browser';
import { Modal } from './ui';
import { qrDestination } from '../lib/qr';

export default function QRScanner({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const video = useRef<HTMLVideoElement>(null);
  const controls = useRef<IScannerControls | null>(null);
  const generation = useRef(0);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const stop = () => {
    generation.current++;
    controls.current?.stop();
    controls.current = null;
    const stream = video.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((track) => track.stop());
    if (video.current) video.current.srcObject = null;
    setCamera(false);
    setBusy(false);
  };
  useEffect(
    () => () => {
      generation.current++;
      controls.current?.stop();
    },
    [],
  );
  const open = (value: string) => {
    const destination = qrDestination(value, window.location.origin);
    stop();
    onClose();
    navigate(destination);
  };
  const start = async () => {
    stop();
    setError('');
    setBusy(true);
    const run = ++generation.current;
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw new Error('Camera cần HTTPS hoặc localhost. Bạn vẫn có thể chọn ảnh QR.');
      const { BrowserQRCodeReader } = await import('@zxing/browser');
      if (run !== generation.current || !video.current) return;
      const reader = new BrowserQRCodeReader();
      const handle = await reader.decodeFromConstraints(
        { audio: false, video: { facingMode: { ideal: 'environment' } } },
        video.current,
        (result, _error, handle) => {
          if (!result || run !== generation.current) return;
          try {
            open(result.getText());
            handle.stop();
          } catch (failure) {
            setError((failure as Error).message);
          }
        },
      );
      if (run !== generation.current) {
        handle.stop();
        return;
      }
      controls.current = handle;
      setCamera(true);
    } catch (failure) {
      if (run === generation.current)
        setError(
          (failure as Error).name === 'NotAllowedError'
            ? 'Bạn chưa cho phép camera. Hãy cấp quyền hoặc chọn ảnh QR.'
            : (failure as Error).message,
        );
    } finally {
      if (run === generation.current) setBusy(false);
    }
  };
  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    stop();
    setError('');
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 10 * 1024 * 1024) {
      setError('Chọn ảnh PNG, JPG hoặc WebP dưới 10 MB.');
      return;
    }
    setBusy(true);
    const run = ++generation.current;
    const url = URL.createObjectURL(file);
    try {
      const { BrowserQRCodeReader } = await import('@zxing/browser');
      const result = await new BrowserQRCodeReader().decodeFromImageUrl(url);
      if (run === generation.current) open(result.getText());
    } catch (failure) {
      if (run === generation.current)
        setError(
          (failure as Error).message?.startsWith('Hãy chọn')
            ? (failure as Error).message
            : 'Chưa đọc được mã. Hãy chọn ảnh rõ nét, chứa trọn QR và viền trắng.',
        );
    } finally {
      URL.revokeObjectURL(url);
      if (run === generation.current) setBusy(false);
    }
  };
  return (
    <Modal
      title="Quét QR đơn hàng"
      onClose={() => {
        stop();
        onClose();
      }}
    >
      <div className="qr-scanner">
        <div className="scanner-viewport">
          <video ref={video} muted playsInline />
          {!camera && !busy && (
            <div>
              <ScanLine size={54} />
              <p>Đưa mã QR đơn hàng vào khung hình</p>
            </div>
          )}
          <span className="scan-frame" />
        </div>
        <p>
          Quét mã truy cập riêng trên đơn hàng để xem thanh toán. Dùng ứng dụng ngân hàng để quét mã
          chuyển khoản.
        </p>
        <div className="profile-actions">
          <button className="button primary" disabled={busy} onClick={camera ? stop : start}>
            {camera ? <Square size={17} /> : <Camera size={17} />}{' '}
            {busy ? 'Đang mở…' : camera ? 'Dừng camera' : 'Bật camera'}
          </button>
          <label className="button secondary">
            <ImagePlus size={17} />
            Chọn ảnh QR
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              disabled={busy}
              onChange={upload}
            />
          </label>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
