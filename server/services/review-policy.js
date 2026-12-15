// Match whole phrases, including accentless text, zero-width characters and
// punctuation/spacing inserted between letters. Low ratings are never filtered.
const normalize = (value) =>
  value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .replace(/đ/g, 'd')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const phrases = [
  'địt mẹ',
  'đụ má',
  'đồ ngu',
  'con đĩ',
  'giết mày',
  'đánh chết mày',
  'địt con mẹ',
  'đụ mẹ',
  'cút mẹ',
  'vãi lồn',
  'cái lồn',
  'bú cặc',
  'đồ chó',
  'đm',
  'đcm',
  'dmm',
  'vcl',
  'fuck you',
  'motherfucker',
  'kill yourself',
];

export function reviewTextReasons(body) {
  // Keep distinct Vietnamese words apart before matching unaccented variants.
  const words = body
    .normalize('NFC')
    .toLowerCase()
    .replace(/\p{Cf}/gu, '')
    .replace(/(?<![\p{L}\p{N}])con\s+đi(?![\p{L}\p{N}])/gu, ' ')
    .replace(/(?<![\p{L}\p{N}])(?:đồ|đội)\s+(?:ngũ|ngủ)(?![\p{L}\p{N}])/gu, ' ');
  const text = ' ' + normalize(words) + ' ';
  return [...phrases, ...(process.env.REVIEW_FLAG_PHRASES || '').split(',')].some((phrase) => {
    const words = normalize(phrase).split(' ').filter(Boolean);
    if (!words.length) return false;
    const pattern = words.map((word) => [...word].join('\\s*')).join('\\s*');
    return new RegExp('(?:^|\\s)' + pattern + '(?=\\s|$)', 'u').test(text);
  })
    ? ['Nhận xét có từ ngữ xúc phạm hoặc nhạy cảm. Vui lòng chỉnh sửa rồi gửi lại.']
    : [];
}

export function hasPurchasedBook(db, userId, bookId) {
  if (!userId) return false;
  return !!db
    .prepare(
      `SELECT 1 FROM orders o, json_each(o.items) item
    WHERE o.user_id=? AND o.status='completed' AND o.id NOT LIKE 'DEMO-%' AND NOT EXISTS(SELECT 1 FROM order_returns r WHERE r.order_id=o.id AND r.state='returned')
      AND json_extract(item.value,'$.bookId')=? AND json_extract(item.value,'$.quantity')>0 LIMIT 1`,
    )
    .get(userId, bookId);
}
