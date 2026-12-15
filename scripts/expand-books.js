import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import sharp from 'sharp';
import categories from '../data/book-categories.json' with { type: 'json' };
import { html, parseProduct } from './scrape-fahasa.js';

const origin = 'https://www.fahasa.com';
const directoryUrl = origin + '/sach-trong-nuoc.html';
const manifest = 'data/book-expansion.json';
const target = 200;
const concurrency = 5;
const cdn = /^https:\/\/cdn\d*\.fahasa\.com\/media\/catalog\/product\//i;
const errorText = (error) => error.message.split(/\r?\n/)[0].slice(0, 250);
const keyFor = (value, length) => createHash('sha256').update(value).digest('hex').slice(0, length);

async function mapWithLimit(values, worker) {
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, values.length) }, async () => {
      while (cursor < values.length) {
        const item = values[cursor++];
        await worker(item);
      }
    }),
  );
}

function productUrls($) {
  const urls = new Set();
  $('[class*="product-name"] a[href]').each((_, entry) => {
    const url = new URL($(entry).attr('href'), origin);
    if (url.origin !== origin || !/^\/[\w%-]+\.html$/i.test(url.pathname)) return;
    urls.add(url.origin + url.pathname);
  });
  return [...urls];
}

function purchaseImageUrls($, cover) {
  const gallery = $('a.include-in-gallery[href], .include-in-gallery-mobile img')
    .map(
      (_, element) =>
        $(element).attr('href') || $(element).attr('data-src') || $(element).attr('src'),
    )
    .get();
  return [
    ...new Set(
      [cover, ...gallery]
        .filter((value) => typeof value === 'string')
        .map((value) => value.split('?')[0])
        .filter((value) => cdn.test(value)),
    ),
  ];
}

async function fetchImage(source) {
  const response = await fetch(source, { signal: AbortSignal.timeout(12000) });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/'))
    throw new Error('Ảnh nguồn trả về HTTP ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > 10_000_000) throw new Error('Ảnh vượt giới hạn kích thước.');
  return bytes;
}

async function saveCover(source, filename) {
  const input = await fetchImage(source);
  const original = sharp(input, { limitInputPixels: 24_000_000 });
  const { width, height } = await original.metadata();
  if (width < 80 || height < 80) throw new Error('Ảnh nguồn quá nhỏ.');
  const trimmed = await original
    .clone()
    .rotate()
    .trim({
      background: '#ffffff',
      threshold: 16,
    })
    .toBuffer({ resolveWithObject: true })
    .catch(() => null);
  const preservesCover =
    trimmed && trimmed.info.height > height * 0.52 && trimmed.info.width > width * 0.38;
  await sharp(preservesCover ? trimmed.data : input, { limitInputPixels: 24_000_000 })
    .resize(800, 1000, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 88 })
    .toFile(filename);
}

async function saveGallery(sources, bookId, errors) {
  if (!sources.length) return [];
  const folder = '/book-images/' + keyFor(bookId, 16);
  const gallery = [];
  const bytesSeen = new Set();
  await mkdir('public' + folder, { recursive: true });
  for (const source of sources) {
    if (gallery.length >= 2) break;
    try {
      const bytes = await sharp(await fetchImage(source), { limitInputPixels: 24_000_000 })
        .rotate()
        .resize(1000, 1200, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 84 })
        .toBuffer();
      const signature = createHash('sha256').update(bytes).digest('hex');
      if (bytesSeen.has(signature)) continue;
      bytesSeen.add(signature);
      const image = folder + '/' + keyFor(source, 12) + '.webp';
      await writeFile('public' + image, bytes);
      gallery.push({ image, source });
    } catch (error) {
      errors.push({ id: bookId, image: source, reason: errorText(error) });
    }
  }
  return gallery;
}

async function crawl() {
  if (existsSync(manifest)) {
    const { books } = JSON.parse(await readFile(manifest, 'utf8'));
    if (books.length === target) {
      console.log(`Đã có ${target} sách trong ${manifest}.`);
      return;
    }
    throw new Error('Tệp mở rộng đã tồn tại với số lượng khác. Kiểm tra tệp trước khi chạy lại.');
  }

  const base = JSON.parse(await readFile('data/books.json', 'utf8'));
  const ids = new Set(base.map(({ id }) => id));
  const usedUrls = new Set(base.map(({ sourceUrl }) => sourceUrl));
  const errors = [];
  let collected = 0;
  await mkdir('public/covers', { recursive: true });

  const buckets = categories.map((category) => ({ ...category, urls: [], books: [], cursor: 0 }));
  await mapWithLimit(buckets, async (bucket) => {
    const url = origin + '/sach-trong-nuoc/' + bucket.slug + '.html?limit=48';
    try {
      bucket.urls = productUrls(await html(url)).filter((product) => !usedUrls.has(product));
      console.log(`${bucket.name}: ${bucket.urls.length} sản phẩm ứng viên.`);
    } catch (error) {
      errors.push({ category: bucket.name, url, reason: errorText(error) });
    }
  });

  async function collect(bucket, count) {
    while (bucket.books.length < count && bucket.cursor < bucket.urls.length) {
      const url = bucket.urls[bucket.cursor++];
      if (usedUrls.has(url)) continue;
      let reservedId;
      try {
        const $ = await html(url);
        const book = parseProduct($, url, bucket.name);
        if (ids.has(book.id) || usedUrls.has(url)) continue;
        if (!Number.isSafeInteger(book.price) || book.price < 1)
          throw new Error('Giá sản phẩm không hợp lệ.');

        ids.add(book.id);
        usedUrls.add(url);
        reservedId = book.id;
        const [cover, ...additional] = purchaseImageUrls($, book.image);
        if (!cover) throw new Error('Không tìm thấy bìa công khai từ nguồn.');
        const name = 'fahasa-' + keyFor(book.id, 22) + '.webp';
        const image = '/covers/' + name;
        await saveCover(cover, 'public' + image);
        book.sourceImage = cover;
        book.image = image;
        book.displayImage = image;
        book.gallery = await saveGallery(additional, book.id, errors);
        bucket.books.push(book);
        collected++;
        if (collected % 10 === 0) console.log(`Đã lưu ${collected}/${target} sách mới.`);
      } catch (error) {
        if (reservedId) {
          ids.delete(reservedId);
          usedUrls.delete(url);
        }
        errors.push({ category: bucket.name, url, reason: errorText(error) });
      } finally {
        await pause(100);
      }
    }
  }

  const quota = Math.floor(target / buckets.length);
  await mapWithLimit(
    [...buckets].sort((a, b) => a.urls.length - b.urls.length),
    (bucket) => collect(bucket, quota),
  );
  while (collected < target) {
    const remaining = buckets
      .filter((bucket) => bucket.cursor < bucket.urls.length)
      .sort((a, b) => a.books.length - b.books.length)
      .slice(0, Math.min(concurrency, target - collected));
    if (!remaining.length) break;
    await mapWithLimit(remaining, (bucket) => collect(bucket, bucket.books.length + 1));
  }

  if (collected !== target || buckets.some((bucket) => !bucket.books.length)) {
    console.error(errors.slice(0, 15));
    throw new Error(
      `Chưa đủ dữ liệu: ${collected}/${target} sách, ${buckets.filter(({ books }) => books.length).length}/${buckets.length} nhóm.`,
    );
  }

  const counts = Object.fromEntries(buckets.map(({ name, books }) => [name, books.length]));
  const books = buckets.flatMap((bucket) => bucket.books);
  await writeFile(
    manifest + '.tmp',
    JSON.stringify(
      {
        source: directoryUrl,
        collectedAt: new Date().toISOString(),
        counts,
        books,
        errors,
        notes: 'Giá và ảnh lấy từ trang công khai. Tồn kho là dữ liệu khởi tạo nội bộ.',
      },
      null,
      2,
    ) + '\n',
  );
  await rename(manifest + '.tmp', manifest);
  console.log(
    `Lưu ${books.length} sách thuộc ${buckets.length} nhóm; ${books.reduce((total, book) => total + book.gallery.length, 0)} ảnh album bổ sung.`,
  );
}

await crawl();
