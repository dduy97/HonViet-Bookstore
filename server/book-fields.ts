// Shared by the admin form and the API. Bibliographic fields are stored as strings.
export const bookNumbers = {
  price: { label: 'Giá bán', min: 1, max: 100000000 },
  originalPrice: { label: 'Giá bìa', min: 1, max: 100000000 },
  cost: { label: 'Giá nhập', min: 0, max: 100000000 },
  threshold: { label: 'Ngưỡng tồn kho', min: 1, max: 100000 },
  pages: { label: 'Số trang', min: 1, max: 100000 },
  weight: { label: 'Trọng lượng (g)', min: 1, max: 1000000 },
};
export type BookNumber = keyof typeof bookNumbers;

export function numberError(field: BookNumber, value: string) {
  const { label, min, max } = bookNumbers[field];
  if (!/^[0-9]{1,10}$/.test(value) || Number(value) < min || Number(value) > max)
    return label + ' phải là số nguyên từ ' + min + ' đến ' + max.toLocaleString('vi-VN') + '.';
  return '';
}

export function validPublicationYear(value: string) {
  return (
    /^(?:(?:0[1-9]|1[0-2])\/)?[1-9]\d{3}$/.test(value) &&
    Number(value.slice(-4)) <= new Date().getFullYear() + 1
  );
}

export function validDimensions(value: string) {
  const parts = value.replace(/\s*(cm|mm)$/i, '').split(/\s*[x×]\s*/i);
  return (
    (parts.length === 2 || parts.length === 3) &&
    parts.every((part) => /^\d+(?:[.,]\d+)?$/.test(part) && Number(part.replace(',', '.')) > 0)
  );
}
