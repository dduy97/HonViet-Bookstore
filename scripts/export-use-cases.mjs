import fs from 'node:fs/promises';
import path from 'node:path';

const dir = path.resolve('docs/design-export/hon-viet');
await fs.mkdir(path.join(dir, 'diagrams'), { recursive: true });
const pages = [];
const node = (id, label, x, y, kind = 'usecase', extra = {}) => ({
  id,
  label,
  x,
  y,
  w: kind === 'actor' ? 90 : 270,
  h: kind === 'actor' ? 100 : 76,
  kind,
  ...extra,
});
const uc = (id, label, x, y, source, screens, rule = '') =>
  node(id, label, x, y, 'usecase', { source, screens, rule });
const actor = (id, label, x = 55, y = 330) => node(id, label, x, y, 'actor');
const edge = (from, to, type = 'association', label = '') => ({ from, to, type, label });
function page(name, subtitle, nodes, edges, note) {
  pages.push({ name, subtitle, nodes, edges, note, width: 1480, height: 1060 });
}
page(
  '00 · Use Case tổng quát',
  'Nhà sách Hồn Việt · Phân tích thiết kế hướng đối tượng',
  [
    actor('visitor', 'Khách truy cập', 50, 205),
    actor('buyer', 'Người mua', 50, 395),
    actor('reader', 'Thành viên', 50, 615),
    actor('staff', 'Nhân viên', 1340, 205),
    actor('owner', 'Chủ cửa hàng', 1340, 435),
    node('bank', '«actor»\nSePay', 1305, 675, 'external', { w: 145, h: 80 }),
    node('browse', 'Khám phá sách\nUC01–UC08', 405, 210, 'feature'),
    node('buy', 'Đặt hàng và tra cứu\nUC09–UC15', 405, 385, 'feature'),
    node('profile', 'Tài khoản và đánh giá\nUC16–UC23', 405, 620, 'feature'),
    node('operations', 'Vận hành cửa hàng\nUC24–UC30', 890, 210, 'feature'),
    node('staffOps', 'Quản lý phân quyền\nUC31, UC39–UC43', 890, 415, 'feature'),
    node('payments', 'Thanh toán và đối soát\nUC32–UC38', 890, 675, 'feature'),
  ],
  [
    edge('visitor', 'browse'),
    edge('buyer', 'buy'),
    edge('reader', 'profile'),
    edge('staff', 'operations'),
    edge('owner', 'staffOps'),
    edge('owner', 'staff', 'generalization'),
    edge('bank', 'payments'),
  ],
  'Các ô tổng quát dẫn tới nhóm use case ở các tab tiếp theo. Người mua có thể đặt đơn mà không cần tài khoản. Quyền vận hành được kiểm tra ở máy chủ.',
);
page(
  '01 · Khám phá và chọn sách',
  'Phạm vi: cửa hàng công khai · Hồn Việt',
  [
    actor('visitor', 'Khách truy cập', 50, 390),
    uc('UC01', 'Duyệt danh mục sách', 380, 190, 'src/pages/Catalog.tsx', '01,02,03'),
    uc('UC02', 'Tìm, lọc và sắp xếp sách', 850, 190, 'server/routes/catalog.js', '02,03'),
    uc('UC03', 'Xem chi tiết sách', 380, 335, 'src/pages/BookDetail.tsx', '04'),
    uc(
      'UC04',
      'Xem trước nội dung / ảnh',
      850,
      335,
      'src/pages/BookDetail.tsx',
      '04',
      'Chỉ hiển thị nội dung có sẵn; không giả lập trang sách.',
    ),
    uc(
      'UC05',
      'Quét QR để mở sách',
      380,
      480,
      'src/components/QRScanner.tsx',
      '35',
      'Camera cần cấp quyền; có thể chọn ảnh mã.',
    ),
    uc(
      'UC06',
      'Xem sách gợi ý',
      850,
      480,
      'server/routes/catalog.js',
      '36',
      'Đề xuất theo tác giả, danh mục, tồn và mức giá.',
    ),
    uc(
      'UC07',
      'Quản lý sách yêu thích',
      380,
      625,
      'src/context/StoreContext.tsx',
      '08',
      'Danh sách lưu trên trình duyệt.',
    ),
    uc(
      'UC08',
      'Quản lý giỏ hàng',
      850,
      625,
      'src/context/StoreContext.tsx',
      '06',
      'Thêm, đổi số lượng, xóa; kiểm tra giới hạn và tồn.',
    ),
  ],
  [
    ...['UC01', 'UC03', 'UC05', 'UC07', 'UC08'].map((id) => edge('visitor', id)),
    edge('UC02', 'UC01', 'extend', '[có tiêu chí tìm kiếm]'),
    edge('UC04', 'UC03', 'extend', '[chọn xem trước]'),
    edge('UC06', 'UC03', 'extend', '[xem đề xuất]'),
  ],
  'Actor ở ngoài biên hệ thống. include: mũi tên từ chức năng chính tới chức năng được dùng. extend: từ chức năng bổ sung tới chức năng gốc. Không coi đăng nhập là include của thao tác công khai.',
);
page(
  '02 · Đặt hàng và vận chuyển',
  'Đặt đơn cho khách vãng lai hoặc thành viên',
  [
    actor('buyer', 'Người mua', 50, 350),
    uc(
      'UC09',
      'Đặt đơn sách',
      380,
      390,
      'server/services/orders.js',
      '07',
      'Có giỏ hợp lệ; hỗ trợ khách vãng lai.',
    ),
    uc(
      'UC10',
      'Kiểm tra sách và tồn kho',
      900,
      190,
      'server/services/orders.js',
      '07',
      'Sách đang bán; tổng số mỗi sách ≤ 20 và không vượt tồn.',
    ),
    uc(
      'UC11',
      'Chọn địa chỉ và cách giao',
      900,
      335,
      'src/components/DeliveryAddressDialog.tsx',
      '05,07',
      'Giao ưu tiên chỉ có tại vùng phục vụ.',
    ),
    uc(
      'UC12',
      'Tính tổng thanh toán',
      900,
      480,
      'server/services/checkout.js',
      '07',
      'Máy chủ tính giá, ưu đãi và phí giao.',
    ),
    uc(
      'UC13',
      'Lưu đơn và trừ tồn',
      900,
      625,
      'server/services/orders.js',
      '18',
      'Transaction; Idempotency-Key ngăn đặt lặp.',
    ),
    uc(
      'UC14',
      'Áp dụng mã giảm giá',
      380,
      625,
      'server/services/checkout.js',
      '07',
      'Kiểm tra hiệu lực, lượt dùng và giá trị tối thiểu.',
    ),
    uc(
      'UC15',
      'Tra cứu đơn bằng mã bí mật',
      380,
      190,
      'src/pages/Orders.tsx',
      '18',
      'Khách vãng lai cần mã đơn và access token.',
    ),
  ],
  [
    edge('buyer', 'UC09'),
    edge('buyer', 'UC15'),
    ...['UC10', 'UC11', 'UC12', 'UC13'].map((id) => edge('UC09', id, 'include')),
    edge('UC14', 'UC12', 'extend', '[nhập mã hợp lệ]'),
  ],
  'Thanh toán COD hoặc QR được lựa chọn khi đặt hàng. Giá dự kiến lệch giá máy chủ trả 409 để người dùng xác nhận lại. Đăng nhập là tùy chọn khi đặt đơn; không vẽ include Đăng nhập cho UC09.',
);
page(
  '03 · Tài khoản và đánh giá',
  'Thành viên kế thừa các thao tác công khai của khách truy cập',
  [
    actor('guest', 'Khách truy cập', 50, 190),
    actor('reader', 'Thành viên', 50, 565),
    uc(
      'UC16',
      'Đăng ký tài khoản',
      380,
      190,
      'server/app.js',
      '10',
      'Email duy nhất; mật khẩu được băm.',
    ),
    uc(
      'UC17',
      'Đăng nhập / đăng xuất',
      850,
      190,
      'server/app.js',
      '09',
      'Google chỉ khả dụng khi đã cấu hình.',
    ),
    uc(
      'UC18',
      'Cập nhật hồ sơ và avatar',
      380,
      380,
      'server/routes/account.js',
      '11',
      'Chỉ sửa tài khoản của phiên hiện tại.',
    ),
    uc(
      'UC19',
      'Quản lý sổ địa chỉ',
      850,
      380,
      'server/routes/account.js',
      '12,13',
      'Thêm, sửa, xóa; địa chỉ thuộc tài khoản.',
    ),
    uc(
      'UC20',
      'Đổi mật khẩu',
      380,
      540,
      'server/routes/account.js',
      '14',
      'Xác minh mật khẩu hiện tại; thu hồi các phiên khác.',
    ),
    uc('UC21', 'Xem đơn, thông báo, ưu đãi', 850, 540, 'src/pages/Account.tsx', '15,16,17,18'),
    uc(
      'UC22',
      'Viết / sửa đánh giá sách',
      380,
      700,
      'server/routes/reviews.js',
      '37',
      'role=customer; một đánh giá mỗi tài khoản/sách; 1–5 sao.',
    ),
    uc(
      'UC23',
      'Xóa đánh giá của mình',
      850,
      700,
      'server/routes/reviews.js',
      '37',
      'Không được xóa nhận xét của người khác.',
    ),
  ],
  [
    edge('guest', 'UC16'),
    edge('guest', 'UC17'),
    edge('reader', 'guest', 'generalization'),
    ...['UC18', 'UC19', 'UC20', 'UC21', 'UC22', 'UC23'].map((id) => edge('reader', id)),
  ],
  'Đăng nhập là tiền điều kiện của UC18–UC23, không phải một lần đăng nhập mới trong mỗi thao tác. Mã nguồn hiện cho phép khách hàng đã đăng nhập đánh giá; chưa yêu cầu đã mua hoặc đã nhận sách.',
);
page(
  '04 · Quản trị vận hành',
  'Nhân viên được cấp từng nhóm quyền; chủ cửa hàng có toàn quyền',
  [
    actor('staff', 'Nhân viên', 50, 260),
    actor('owner', 'Chủ cửa hàng', 50, 650),
    uc(
      'UC24',
      'Xem dashboard và doanh thu',
      380,
      190,
      'src/admin/Dashboard.tsx',
      '20',
      'Quyền overview.',
    ),
    uc(
      'UC25',
      'Quản lý sách và ảnh',
      850,
      190,
      'server/routes/admin.js',
      '21,22,23',
      'Quyền catalog; thêm/sửa/ẩn; ảnh URL hoặc tải lên.',
    ),
    uc(
      'UC26',
      'Điều chỉnh và kiểm tra kho',
      380,
      350,
      'server/routes/admin.js',
      '24',
      'Quyền inventory; thay đổi tồn kèm lý do.',
    ),
    uc(
      'UC27',
      'Xử lý trạng thái đơn hàng',
      850,
      350,
      'server/services/orders.js',
      '25,26',
      'Quyền orders; tuân theo chuyển trạng thái cho phép.',
    ),
    uc('UC28', 'Xem khách hàng', 380, 510, 'server/routes/admin.js', '27', 'Quyền customers.'),
    uc(
      'UC29',
      'Quản lý flash sale / voucher',
      850,
      510,
      'server/routes/coupons.js',
      '28,29',
      'Quyền promotions.',
    ),
    uc('UC30', 'Xem nhật ký thao tác', 380, 670, 'server/routes/admin.js', '31', 'Quyền audit.'),
    uc(
      'UC31',
      'Quản lý nhân viên và quyền',
      850,
      670,
      'server/routes/staff.js',
      '32,33',
      'Chỉ chủ cửa hàng: tạo, cấp quyền, khóa / mở khóa.',
    ),
  ],
  [
    edge('owner', 'staff', 'generalization'),
    ...['UC24', 'UC25', 'UC26', 'UC27', 'UC28', 'UC29', 'UC30'].map((id) => edge('staff', id)),
    edge('owner', 'UC31'),
  ],
  'Quan hệ với actor biểu diễn khả năng nghiệp vụ; từng thao tác vẫn kiểm tra quyền phía máy chủ. Nhân viên không tự cấp quyền và không vào cấu hình ngân hàng. Dữ liệu doanh thu mẫu không phải giao dịch thực.',
);
page(
  '05 · Thanh toán QR và đối soát',
  'Tách biệt trạng thái giao hàng và trạng thái tiền',
  [
    actor('buyer', 'Người mua', 35, 235),
    actor('owner', 'Chủ cửa hàng', 35, 650),
    node('bank', '«actor»\nSePay', 1305, 250, 'external', { w: 145, h: 80 }),
    actor('staff', 'Nhân viên đối soát', 1320, 650),
    uc(
      'UC32',
      'Xem VietQR của đơn',
      330,
      190,
      'src/components/PaymentPanel.tsx',
      '19',
      'Đơn QR; chỉ chủ đơn, admin hoặc access token hợp lệ.',
    ),
    uc(
      'UC33',
      'Báo đã chuyển khoản',
      330,
      370,
      'server/app.js',
      '19',
      'Chỉ đổi sang reported; không tự đánh dấu paid.',
    ),
    uc(
      'UC34',
      'Đối soát webhook',
      820,
      190,
      'server/services/payments.js',
      '30',
      'Webhook cần API key; khớp ngân hàng, tài khoản, mã, số tiền.',
    ),
    uc(
      'UC35',
      'Ghi nhận nhận tiền',
      820,
      370,
      'server/services/payments.js',
      '26,30',
      'Webhook hợp lệ hoặc admin đối soát thủ công.',
    ),
    uc(
      'UC36',
      'Xác nhận tiền thủ công',
      820,
      550,
      'server/app.js',
      '26',
      'Cần cả orders và payments; từ chối đơn đã hủy.',
    ),
    uc(
      'UC37',
      'Cấu hình tài khoản nhận tiền',
      330,
      550,
      'server/app.js',
      '30',
      'Chỉ chủ cửa hàng.',
    ),
    uc(
      'UC38',
      'Xem giao dịch đối soát',
      330,
      730,
      'server/app.js',
      '30',
      'Chỉ chủ cửa hàng; nhận diện chuyển dư / không khớp.',
    ),
  ],
  [
    edge('buyer', 'UC32'),
    edge('buyer', 'UC33'),
    edge('bank', 'UC34'),
    edge('UC33', 'UC32', 'extend', '[người mua báo chuyển]'),
    edge('UC35', 'UC34', 'extend', '[khớp và chưa ghi nhận]'),
    edge('UC36', 'UC35', 'include'),
    edge('staff', 'UC36'),
    edge('owner', 'UC37'),
    edge('owner', 'UC38'),
  ],
  'Tạo QR không đồng nghĩa đã thanh toán. Chuyển tiền diễn ra ngoài website, bằng ứng dụng ngân hàng. Không đưa chức năng chuyển tiền ngân hàng vào biên hệ thống Hồn Việt. Hoàn tiền hiện xử lý ngoài hệ thống.',
);
page(
  '06 · Quyền và kiểm soát truy cập',
  'Phân rã nghiệp vụ quản lý tài khoản nhân viên',
  [
    actor('owner', 'Chủ cửa hàng', 45, 390),
    uc(
      'UC39',
      'Tạo tài khoản nhân viên',
      380,
      190,
      'server/routes/staff.js',
      '33',
      'Chỉ chủ cửa hàng; không cho trùng email.',
    ),
    uc(
      'UC40',
      'Gán nhóm quyền',
      850,
      190,
      'server/routes/staff.js',
      '33',
      'overview, catalog, inventory, orders, customers, promotions, audit, payments.',
    ),
    uc(
      'UC41',
      'Thay đổi quyền nhân viên',
      380,
      390,
      'server/routes/staff.js',
      '32,33',
      'Không thay đổi quyền của chủ cửa hàng qua endpoint staff.',
    ),
    uc(
      'UC42',
      'Khóa / mở khóa nhân viên',
      380,
      590,
      'server/routes/staff.js',
      '32,33',
      'Tài khoản bị khóa không được dùng phiên quản trị.',
    ),
    uc(
      'UC43',
      'Ghi nhật ký quản trị',
      850,
      490,
      'server/db.js',
      '31',
      'Ghi actor, action, entity, thời điểm và chi tiết phù hợp.',
    ),
  ],
  [
    ...['UC39', 'UC41', 'UC42'].map((id) => edge('owner', id)),
    edge('UC39', 'UC40', 'include'),
    edge('UC41', 'UC40', 'include'),
    ...['UC39', 'UC41', 'UC42'].map((id) => edge(id, 'UC43', 'include')),
  ],
  'Chủ cửa hàng là admin không có bản ghi staff_access; admin con có danh sách quyền và trạng thái active. Quyền kiểm tra ở API, không chỉ ẩn mục menu.',
);
// Separate state-machine pages, not mislabelled as use cases.
page(
  '07 · Trạng thái đơn hàng',
  'State machine · server/services/orders.js',
  [
    node('start', '', 300, 350, 'start', { w: 24, h: 24 }),
    node('pending', 'Chờ xác nhận\npending', 400, 320, 'state'),
    node('confirmed', 'Đã xác nhận\nconfirmed', 820, 320, 'state'),
    node('shipping', 'Đang giao\nshipping', 820, 550, 'state'),
    node('completed', 'Hoàn thành\ncompleted', 400, 550, 'state'),
    node('cancelled', 'Đã hủy\ncancelled', 610, 750, 'state'),
  ],
  [
    edge('start', 'pending', 'flow', 'Đặt đơn thành công'),
    edge('pending', 'confirmed', 'flow', 'Admin xác nhận'),
    edge('confirmed', 'shipping', 'flow', '[COD hoặc QR đã paid]'),
    edge('shipping', 'completed', 'flow', 'Hoàn tất giao'),
    edge('pending', 'cancelled', 'flow', 'Hủy trước giao'),
    edge('confirmed', 'cancelled', 'flow', 'Hủy trước giao'),
  ],
  'Không có chuyển cancelled → pending hoặc completed → shipping. Hủy đơn hoàn tồn và trả lượt mã; nếu đã paid thì cần hoàn tiền. COD ghi nhận paid khi đơn completed. Mã nguồn chưa có API khách hàng tự hủy đơn.',
);
page(
  '08 · Trạng thái thanh toán',
  'State machine · payment độc lập với order.status',
  [
    node('start', '', 300, 230, 'start', { w: 24, h: 24 }),
    node('pending', 'Chưa nhận tiền\npending', 400, 200, 'state'),
    node('reported', 'Khách báo đã chuyển\nreported', 850, 200, 'state'),
    node('paid', 'Đã nhận tiền\npaid', 400, 500, 'state'),
    node('refund', 'Cần hoàn tiền\nrefund_required', 850, 670, 'state'),
  ],
  [
    edge('start', 'pending', 'flow', 'Tạo đơn QR'),
    edge('pending', 'reported', 'flow', 'Khách báo chuyển'),
    edge('pending', 'paid', 'flow', 'Webhook / admin đối soát'),
    edge('reported', 'paid', 'flow', 'Webhook / admin đối soát'),
    edge('paid', 'refund', 'flow', 'Đơn bị hủy'),
    edge('pending', 'refund', 'flow', 'Webhook khớp đơn đã hủy'),
    edge('reported', 'refund', 'flow', 'Webhook khớp đơn đã hủy'),
  ],
  'reported không phải paid. Webhook xử lý idempotent theo mã giao dịch. Không có API trả tiền tự động hoặc trạng thái refunded trong phiên bản hiện tại. Khi hủy đơn chưa trả tiền, payment giữ pending/reported nhưng giao diện đóng thanh toán.',
);

const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const legend = {
  name: '09 · Chú giải ký hiệu UML',
  subtitle: 'Cách đọc các hình và mũi tên trong tài liệu Hồn Việt',
  width: 1480,
  height: 1060,
  legend: true,
  note: 'Ví dụ trong chú giải lấy từ dự án Hồn Việt. Xem các tab nghiệp vụ để đọc chi tiết từng thao tác.',
  nodes: [
    node('leg-actor', 'Thành viên', 390, 145, 'actor', { w: 55, h: 70 }),
    node('leg-external', '«actor»\nSePay', 505, 160, 'external', { w: 170, h: 64 }),
    node('leg-case', 'Đặt đơn sách', 383, 277, 'feature', { w: 270, h: 60 }),
    node('leg-boundary', 'Hệ thống Hồn Việt', 382, 365, 'external', { w: 274, h: 65 }),
    ...[
      ['association', 'Người mua', 'Tra cứu đơn', 473],
      ['include', 'Đặt đơn sách', 'Tính tổng tiền', 575],
      ['extend', 'Áp dụng mã', 'Tính tổng tiền', 677],
      ['generalization', 'Chủ cửa hàng', 'Nhân viên', 779],
    ].flatMap(([type, from, to, y]) => [
      node(
        'leg-' + type + '-from',
        from,
        274,
        y,
        ['association', 'generalization'].includes(type) ? 'actor' : 'feature',
        { w: 145, h: 52 },
      ),
      node('leg-' + type + '-to', to, 551, y, type === 'generalization' ? 'actor' : 'feature', {
        w: 145,
        h: 52,
      }),
    ]),
    ...[
      ['Tác nhân', 'Vai trò hoặc dịch vụ bên ngoài tương tác với hệ thống.', 160],
      ['Use case', 'Chức năng được gọi tên bằng cụm động từ, đặt trong biên hệ thống.', 269],
      ['Biên hệ thống', 'Khung thể hiện phạm vi nghiệp vụ được mô tả.', 364],
      ['Association', 'Đường liền thể hiện tác nhân tham gia một use case.', 469],
      ['«include»', 'Mũi tên nét đứt đi từ chức năng chính tới phần bắt buộc dùng chung.', 571],
      ['«extend»', 'Mũi tên nét đứt đi từ chức năng bổ sung tới chức năng gốc.', 673],
      ['Generalization', 'Tam giác rỗng hướng từ vai trò chuyên biệt tới vai trò tổng quát.', 775],
    ].map(([title, detail, y], i) =>
      node('leg-text-' + i, title + '\n' + detail, 776, y, 'text', { w: 576, h: 78 }),
    ),
  ],
  edges: ['association', 'include', 'extend', 'generalization'].map((type) =>
    edge('leg-' + type + '-from', 'leg-' + type + '-to', type),
  ),
};
pages.push(legend);
function toXml(p, index) {
  const c = ['<mxCell id="0"/>', '<mxCell id="1" parent="0"/>'];
  const box = (id, value, style, x, y, w, h) =>
    c.push(
      '<mxCell id="' +
        id +
        '" value="' +
        esc(value).replaceAll('\n', '&#10;') +
        '" style="' +
        style +
        '" vertex="1" parent="1"><mxGeometry x="' +
        x +
        '" y="' +
        y +
        '" width="' +
        w +
        '" height="' +
        h +
        '" as="geometry"/></mxCell>',
    );
  box(
    'title',
    p.name,
    'text;html=0;fontSize=28;fontStyle=1;align=left;fontColor=#183c41;',
    40,
    24,
    1350,
    48,
  );
  box(
    'subtitle',
    p.subtitle,
    'text;html=0;fontSize=16;align=left;fontColor=#657477;',
    40,
    82,
    1350,
    32,
  );
  if (!p.legend)
    box(
      'boundary',
      'HỆ THỐNG NHÀ SÁCH HỒN VIỆT',
      'rounded=0;html=0;whiteSpace=wrap;verticalAlign=top;spacingTop=12;fontSize=15;fontStyle=1;fillColor=#ffffff;strokeColor=#6b7d80;',
      245,
      135,
      1040,
      735,
    );
  for (const n of p.nodes) {
    const style =
      n.kind === 'actor'
        ? 'shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top;fillColor=#ffffff;'
        : n.kind === 'start'
          ? 'ellipse;fillColor=#183c41;'
          : n.kind === 'state'
            ? 'rounded=1;arcSize=16;fillColor=#eff7f5;'
            : n.kind === 'external'
              ? 'rounded=0;fillColor=#f5f7f7;'
              : n.kind === 'text'
                ? 'text;align=left;verticalAlign=middle;'
                : 'ellipse;fillColor=#fff8f8;';
    box(
      n.id,
      n.kind === 'usecase' ? n.id + '\n' + n.label : n.label,
      style +
        'whiteSpace=wrap;html=0;fontFamily=Arial;fontSize=16;strokeColor=#455c60;fontColor=#1c3034;',
      n.x,
      n.y,
      n.w,
      n.h,
    );
  }
  p.edges.forEach((e, i) => {
    let style =
      'edgeStyle=orthogonalEdgeStyle;rounded=1;html=0;fontFamily=Arial;fontSize=13;strokeColor=#6e8083;labelBackgroundColor=#ffffff;';
    style +=
      e.type === 'association'
        ? 'endArrow=none;'
        : e.type === 'generalization'
          ? 'endArrow=block;endFill=0;'
          : e.type === 'flow'
            ? 'endArrow=classic;'
            : 'dashed=1;endArrow=open;endFill=0;';
    const label = ['include', 'extend'].includes(e.type)
      ? '«' + e.type + '»' + (e.label ? '\n' + e.label : '')
      : e.label;
    c.push(
      '<mxCell id="edge' +
        i +
        '" value="' +
        esc(label).replaceAll('\n', '&#10;') +
        '" style="' +
        style +
        '" edge="1" parent="1" source="' +
        e.from +
        '" target="' +
        e.to +
        '"><mxGeometry relative="1" as="geometry"/></mxCell>',
    );
  });
  box(
    'note',
    p.note,
    'shape=note;whiteSpace=wrap;html=0;align=left;spacing=16;fontFamily=Arial;fontSize=15;fillColor=#fff5de;strokeColor=#d5c397;',
    245,
    900,
    1040,
    125,
  );
  return (
    '<diagram id="hv-' +
    (index + 1) +
    '" name="' +
    esc(p.name) +
    '"><mxGraphModel dx="1480" dy="1060" grid="1" gridSize="10" page="1" pageScale="1" pageWidth="1480" pageHeight="1060"><root>' +
    c.join('') +
    '</root></mxGraphModel></diagram>'
  );
}
function wrap(text, max = 32) {
  return text.split('\n').flatMap((line) => {
    const a = [];
    let t = '';
    for (const w of line.split(' ')) {
      if ((t + ' ' + w).length > max && t) {
        a.push(t);
        t = w;
      } else t += (t ? ' ' : '') + w;
    }
    if (t) a.push(t);
    return a;
  });
}
function textSvg(text, x, y, size = 16, anchor = 'middle', color = '#223c40', max = 32) {
  return (
    '<text x="' +
    x +
    '" y="' +
    y +
    '" text-anchor="' +
    anchor +
    '" font-size="' +
    size +
    '" fill="' +
    color +
    '">' +
    wrap(text, max)
      .map(
        (l, i) => '<tspan x="' + x + '" dy="' + (i ? size * 1.35 : 0) + '">' + esc(l) + '</tspan>',
      )
      .join('') +
    '</text>'
  );
}
function toSvg(p) {
  let s =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1480" height="1060" viewBox="0 0 1480 1060"><defs><marker id="open" markerWidth="10" markerHeight="10" refX="9" refY="5" orient="auto"><path d="M1 1L9 5L1 9" fill="none" stroke="#6e8083"/></marker><marker id="general" markerWidth="16" markerHeight="14" refX="14" refY="7" orient="auto"><path d="M1 1L14 7L1 13Z" fill="white" stroke="#6e8083"/></marker></defs><rect width="1480" height="1060" fill="#f5f7f7"/><g font-family="Arial, sans-serif">';
  s +=
    textSvg(p.name, 40, 58, 28, 'start', '#183c41', 90) +
    textSvg(p.subtitle, 40, 102, 16, 'start', '#657477', 120);
  if (p.legend) {
    s += '<rect x="235" y="131" width="1125" height="738" fill="white" stroke="#d6dddd"/>';
    for (const y of [253, 352, 450, 554, 655, 756])
      s += '<path d="M235 ' + y + 'H1360" stroke="#e0e6e6"/>';
  } else {
    s +=
      '<rect x="245" y="135" width="1040" height="735" fill="white" stroke="#6b7d80"/>' +
      textSvg('HỆ THỐNG NHÀ SÁCH HỒN VIỆT', 765, 163, 15);
  }
  for (const e of p.edges) {
    const a = p.nodes.find((n) => n.id === e.from),
      b = p.nodes.find((n) => n.id === e.to);
    let ax = a.x + a.w / 2,
      ay = a.y + a.h / 2,
      bx = b.x + b.w / 2,
      by = b.y + b.h / 2;
    const dx = bx - ax,
      dy = by - ay;
    if (Math.abs(dx) > Math.abs(dy)) {
      ax += (Math.sign(dx) * a.w) / 2;
      bx -= (Math.sign(dx) * b.w) / 2;
    } else {
      ay += (Math.sign(dy) * a.h) / 2;
      by -= (Math.sign(dy) * b.h) / 2;
    }
    const dashed = ['include', 'extend'].includes(e.type);
    s +=
      '<path d="M' +
      ax +
      ' ' +
      ay +
      ' L' +
      bx +
      ' ' +
      by +
      '" fill="none" stroke="#8a999b" stroke-width="1.4"' +
      (dashed ? ' stroke-dasharray="6 5"' : '') +
      (e.type === 'association'
        ? ''
        : ' marker-end="url(#' + (e.type === 'generalization' ? 'general' : 'open') + ')"') +
      '/>';
    const label = dashed ? '«' + e.type + '»' : e.label;
    if (label) {
      const x = (ax + bx) / 2,
        y = (ay + by) / 2;
      s +=
        '<rect x="' +
        (x - 92) +
        '" y="' +
        (y - 19) +
        '" width="184" height="24" fill="white" fill-opacity=".93"/>' +
        textSvg(label, x, y, 12);
    }
  }
  for (const n of p.nodes) {
    if (n.kind === 'actor') {
      const cx = n.x + n.w / 2;
      s +=
        '<g transform="translate(' +
        cx +
        ' ' +
        n.y +
        ') scale(' +
        n.h / 100 +
        ')" fill="none" stroke="#30494d" stroke-width="2"><circle cx="0" cy="13" r="12"/>' +
        '<path d="M0 25V65 M-24 40L0 30L24 40 M-22 94L0 65L22 94"/></g>' +
        textSvg(n.label, cx, n.y + n.h + 18, 14, 'middle', '#223c40', 20);
    } else if (n.kind === 'start') {
      s += '<circle cx="' + (n.x + 12) + '" cy="' + (n.y + 12) + '" r="12" fill="#183c41"/>';
    } else if (n.kind === 'text') {
      const [title, detail] = n.label.split('\n');
      s +=
        textSvg(title, n.x, n.y + 17, 18, 'start', '#183c41', 64) +
        textSvg(detail, n.x, n.y + 42, 15, 'start', '#516366', 72);
    } else {
      s += ['usecase', 'feature'].includes(n.kind)
        ? '<ellipse cx="' +
          (n.x + n.w / 2) +
          '" cy="' +
          (n.y + n.h / 2) +
          '" rx="' +
          n.w / 2 +
          '" ry="' +
          n.h / 2 +
          '" fill="#fff8f8" stroke="#455c60"/>'
        : '<rect x="' +
          n.x +
          '" y="' +
          n.y +
          '" width="' +
          n.w +
          '" height="' +
          n.h +
          '" rx="' +
          (n.kind === 'external' ? 0 : 14) +
          '" fill="#eff7f5" stroke="#455c60"/>';
      const label = n.kind === 'usecase' ? n.id + '\n' + n.label : n.label;
      const lines = wrap(label);
      s += textSvg(label, n.x + n.w / 2, n.y + n.h / 2 - (lines.length - 1) * 10 + 5, 16);
    }
  }
  s +=
    '<rect x="245" y="900" width="1040" height="125" rx="10" fill="#fff5de" stroke="#d5c397"/>' +
    textSvg(p.note, 265, 928, 15, 'start', '#655838', 124);
  return s + '</g></svg>';
}
await fs.writeFile(
  path.join(dir, 'hon-viet-use-cases.drawio'),
  '<?xml version="1.0" encoding="UTF-8"?><mxfile host="app.diagrams.net" agent="Hon Viet documentation export" version="24.7.17">' +
    pages.map(toXml).join('') +
    '</mxfile>',
);
for (const [i, p] of pages.entries())
  await fs.writeFile(path.join(dir, 'diagrams', String(i + 1).padStart(2, '0') + '.svg'), toSvg(p));
await fs.writeFile(path.join(dir, 'use-cases.json'), JSON.stringify(pages, null, 2));
const rows = [['Mã', 'Use case', 'Nguồn mã', 'Màn hình', 'Điều kiện / quy tắc']];
for (const p of pages)
  for (const n of p.nodes)
    if (n.kind === 'usecase') rows.push([n.id, n.label, n.source, n.screens, n.rule]);
await fs.writeFile(
  path.join(dir, 'doi-chieu-use-case.csv'),
  '\uFEFF' +
    rows
      .map((r) => r.map((v) => '"' + String(v || '').replaceAll('"', '""') + '"').join(','))
      .join('\r\n'),
);
console.log(
  'Created ' + pages.length + ' diagram pages; ' + (rows.length - 1) + ' mapped use cases.',
);
