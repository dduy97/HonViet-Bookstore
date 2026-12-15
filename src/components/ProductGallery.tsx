import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, ImageOff } from 'lucide-react';
import { Modal } from './ui';
import type { Book } from '../types';

export default function ProductGallery({ book }: { book: Book }) {
  const previews = new Set(
    (book.gallery || [])
      .filter((item) => item.source.includes('/flashmagazine/'))
      .map((item) => item.image),
  );
  const images = [
    ...new Set([
      book.displayImage || book.image,
      ...(book.gallery || [])
        .filter((item) => item.source !== book.sourceImage?.split('?')[0])
        .map((item) => item.image),
    ]),
  ];
  const [index, select] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [failed, setFailed] = useState('');
  const current = images[index] || images[0];
  useEffect(() => {
    select(0);
    setExpanded(false);
  }, [book.id]);
  const move = (direction: number) =>
    select((i) => (i + direction + images.length) % images.length);
  const thumbLabel = (src: string, i: number) =>
    i === 0 ? 'Ảnh bìa' : previews.has(src) ? `Xem thử · ảnh ${i + 1}` : `Ảnh ${i + 1}`;
  const hasMore = images.length > 5;
  const firstImages = hasMore ? images.slice(0, 4) : images;
  const alt =
    index === 0
      ? `Bìa sách ${book.title}`
      : previews.has(current)
        ? `Trang xem thử của ${book.title}`
        : `Ảnh ${index + 1} của ${book.title}`;
  return (
    <div className="product-gallery" aria-label="Album ảnh sản phẩm">
      <div className="product-image-stage">
        {failed === current ? (
          <div className="missing-cover">
            <ImageOff /> Ảnh không khả dụng
          </div>
        ) : (
          <button
            type="button"
            className="gallery-zoom"
            onClick={() => setExpanded(true)}
            aria-label="Xem ảnh lớn"
          >
            <img
              key={current}
              src={current}
              alt={alt}
              decoding="async"
              fetchPriority="high"
              onError={() => setFailed(current)}
            />
            <span>
              <Maximize2 size={17} />
            </span>
          </button>
        )}
      </div>
      {!!images.length && (
        <div className="gallery-thumbs detail-thumbnails" aria-label="Chọn ảnh">
          {firstImages.map((src, i) => (
            <button
              type="button"
              key={src}
              aria-label={thumbLabel(src, i)}
              aria-pressed={index === i}
              onClick={() => select(i)}
            >
              <img src={src} alt="" loading="lazy" />
            </button>
          ))}
          {hasMore && (
            <button
              type="button"
              className="detail-more-images"
              aria-label={`Xem thêm ${images.length - firstImages.length} ảnh`}
              onClick={() => {
                if (index < firstImages.length) select(firstImages.length);
                setExpanded(true);
              }}
            >
              +{images.length - firstImages.length}
            </button>
          )}
        </div>
      )}
      {previews.has(current) && <span className="gallery-caption">Trang xem thử</span>}
      {expanded && (
        <Modal
          title="Album ảnh sản phẩm"
          onClose={() => setExpanded(false)}
          className="product-gallery-dialog"
          wide
        >
          <div className="gallery-lightbox">
            <button
              type="button"
              className="icon-button"
              aria-label="Ảnh trước"
              disabled={images.length < 2}
              onClick={() => move(-1)}
            >
              <ChevronLeft />
            </button>
            <img src={current} alt={alt} />
            <button
              type="button"
              className="icon-button"
              aria-label="Ảnh sau"
              disabled={images.length < 2}
              onClick={() => move(1)}
            >
              <ChevronRight />
            </button>
          </div>
          <p className="gallery-page-number">
            {index + 1} / {images.length}
          </p>
          {hasMore && (
            <div className="gallery-thumbs detail-lightbox-thumbs" aria-label="Tất cả ảnh">
              {images.map((src, i) => (
                <button
                  type="button"
                  key={src}
                  aria-label={thumbLabel(src, i)}
                  aria-pressed={index === i}
                  onClick={() => select(i)}
                >
                  <img src={src} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
