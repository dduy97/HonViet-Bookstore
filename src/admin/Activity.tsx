import { orderLabels } from '../lib/order-labels';
import { useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, RefreshCw, Eye, History } from 'lucide-react';
import { useApi } from '../lib/useApi';
import { Loading, ErrorState, Empty, Modal } from '../components/ui';
import { activityActor, describeActivity, type ActivityLog } from './activityText';

const zone = 'Asia/Ho_Chi_Minh';
const dayKey = new Intl.DateTimeFormat('en-CA', {
  timeZone: zone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const dayLabel = new Intl.DateTimeFormat('vi-VN', { timeZone: zone, dateStyle: 'full' });
const clock = new Intl.DateTimeFormat('vi-VN', {
  timeZone: zone,
  hour: '2-digit',
  minute: '2-digit',
});
const roles = {
  owner: 'Chủ cửa hàng',
  staff: 'Nhân viên được phân quyền',
  customer: 'Khách hàng',
  system: 'Hệ thống',
  unknown: 'Chưa xác định',
};

export default function Activity() {
  const [day, setDay] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const heading = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<ActivityLog | null>(null);
  const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (day) query.set('day', day);
  if (role) query.set('role', role);
  const { data, loading, error, reload } = useApi<ActivityLog[]>('/admin/audit?' + query);
  const changePage = (next: number) => {
    setPage(next);
    heading.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
  };
  const labels = orderLabels((data ?? []).map((log) => log.entity_id));
  const groups = new Map<string, ActivityLog[]>();
  for (const log of (data ?? []).slice(0, pageSize)) {
    const key = dayKey.format(new Date(log.created_at));
    const entries = groups.get(key);
    if (entries) entries.push(log);
    else groups.set(key, [log]);
  }
  return (
    <>
      <div className="admin-page-heading activity-page-heading" ref={heading}>
        <div>
          <h1>Nhật ký hoạt động</h1>
          <p>Tra cứu các thay đổi trong cửa hàng theo ngày và nhóm người thực hiện.</p>
        </div>
        <button className="button secondary" onClick={reload}>
          <RefreshCw size={15} /> Làm mới
        </button>
      </div>
      <div className="admin-panel activity-filters">
        <label>
          Ngày thực hiện (UTC+7)
          <input
            type="date"
            value={day}
            onChange={(event) => {
              setDay(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          Nhóm người thực hiện
          <select
            value={role}
            onChange={(event) => {
              setRole(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Tất cả tài khoản</option>
            {Object.entries(roles).map(([key, label]) => (
              <option value={key} key={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Số hoạt động mỗi trang
          <select
            value={pageSize}
            onChange={(event) => {
              setPageSize(Number(event.target.value));
              setPage(1);
            }}
          >
            <option value={15}>15 hoạt động</option>
            <option value={30}>30 hoạt động</option>
            <option value={50}>50 hoạt động</option>
          </select>
        </label>
        {(day || role) && (
          <button
            className="button secondary"
            onClick={() => {
              setDay('');
              setRole('');
              setPage(1);
            }}
          >
            Xóa bộ lọc
          </button>
        )}
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={reload} />
      ) : !data?.length ? (
        <section className="admin-panel">
          <Empty
            title={day || role ? 'Không có hoạt động phù hợp' : 'Chưa có hoạt động được ghi nhận'}
          />
        </section>
      ) : (
        <div className="activity-days activity-compact">
          {[...groups].map(([day, logs]) => (
            <section
              className="admin-panel activity-feed"
              key={day}
              aria-labelledby={`activity-${day}`}
            >
              <header className="activity-day-heading">
                <CalendarDays size={20} aria-hidden="true" />
                <h2 id={`activity-${day}`}>{dayLabel.format(new Date(logs[0].created_at))}</h2>
                <span>{logs.length} thao tác trên trang</span>
              </header>
              <ul className="activity-list" aria-label="Các thao tác trong ngày">
                {logs.map((log) => {
                  const { label } = describeActivity(log, labels);
                  return (
                    <li className="activity-row" key={log.id}>
                      <div className="activity-main">
                        <strong>{label}</strong>
                      </div>
                      <div className="activity-actor">
                        <strong>{activityActor(log)}</strong>
                        {log.actor_role && (
                          <span className={`activity-role ${log.actor_role}`}>
                            {roles[log.actor_role]}
                          </span>
                        )}
                      </div>
                      <time dateTime={log.created_at}>
                        {clock.format(new Date(log.created_at))}
                      </time>
                      <button
                        type="button"
                        className="activity-view-button"
                        aria-label={`Xem chi tiết: ${label}`}
                        title="Xem chi tiết"
                        onClick={() => setSelected(log)}
                      >
                        <Eye size={18} aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      {!loading && !error && (page > 1 || !!data?.length) && (
        <nav className="activity-pagination" aria-label="Trang nhật ký">
          <span className="activity-page-range" aria-live="polite">
            {data?.length
              ? `Hoạt động ${(page - 1) * pageSize + 1}–${(page - 1) * pageSize + Math.min(data.length, pageSize)}`
              : 'Không có hoạt động trên trang này'}
          </span>
          <button
            className="button secondary"
            disabled={page === 1}
            onClick={() => changePage(page - 1)}
          >
            <ChevronLeft size={16} /> Trang trước
          </button>
          <span className="activity-page-current" aria-current="page">
            Trang {page}
          </span>
          <button
            className="button secondary"
            disabled={(data?.length ?? 0) <= pageSize}
            onClick={() => changePage(page + 1)}
          >
            Trang sau <ChevronRight size={16} />
          </button>
        </nav>
      )}
      {selected && (
        <ActivityDetails labels={labels} log={selected} onClose={() => setSelected(null)} />
      )}
    </>
  );
}

function ActivityDetails({
  log,
  labels,
  onClose,
}: {
  log: ActivityLog;
  labels: Map<string, string>;
  onClose: () => void;
}) {
  const { label, target, lines } = describeActivity(log, labels);
  return (
    <Modal title="Chi tiết hoạt động" onClose={onClose} className="activity-inspector">
      <div className="activity-inspector-body">
        <div className="activity-inspector-heading">
          <span className="activity-inspector-symbol">
            <History size={22} aria-hidden="true" />
          </span>
          <div>
            <span>Hoạt động đã thực hiện</span>
            <h3>{label}</h3>
          </div>
        </div>
        <dl className="activity-inspector-facts">
          <div>
            <dt>Người thực hiện</dt>
            <dd>{activityActor(log)}</dd>
            {log.actor_role && <dd className="activity-inspector-role">{roles[log.actor_role]}</dd>}
          </div>
          <div>
            <dt>Thời gian</dt>
            <dd>
              <time dateTime={log.created_at}>
                {clock.format(new Date(log.created_at))} ·{' '}
                {dayKey.format(new Date(log.created_at)).split('-').reverse().join('/')}
              </time>
            </dd>
            <dd className="activity-inspector-role">Giờ Việt Nam (UTC+7)</dd>
          </div>
          {target && (
            <div className="activity-inspector-target">
              <dt>Đối tượng liên quan</dt>
              <dd>{target}</dd>
            </div>
          )}
        </dl>
        <section className="activity-inspector-changes" aria-label="Nội dung ghi nhận">
          <h3>Nội dung ghi nhận</h3>
          {lines.length ? (
            <ul>
              {lines.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          ) : (
            <p>Hệ thống đã ghi nhận hoạt động này. Không có thông tin bổ sung trong nhật ký.</p>
          )}
        </section>
      </div>
      <footer className="activity-inspector-footer">
        <button type="button" className="button secondary" onClick={onClose}>
          Đóng chi tiết
        </button>
      </footer>
    </Modal>
  );
}
