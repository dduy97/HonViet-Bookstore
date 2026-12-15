import { readFile, writeFile, rename } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { html, parseProduct } from './scrape-fahasa.js';

const filename = 'data/book-enrichment.json';
const previous = await readFile(filename, 'utf8')
  .then(JSON.parse)
  .catch((error) => {
    if (error.code === 'ENOENT') return { entries: {} };
    throw error;
  });
const seed = JSON.parse(await readFile('data/books.json', 'utf8'));
const expansion = await readFile('data/book-expansion.json', 'utf8')
  .then(JSON.parse)
  .catch((error) => {
    if (error.code === 'ENOENT') return { books: [] };
    throw error;
  });
const books = [...seed, ...expansion.books];
const entries = {};
const failures = [];
let cursor = 0;
async function collect(book) {
  try {
    const fresh = parseProduct(await html(book.sourceUrl), book.sourceUrl, book.category);
    if (fresh.id !== book.id && fresh.slug !== book.slug) throw new Error('Sản phẩm nguồn đã đổi.');
    const old = previous.entries[book.id];
    const content = fresh.description.replace(/\*\*|^#{1,3}\s/gm, '').trim();
    if (content.length <= fresh.title.length + 35)
      throw new Error('Nguồn chỉ có tên sách hoặc chưa có mô tả nội dung.');
    entries[book.id] = {
      sourceUrl: book.sourceUrl,
      description: fresh.description,
      extraDetails: fresh.extraDetails,
      enrichedAt: fresh.scrapedAt,
      descriptionOrigin: 'source',
      descriptionComplete: true,
      replacesDescriptions: [
        ...new Set(
          [
            book.description ?? '',
            old?.description,
            old?.replacesDescription,
            ...(old?.replacesDescriptions ?? []),
          ].filter((value) => typeof value === 'string'),
        ),
      ],
    };
    if (Object.keys(entries).length % 20 === 0)
      console.log('Enriched', Object.keys(entries).length);
  } catch (error) {
    failures.push({ id: book.id, reason: error.message.split('\n')[0] });
    if (previous.entries[book.id]) {
      previous.entries[book.id].descriptionComplete = false;
      previous.entries[book.id].lastFetchIssue = error.message.split('\n')[0];
    }
  }
  await pause(250);
}
await Promise.all(
  Array.from({ length: 3 }, async () => {
    while (cursor < books.length) await collect(books[cursor++]);
  }),
);
if (books.length > 0 && !Object.keys(entries).length)
  throw new Error('Không lấy được dữ liệu bổ sung.');
await writeFile(
  filename + '.tmp',
  JSON.stringify({ entries: { ...previous.entries, ...entries }, failures }, null, 2) + '\n',
);
await rename(filename + '.tmp', filename);
console.log('Descriptions collected:', Object.keys(entries).length, 'Failed:', failures.length);
