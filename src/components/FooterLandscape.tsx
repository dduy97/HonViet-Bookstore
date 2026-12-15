import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

const videoSource =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260901_122529_931c22c8-8d2d-47c0-ad51-b97f56a91e42.mp4';
const poster =
  'https://d2ol7oe51mr4n9.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/4f690bd1-881a-4192-82f2-d714d34c8fb9.png';

export default function FooterLandscape() {
  const frame = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const pausedByUser = useRef(false);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(
    () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!media) return;
    const update = () => setReduced(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!frame.current) return;
    if (!('IntersectionObserver' in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      threshold: 0.08,
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    element.defaultMuted = true;
    element.muted = true;
    const updateVisibility = () => {
      if (!pausedByUser.current && !document.hidden) {
        void element.play().catch(() => {});
      } else {
        element.pause();
      }
    };
    updateVisibility();
    document.addEventListener('visibilitychange', updateVisibility);
    return () => document.removeEventListener('visibilitychange', updateVisibility);
  }, [visible, reduced, failed]);

  function togglePlayback() {
    const element = video.current;
    if (!element) return;
    pausedByUser.current = !element.paused;
    if (pausedByUser.current) element.pause();
    else void element.play().catch(() => {});
  }

  return (
    <div
      ref={frame}
      className="hv-footer-landscape"
      style={{ backgroundImage: `url("${poster}")` }}
    >
      {visible && !reduced && !failed && (
        <video
          ref={video}
          src={videoSource}
          poster={poster}
          muted
          loop
          playsInline
          autoPlay={!pausedByUser.current}
          preload="metadata"
          aria-hidden="true"
          onPlaying={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setFailed(true)}
        />
      )}
      {visible && !reduced && !failed && (
        <button
          type="button"
          className="hv-footer-motion"
          onClick={togglePlayback}
          aria-label={playing ? 'Tạm dừng nền động' : 'Phát nền động'}
        >
          {playing ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
        </button>
      )}
    </div>
  );
}
