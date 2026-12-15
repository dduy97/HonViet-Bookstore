import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { buildDesignBoard } from './design-board.mjs';

const out = path.resolve('docs/design-export/hon-viet');
const pack = JSON.parse(await fs.readFile(path.join(out, 'hon-viet-figma-layers.json'), 'utf8'));
await buildDesignBoard(out, pack);
for (const screen of pack.screens) {
  screen.referenceBase64 = (
    await sharp(path.join(out, screen.screenshot))
      .jpeg({ quality: 93, chromaSubsampling: '4:4:4' })
      .toBuffer()
  ).toString('base64');
}
for (const asset of Object.values(pack.assets)) {
  const source = sharp(Buffer.from(asset.base64, 'base64'));
  const { width, height } = await source.metadata();
  if (!['image/png', 'image/jpeg'].includes(asset.mime) || width > 4096 || height > 4096) {
    asset.base64 = (
      await source.resize(4096, 4096, { fit: 'inside', withoutEnlargement: true }).png().toBuffer()
    ).toString('base64');
    asset.mime = 'image/png';
  }
}
await fs.writeFile(path.join(out, 'hon-viet-figma-import.json'), JSON.stringify(pack));

const escape = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('"', '&quot;');
const { board } = pack;
const screenCards = pack.screens
  .map(
    (s) =>
      '<a class="screen" href="' +
      escape(s.screenshot) +
      '" style="left:' +
      s.position.x +
      'px;top:' +
      s.position.y +
      'px;width:' +
      s.width +
      'px" title="' +
      escape(s.route || s.title) +
      '"><span>' +
      escape(s.title) +
      '</span><img alt="' +
      escape(s.title) +
      '" src="' +
      escape(s.screenshot) +
      '" width="' +
      s.width +
      '" height="' +
      s.height +
      '"></a>',
  )
  .join('');
const headings = board.headings
  .map((h) => '<h2 style="left:' + h.x + 'px;top:' + h.y + 'px">' + escape(h.title) + '</h2>')
  .join('');
const diagramNames = (await fs.readdir(path.join(out, 'diagrams')))
  .filter((file) => file.endsWith('.svg'))
  .sort();
const diagramPreviews = diagramNames
  .map(
    (name) =>
      '<a href="diagrams/' +
      name +
      '"><img src="diagrams/' +
      name +
      '" alt="Sơ đồ UML ' +
      name.replace('.svg', '') +
      '" loading="lazy"></a>',
  )
  .join('');
const html = await fs.readFile(new URL('./design-board.html', import.meta.url), 'utf8');
await fs.writeFile(
  path.join(out, 'index.html'),
  html
    .replace('%%BOARD_WIDTH%%', String(board.width))
    .replace('%%BOARD_HEIGHT%%', String(board.height))
    .replace('%%HEADINGS%%', headings)
    .replace('%%SCREENS%%', screenCards)
    .replace('%%DIAGRAMS%%', diagramPreviews),
);
console.log('Packaged ' + pack.screens.length + ' frames in a shared canvas layout.');
