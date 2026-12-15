# Kiểm thử và xác minh

[Trang chính](../README.md) · [Kịch bản kiểm tra trên giao diện](HON_VIET.md)

## Phạm vi kiểm tra

Môi trường tham chiếu là Windows, Node.js 24 và SQLite. Chạy các lệnh sau tại thư mục gốc sau khi cài thư viện bằng `npm ci`.

| Lệnh                   | Kết quả đối chiếu                                           |
| ---------------------- | ----------------------------------------------------------- |
| `npm run format:check` | Prettier kiểm tra mã nguồn và tài liệu                      |
| `npm run typecheck`    | TypeScript kiểm tra kiểu và khai báo chưa dùng              |
| `npm run test:unit`    | 25 kiểm thử đơn vị                                          |
| `npm test`             | 93 kiểm thử Node.js và 37 kiểm thử giao diện, tổng cộng 130 |
| `npm run build`        | Sinh `dist/index.html` và các tệp phục vụ giao diện         |

25 kiểm thử đơn vị nằm trong 93 kiểm thử Node.js. Khi tổng hợp kết quả, chỉ cộng số kiểm thử của hai tiến trình trong `npm test`. Đối chiếu các dòng `pass`, `fail` và `skipped` trong từng tiến trình.

## Truy vết nghiệp vụ đến mã kiểm thử

| Tình huống           | Điều kiện cần kiểm tra                                              | Mã kiểm thử                                                                                                         |
| -------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Phí giao hàng        | Xét các giá trị 299.999, 300.000 và 300.001 ₫ quanh ngưỡng miễn phí | [checkout.unit.test.js](../tests/checkout.unit.test.js)                                                             |
| Giỏ hàng và nhận xét | Kiểm tra giới hạn số đầu sách và lọc từ ngữ                         | [policy.unit.test.js](../tests/policy.unit.test.js)                                                                 |
| Đặt đơn              | Gửi lại yêu cầu và kiểm tra tồn kho                                 | [orders.test.js](../tests/orders.test.js)                                                                           |
| Khách hủy đơn        | Kiểm tra quyền truy cập và trạng thái cho phép hủy                  | [customer-cancel.test.js](../tests/customer-cancel.test.js)                                                         |
| Thanh toán           | Đối soát giao dịch và ngăn ghi nhận trùng                           | [qr-payments.test.js](../tests/qr-payments.test.js)                                                                 |
| Trả hàng             | Đối chiếu kho, báo cáo doanh thu, chi tiêu và quyền đánh giá        | [store-workflows.test.js](../tests/store-workflows.test.js)                                                         |
| Tài khoản            | Kiểm tra khôi phục mật khẩu và xác minh khi đổi email               | [password-reset.test.js](../tests/password-reset.test.js) · [email-changes.test.js](../tests/email-changes.test.js) |
| Giao diện            | Mô phỏng thao tác người dùng trên React với jsdom                   | [ui.test.tsx](../tests/ui.test.tsx)                                                                                 |

## Ví dụ kiểm thử hồi quy

**Cho trước** một độc giả chỉ có một đơn hoàn thành gồm ba cuốn giá 100.000 ₫ mỗi cuốn, giao tiêu chuẩn, không dùng mã giảm giá. Tổng chi tiêu là 300.000 ₫.

**Khi** khách yêu cầu trả toàn bộ đơn, nhà sách duyệt và xác nhận đã nhận lại sách.

**Thì** tồn kho trở về mức ban đầu, doanh thu và chi tiêu của khách về 0 ₫. Đơn này không còn cấp quyền đánh giá. Yêu cầu xác nhận nhận lại sách lần thứ hai bị từ chối.

```powershell
node --test --test-name-pattern="Order access, stock threshold" tests/store-workflows.test.js
```

## Kiểm tra ngoài bộ tự động

Sau khi biên dịch, chạy `npm start` và kiểm tra trang chủ, trang quản trị, `/api/health` cùng `/api/books` ở cổng 3001. Dùng [kịch bản sử dụng](HON_VIET.md) để kiểm tra giao diện với hai vai trò.

Kiểm thử với dịch vụ mô phỏng chỉ xác minh cách ứng dụng xử lý phản hồi. Khả năng nhận thư Gmail thực tế, giao dịch ngân hàng, thiết bị xác thực và triển khai lên máy chủ cần được kiểm tra riêng trong môi trường đã cấu hình.
