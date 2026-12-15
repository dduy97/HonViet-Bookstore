const fullPage = { clipPath: 'inset(0px 0px 0px 0px round 0px)', transform: 'rotate(0deg)' };
const ease = 'cubic-bezier(.76,0,.18,1)';
let active = false;

function inViewport(rect: DOMRect | undefined): rect is DOMRect {
  return Boolean(
    rect &&
    rect.width > 8 &&
    rect.height > 8 &&
    rect.top < window.innerHeight &&
    rect.bottom > 0 &&
    rect.left < window.innerWidth &&
    rect.right > 0,
  );
}

function coverPose(rect: DOMRect) {
  const angle = rect.width / rect.height > 0.25 ? 3.5 : 0;
  const radians = (angle * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const projection = cos * cos - sin * sin;
  const width = (rect.width * cos - rect.height * sin) / projection;
  const height = (rect.height * cos - rect.width * sin) / projection;
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  return {
    clipPath: `inset(${y - height / 2}px ${document.documentElement.clientWidth - x - width / 2}px ${window.innerHeight - y - height / 2}px ${x - width / 2}px round 4px)`,
    transform: `rotate(${-angle}deg)`,
    transformOrigin: `${x}px ${y}px`,
  };
}

function waitFor<T>(read: () => T | undefined, waitMs = 520) {
  return new Promise<T | undefined>((resolve) => {
    let timer = 0;
    const timeout = window.setTimeout(() => finish(), waitMs);
    const finish = (value?: T) => {
      window.clearTimeout(timeout);
      window.clearTimeout(timer);
      resolve(value);
    };
    const check = () => {
      const value = read();
      if (value !== undefined) finish(value);
      else timer = window.setTimeout(check, 16);
    };
    // Rendering is suspended while the browser prepares a new view.
    check();
  });
}

function detailAt(destination: string) {
  return waitFor(() => {
    const detail = document.querySelector<HTMLElement>(
      '.detail-canvas[data-scroll-pending="false"]',
    );
    if (window.location.pathname === destination && detail) return detail;
  });
}

function returnPageAt(destination: string) {
  return waitFor(() => {
    const { pathname, search, hash } = window.location;
    if (pathname + search + hash !== destination) return;
    const main = document.getElementById('main');
    if (main && !main.querySelector('[data-scroll-pending="true"]')) return true;
  }, 850);
}

function revealReadingPage(detail: HTMLElement | undefined, enclosed: boolean) {
  if (!detail) return;
  const cover = detail.querySelector<HTMLImageElement>('.gallery-zoom > img');
  const revealGroups = [
    { selector: '.detail-return a, .detail-breadcrumb', offset: 0, stagger: 35 },
    { selector: '.detail-primary > *', offset: 40, stagger: 48 },
    {
      selector:
        '.gallery-zoom > span, .detail-thumbnails, .detail-buy-actions, .detail-policy, .product-reading-column > :not(.detail-primary)',
      offset: 210,
      stagger: 32,
    },
  ];
  const animations: Animation[] = [];
  if (cover) {
    animations.push(
      cover.animate(
        [
          { maskSize: '0% 0%, 0% 0%, 0% 0%, 0% 0%' },
          { offset: 0.24, maskSize: '47% 43%, 0% 0%, 0% 0%, 0% 0%' },
          { offset: 0.58, maskSize: '110% 102%, 77% 68%, 54% 54%, 42% 36%' },
          { maskSize: '235% 235%, 235% 235%, 235% 235%, 235% 235%' },
        ],
        {
          duration: 565,
          delay: enclosed ? 470 : 15,
          easing: 'cubic-bezier(.18,.72,.24,1)',
          fill: 'both',
        },
      ),
    );
  }
  for (const { selector, offset, stagger } of revealGroups) {
    detail.querySelectorAll<HTMLElement>(selector).forEach((line, index) => {
      animations.push(
        line.animate(
          [
            { clipPath: 'inset(0 0 100%)', translate: '0 24px' },
            { clipPath: 'inset(0 0 0%)', translate: '0 0' },
          ],
          {
            duration: 440,
            delay: (enclosed ? 535 : 65) + offset + index * stagger,
            easing: 'cubic-bezier(.2,.8,.2,1)',
            fill: 'both',
          },
        ),
      );
    });
  }
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
    detail.classList.remove('book-reading-reveal');
    for (const animation of animations) animation.cancel();
  });
}

function canAnimate() {
  return (
    Boolean(document.documentElement.animate) &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

type PaperDirection = 'open' | 'close';

function animateSheet(
  direction: PaperDirection,
  update: () => Promise<DOMRect | undefined>,
  showReading?: (insideSheet: boolean) => void,
) {
  const root = document.documentElement;
  root.dataset.bookSheet = direction;
  active = true;
  let rect: DOMRect | undefined;
  const animations: Animation[] = [];
  const transition = document.startViewTransition(async () => {
    rect = await update();
  });
  const playback = transition.ready.then(
    () => {
      if (direction === 'close') {
        animations.push(
          root.animate([{ opacity: 1 }, { opacity: 0 }], {
            pseudoElement: '::view-transition-old(root)',
            duration: 230,
            easing: 'ease-out',
            fill: 'both',
          }),
        );
      } else if (rect) {
        const pose = coverPose(rect);
        const flat = { ...fullPage, transformOrigin: pose.transformOrigin };
        animations.push(
          root.animate([pose, flat], {
            pseudoElement: '::view-transition-new(root)',
            duration: 825,
            easing: ease,
            fill: 'both',
          }),
        );
      }
      showReading?.(true);
    },
    () => showReading?.(false),
  );
  void Promise.allSettled([playback, transition.updateCallbackDone, transition.finished]).then(
    () => {
      for (const animation of animations) animation.cancel();
      delete root.dataset.bookSheet;
      active = false;
    },
  );
}

async function openFallbackSheet(
  rect: DOMRect,
  update: () => Promise<DOMRect>,
  reveal: () => void,
) {
  const paper = document.createElement('div');
  paper.className = 'book-cover-transition';
  paper.setAttribute('aria-hidden', 'true');
  document.body.append(paper);
  active = true;
  try {
    await paper
      .animate([coverPose(rect), fullPage], { duration: 650, easing: ease, fill: 'both' })
      .finished.catch(() => {});
    await update();
    reveal();
  } finally {
    paper.remove();
    active = false;
  }
}

export function expandBookCover(
  rect: DOMRect | undefined,
  destination: string,
  navigate: () => void,
) {
  if (active) return;
  if (!canAnimate() || !inViewport(rect)) {
    navigate();
    return;
  }
  const enclosed = typeof document.startViewTransition === 'function';
  let detail: HTMLElement | undefined;
  const update = async () => {
    navigate();
    detail = await detailAt(destination);
    if (detail?.querySelector('.product-reading-grid')) detail.classList.add('book-reading-reveal');
    return rect;
  };
  const reveal = (insideSheet: boolean) => revealReadingPage(detail, insideSheet);
  if (enclosed) animateSheet('open', update, reveal);
  else void openFallbackSheet(rect, update, () => reveal(false));
}

export function closeBookPage(destination: string, navigate: () => void) {
  if (active) return;
  if (!canAnimate() || typeof document.startViewTransition !== 'function') {
    navigate();
    return;
  }
  animateSheet('close', async () => {
    navigate();
    await returnPageAt(destination);
    return undefined;
  });
}
