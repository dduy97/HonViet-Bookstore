export function deliveryOptions(subtotal, city = '') {
  const local = /^(ha noi|(?:tp\.?\s*|thanh pho )?(?:ho chi minh|hcm))$/i.test(
    city
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .trim(),
  );
  return [
    {
      id: 'standard',
      label: 'Giao tiêu chuẩn',
      price: subtotal >= 300000 ? 0 : 30000,
      eta: local ? '2–3 ngày làm việc' : '3–5 ngày làm việc',
    },
    ...(local
      ? [{ id: 'express', label: 'Giao ưu tiên', price: 49000, eta: '1–2 ngày làm việc' }]
      : []),
  ];
}

export function listCoupons(db, userId = null) {
  return db
    .prepare(
      `
    SELECT c.*, COALESCE(r.scope,CASE WHEN c.code IN ('HONVIET10','GIAOSACH') THEN 'public' ELSE 'private' END) AS scope,r.per_user,r.recipient,(SELECT COUNT(*) FROM order_terms t JOIN orders o ON o.id=t.order_id WHERE o.user_id=? AND t.coupon_code=c.code AND o.status <> 'cancelled') AS customer_used,(SELECT COUNT(*) FROM order_terms t JOIN orders o ON o.id=t.order_id
        WHERE t.coupon_code=c.code AND o.status <> 'cancelled') AS used
    FROM coupons c LEFT JOIN coupon_rules r ON r.code=c.code ORDER BY c.code
  `,
    )
    .all(userId);
}

export function publicCoupons(db, now = new Date().toISOString(), userId = null) {
  return listCoupons(db, userId)
    .filter(
      (coupon) =>
        (coupon.scope === 'public' ||
          (coupon.scope === 'personal' && userId && coupon.recipient === userId)) &&
        (!coupon.per_user || (userId && coupon.customer_used < coupon.per_user)) &&
        coupon.active &&
        coupon.used < coupon.usage_limit &&
        coupon.starts_at <= now &&
        (!coupon.ends_at || coupon.ends_at > now),
    )
    .map(({ code, kind, value, minimum, ends_at }) => ({
      code,
      kind,
      value,
      minimum,
      endsAt: ends_at,
    }));
}

export function priceSummary(db, input, now, userId = null) {
  return calculateTotals(input, input.couponCode ? listCoupons(db, userId) : [], now, userId);
}

export function calculateTotals(
  { subtotal, couponCode, city, deliveryMethod },
  coupons,
  now,
  userId = null,
) {
  const deliveries = deliveryOptions(subtotal, city);
  const delivery = deliveries.find((option) => option.id === (deliveryMethod || 'standard'));
  if (!delivery)
    throw Object.assign(new Error('Phương thức giao hàng không khả dụng tại địa chỉ này.'), {
      status: 400,
    });
  let discount = 0;
  let shipping = delivery.price;
  let applied = null;
  if (couponCode) {
    const coupon = coupons.find((row) => row.code === couponCode);
    const invalid = (message) => {
      throw Object.assign(new Error(message), { status: 409 });
    };
    if (!coupon?.active || coupon.starts_at > now || (coupon.ends_at && coupon.ends_at <= now))
      invalid('Mã giảm giá không hợp lệ hoặc đã hết hiệu lực.');
    if (coupon.scope === 'personal' && (!userId || userId !== coupon.recipient))
      invalid('Mã ưu đãi không áp dụng cho tài khoản này.');
    if (coupon.per_user && !userId) invalid('Vui lòng đăng nhập để sử dụng mã này.');
    if (coupon.per_user && coupon.customer_used >= coupon.per_user)
      invalid('Bạn đã sử dụng hết lượt ưu đãi của tài khoản.');
    if (coupon.used >= coupon.usage_limit) invalid('Mã giảm giá đã hết lượt sử dụng.');
    if (subtotal < coupon.minimum)
      invalid(
        'Đơn cần tối thiểu ' +
          coupon.minimum.toLocaleString('vi-VN') +
          ' ₫ tiền sách để áp dụng mã.',
      );
    if (coupon.kind === 'shipping') {
      if (!shipping) invalid('Phương thức giao hàng đã miễn phí.');
      shipping = 0;
    } else {
      discount = Math.min(
        subtotal,
        coupon.kind === 'percent' ? Math.floor((subtotal * coupon.value) / 100) : coupon.value,
      );
    }
    applied = coupon.code;
  }
  return {
    subtotal,
    shipping,
    discount,
    total: subtotal - discount + shipping,
    delivery,
    deliveries,
    couponCode: applied,
  };
}
