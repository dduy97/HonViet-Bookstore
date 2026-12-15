import { readFileSync, statSync } from 'node:fs';

const manifest = new URL('../../data/book-galleries.json', import.meta.url);
const facetNames = [
  'genre',
  'brand',
  'supplier',
  'madeIn',
  'origin',
  'age',
  'school',
  'grade',
  'publisher',
  'format',
];
let lastModified;
let entries = {};

function sourceFacets() {
  try {
    const { mtimeMs } = statSync(manifest);
    if (mtimeMs !== lastModified) {
      entries = JSON.parse(readFileSync(manifest, 'utf8')).entries || {};
      lastModified = mtimeMs;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    entries = {};
    lastModified = undefined;
  }
  return entries;
}

const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true });
const sameValue = (a, b) => collator.compare(a, b) === 0;

export function filterCatalogFacets(books, query) {
  const source = sourceFacets();
  const available = Object.fromEntries(facetNames.map((name) => [name, new Set()]));
  const filters = facetNames.flatMap((name) => {
    const raw = Array.isArray(query[name]) ? query[name] : [query[name]];
    const chosen = raw
      .filter((value) => typeof value === 'string' && value.length <= 220)
      .slice(0, 25);
    return chosen.length ? [[name, chosen]] : [];
  });
  const items = books.filter((book) => {
    const entry = source[book.id];
    const sourceValues = entry && entry.sourceUrl === book.sourceUrl ? entry.facets : undefined;
    const values = {
      ...sourceValues,
      supplier: book.supplier ? [book.supplier] : sourceValues?.supplier || [],
      publisher: [book.publisher].filter(Boolean),
      format: [book.format].filter(Boolean),
    };
    if (book.extraDetails?.['Độ Tuổi'] && !values.age) values.age = [book.extraDetails['Độ Tuổi']];
    for (const name of facetNames) {
      for (const term of values[name] || []) available[name].add(term);
    }
    return filters.every(([name, chosen]) =>
      chosen.some((term) => values[name]?.some((value) => sameValue(term, value))),
    );
  });
  const facets = Object.fromEntries(
    facetNames.map((name) => {
      const distinct = [...available[name]].sort(collator.compare);
      return [
        name,
        distinct.filter((term, index) => index === 0 || !sameValue(term, distinct[index - 1])),
      ];
    }),
  );
  return { items, facets };
}
