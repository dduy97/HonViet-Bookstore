const labels = {
  genre: /^(?:genres?|thể loại)$/iu,
  brand: /^thương hiệu$/iu,
  supplier: /^(?:tên )?nhà cung cấp$/iu,
  madeIn: /^(?:nơi gia công(?: & sản xuất)?|nơi sản xuất|sản xuất tại)$/iu,
  origin: /^xuất xứ(?: thương hiệu)?$/iu,
  age: /^độ tuổi$/iu,
  school: /^cấp học$/iu,
  grade: /^(?:cấp độ\/lớp|lớp)$/iu,
};

function clean(value) {
  return value.replace(/\s+/g, ' ').trim();
}

export function readCatalogAttributes($, book) {
  const facets = {};
  const rows = {};
  $('table.table-additional tr').each((_, element) => {
    const cells = $(element).children('th,td');
    if (cells.length !== 2) return;
    const label = clean(cells.eq(0).text());
    const value = clean(cells.eq(1).text());
    if (label && value && value.length <= 220) rows[label] = value;
  });
  for (const [name, pattern] of Object.entries(labels)) {
    const value = Object.entries(rows).find(([label]) => pattern.test(label))?.[1];
    if (value)
      facets[name] = ['genre', 'age', 'school', 'grade'].includes(name)
        ? value.split(/\s*[,;|]\s*/).filter(Boolean)
        : [value];
  }
  const trail = $('.breadcrumbs').first().text().split('/').map(clean).filter(Boolean);
  const categoryIndex = trail.findIndex(
    (value) => value.localeCompare(book.category, 'vi', { sensitivity: 'base' }) === 0,
  );
  if (!facets.genre && categoryIndex >= 0) {
    const terms = trail
      .slice(categoryIndex + 1)
      .filter((value) => value.length < 50 && !/\bkhác$/iu.test(value));
    if (terms.length) facets.genre = [...new Set(terms)];
  }
  const grades = [
    ...new Set(
      [...book.title.matchAll(/lớp\s+(1[012]|[1-9])(?!\d)/giu)].map((match) => Number(match[1])),
    ),
  ];
  if (!facets.grade && grades.length) facets.grade = grades.map((grade) => 'Lớp ' + grade);
  if (!facets.school && grades.length)
    facets.school = [
      ...new Set(grades.map((grade) => (grade < 6 ? 'Tiểu học' : grade < 10 ? 'THCS' : 'THPT'))),
    ];
  if (!facets.school && /mầm non/iu.test(book.title)) facets.school = ['Mầm non'];
  return facets;
}
