import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { ChevronDown } from 'lucide-react';
import SupplierLink from './SupplierLink';
import type { Book } from '../types';

type DescriptionBlock =
  | { kind: 'heading' | 'paragraph'; text: string }
  | { kind: 'ordered' | 'unordered'; items: string[] };

const descriptionPreviewHeight = 360;

function descriptionBlocks(description: string, title: string): DescriptionBlock[] {
  const lines = description.split(/\r?\n/).map((line) => line.trim());
  const first = lines.findIndex(Boolean);
  if (first >= 0 && lines[first].replace(/^\*\*|\*\*$/g, '') === title.trim()) {
    lines.splice(first, 1);
  }

  const blocks: DescriptionBlock[] = [];
  for (const line of lines) {
    if (!line) continue;
    const heading = /^#{1,3}\s+(.+)$/.exec(line);
    const listItem = /^([-*•]|\d+[.)])\s+(.+)$/.exec(line);
    if (heading) {
      blocks.push({ kind: 'heading', text: heading[1] });
    } else if (listItem) {
      const kind = /^\d/.test(listItem[1]) ? 'ordered' : 'unordered';
      const last = blocks.at(-1);
      if (last?.kind === kind) last.items.push(listItem[2]);
      else blocks.push({ kind, items: [listItem[2]] });
    } else {
      blocks.push({ kind: 'paragraph', text: line });
    }
  }
  return blocks;
}

function descriptionText(text: string) {
  return text
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, index) =>
      part.startsWith('**') && part.endsWith('**') ? (
        <strong key={index}>{part.slice(2, -2)}</strong>
      ) : (
        part
      ),
    );
}

export default function ProductReading({ book }: { book: Book }) {
  const descriptionId = useId();
  const description = useRef<HTMLDivElement>(null);
  const [expanded, expand] = useState(false);
  const [long, setLong] = useState(false);
  const blocks = descriptionBlocks(book.description || '', book.title);
  useEffect(() => {
    if (!description.current) return;
    const content = description.current;
    const update = () => setLong(content.scrollHeight > descriptionPreviewHeight);
    update();
    if (!('ResizeObserver' in window)) return;
    const observer = new ResizeObserver(update);
    observer.observe(content);
    return () => observer.disconnect();
  }, [book.description, book.title]);
  const primary = [
    ['Mã sản phẩm', book.sku],
    ['Nhà cung cấp', book.supplier],
    ['Tác giả', book.author],
    ['Người dịch', book.translator],
    ['Nhà xuất bản', book.publisher],
    ['Năm xuất bản', book.publicationYear],
    ['Trọng lượng (gr)', book.weight],
    ['Kích thước', book.dimensions],
    ['Số trang', book.pages],
    ['Hình thức', book.format],
    ['Ngôn ngữ', book.language],
  ].filter(([, value]) => !!value);
  const known = new Set([
    ...primary.map(([label]) => label.toLocaleLowerCase('vi')),
    'mã hàng',
    'tên nhà cung cấp',
    'kích thước bao bì',
  ]);
  const rows = [
    ...primary,
    ...Object.entries(book.extraDetails || {}).filter(
      ([label]) => !known.has(label.toLocaleLowerCase('vi')),
    ),
  ];
  return (
    <>
      <section className="product-reading-panel" aria-labelledby="book-specification-heading">
        <h2 id="book-specification-heading">Thông tin chi tiết</h2>
        <table className="spec-table">
          <tbody>
            {rows.map(([label, value]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{label === 'Nhà cung cấp' ? <SupplierLink name={value} /> : value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section
        className="product-reading-panel product-description-panel"
        aria-labelledby="book-description-heading"
      >
        <h2 id="book-description-heading">Mô tả sản phẩm</h2>
        <div
          id={descriptionId}
          className={`book-description${long && !expanded ? ' is-collapsed' : ''}`}
          style={
            { '--description-preview-height': `${descriptionPreviewHeight}px` } as CSSProperties
          }
        >
          <div ref={description}>
            <p className="book-description-title">
              <strong>{book.title}</strong>
            </p>
            {blocks.map((block, index) => {
              if ('items' in block) {
                const List = block.kind === 'ordered' ? 'ol' : 'ul';
                return (
                  <List key={index}>
                    {block.items.map((item, itemIndex) => (
                      <li key={itemIndex}>{descriptionText(item)}</li>
                    ))}
                  </List>
                );
              }
              if (block.kind === 'heading')
                return <h3 key={index}>{descriptionText(block.text)}</h3>;
              return <p key={index}>{descriptionText(block.text)}</p>;
            })}
            {blocks.length === 0 && <p>Nội dung giới thiệu đang được cập nhật.</p>}
          </div>
        </div>
        {long && (
          <button
            type="button"
            className="detail-text-action detail-description-toggle"
            aria-expanded={expanded}
            aria-controls={descriptionId}
            onClick={() => expand(!expanded)}
          >
            {expanded ? 'Thu gọn' : 'Xem thêm'} <ChevronDown size={16} aria-hidden="true" />
          </button>
        )}
      </section>
    </>
  );
}
