import { randomBytes, randomInt } from 'node:crypto';
import { openDatabase, initializeDatabase, transaction, toBook } from './db.js';
import { hash } from './auth.js';
import { flashSales } from './services/merchandising.js';

const db = openDatabase();
try {
  initializeDatabase(db);
  const books = db
    .prepare('SELECT * FROM books WHERE active=1 ORDER BY rowid LIMIT 24')
    .all()
    .map(toBook);
  if (books.length < 8) throw new Error('Cần ít nhất 8 đầu sách để tạo dữ liệu mẫu.');
  const result = transaction(db, () => {
    let orders = 0;
    let sales = 0;
    const now = Date.now();
    const insertOrder = db.prepare(
      'INSERT OR IGNORE INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    );
    const addDemoOrder = (id, items, created, delivered, sequence) => {
      const key = randomBytes(24).toString('hex');
      const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
      const shipping = subtotal >= 300000 ? 0 : 30000;
      const customer = {
        name: `Độc giả mẫu ${sequence + 1}`,
        phone: '0000000000',
        email: '',
        address: 'Địa chỉ giả lập',
        city: ['Hà Nội', 'Đà Nẵng', 'TP. Hồ Chí Minh'][sequence % 3],
      };
      orders += Number(
        insertOrder.run(
          id,
          null,
          hash('demo:' + key),
          key,
          hash(key),
          JSON.stringify(customer),
          JSON.stringify(items),
          subtotal,
          shipping,
          subtotal + shipping,
          'completed',
          'Dữ liệu minh họa',
          created,
          delivered,
        ).changes,
      );
    };
    for (let day = 0; day < 30; day++) {
      for (let sequence = 0; sequence < 3 + ((day * 7) % 6); sequence++) {
        const id = `DEMO-${day + 1}-${sequence + 1}`;
        const first = books[(day * 7 + sequence * 11) % books.length];
        const second = books[(day * 13 + sequence * 7 + 3) % Math.min(10, books.length)];
        const selections = first.id === second.id ? [first] : [first, second];
        const items = selections.map((book, index) => ({
          bookId: book.id,
          title: book.title,
          image: book.image,
          price: book.price,
          quantity: 1 + ((day + sequence + index) % 3),
        }));
        const delivered = new Date(now - day * 86400000 - sequence * 180000).toISOString();
        const created = new Date(Date.parse(delivered) - 3 * 86400000).toISOString();
        addDemoOrder(id, items, created, delivered, sequence);
      }
    }
    const overlaps = db.prepare(
      'SELECT 1 FROM flash_sales WHERE book_id=? AND active=1 AND starts_at < ? AND ends_at > ?',
    );
    const saleInsert = db.prepare(
      'INSERT INTO flash_sales VALUES (?,?,?,?,?,?,1) ON CONFLICT(id) DO NOTHING',
    );
    const starts = new Date(now - 60000).toISOString();
    const ends = new Date(now + 7 * 86400000).toISOString();
    for (const book of books.slice(0, 8)) {
      if (book.price < 1000 || overlaps.get(book.id, ends, starts)) continue;
      sales += Number(
        saleInsert.run(
          'demo-sale-' + book.id,
          book.id,
          Math.floor((book.price * 0.82) / 1000) * 1000 || 1,
          20,
          starts,
          ends,
        ).changes,
      );
    }
    const catalog = new Map(books.map((book) => [book.id, book]));
    const current = new Date(now).toISOString();
    for (const sale of flashSales(db)) {
      if (
        !sale.id.startsWith('demo-sale-') ||
        !sale.active ||
        !sale.book_active ||
        sale.starts_at > current ||
        sale.ends_at <= current
      )
        continue;
      const book = catalog.get(sale.book_id);
      const available = Math.min(17, sale.quota - sale.used - 1);
      if (!book || !sale.stock || available < 1) continue;
      const quantity = randomInt(Math.min(3, available), available + 1);
      addDemoOrder(
        `DEMO-FLASH-${book.id}`,
        [
          {
            bookId: book.id,
            title: book.title,
            image: book.image,
            price: sale.price,
            quantity,
            flashSaleId: sale.id,
          },
        ],
        sale.starts_at,
        current,
        0,
      );
    }
    return { orders, sales };
  });
  console.log(
    `Đã thêm ${result.orders} đơn mẫu và ${result.sales} ưu đãi. Tồn kho hiện tại được giữ nguyên.`,
  );
} finally {
  db.close();
}
