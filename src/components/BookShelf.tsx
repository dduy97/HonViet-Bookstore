import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type SyntheticEvent,
} from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Pause, Play, MoveHorizontal, BookOpen } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { Book } from '../types';
import { money } from '../lib/api';
import { bookNavigation } from '../lib/book-navigation';
import { expandBookCover } from '../lib/book-cover-transition';

const spineColors = [
  ['#344e40', '#fff6e3'],
  ['#8b4134', '#fff3db'],
  ['#c8ae83', '#342b20'],
  ['#305476', '#fff2d4'],
  ['#55413c', '#f7e9ce'],
  ['#53604b', '#f8eed8'],
  ['#956847', '#fff5df'],
  ['#b8ae94', '#302b27'],
];
const wrap = (value: number, size: number) => ((value % size) + size) % size;
const distance = (value: number, size: number) => wrap(value + size / 2, size) - size / 2;
const smooth = (value: number) => value * value * (3 - 2 * value);
const defaultCoverRatio = 0.67;
const shelfSelections = new Map<string, string>();
const coverRatios = new Map<string, number>();
// These photographs already include the spine and the edge of the paper.
const photographedCovers = new Map([
  [
    '/book-covers/329c0c52c9239103.webp',
    { x: 37, y: 29, width: 320, height: 531, sourceWidth: 360, sourceHeight: 580 },
  ],
  [
    '/book-covers/1f42805bb5462061.webp',
    { x: 50, y: 28, width: 346, height: 525, sourceWidth: 399, sourceHeight: 580 },
  ],
]);

function shelfCover(book: Book) {
  if (book.image === '/covers/9786042253741.jpg') {
    const cover = book.gallery?.find(({ source }) =>
      source.endsWith('/bup_sen_xanh_bia_obi_2026.jpg'),
    );
    if (cover) return cover.image;
  }
  return book.displayImage || book.image;
}

export default function BookShelf({ books }: { books: Book[] }) {
  const location = useLocation();
  const restored = books.findIndex((book) => book.id === shelfSelections.get(location.key));
  const initialPosition = restored < 0 ? Math.min(3, Math.max(0, books.length - 1)) : restored;
  const [position, setPosition] = useState(initialPosition);
  const [direction, setDirection] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [hoverPaused, setHoverPaused] = useState(false);
  const [focusPaused, setFocusPaused] = useState(false);
  const [browsing, setBrowsing] = useState(restored >= 0);
  const opened = useRef(restored >= 0);
  const hoverPreview = useRef(false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const viewport = useRef<HTMLDivElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const coverCursor = useRef<HTMLSpanElement>(null);
  const pieces = useRef<(HTMLDivElement | null)[]>([]);
  const target = useRef(initialPosition);
  const current = useRef(initialPosition);
  const requestFrame = useRef<(() => void) | null>(null);
  const pitch = useRef(65);
  const pointer = useRef({ x: 0, y: 0, hovered: -1, onCover: false });
  const gesture = useRef<{ x: number; y: number; start: number; dragged: boolean } | null>(null);
  const suppressClick = useRef(false);
  const count = books.length;
  const index = count ? wrap(position, count) : 0;
  const chosen = books[index];
  const coverSources = books.map(shelfCover).join('\n');

  const settle = useCallback((next: number) => {
    clearTimeout(hoverTimer.current);
    hoverPreview.current = false;
    opened.current = true;
    setBrowsing(true);
    const rounded = Math.round(next);
    setPosition((previous) => {
      if (previous === rounded) return previous;
      return rounded;
    });
    setDirection(rounded >= Math.round(target.current) ? 1 : -1);
    target.current = rounded;
    requestFrame.current?.();
  }, []);
  const step = useCallback((delta: number) => {
    clearTimeout(hoverTimer.current);
    hoverPreview.current = false;
    opened.current = true;
    setBrowsing(true);
    setDirection(delta < 0 ? -1 : 1);
    const next = Math.round(target.current) + delta;
    target.current = next;
    setPosition(next);
    requestFrame.current?.();
  }, []);
  const choose = (next: number, preview = false) => {
    setPlaying(false);
    settle(Math.round(target.current) + distance(next - Math.round(target.current), count));
    hoverPreview.current = preview;
  };
  const fold = () => {
    clearTimeout(hoverTimer.current);
    hoverPreview.current = false;
    opened.current = false;
    target.current = Math.round(target.current);
    setPosition(target.current);
    setPlaying(false);
    setBrowsing(false);
    requestFrame.current?.();
  };
  const measureCover = (source: string, event: SyntheticEvent<HTMLImageElement>) => {
    if (photographedCovers.has(source)) return;
    const { naturalWidth, naturalHeight } = event.currentTarget;
    if (!naturalWidth || !naturalHeight) return;
    const ratio = naturalWidth / naturalHeight;
    if (coverRatios.get(source) === ratio) return;
    coverRatios.set(source, ratio);
    requestFrame.current?.();
  };

  useEffect(() => {
    if (!playing || hoverPaused || focusPaused || reduced || count < 2) return;
    const timer = setInterval(() => step(1), 4200);
    return () => clearInterval(timer);
  }, [playing, hoverPaused, focusPaused, reduced, count, step]);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element || !count) return;
    const sources = coverSources.split('\n');
    const scene = element.querySelector<HTMLElement>('.shelf-scene');
    let height = 290;
    let stageHeight = 0;
    let width = 0;
    let frame = 0;
    let previous = 0;
    let tiltX = 0;
    let tiltY = 0;
    let inspection = 0;
    let cursorX = 0;
    let cursorY = 0;
    let expansion = opened.current ? 1 : 0;
    const lifts = Array.from({ length: count }, () => 0);
    const coverWidth = (i: number) => {
      const source = sources[wrap(i, count)];
      const crop = photographedCovers.get(source);
      const ratio = crop
        ? crop.width / crop.height
        : (coverRatios.get(source) ?? defaultCoverRatio);
      return Math.min(height * Math.min(0.74, Math.max(0.5, ratio)), Math.max(60, width - 65));
    };
    const draw = (time: number) => {
      frame = 0;
      const delta = previous ? Math.min(28, time - previous) : 16;
      previous = time;
      const remaining = target.current - current.current;
      current.current +=
        reduced || Math.abs(remaining) < 0.002
          ? remaining
          : remaining * (1 - Math.exp(-(gesture.current?.dragged ? 0.027 : 0.015) * delta));
      const spine = height * 0.139;
      const gap = height * 0.028;
      pitch.current = spine + gap;
      const mouse = pointer.current;
      const lower = Math.floor(current.current);
      const fraction = smooth(current.current - lower);
      const currentFront = coverWidth(lower) * (1 - fraction) + coverWidth(lower + 1) * fraction;
      const settled =
        Math.abs(target.current - current.current) < 0.12 && !gesture.current?.dragged;
      const inspected = !reduced && opened.current && mouse.onCover && settled;
      const aimX = inspected
        ? Math.max(-2.5, Math.min(2.5, ((0.53 * stageHeight - mouse.y) / (height / 2)) * 2.5))
        : 0;
      const aimY = inspected
        ? Math.max(-4, Math.min(4, ((mouse.x - width / 2) / (currentFront / 2)) * 4))
        : 0;
      const tension = 1 - Math.exp(-0.017 * delta);
      const expansionTarget = opened.current ? 1 : 0;
      const expansionTension = 1 - Math.exp(-(expansionTarget ? 0.017 : 0.014) * delta);
      expansion +=
        reduced || Math.abs(expansionTarget - expansion) < 0.002
          ? expansionTarget - expansion
          : (expansionTarget - expansion) * expansionTension;
      tiltX += (aimX - tiltX) * tension;
      tiltY += (aimY - tiltY) * tension;
      const inspectionDelta = Number(inspected) - inspection;
      inspection += Math.abs(inspectionDelta) < 0.003 ? inspectionDelta : tension * inspectionDelta;
      let isLifting = false;
      pieces.current.forEach((piece, i) => {
        if (!piece) return;
        const front = coverWidth(i);
        const relative = distance(i - current.current, count);
        const bend =
          Math.abs(relative) < 1
            ? (relative + Math.sin(Math.PI * relative) / Math.PI) / 2
            : Math.sign(relative) / 2;
        const x = relative * pitch.current + (currentFront - spine + 1.55 * gap) * bend * expansion;
        const openness = smooth(Math.max(0, 1 - Math.abs(relative))) * expansion;
        const liftTarget =
          !reduced && settled && i === mouse.hovered
            ? 1 - smooth(Math.max(0, 1 - Math.abs(relative))) * expansion
            : 0;
        const liftDelta = liftTarget - lifts[i];
        lifts[i] += Math.abs(liftDelta) < 0.003 ? liftDelta : liftDelta * tension;
        isLifting ||= lifts[i] !== liftTarget;
        const lift = lifts[i];
        const activeLift = inspection * lift * openness;
        if (Math.abs(x) > width / 2 + height * 0.64) {
          if (piece.style.visibility !== 'hidden') piece.style.visibility = 'hidden';
          return;
        }
        if (piece.style.visibility !== 'visible') piece.style.visibility = 'visible';
        const y = -height * (openness * 0.024 + lift * 0.043);
        const z =
          (-(1 - openness) * front) / 2 +
          height * (0.18 * openness + 0.05 * lift + 0.06 * activeLift);
        const rotateX = reduced ? 0 : (-2 + tiltX) * openness;
        const rotateY =
          -90 * openness + (reduced ? 0 : tiltY * openness - lift * (1 - openness) * 3);
        const rotateZ = reduced ? 0 : -3.5 * openness;
        piece.style.transform = `translate3d(${x}px,${y}px,${z}px) rotateZ(${rotateZ}deg)
          rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
        const frontSize = `${front}px`;
        if (piece.style.getPropertyValue('--front') !== frontSize)
          piece.style.setProperty('--front', frontSize);
        piece.style.setProperty('--light-x', `${58 + tiltY * 4}%`);
        piece.style.setProperty('--shade', String(openness * 0.38));
        piece.style.setProperty('--cover-shade', String((1 - openness) * 0.34));
        piece.style.setProperty('--face-hit', opened.current && openness > 0.42 ? 'auto' : 'none');
      });
      if (coverCursor.current) {
        if (inspection < 0.01) {
          cursorX = mouse.x;
          cursorY = mouse.y;
        } else {
          cursorX += (mouse.x - cursorX) * tension;
          cursorY += (mouse.y - cursorY) * tension;
        }
        coverCursor.current.style.transform = `translate3d(${cursorX}px, ${cursorY}px, 0) translate(-50%, -50%) scale(${inspection})`;
      }
      const pointerMode = inspected ? 'cover' : 'stage';
      if (element.dataset.pointer !== pointerMode) element.dataset.pointer = pointerMode;
      if (openButton.current) {
        const scale =
          expansion * smooth(Math.max(0, 1 - Math.abs(target.current - current.current) * 4));
        openButton.current.style.transform = `translate(-50%,-50%) scale(${0.85 + scale * 0.15})`;
        openButton.current.style.opacity = String(scale);
        openButton.current.style.pointerEvents = scale > 0.9 ? 'auto' : 'none';
        openButton.current.style.left = `${width / 2 - currentFront * 0.51 + 5}px`;
        openButton.current.style.top = `${stageHeight * 0.53 + height * 0.36}px`;
      }
      if (
        current.current !== target.current ||
        expansion !== expansionTarget ||
        inspection !== Number(inspected) ||
        (inspected && Math.abs(mouse.x - cursorX) + Math.abs(mouse.y - cursorY) > 0.4) ||
        isLifting ||
        Math.abs(aimX - tiltX) + Math.abs(aimY - tiltY) > 0.05
      )
        schedule();
      else previous = 0;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    requestFrame.current = schedule;
    const resize = () => {
      width = element.clientWidth || 1440;
      stageHeight = element.clientHeight;
      height = scene?.offsetHeight || 290;
      schedule();
    };
    resize();
    cancelAnimationFrame(frame);
    draw(performance.now());
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    observer?.observe(element);
    let wheelTimer: ReturnType<typeof setTimeout>;
    const wheel = (event: WheelEvent) => {
      const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      if (!horizontal && !event.shiftKey) return;
      if (event.ctrlKey || count < 2) return;
      event.preventDefault();
      hoverPreview.current = false;
      opened.current = true;
      setBrowsing(true);
      setPlaying(false);
      clearTimeout(hoverTimer.current);
      const delta = horizontal ? event.deltaX : event.deltaY;
      const factor = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? width : 1;
      target.current += Math.max(-3, Math.min(3, ((delta * factor) / pitch.current) * 0.56));
      schedule();
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => {
        if (opened.current) settle(target.current);
      }, 125);
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      observer?.disconnect();
      clearTimeout(wheelTimer);
      element.removeEventListener('wheel', wheel);
      cancelAnimationFrame(frame);
      clearTimeout(hoverTimer.current);
      requestFrame.current = null;
    };
  }, [coverSources, count, reduced, settle]);

  if (!chosen) return null;
  const coverAtPoint = (x: number, y: number) => {
    if (!opened.current) return -1;
    const selected = Math.round(current.current);
    const adjacent = selected + Math.sign(current.current - selected);
    for (const position of new Set([selected, adjacent])) {
      const at = wrap(position, count);
      const piece = pieces.current[at];
      if (piece?.style.getPropertyValue('--face-hit') !== 'auto') continue;
      const box = piece.querySelector('.shelf-front')?.getBoundingClientRect();
      if (box && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return at;
    }
    return -1;
  };
  const open = (at: number, event?: MouseEvent) => {
    if (event?.metaKey || event?.ctrlKey || event?.shiftKey || event?.altKey) return;
    event?.preventDefault();
    if (suppressClick.current && event?.detail) return;
    const piece = pieces.current[at];
    const selectedFace =
      piece?.style.getPropertyValue('--face-hit') === 'auto'
        ? piece.querySelector('.shelf-front')
        : piece?.querySelector('.shelf-edge');
    const destination = '/sach/' + books[at].id;
    expandBookCover(selectedFace?.getBoundingClientRect(), destination, () => {
      shelfSelections.set(location.key, books[at].id);
      if (shelfSelections.size > 12) shelfSelections.delete(shelfSelections.keys().next().value!);
      navigate(destination, { state: bookNavigation(location, 'shelf') });
    });
  };
  const finishDrag = () => {
    if (gesture.current?.dragged) {
      suppressClick.current = true;
      settle(target.current);
    }
    gesture.current = null;
    viewport.current?.classList.remove('dragging');
  };
  return (
    <section
      id="ke-sach"
      className={`motion-shelf ${browsing ? 'is-browsing' : 'is-closed'}`}
      aria-label="Kệ sách tương tác"
    >
      <div className="container shelf-toolbar">
        <h2>Kệ sách tuyển chọn</h2>
      </div>
      <div
        ref={viewport}
        className="shelf-stage"
        role="region"
        aria-roledescription="carousel"
        aria-label="Sách tuyển chọn"
        tabIndex={0}
        onPointerEnter={(e) => {
          clearTimeout(hoverTimer.current);
          if (e.pointerType === 'mouse') setHoverPaused(true);
        }}
        onFocusCapture={() => setFocusPaused(true)}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setFocusPaused(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            setPlaying(false);
            step(e.key === 'ArrowLeft' ? -1 : 1);
          } else if (e.key === 'Enter' && e.target === e.currentTarget) {
            e.preventDefault();
            open(index);
          } else if (e.key === 'Escape' && opened.current) {
            e.preventDefault();
            fold();
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || e.pointerType === 'touch') return;
          clearTimeout(hoverTimer.current);
          suppressClick.current = false;
          gesture.current = { x: e.clientX, y: e.clientY, start: target.current, dragged: false };
        }}
        onClick={(event) => {
          if (event.defaultPrevented || (event.target as Element).closest('button, a')) return;
          // A rotating face can be painted outside its layout box and miss native hit testing.
          const clicked = coverAtPoint(event.clientX, event.clientY);
          if (clicked >= 0) open(clicked, event);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'touch') return;
          const rect = e.currentTarget.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          const hitTarget = e.target as Element;
          const hovered = hitTarget.closest<HTMLElement>('[data-book-index]');
          const hitCover = hitTarget.closest('a.shelf-front');
          const projectedCover =
            !hitCover &&
            !gesture.current &&
            !hitTarget.closest('.shelf-open') &&
            Math.abs(current.current - target.current) < 0.12
              ? coverAtPoint(e.clientX, e.clientY)
              : -1;
          const onCover = Boolean(hitCover) || projectedCover >= 0;
          const hoveredIndex =
            projectedCover >= 0 ? projectedCover : Number(hovered?.dataset.bookIndex ?? -1);
          if (hoveredIndex !== pointer.current.hovered) {
            clearTimeout(hoverTimer.current);
            if (
              !gesture.current &&
              !onCover &&
              hoveredIndex >= 0 &&
              (!opened.current || hoveredIndex !== index)
            )
              hoverTimer.current = setTimeout(() => {
                if (Math.abs(current.current - target.current) < 0.12) choose(hoveredIndex, true);
              }, 160);
          }
          pointer.current = {
            x,
            y,
            hovered: hoveredIndex,
            onCover,
          };
          const drag = gesture.current;
          if (drag && (drag.dragged || Math.abs(e.clientX - drag.x) > 7)) {
            if (!drag.dragged) e.currentTarget.setPointerCapture?.(e.pointerId);
            drag.dragged = true;
            hoverPreview.current = false;
            opened.current = true;
            setBrowsing(true);
            clearTimeout(hoverTimer.current);
            e.currentTarget.classList.add('dragging');
            setPlaying(false);
            target.current = drag.start - (e.clientX - drag.x) / pitch.current;
          }
          requestFrame.current?.();
        }}
        onPointerUp={(e) => {
          if (e.pointerType !== 'touch') finishDrag();
        }}
        onPointerCancel={(e) => {
          if (e.pointerType !== 'touch') finishDrag();
        }}
        onLostPointerCapture={(e) => {
          if (e.pointerType !== 'touch' && gesture.current) finishDrag();
        }}
        onPointerLeave={() => {
          clearTimeout(hoverTimer.current);
          setHoverPaused(false);
          pointer.current.hovered = -1;
          pointer.current.onCover = false;
          if (!gesture.current?.dragged) gesture.current = null;
          if (hoverPreview.current && !gesture.current) hoverTimer.current = setTimeout(fold, 140);
          requestFrame.current?.();
        }}
        onTouchStart={(e) => {
          clearTimeout(hoverTimer.current);
          setPlaying(false);
          const touch = e.touches[0];
          if (touch)
            gesture.current = {
              x: touch.clientX,
              y: touch.clientY,
              start: target.current,
              dragged: false,
            };
          suppressClick.current = false;
        }}
        onTouchMove={(e) => {
          const drag = gesture.current;
          const touch = e.touches[0];
          if (!drag || !touch) return;
          const dx = touch.clientX - drag.x;
          if (drag.dragged || Math.abs(dx) > Math.max(9, Math.abs(touch.clientY - drag.y))) {
            hoverPreview.current = false;
            opened.current = true;
            setBrowsing(true);
            drag.dragged = true;
            setPlaying(false);
            target.current = drag.start - dx / pitch.current;
            requestFrame.current?.();
          }
        }}
        onTouchEnd={(e) => {
          const drag = gesture.current;
          const touch = e.changedTouches[0];
          if (touch && drag && !drag.dragged) {
            const dx = touch.clientX - drag.x;
            if (Math.abs(dx) > Math.max(34, Math.abs((touch.clientY || 0) - (drag.y || 0)))) {
              step(dx > 0 ? -1 : 1);
              suppressClick.current = true;
            }
          }
          finishDrag();
        }}
        onTouchCancel={finishDrag}
      >
        <div className="shelf-scene">
          {books.map((book, i) => {
            const cover = shelfCover(book);
            const crop = photographedCovers.get(cover);
            return (
              <div
                key={book.id}
                ref={(el) => {
                  pieces.current[i] = el;
                }}
                className="shelf-cuboid"
                data-book-index={i}
                style={
                  {
                    '--spine-color': spineColors[i % spineColors.length][0],
                    '--spine-ink': spineColors[i % spineColors.length][1],
                  } as CSSProperties
                }
              >
                <button
                  className="shelf-edge"
                  aria-label={'Chọn sách ' + book.title}
                  tabIndex={0}
                  onClick={(e) => {
                    if (suppressClick.current && e.detail) return;
                    if (i === index && opened.current) open(i, e);
                    else choose(i);
                  }}
                >
                  <img
                    src={cover}
                    alt=""
                    draggable={false}
                    decoding="async"
                    loading="lazy"
                    onLoad={(event) => measureCover(cover, event)}
                  />
                  <span>{book.title.replace(/\s*\(.*?\)/g, '').split(' - ')[0]}</span>
                  <small>{book.author || book.category}</small>
                </button>
                <Link
                  className="shelf-front"
                  data-book-id={book.id}
                  data-cropped={Boolean(crop)}
                  data-current={i === index}
                  aria-hidden={i !== index}
                  tabIndex={i === index && browsing ? 0 : -1}
                  to={'/sach/' + book.id}
                  aria-label={'Mở thông tin ' + book.title}
                  onClick={(event) => open(i, event)}
                >
                  <img
                    src={cover}
                    alt=""
                    draggable={false}
                    decoding="async"
                    loading={i === index ? 'eager' : 'lazy'}
                    onLoad={(event) => measureCover(cover, event)}
                    style={
                      crop
                        ? {
                            width: `${(100 * crop.sourceWidth) / crop.width}%`,
                            height: `${(100 * crop.sourceHeight) / crop.height}%`,
                            left: `${(-100 * crop.x) / crop.width}%`,
                            top: `${(-100 * crop.y) / crop.height}%`,
                          }
                        : undefined
                    }
                  />
                </Link>
                <span className="shelf-paper" aria-hidden="true" />
                <span className="shelf-foreedge" aria-hidden="true" />
                <span className="shelf-top" aria-hidden="true" />
                <span className="shelf-tail" aria-hidden="true" />
              </div>
            );
          })}
        </div>
        <button
          ref={openButton}
          className="shelf-open"
          aria-label="Mở cuốn sách đang chọn"
          disabled={!browsing}
          onClick={() => open(index)}
        >
          <BookOpen size={15} aria-hidden="true" />
        </button>
        <span ref={coverCursor} className="shelf-cover-cursor" aria-hidden="true">
          Mở sách
        </span>
      </div>
      <div className="container shelf-navigation">
        <button
          className="circle-button"
          aria-label="Sách trước"
          onClick={() => {
            setPlaying(false);
            step(-1);
          }}
        >
          <ChevronLeft />
        </button>
        <div className="shelf-caption-mask" aria-live={playing ? 'off' : 'polite'}>
          <AnimatePresence mode="popLayout" initial={false} custom={direction}>
            <motion.div
              key={chosen.id}
              custom={direction}
              className="shelf-reading"
              variants={{
                enter: (dir: number) => ({ y: reduced ? 0 : dir * 120 }),
                show: { y: 0 },
                exit: (dir: number) => ({ y: reduced ? 0 : -dir * 120 }),
              }}
              initial="enter"
              animate="show"
              exit="exit"
              transition={{ duration: reduced ? 0 : 0.34, ease: [0.22, 1, 0.36, 1] }}
            >
              <small>
                {chosen.category} · {chosen.author || 'Hồn Việt'}
              </small>
              <Link to={'/sach/' + chosen.id} onClick={(event) => open(index, event)}>
                {browsing ? chosen.title.split(' - ')[0] : 'Một kệ sách, nhiều thế giới'}
              </Link>
              <span>{money(chosen.price)}</span>
            </motion.div>
          </AnimatePresence>
        </div>
        <button
          className="circle-button"
          aria-label="Sách tiếp theo"
          onClick={() => {
            setPlaying(false);
            step(1);
          }}
        >
          <ChevronRight />
        </button>
      </div>
      <div className="container shelf-help">
        <span>
          <MoveHorizontal size={16} /> Kéo, vuốt ngang hoặc dùng phím trái / phải
        </span>
        <button
          className="text-button"
          onClick={() => {
            if (!playing && !opened.current) settle(target.current);
            setPlaying(!playing);
          }}
          disabled={!!reduced}
        >
          {playing ? <Pause size={14} /> : <Play size={14} />}
          {reduced ? 'Đã giảm chuyển động' : playing ? 'Tạm dừng' : 'Tự động chuyển'}
        </button>
      </div>
    </section>
  );
}
