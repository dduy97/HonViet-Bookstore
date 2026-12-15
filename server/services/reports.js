const localDate = (value) =>
  new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });

export function salesReport(db, orders, query, now = new Date()) {
  const month = query.month;
  if (
    month !== undefined &&
    (typeof month !== 'string' || !/^(?:19|20|21)\d{2}-(?:0[1-9]|1[0-2])$/.test(month))
  )
    throw Object.assign(new Error('Tháng báo cáo không hợp lệ.'), { status: 400 });
  const length = month
    ? new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()
    : query.days === '30'
      ? 30
      : 7;
  const dates = Array.from({ length }, (_, i) =>
    month
      ? `${month}-${String(i + 1).padStart(2, '0')}`
      : localDate(new Date(now.getTime() - (length - 1 - i) * 86400000)),
  );
  const selected = new Set(dates);
  const ops = new Map(
    db
      .prepare('SELECT order_id,cost FROM order_ops')
      .all()
      .map((o) => [o.order_id, o.cost]),
  );
  const returned = new Set(
    db
      .prepare("SELECT order_id FROM order_returns WHERE state='returned'")
      .all()
      .map((r) => r.order_id),
  );
  const completed = orders.filter(
    (order) =>
      order.status === 'completed' &&
      !returned.has(order.id) &&
      selected.has(localDate(order.updated_at)),
  );
  const books = new Map(
    db
      .prepare('SELECT id,category FROM books')
      .all()
      .map((book) => [book.id, book]),
  );
  const byBook = new Map();
  const byCategory = new Map();
  for (const order of completed) {
    for (const item of JSON.parse(order.items)) {
      const category = item.category || books.get(item.bookId)?.category || 'Chưa phân loại';
      const book = byBook.get(item.bookId) || {
        id: item.bookId,
        title: item.title,
        category,
        quantity: 0,
        amount: 0,
      };
      book.quantity += item.quantity;
      book.amount += item.price * item.quantity;
      byBook.set(item.bookId, book);
      const group = byCategory.get(category) || { name: category, count: 0, amount: 0 };
      group.count += item.quantity;
      group.amount += item.price * item.quantity;
      byCategory.set(category, group);
    }
  }
  return {
    missingCosts: completed.filter((o) => ops.get(o.id) == null).length,
    grossProfit: completed.reduce(
      (s, o) => (ops.get(o.id) == null ? s : s + o.total - o.shipping - ops.get(o.id)),
      0,
    ),
    periodStart: dates[0],
    periodEnd: dates.at(-1),
    revenue: completed.reduce((sum, order) => sum + order.total, 0),
    completedOrders: completed.length,
    soldUnits: [...byBook.values()].reduce((sum, book) => sum + book.quantity, 0),
    topBooks: [...byBook.values()]
      .sort((a, b) => b.quantity - a.quantity || a.title.localeCompare(b.title, 'vi'))
      .slice(0, 10),
    categorySales: [...byCategory.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'vi'),
    ),
    days: dates.map((date) => ({
      date,
      revenue: completed
        .filter((order) => localDate(order.updated_at) === date)
        .reduce((sum, order) => sum + order.total, 0),
    })),
  };
}
