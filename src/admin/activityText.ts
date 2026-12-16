import { shortOrderLabel } from '../lib/order-labels';
import { dateTime, money } from '../lib/api';
import { statusNames } from '../types';
import { adminSections } from '../lib/adminAccess';

export interface ActivityLog {
  id: string;
  actor: string;
  actor_name?: string | null;
  actor_role?: 'owner' | 'staff' | 'customer' | 'system' | 'unknown';
  action: string;
  entity_id: string;
  entity_name?: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

type BookChange = { field: string; before?: unknown; after?: unknown };

const bookFields: Record<string, string> = {
  title: 'Tên sách',
  category: 'Danh mục',
  author: 'Tác giả',
  price: 'Giá bán',
  originalPrice: 'Giá bìa',
  image: 'Ảnh bìa',
  description: 'Mô tả',
  publisher: 'Nhà xuất bản',
  supplier: 'Nhà cung cấp',
  sku: 'Mã sách',
  translator: 'Dịch giả',
  publicationYear: 'Năm xuất bản',
  pages: 'Số trang',
  weight: 'Khối lượng',
  dimensions: 'Kích thước',
  format: 'Hình thức',
  language: 'Ngôn ngữ',
  featured: 'Sách nổi bật',
};
const orderActions: Record<string, string> = {
  confirmed: 'Xác nhận đơn hàng',
  shipping: 'Chuyển đơn sang đang giao',
  completed: 'Hoàn thành đơn hàng',
  cancelled: 'Hủy đơn hàng',
};
const number = new Intl.NumberFormat('vi-VN');
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : '');
const cash = (v: unknown) => (typeof v === 'number' ? money(v) : '');
const count = (v: unknown) => (typeof v === 'number' ? number.format(v) : '');
const time = (v: unknown) =>
  typeof v === 'string' && Number.isFinite(Date.parse(v)) ? dateTime(v) : '';
const record = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

function bookValue(field: string, v: unknown) {
  if (typeof v === 'boolean') return v ? 'Có' : 'Không';
  if (field === 'price' || field === 'originalPrice') return cash(v) || 'Chưa có';
  return text(v) || count(v) || 'Chưa có';
}

const internalId = /^(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{32,})$/i;

function activityTarget(log: ActivityLog, labels: Map<string, string>) {
  const kind = log.action.split('.')[0];
  if (['order', 'payment', 'return'].includes(kind)) {
    if (/^HV-(?:[A-Z0-9]+-)?[A-Z0-9]+$/i.test(log.entity_id))
      return 'Đơn hàng ' + (labels.get(log.entity_id) ?? shortOrderLabel(log.entity_id));
    if (log.entity_id.startsWith('DEMO-')) return 'Đơn hàng mẫu';
    return 'Đơn hàng không còn thông tin';
  }
  const entityName = text(log.entity_name).trim();
  if (entityName && !internalId.test(entityName)) return entityName;
  if (kind === 'customer')
    return (
      text(log.details.name) ||
      (log.action === 'customer.deleted' ? 'Tài khoản đã xóa' : 'Khách hàng không còn thông tin')
    );
  if (kind === 'staff') return text(log.details.name) || 'Tài khoản nhân viên không còn thông tin';
  if (kind === 'book' || kind === 'inventory' || kind === 'review')
    return text(log.details.title) || 'Sách không còn thông tin';
  if (kind === 'flash') return 'Chương trình flash sale không còn thông tin sản phẩm';
  if ((kind === 'category' || kind === 'coupon') && !internalId.test(log.entity_id))
    return log.entity_id;
  return '';
}

export function describeActivity(log: ActivityLog, labels = new Map<string, string>()) {
  const d = log.details;
  const entry = (label: string, lines: string[] = [], target = activityTarget(log, labels)) => ({
    label,
    target,
    lines: lines.filter(Boolean),
  });
  const title = text(d.title) || activityTarget(log, labels);
  const orderStatus = text(d.to);
  switch (log.action) {
    case 'customer.recovery_requested':
      return entry('Gửi yêu cầu khôi phục tài khoản');
    case 'customer.recovery_rejected':
      return entry('Từ chối yêu cầu khôi phục');
    case 'customer.recovery_approved':
      return entry('Duyệt yêu cầu khôi phục', [
        d.proof === 'callback'
          ? 'Đã xác minh qua liên hệ có sẵn'
          : 'Đã xác minh trực tiếp tại nhà sách',
      ]);
    case 'customer.recovery_completed':
      return entry('Khôi phục tài khoản và đổi email');
    case 'customer.email_changed':
      return entry('Đổi email đăng nhập');
    case 'category.renamed':
      return entry('Đổi tên danh mục', [text(d.from) + ' → ' + text(d.to)]);
    case 'category.deleted':
      return entry('Xóa danh mục sách', [
        d.parentName ? 'Danh mục mẹ: ' + text(d.parentName) : 'Danh mục cấp gốc',
      ]);
    case 'category.created':
      return entry(
        'Thêm danh mục sách',
        [d.parentName ? `Danh mục mẹ: ${text(d.parentName)}` : 'Danh mục cấp gốc'],
        text(d.name) || title,
      );
    case 'category.parent_changed':
      return entry(
        'Sửa phân cấp danh mục',
        [`${text(d.from) || 'Cấp gốc'} → ${text(d.to) || 'Cấp gốc'}`],
        text(d.name) || title,
      );
    case 'book.created':
      return entry('Thêm đầu sách', [], title);
    case 'book.deleted':
      return entry('Xóa sách khỏi danh mục', [], title);
    case 'customer.created':
      return entry('Thêm khách hàng', [], text(d.name) || title);
    case 'customer.updated':
      return entry('Sửa hồ sơ khách hàng', [], text(d.name) || title);
    case 'customer.deleted':
      return entry('Xóa tài khoản khách hàng', [
        text(d.name) && `Họ và tên: ${text(d.name)}`,
        text(d.email) && `Email: ${text(d.email)}`,
        !text(d.name) && !text(d.email)
          ? 'Bản ghi cũ chưa lưu tên và email tại thời điểm xóa tài khoản.'
          : '',
      ]);
    case 'book.archived':
      return entry('Ẩn sách');
    case 'book.restored':
      return entry('Hiện lại sách');
    case 'book.updated': {
      const before = record(d.before);
      const after = record(d.after);
      const legacy = !Array.isArray(d.changes);
      const changes: BookChange[] = legacy
        ? ['title', 'price']
            .filter((key) => before[key] !== after[key])
            .map((key) => ({ field: key, before: before[key], after: after[key] }))
        : (d.changes as BookChange[]);
      const lines = changes.map(({ field, before, after }) => {
        const label = bookFields[field] || 'Thông tin sách';
        return field === 'image' || field === 'description'
          ? `Đã cập nhật ${label.toLowerCase()}`
          : `${label}: ${bookValue(field, before)} → ${bookValue(field, after)}`;
      });
      if (!lines.length)
        lines.push(
          legacy
            ? 'Bản ghi cũ chỉ lưu tên và giá bán. Cả hai mục đều giữ nguyên.'
            : 'Thông tin đã lưu giống bản trước.',
        );
      const changedField = changes.length === 1 ? changes[0].field : '';
      const label =
        changedField && bookFields[changedField]
          ? `Cập nhật ${bookFields[changedField].toLowerCase()}`
          : changes.length
            ? 'Cập nhật thông tin sách'
            : 'Lưu thông tin sách';
      return entry(label, lines, text(after.title) || title);
    }
    case 'inventory.adjusted': {
      const delta = typeof d.delta === 'number' ? d.delta : 0;
      return entry(
        delta
          ? `${delta > 0 ? 'Nhập' : 'Xuất'} kho ${count(Math.abs(delta))} cuốn`
          : 'Điều chỉnh tồn kho',
        [
          typeof d.before === 'number' && typeof d.after === 'number'
            ? `Tồn kho: ${count(d.before)} → ${count(d.after)} cuốn`
            : '',
          d.reason ? `Lý do: ${text(d.reason)}` : '',
        ],
        title,
      );
    }
    case 'return.requested':
      return entry('Yêu cầu đổi trả', [text(d.reason)]);
    case 'return.approved':
      return entry('Duyệt đổi trả', [text(d.reason)]);
    case 'return.rejected':
      return entry('Từ chối đổi trả', [text(d.reason)]);
    case 'return.exchanged':
      return entry('Hoàn tất đổi sách', [text(d.reason)]);
    case 'return.returned':
      return entry('Nhận lại sách trả', [text(d.reason)]);
    case 'payment.refunded':
      return entry('Xác nhận hoàn tiền', [text(d.reason)]);
    case 'order.created':
      return entry('Đặt đơn hàng', [
        cash(d.total) && `Tổng thanh toán: ${cash(d.total)}`,
        text(d.couponCode) && `Mã ưu đãi: ${text(d.couponCode)}`,
      ]);
    case 'order.status': {
      const cancellation = record(d.cancellation);
      const from = statusNames[text(d.from)];
      const to = statusNames[orderStatus];
      return entry(
        cancellation.by === 'customer'
          ? 'Khách hủy đơn hàng'
          : orderActions[orderStatus] || 'Đổi trạng thái đơn hàng',
        [
          from && to ? `${from} → ${to}` : '',
          text(cancellation.reason) && `Lý do: ${text(cancellation.reason)}`,
        ],
      );
    }
    case 'coupon.created': {
      const discount = d.kind === 'percent' ? `${count(d.value)}%` : cash(d.value);
      return entry('Tạo mã ưu đãi', [
        d.kind === 'shipping' ? 'Miễn phí giao hàng' : discount && `Giảm ${discount}`,
        cash(d.minimum) && `Áp dụng từ ${cash(d.minimum)}`,
        count(d.limit) && `Giới hạn ${count(d.limit)} lượt`,
        time(d.endsAt) && `Hết hạn ${time(d.endsAt)}`,
      ]);
    }
    case 'coupon.updated':
      return entry(d.active ? 'Bật mã ưu đãi' : 'Tắt mã ưu đãi');
    case 'flash.created':
      return entry('Lên lịch flash sale', [
        cash(d.price) && `Giá ưu đãi: ${cash(d.price)}`,
        count(d.quota) && `Số suất: ${count(d.quota)}`,
        time(d.startsAt) && time(d.endsAt) ? `${time(d.startsAt)} → ${time(d.endsAt)}` : '',
      ]);
    case 'flash.stopped':
      return entry('Dừng flash sale');
    case 'payment.config':
      return entry('Cập nhật tài khoản nhận tiền', [], 'Cài đặt thanh toán');
    case 'payment.confirmed':
      return entry('Xác nhận nhận tiền', [cash(d.amount)]);
    case 'payment.refund_required':
      return entry('Đánh dấu cần hoàn tiền', [cash(d.amount)]);
    case 'staff.created':
    case 'staff.updated': {
      const keys = Array.isArray(d.permissions) ? d.permissions : [];
      const permissions = adminSections
        .filter(([scope]) => keys.includes(scope))
        .map(([, label]) => label);
      return entry(
        log.action === 'staff.created'
          ? 'Thêm tài khoản nhân viên'
          : 'Cập nhật tài khoản nhân viên',
        [
          typeof d.active === 'boolean'
            ? d.active
              ? 'Trạng thái: Đang hoạt động'
              : 'Trạng thái: Đã khóa'
            : '',
          permissions.length ? `Quyền: ${permissions.join(', ')}` : '',
        ],
      );
    }
    case 'review.published':
      return entry('Duyệt hiển thị đánh giá');
    case 'review.hidden':
      return entry('Ẩn đánh giá', [
        text(d.name) && `Khách hàng: ${text(d.name)}`,
        text(d.reason) && `Lý do: ${text(d.reason)}`,
      ]);
    case 'review.deleted':
      return entry('Xóa đánh giá', [
        text(d.name) && `Khách hàng: ${text(d.name)}`,
        text(d.reason) && `Lý do: ${text(d.reason)}`,
      ]);
    default:
      return entry('Hoạt động hệ thống');
  }
}

export function activityActor(log: Pick<ActivityLog, 'actor' | 'actor_name'>) {
  if (log.actor_name && !internalId.test(log.actor_name)) return log.actor_name;
  if (log.actor === 'guest') return 'Khách vãng lai';
  if (log.actor === 'system') return 'Hệ thống';
  if (log.actor === 'sepay') return 'SePay';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(log.actor) ? log.actor : 'Tài khoản không còn thông tin';
}
