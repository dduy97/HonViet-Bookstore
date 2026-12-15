// Allowlisted diagnostics only: SMTP responses may contain addresses or credentials.
export function mailFailureSummary(error) {
  const codes = new Set([
    'EAUTH',
    'ECONNECTION',
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'EDNS',
    'ENOTFOUND',
    'ESOCKET',
    'ETLS',
    'EENVELOPE',
    'EMESSAGE',
    'CERT_HAS_EXPIRED',
    'DEPTH_ZERO_SELF_SIGNED_CERT',
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  ]);
  const commands = new Set([
    'CONN',
    'EHLO',
    'HELO',
    'STARTTLS',
    'AUTH PLAIN',
    'AUTH LOGIN',
    'AUTH XOAUTH2',
    'MAIL FROM',
    'RCPT TO',
    'DATA',
  ]);
  const code = codes.has(error?.code) ? error.code : 'UNKNOWN';
  const status =
    Number.isInteger(error?.responseCode) && error.responseCode >= 400 && error.responseCode <= 599
      ? error.responseCode
      : null;
  const command = commands.has(error?.command) ? error.command : null;
  let hint = 'Kiểm tra cấu hình gửi thư và thử lại sau.';
  if (code === 'EAUTH')
    hint =
      'Máy chủ thư từ chối đăng nhập. Chạy npm run smtp:setup để xác thực lại, sau đó khởi động lại API.';
  else if (
    ['ECONNECTION', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EDNS', 'ENOTFOUND'].includes(code)
  )
    hint =
      'Không kết nối được hoặc kết nối bị ngắt. Kiểm tra mạng, cổng SMTP và chạy npm run smtp:check.';
  else if (
    [
      'ETLS',
      'ESOCKET',
      'CERT_HAS_EXPIRED',
      'DEPTH_ZERO_SELF_SIGNED_CERT',
      'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
    ].includes(code)
  )
    hint =
      'Kết nối TLS gặp lỗi. Kiểm tra mạng, chứng chỉ và thời gian hệ thống; không tắt xác minh TLS.';
  else if (code === 'EENVELOPE' || command === 'RCPT TO' || command === 'MAIL FROM')
    hint =
      'Máy chủ thư từ chối người gửi hoặc người nhận. Kiểm tra SMTP_FROM và địa chỉ email nhận thư.';
  else if (code === 'EMESSAGE' || command === 'DATA')
    hint =
      'Máy chủ thư từ chối thư hoặc tạm giới hạn gửi. Kiểm tra tài khoản gửi thư và thử lại sau.';
  return `[SMTP ${[code, status, command].filter(Boolean).join(' / ')}] ${hint}`;
}
