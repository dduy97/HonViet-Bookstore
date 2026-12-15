import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import sharp from 'sharp';

// Keep source images intact; remove the surrounding scan canvas for storefront covers.
const books = JSON.parse(await readFile('data/books.json', 'utf8'));
const entries = {};
await mkdir('public/book-covers', { recursive: true });
for (const book of books) {
  if (!book.image?.startsWith('/covers/')) continue;
  const filename = createHash('sha256').update(book.id).digest('hex').slice(0, 16) + '.webp';
  try {
    const input = await readFile('public' + book.image);
    const trimmed = await sharp(input).trim({ background: '#ffffff', threshold: 22 }).toBuffer();
    const metadata = await sharp(trimmed).metadata();
    // Guard against trimming white book jackets down to a tiny piece of printed text.
    const original = await sharp(input).metadata();
    const safe = metadata.height > original.height * 0.45 && metadata.width > original.width * 0.2;
    await sharp(safe ? trimmed : input)
      .resize(900, 1200, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 92 })
      .toFile('public/book-covers/' + filename);
    entries[book.id] = { original: book.image, image: '/book-covers/' + filename };
  } catch (error) {
    console.error(book.id, error.message);
  }
}
await writeFile('data/book-covers.json', JSON.stringify({ entries }, null, 2) + '\n');
console.log('Prepared', Object.keys(entries).length, 'cropped covers');
