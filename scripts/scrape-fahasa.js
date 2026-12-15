/** Public product metadata only. No login, CAPTCHA bypass or private endpoints. */
import { load } from 'cheerio';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const target = Number(process.env.SCRAPE_LIMIT || 100);
const headers = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html',
  'Accept-Language': 'vi,en;q=0.9',
};
const categories = [
  ['Văn học', 'van-hoc-trong-nuoc'],
  ['Tâm lý & Kỹ năng sống', 'tam-ly-ky-nang-song'],
  ['Kinh tế', 'kinh-te-chinh-tri-phap-ly'],
  ['Thiếu nhi', 'thieu-nhi'],
  ['Tiểu sử & Hồi ký', 'tieu-su-hoi-ky'],
];
const text = (value) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
const money = (value) => Number(String(value || '').replace(/[^\d]/g, ''));
export async function html(url) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
  if (response.status === 403) {
    const { stdout } = await execFileAsync(
      'python',
      [path.join(ROOT, 'scripts/http-fetch.py'), url],
      { encoding: 'buffer', maxBuffer: 8000000, timeout: 40000 },
    );
    return load(stdout.toString('utf8'));
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
  return load(await response.text());
}

export function parseProduct($, url, category) {
  let schema;
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const value = JSON.parse($(el).text());
      const graph = value['@graph'];
      const items = Array.isArray(value)
        ? value
        : graph
          ? Array.isArray(graph)
            ? graph
            : [graph]
          : [value];
      schema ||= items.find((x) =>
        (Array.isArray(x['@type']) ? x['@type'] : [x['@type']]).some((t) =>
          ['Book', 'Product'].includes(t),
        ),
      );
    } catch {
      /* Non-product markup is ignored. */
    }
  });
  const properties = {};
  for (const prop of schema?.additionalProperty || [])
    properties[text(prop.name)] = text(prop.value);
  $('table tr').each((_, el) => {
    const cells = $(el).find('th,td');
    if (cells.length === 2) properties[text(cells.eq(0).text())] ||= text(cells.eq(1).text());
  });
  const title = text(schema?.name || $('h1').first().text());
  const image =
    schema?.image?.url ||
    (Array.isArray(schema?.image) ? schema.image[0] : schema?.image) ||
    $('meta[property="og:image"]').attr('content');
  const offer = Array.isArray(schema?.offers) ? schema.offers[0] : schema?.offers;
  const price =
    Number(offer?.price) ||
    money($('.special-price .price').first().text()) ||
    money($('.regular-price .price').first().text());
  const originalPrice = money($('.old-price .price').first().text()) || price;
  if (!title || !image || !price) throw new Error(`Missing required metadata: ${url}`);
  const sku = properties['Mã hàng'] || String(schema?.sku || '');
  const description = productDescription($);
  const extraDetails = Object.fromEntries(
    Object.entries(properties).filter(
      ([label, value]) =>
        /^(Độ Tuổi|ISBN|Minh Họa|Khổ Sách|Thể Loại|Phiên Bản)$/iu.test(label) && value,
    ),
  );
  return {
    id: sku || new URL(url).pathname.replace(/\.html$/, '').slice(1),
    sku,
    title,
    slug: new URL(url).pathname.replace(/\.html$/, '').slice(1),
    category,
    author: properties['Tác giả'] || schema?.author?.name || '',
    translator: properties['Người Dịch'] || properties['Người dịch'] || '',
    publisher: properties.NXB || '',
    supplier: properties['Tên Nhà Cung Cấp'] || '',
    publicationYear: properties['Năm XB'] || '',
    pages: properties['Số trang'] || '',
    weight: properties['Trọng lượng (gr)'] || '',
    dimensions: properties['Kích Thước Bao Bì'] || '',
    format: properties['Hình thức'] || '',
    language: properties['Ngôn Ngữ'] || '',
    price,
    originalPrice: Math.max(price, originalPrice),
    image,
    description,
    extraDetails,
    rating: schema?.aggregateRating ? Number(schema.aggregateRating.ratingValue) : null,
    reviewCount: Number(schema?.aggregateRating?.reviewCount || 0),
    sourceUrl: url,
    scrapedAt: new Date().toISOString(),
    stock: 30,
    active: true,
    featured: false,
  };
}

export function productDescription($) {
  const root = $('#desc_content').first().clone();
  root.find('script,style,iframe,button,.read-more,.show-more').remove();
  root.find('br').replaceWith('\n');
  root.find('strong,b').each((_, element) => {
    const value = text($(element).text());
    $(element).replaceWith($('<span>').text(value ? '**' + value + '**' : ''));
  });
  root.find('h1,h2,h3,h4,h5,h6').each((_, element) => {
    $(element).replaceWith($('<span>').text('\n\n## ' + text($(element).text()) + '\n\n'));
  });
  root.find('li').each((_, element) => {
    const item = $(element);
    const marker = item.parent().is('ol') ? String(item.index() + 1) + '. ' : '- ';
    item.prepend('\n' + marker);
    item.append('\n');
  });
  root.find('p,div,ul,ol,blockquote,tr').each((_, element) => {
    $(element).prepend('\n\n').append('\n\n');
  });
  return root.text().split(/\r?\n/).map(text).filter(Boolean).join('\n\n');
}

async function main() {
  await mkdir(path.join(ROOT, 'data'), { recursive: true });
  await mkdir(path.join(ROOT, 'public/covers'), { recursive: true });
  const candidates = new Map();
  const failures = [];
  for (const [category, slug] of categories) {
    try {
      const $ = await html(`https://www.fahasa.com/sach-trong-nuoc/${slug}.html?limit=48`);
      $('[class*="product-name"] a').each((_, el) => {
        const url = $(el).attr('href');
        if (
          url?.startsWith('https://www.fahasa.com/') &&
          url.endsWith('.html') &&
          !new URL(url).pathname.startsWith('/series') &&
          !candidates.has(url)
        )
          candidates.set(url, category);
      });
      console.log(`${category}: ${candidates.size} candidate URLs total`);
    } catch (error) {
      failures.push({ category, error: error.message });
      console.warn(category, error.message);
    }
    await delay(400);
  }
  const books = [];
  // Round-robin categories so the first 100 contain a useful mix.
  const buckets = categories.map(([name]) => [...candidates].filter(([, cat]) => cat === name));
  const queue = [];
  while (buckets.some((x) => x.length))
    for (const bucket of buckets) if (bucket.length) queue.push(bucket.shift());
  for (const [url, category] of queue) {
    if (books.length >= target) break;
    try {
      const book = parseProduct(await html(url), url, category);
      if (books.some((b) => b.id === book.id)) continue;
      try {
        const image = await fetch(book.image, { headers, signal: AbortSignal.timeout(20000) });
        if (!image.ok || !image.headers.get('content-type')?.startsWith('image/'))
          throw new Error('Image unavailable');
        const extension = image.headers.get('content-type').includes('png')
          ? 'png'
          : image.headers.get('content-type').includes('webp')
            ? 'webp'
            : 'jpg';
        const filename = `${book.id.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 100)}.${extension}`;
        await writeFile(
          path.join(ROOT, 'public/covers', filename),
          Buffer.from(await image.arrayBuffer()),
        );
        book.sourceImage = book.image;
        book.image = `/covers/${filename}`;
      } catch (error) {
        failures.push({ url, image: true, error: error.message });
      }
      book.featured = books.length < 10;
      books.push(book);
      console.log(`[${books.length}/${target}] ${book.title}`);
    } catch (error) {
      failures.push({ url, error: error.message });
      console.warn(error.message);
    }
    await delay(350);
  }
  if (!books.length) throw new Error('No books collected; existing dataset was preserved.');
  await writeFile(path.join(ROOT, 'data/books.json'), JSON.stringify(books, null, 2));
  const missingFields = books
    .map((book) => ({
      id: book.id,
      fields: [
        'author',
        'publisher',
        'supplier',
        'publicationYear',
        'pages',
        'dimensions',
        'format',
        'language',
      ].filter((field) => !book[field]),
    }))
    .filter((book) => book.fields.length);
  await writeFile(
    path.join(ROOT, 'data/scrape-report.json'),
    JSON.stringify(
      {
        collectedAt: new Date().toISOString(),
        count: books.length,
        target,
        categories,
        failures,
        missingFields,
        notes:
          'stock=30 is local seed inventory, not Fahasa inventory. Descriptions are public excerpts; missing fields are empty.',
      },
      null,
      2,
    ),
  );
  console.log(`Saved ${books.length} products. Review data/scrape-report.json.`);
  if (books.length < target) process.exitCode = 1;
}
if (process.argv[1]?.endsWith('scrape-fahasa.js'))
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
