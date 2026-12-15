import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, BarChart3, ShoppingBag, Tags, Pause, Play, Quote } from 'lucide-react';
import { readingLines } from '../lib/readingLines';

function ReaderAside() {
  const [paused, setPaused] = useState(false);
  return (
    <aside className={`reader-auth-aside${paused ? ' is-paused' : ''}`} aria-label="Hồn Việt">
      <div className="reader-auth-story">
        <Link to="/" className="reader-auth-brand" aria-label="Hồn Việt, trang chủ">
          <span>
            <BookOpen size={23} strokeWidth={1.55} />
          </span>{' '}
          <span className="reader-auth-wordmark">Hồn Việt</span>
        </Link>
        <h2 className="reader-auth-headline">
          <span>
            <span>Mở một cuốn sách.</span>
          </span>
          <span>
            <span>Đi xa hơn.</span>
          </span>
        </h2>
        <p>Ghé lại tủ sách Hồn Việt, nơi luôn có một câu chuyện chờ bạn mở ra.</p>
      </div>
      <div className="reader-auth-quotes">
        <div className="reader-auth-reel-header">
          <h3>Đọc một chút hôm nay</h3>
          <button
            type="button"
            aria-pressed={paused}
            aria-label={paused ? 'Tiếp tục chuyển động' : 'Tạm dừng chuyển động'}
            onClick={() => setPaused((value) => !value)}
          >
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </button>
        </div>
        <div className="reader-auth-reel" tabIndex={0} role="region" aria-label="Lời dẫn về sách">
          <div className="reader-auth-track">
            {[false, true].map((duplicate) => (
              <ul
                key={String(duplicate)}
                aria-hidden={duplicate || undefined}
                className={duplicate ? 'reader-auth-copy' : undefined}
              >
                {readingLines.map(({ text, author, work, source }) => (
                  <li key={text}>
                    <Quote size={19} aria-hidden="true" />
                    <figure>
                      <blockquote>{text}</blockquote>
                      <figcaption className="reader-auth-byline">
                        <span>
                          <strong>{author}</strong>
                          <small>
                            {duplicate ? (
                              work
                            ) : (
                              <a
                                href={source}
                                target="_blank"
                                rel="noreferrer"
                                title={`${work} · văn bản gốc`}
                              >
                                {work}
                              </a>
                            )}
                          </small>
                        </span>
                        <span className="reader-auth-byline-mark" aria-hidden="true">
                          {author
                            .split(' ')
                            .map((part) => part[0])
                            .join('')}
                        </span>
                      </figcaption>
                    </figure>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}

export default function AuthAside({ admin = false }: { admin?: boolean }) {
  if (!admin) return <ReaderAside />;
  return (
    <aside className="auth-aside auth-aside-admin">
      <div className="auth-aside-brand">
        <BookOpen size={25} /> Hồn Việt
      </div>
      <h2>Quản lý cửa hàng</h2>
      <ul className="auth-aside-list">
        <li>
          <ShoppingBag size={21} /> Xử lý đơn hàng và quản lý tồn kho
        </li>
        <li>
          <Tags size={21} /> Cập nhật danh mục và lên lịch ưu đãi
        </li>
        <li>
          <BarChart3 size={21} /> Theo dõi doanh thu và số sách đã bán
        </li>
      </ul>
    </aside>
  );
}
