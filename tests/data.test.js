import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { load } from 'cheerio';
import { parseProduct, productDescription } from '../scripts/scrape-fahasa.js';

test('seed contains 100 unique real products with local covers and provenance', () => {
  const books = JSON.parse(readFileSync('data/books.json', 'utf8'));
  assert.equal(books.length, 100);
  assert.equal(new Set(books.map((b) => b.id)).size, 100);
  assert.equal(new Set(books.map((b) => b.sourceUrl)).size, 100);
  assert.equal(new Set(books.map((b) => b.category)).size, 5);
  for (const b of books) {
    assert.ok(b.title.length > 3);
    assert.ok(b.author.length > 0);
    assert.ok(b.price > 0);
    assert.ok(b.originalPrice >= b.price);
    assert.match(b.sourceUrl, /^https:\/\/www\.fahasa\.com\//);
    assert.ok(b.scrapedAt);
    assert.match(b.image, /^\/covers\//);
    assert.ok(existsSync(`public${b.image}`));
    assert.equal(typeof b.pages, 'string');
    assert.ok(b.publisher);
    assert.ok(b.format);
  }
  // Bundles at the source may omit page counts. Never manufacture missing values.
  assert.ok(books.filter((b) => b.pages).length >= 95);
});
test('scraper reads Fahasa object graph with an array of product types', () => {
  const schema = {
    '@graph': {
      '@type': ['Book', 'Product'],
      name: 'Sách kiểm thử',
      image: { url: 'https://cdn1.fahasa.com/test.jpg' },
      offers: { price: '85000' },
      author: { name: 'Tác giả' },
      additionalProperty: [
        { name: 'Mã hàng', value: '123' },
        { name: 'Số trang', value: 200 },
      ],
    },
  };
  const $ = load(
    `<script type="application/ld+json">${JSON.stringify(schema)}</script><meta name="description" content="Giới thiệu sách"><p class="old-price"><span class="price">100.000 đ</span></p>`,
  );
  const book = parseProduct($, 'https://www.fahasa.com/test.html', 'Văn học');
  assert.equal(book.id, '123');
  assert.equal(book.title, 'Sách kiểm thử');
  assert.equal(book.pages, '200');
  assert.equal(book.price, 85000);
  assert.equal(book.originalPrice, 100000);
  assert.equal(book.rating, null);
});

test('description scraper keeps the full body, short paragraphs and source formatting', () => {
  const paragraphs = Array.from({ length: 8 }, (_, index) =>
    `Đoạn ${index + 1}: ${'Nội dung giới thiệu đầy đủ. '.repeat(20)}`.trim(),
  );
  const $ = load(`<meta name="description" content="SEO excerpt">
    <div id="desc_content"><h2>Nội dung</h2><p>Đoạn ngắn.</p>
    ${paragraphs.map((paragraph) => `<p>${paragraph}</p>`).join('')}
    <ul><li>Mục <strong>quan trọng</strong></li><li>Mục tiếp theo</li></ul>
    <ol><li>Phần đầu</li><li>Phần sau</li></ol>
    <p>Lời kết.</p><script>unsafe()</script><button>Xem thêm</button></div>`);
  const description = productDescription($);
  assert.ok(description.length > 3000);
  for (const paragraph of paragraphs) assert.ok(description.includes(paragraph));
  assert.ok(description.startsWith('## Nội dung\n\nĐoạn ngắn.'));
  assert.ok(description.includes('- Mục **quan trọng**'));
  assert.ok(description.includes('2. Phần sau'));
  assert.ok(description.endsWith('Lời kết.'));
  assert.doesNotMatch(description, /SEO excerpt|unsafe|Xem thêm/);
  assert.equal(productDescription(load('<meta name="description" content="SEO excerpt">')), '');
});
