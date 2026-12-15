import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { setTimeout as pause } from 'node:timers/promises';
import sharp from 'sharp';
import { html } from './scrape-fahasa.js';
import { readCatalogAttributes } from './scrape-catalog-attributes.js';

const output = 'data/book-galleries.json';
const original = JSON.parse(await readFile('data/books.json', 'utf8'));
const expansion = JSON.parse(await readFile('data/book-expansion.json', 'utf8'));
const previous = await readFile(output, 'utf8')
  .then(JSON.parse)
  .catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return { entries: {} };
  });
const books = [
  ...new Map([...original, ...expansion.books].map((book) => [book.id, book])).values(),
];
const entries = { ...previous.entries };
const errors = [];
const fetchedAt = new Date().toISOString();
const hash = (value) => createHash('sha256').update(value).digest('hex');
const maxBytes = 28 * 1024 * 1024;
sharp.cache({ memory: 32, files: 0, items: 48 });
sharp.concurrency(2);

function publicImage(value) {
  if (!value) return null;
  const match =
    /^https:\/\/cdn\d*\.fahasa\.com\/(media\/(?:catalog\/product|flashmagazine\/images\/page_images)\/[^?#]+)(?:[?#].*)?$/i.exec(
      value.trim(),
    );
  if (!match) return null;
  const path = match[1].replace(
    /^media\/catalog\/product\/cache\/.*\/([^/]+\/[^/]+\/[^/]+)$/i,
    'media/catalog/product/$1',
  );
  if (
    path.startsWith('media/catalog/product/cache/') ||
    /\/placeholder\//i.test(path) ||
    !/\.(?:jpe?g|png|webp|avif|gif)$/i.test(path)
  )
    return null;
  return { key: path, url: 'https://cdn1.fahasa.com/' + path };
}

function galleryCandidates($) {
  const candidates = $('a.include-in-gallery, .include-in-gallery-mobile > img, #desc_content img')
    .map((_, element) => {
      const image = $(element);
      return (
        image.attr('href') || image.attr('data-full') || image.attr('data-src') || image.attr('src')
      );
    })
    .get();
  const photos = candidates.filter((url) => !url.includes('/flashmagazine/'));
  const previews = [...new Set(candidates.filter((url) => url.includes('/flashmagazine/')))];
  return [...photos, ...previews.slice(0, 12)];
}

async function loadImage(source, file, cached) {
  const saved = await readFile('public' + (cached || file)).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (saved) return { bytes: saved, image: cached || file };
  const response = await fetch(source, { signal: AbortSignal.timeout(15000) });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/'))
    throw new Error('HTTP ' + response.status);
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body.cancel();
    throw new Error('Ảnh vượt giới hạn tải');
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of Readable.fromWeb(response.body)) {
    length += chunk.byteLength;
    if (length > maxBytes) throw new Error('Ảnh vượt giới hạn tải');
    chunks.push(chunk);
  }
  const bytes = await sharp(Buffer.concat(chunks, length), { limitInputPixels: 42000000 })
    .rotate()
    .resize(1200, 1500, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 88 })
    .toBuffer();
  await writeFile('public' + file, bytes);
  return { bytes, image: file };
}

async function processBook(book) {
  const old = previous.entries[book.id];
  const saved = [...(old?.sourceUrl === book.sourceUrl ? old.images : []), ...(book.gallery || [])];
  const byPath = new Map(
    saved.flatMap((entry) => {
      const source = publicImage(entry.source);
      return source ? [[source.key, entry.image]] : [];
    }),
  );
  let candidates = [];
  let facets = old?.sourceUrl === book.sourceUrl ? old.facets : undefined;
  try {
    const $ = await html(book.sourceUrl);
    candidates = galleryCandidates($);
    facets = readCatalogAttributes($, book);
  } catch (error) {
    errors.push({ id: book.id, reason: error.message.split('\n')[0] });
  }
  const sources = new Map(
    [book.sourceImage, ...candidates, ...saved.map((entry) => entry.source)]
      .map(publicImage)
      .filter(Boolean)
      .map((source) => [source.key, source.url]),
  );
  const cover = publicImage(book.sourceImage);
  const directory = '/book-images/' + hash(book.id).slice(0, 16);
  await mkdir('public' + directory, { recursive: true });
  const seen = new Set();
  const images = [];
  for (const [key, source] of sources) {
    try {
      const file = directory + '/' + hash(source).slice(0, 12) + '.webp';
      const { bytes, image } = await loadImage(source, file, byPath.get(key));
      const fingerprint = hash(
        await sharp(bytes).rotate().resize(64, 64, { fit: 'fill' }).raw().toBuffer(),
      );
      if (!seen.has(fingerprint) && key !== cover?.key) images.push({ source, image });
      seen.add(fingerprint);
    } catch (error) {
      errors.push({ id: book.id, source, reason: error.message.split('\n')[0] });
    }
  }
  entries[book.id] = { sourceUrl: book.sourceUrl, images, facets, fetchedAt };
}

const retryIds = new Set(previous.errors?.map(({ id }) => id));
const queue = process.argv.includes('--retry') ? books.filter(({ id }) => retryIds.has(id)) : books;
let next = 0;
let complete = 0;
await Promise.all(
  Array.from({ length: 3 }, async () => {
    while (next < queue.length) {
      const book = queue[next++];
      await processBook(book);
      complete++;
      if (complete % 20 === 0) console.log('Da kiem tra album cua', complete, 'sach');
      await pause(120);
    }
  }),
);

const counts = {};
let productPhotos = 0;
let booksWithTenPhotos = 0;
let previewImages = 0;
for (const book of books) {
  const images = entries[book.id]?.images || [];
  const count = 1 + images.length;
  counts[count] = (counts[count] || 0) + 1;
  const previews = images.filter(({ source }) => source.includes('/flashmagazine/')).length;
  const photos = images.length - previews;
  previewImages += previews;
  productPhotos += photos;
  if (photos >= 9) booksWithTenPhotos++;
}
const coverage = {
  books: books.length,
  atLeastTen: books.filter(({ id }) => entries[id].images.length >= 9).length,
  additionalImages: productPhotos + previewImages,
  productPhotos,
  previewImages,
  booksWithTenPhotos,
  counts,
};
await writeFile(output + '.tmp', JSON.stringify({ entries, coverage, errors }, null, 2) + '\n');
await rename(output + '.tmp', output);
console.log(JSON.stringify({ ...coverage, errors: errors.length }));
