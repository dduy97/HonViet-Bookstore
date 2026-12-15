import type { User } from '../types';

export const adminSections = [
  ['overview', 'Tổng quan và doanh thu'],
  ['catalog', 'Quản lý sách, danh mục và ảnh'],
  ['inventory', 'Tồn kho và nhập xuất'],
  ['orders', 'Quản lý đơn hàng'],
  ['customers', 'Thông tin khách hàng'],
  ['promotions', 'Flash sale và mã giảm giá'],
  ['audit', 'Nhật ký hoạt động'],
  ['payments', 'Xác nhận chuyển khoản QR'],
  ['reviews', 'Quản lý đánh giá'],
] as const;

export const allowsAdmin = (user: User | null, scope: string) =>
  user?.role === 'admin' &&
  (user.adminOwner !== false || (scope !== 'owner' && !!user.permissions?.includes(scope)));
