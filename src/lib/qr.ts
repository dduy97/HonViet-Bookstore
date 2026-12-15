export function qrDestination(value: string, origin: string) {
  const input = value.trim();
  if (input.length > 2048) throw new Error('Nội dung QR quá dài.');
  let url: URL;
  try {
    url = new URL(input, origin);
  } catch {
    throw new Error('Mã QR không hợp lệ.');
  }
  if (
    url.origin !== origin ||
    url.username ||
    url.password ||
    !/^\/thanh-toan-qr\/HV-[A-Z0-9-]+\/?$/.test(url.pathname)
  )
    throw new Error('Hãy chọn mã QR truy cập đơn hàng Hồn Việt.');
  const token = new URLSearchParams(url.hash.slice(1)).get('token');
  if (token && !/^(?:[a-f0-9]{64}|[A-Za-z0-9_-]{22})$/.test(token))
    throw new Error('Mã truy cập QR không hợp lệ.');
  return url.pathname + (token ? '#token=' + token : '');
}
