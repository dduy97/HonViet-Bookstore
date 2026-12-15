import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const cream = '#fff1db';
const scale = 0.158;
const stepX = 1570;
const screenWidth = 1440;
const escape = (value) =>
  String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

function wireframe(id, title, kind) {
  const nodes = [];
  const rect = (name, x, y, w, h, fill = '#eeeeee', border = '#c8cbcf') =>
    nodes.push({ type: 'rect', name, x, y, w, h, fill, border, borderWidth: 2, radius: 10 });
  const label = (text, x, y, size = 27, color = '#51535b') =>
    nodes.push({ type: 'text', name: text, text, x, y, size, weight: 650, color, font: 'Inter' });
  rect('Đầu trang', 30, 30, 1380, 90, '#fff');
  label('Hồn Việt', 50, 57, 34, '#b91f31');
  rect('Tìm sách', 325, 48, 610, 55, '#fafafa');
  label('Tìm sách theo tên, tác giả, ISBN', 345, 64, 23);
  label('Quét QR   ·   Giỏ hàng   ·   Tài khoản', 972, 66, 22);
  if (kind === 'home') {
    label('Kệ sách tuyển chọn', 45, 156, 36);
    label('Bộ lọc thể loại', 1010, 166);
    rect('Khung kệ sách', 30, 230, 1380, 500, '#f6f6f6');
    for (let i = 0; i < 15; i++) rect('Gáy sách', 70 + i * 85, 300, 64, 310, '#d4d6d9');
    label('Thông tin sách đang chọn', 510, 657, 26);
    label('Flash Sale', 43, 770, 35);
    label('Danh mục sách', 43, 1220, 35);
    for (let i = 0; i < 8; i++) {
      rect('Ảnh danh mục', 45 + i * 172, 1290, 128, 148);
      label('Tên danh mục', 44 + i * 172, 1450, 18);
    }
    label('Sách bán chạy', 43, 1540, 35);
    for (const y of [831, 1596]) cards(rect, label, 42, y, 5, 264);
  } else {
    label('Sách tiếng Việt', 365, 153, 36);
    rect('Bộ lọc', 32, 190, 295, 1450, '#f7f7f7');
    for (const [i, title] of [
      'Danh mục sách',
      'Khoảng giá',
      'Thể loại',
      'Nhà cung cấp',
      'Độ tuổi',
    ].entries()) {
      label(title, 52, 224 + i * 265);
      for (let j = 0; j < 4; j++) {
        rect('Ô lựa chọn', 55, 283 + i * 265 + j * 39, 18, 18, '#fff');
        rect('Nhãn bộ lọc', 90, 286 + i * 265 + j * 39, 175, 13, '#d7d8da', '#d7d8da');
      }
    }
    rect('Sắp xếp', 363, 219, 1036, 64, '#f7f7f7');
    label('Tìm kiếm trong danh mục  /  Sắp xếp', 389, 238, 24);
    for (const y of [315, 700, 1085]) cards(rect, label, 363, y, 4, 258);
    label('Chuyển trang', 775, 1535, 24);
  }
  const bottom = kind === 'home' ? 2000 : 1700;
  rect('Chân trang', 30, bottom, 1380, 178, '#f5f5f5');
  label('Dịch vụ', 90, bottom + 28);
  label('Hỗ trợ', 550, bottom + 28);
  label('Tài khoản', 995, bottom + 28);
  return { id, title, group: 'Wireframe', width: screenWidth, height: bottom + 208, nodes };
}

function cards(rect, label, x, y, count, step) {
  for (let i = 0; i < count; i++) {
    const left = x + i * step;
    rect('Thẻ sách', left, y, step - 16, 340, '#fff');
    rect('Ảnh bìa', left + 42, y + 20, step - 100, 198);
    label('Tên sách', left + 20, y + 230, 21);
    label('Giá bán', left + 20, y + 263, 20, '#b91f31');
    rect('Thêm vào giỏ', left + 20, y + 299, step - 58, 30, '#f3f3f3');
  }
}

function wireSvg(frame) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    frame.width +
    '" height="' +
    frame.height +
    '"><rect width="100%" height="100%" fill="white"/><g font-family="Arial,sans-serif">' +
    frame.nodes
      .map((n) =>
        n.type === 'rect'
          ? '<rect x="' +
            n.x +
            '" y="' +
            n.y +
            '" width="' +
            n.w +
            '" height="' +
            n.h +
            '" rx="' +
            n.radius +
            '" fill="' +
            n.fill +
            '" stroke="' +
            n.border +
            '" stroke-width="' +
            n.borderWidth +
            '"/>'
          : '<text x="' +
            n.x +
            '" y="' +
            (n.y + n.size) +
            '" font-size="' +
            n.size +
            '" fill="' +
            n.color +
            '">' +
            escape(n.text) +
            '</text>',
      )
      .join('') +
    '</g></svg>'
  );
}

export async function buildDesignBoard(out, pack) {
  const wires = [
    wireframe('WF-01', 'Wireframe · Trang chủ', 'home'),
    wireframe('WF-02', 'Wireframe · Danh sách sách', 'catalog'),
  ];
  for (const wire of wires) {
    wire.screenshot = 'screens/' + wire.id + '.png';
    await sharp(Buffer.from(wireSvg(wire)))
      .png()
      .toFile(path.join(out, wire.screenshot));
  }
  pack.screens.unshift(...wires);
  const byId = new Map(pack.screens.map((s) => [s.id, s]));
  const headings = [];
  const addHeading = (title, x, y, width) => headings.push({ title, x, y, width });
  function row(ids, x, y) {
    let bottom = y;
    for (const [i, id] of ids.entries()) {
      const screen = byId.get(id);
      if (!screen) throw Error('Missing board screen ' + id);
      screen.position = { x: x + i * stepX, y };
      bottom = Math.max(bottom, y + screen.height);
    }
    return bottom;
  }
  function block(title, rows, x, y) {
    addHeading(title, x, y, Math.max(...rows.map((ids) => ids.length)) * stepX - 130);
    let next = y + 440;
    for (const ids of rows) next = row(ids, x, next) + 225;
    return next - 225;
  }
  const wireBottom = block('Khung bố cục', [['WF-01', 'WF-02']], 1740, 630);
  const shopY = wireBottom + 240;
  const shopBottom = block(
    'Luồng mua sách',
    [['01', '02', '03', '04', '06', '07', '18', '19']],
    160,
    shopY,
  );
  const variantsBottom = block(
    'Trạng thái cửa hàng',
    [['34', '08', '05', '36', '37', '35']],
    160,
    shopBottom + 270,
  );
  const lowerY = variantsBottom + 270;
  const authBottom = block('Đăng nhập và đăng ký', [['09'], ['10']], 160, lowerY);
  const accountBottom = block(
    'Trang cá nhân',
    [['11', '12', '14'], ['15', '16', '17'], ['13']],
    1740,
    lowerY,
  );
  const adminBottom = block(
    'Quản trị Hồn Việt',
    [
      ['20', '21', '24', '25'],
      ['22', '23', '26', '27'],
      ['28', '29', '30', '31'],
      ['32', '33'],
    ],
    6530,
    lowerY,
  );
  if (pack.screens.some((s) => !s.position)) throw Error('Some screens have no canvas position.');
  pack.board = {
    title: 'Hồn Việt · Thiết kế giao diện',
    background: cream,
    width: 12870,
    height: Math.max(authBottom, accountBottom, adminBottom) + 280,
    headings,
  };
  await writeOverview(out, pack);
}

async function writeOverview(out, pack) {
  const { board, screens } = pack;
  const width = Math.ceil(board.width * scale);
  const height = Math.ceil(board.height * scale);
  const layers = [];
  const captions = [
    { title: board.title, x: 160, y: 90, width: 7200, size: 31 },
    ...board.headings.map((h) => ({ ...h, size: 17 })),
    ...screens.map((s) => ({
      title: s.title,
      x: s.position.x,
      y: s.position.y - 190,
      width: s.width,
      size: 11,
    })),
  ];
  for (const caption of captions) {
    const w = Math.floor(caption.width * scale);
    const lines = caption.title.match(/.{1,31}(?:\s|$)|.{1,31}/gu);
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="42">' +
      (caption.size === 11
        ? '<rect x="0" y="1" width="' +
          (w - 2) +
          '" height="28" rx="5" fill="#fffaf0" stroke="#decbb7"/>'
        : '') +
      '<text font-family="Arial,sans-serif" font-weight="700" fill="#4b3630" font-size="' +
      caption.size +
      '">' +
      (caption.size === 11 ? lines : [caption.title])
        .slice(0, 2)
        .map(
          (line, i) =>
            '<tspan x="' +
            (caption.size === 11 ? 7 : 0) +
            '" y="' +
            (caption.size === 11 ? 12 + i * 12 : 31) +
            '">' +
            escape(line.trim()) +
            '</tspan>',
        )
        .join('') +
      '</text></svg>';
    layers.push({
      input: Buffer.from(svg),
      left: Math.floor(caption.x * scale),
      top: Math.floor(caption.y * scale),
    });
  }
  for (const s of screens) {
    layers.push({
      input: await sharp(path.join(out, s.screenshot))
        .resize({ width: Math.floor(s.width * scale) })
        .png()
        .toBuffer(),
      left: Math.floor(s.position.x * scale),
      top: Math.floor(s.position.y * scale),
    });
  }
  await sharp({ create: { width, height, channels: 3, background: cream } })
    .composite(layers)
    .png()
    .toFile(path.join(out, 'tong-quan-giao-dien.png'));
}
