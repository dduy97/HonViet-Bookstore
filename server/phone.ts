// The UI and the API both use the domestic form for storage and comparison.
export const phoneMessage = 'Nhập đúng 10 chữ số, bắt đầu bằng 0. Ví dụ 0901234567.';
export const phonePattern = '0[1-9][0-9]{8}';
const domesticPhone = new RegExp('^' + phonePattern + '$');

export function normalizePhone(raw: string) {
  return raw
    .trim()
    .replace(/(?<=\d)[ .-]+(?=\d)/g, '')
    .replace(/^\+84/, '0');
}

export function validPhone(phone: string) {
  return domesticPhone.test(phone);
}
