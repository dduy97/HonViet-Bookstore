# Kiến trúc

## Thành phần

| Tầng        | Công nghệ                          | Trách nhiệm                                          |
| ----------- | ---------------------------------- | ---------------------------------------------------- |
| Giao diện   | React 19, TypeScript, React Router | Cửa hàng, chi tiết sách, thanh toán và quản trị      |
| Chuyển động | CSS 3D, Motion                     | Chuyển gáy/mặt bìa, caption, mở thông tin            |
| API         | Node.js 24, Express 5              | Xác thực, dữ liệu sách, đơn hàng, nghiệp vụ quản trị |
| Dữ liệu     | SQLite qua `node:sqlite`           | Sách, tài khoản, phiên, đơn, lịch sử kho và audit    |
| Validation  | Zod                                | Kiểm tra đầu vào ở máy chủ                           |
| Build       | Vite 7                             | Dev proxy và đóng gói frontend                       |

Frontend gọi `/api` cùng origin. Trong môi trường phát triển, Vite chuyển tiếp `/api` tới cổng 3001. Trong bản production, Express phục vụ cả API lẫn `dist`.

## Các bảng

| Bảng                  | Nội dung                                                             |
| --------------------- | -------------------------------------------------------------------- |
| `users`               | Tài khoản, email duy nhất, mật khẩu băm bcrypt, vai trò              |
| `sessions`            | SHA-256 của token ngẫu nhiên và thời điểm hết hạn                    |
| `books`               | Giá, tồn, danh mục, hiển thị, nổi bật và JSON thông tin sách         |
| `orders`              | Ảnh chụp sản phẩm/giá tại lúc đặt, người nhận, tổng tiền, trạng thái |
| `inventory_movements` | Mọi biến động kho với số lượng, lý do, người thực hiện               |
| `audit_logs`          | Thay đổi sản phẩm, trạng thái đơn và điều chỉnh tồn                  |

Đơn giữ snapshot tên sách, ảnh, giá và số lượng. Sửa/ẩn sách về sau không làm thay đổi đơn đã đặt. Các dữ liệu liên hệ chỉ được trả cho admin, chủ đơn hoặc người có token truy cập đơn.

## Luồng đặt hàng

1. Giao diện tải lại thông tin các sản phẩm trước khi hiển thị checkout.
2. Khách gửi người nhận, danh sách ID/số lượng và một `Idempotency-Key` ngẫu nhiên.
3. Máy chủ kiểm tra schema; giá và phí giao hàng tính từ database.
4. `BEGIN IMMEDIATE` khóa giao dịch ghi, gộp các dòng cùng sách, kiểm tra trạng thái bán và tồn kho.
5. Tạo đơn và trừ kho trong cùng transaction, ghi biến động kho và audit.
6. `COMMIT`; trả mã đơn và token truy cập riêng tư.
7. Nếu cùng yêu cầu gửi lại với cùng key, trả lại đơn cũ và không trừ kho lần hai. Payload khác với key cũ bị trả `409`.

Khi bất kỳ đầu sách nào không đủ tồn hoặc không còn bán, toàn bộ giao dịch được rollback. Không có đơn dở dang hoặc trừ kho một phần.

## Luồng xử lý đơn

```text
pending ──> confirmed ──> shipping ──> completed
   │            │
   └──> cancelled <───┘
```

Hủy đơn hoàn lại tất cả sách trong cùng transaction với thay đổi trạng thái. Đơn `cancelled` và `completed` không được chuyển tiếp; nhờ đó không thể hoàn kho trùng. Sau khi giao, yêu cầu đổi hoặc trả hàng có quy trình riêng trong `server/routes/after-sales.js`. Khi nhận lại hàng trả, hệ thống hoàn kho và ghi nhận khoản cần hoàn. Nhân viên nhập mã đối soát sau khi hoàn tiền bên ngoài hệ thống.

Doanh thu dashboard chỉ cộng đơn `completed` chưa trả hàng. Mặc định hệ thống loại đơn mẫu. Biểu đồ lấy ngày cập nhật hoàn thành theo múi giờ `Asia/Bangkok`. Đơn mới và đơn đã hủy không tạo doanh thu.

## Xác thực và bảo vệ API

- Mật khẩu băm bcrypt với cost 12; tài khoản admin khởi tạo bằng mật khẩu cấu hình hoặc ngẫu nhiên.
- Token phiên 256 bit, chỉ lưu hash trong SQLite. Cookie `HttpOnly`, `SameSite=Strict`, hết hạn sau 7 ngày.
- Đăng xuất xóa session phía máy chủ. `COOKIE_SECURE=true` bật cookie Secure khi triển khai HTTPS.
- Admin middleware kiểm tra vai trò phía máy chủ trên tất cả route `/api/admin`.
- Register chỉ tạo `customer`, bỏ qua trường `role` do client gửi.
- Chặn mutation khác origin bằng kiểm tra Origin và Sec-Fetch-Site; không bật CORS công khai.
- Rate limit API, đăng nhập/đăng ký và tạo đơn.
- Helmet, CSP, JSON body tối đa 64 KiB, query SQL có bind parameter.
- Các phản hồi xác thực, admin và đơn hàng có `Cache-Control: no-store`.
- Token truy cập đơn gửi bằng header, không đặt trong URL.
- Nội dung mô tả render dưới dạng văn bản, không chèn HTML nguồn vào ứng dụng.

## Quyết định thiết kế

SQLite phù hợp để chạy và đánh giá nhanh trên một máy, không cần cài MySQL/PostgreSQL. Trường metadata biến đổi giữa các sách nằm trong JSON; các trường tham gia truy vấn/giao dịch dùng cột riêng. Admin được chia chunk bằng `React.lazy` để giảm JavaScript tải khi khách mở cửa hàng.

Gáy sách được dựng từ tiêu đề và tác giả, có màu thiết kế riêng. Ảnh bìa là dữ liệu thật. Đây là cách tái hiện hiệu ứng kệ sách khi nguồn không có ảnh chụp gáy sách. Những giá trị metadata không có được hiển thị rõ là chưa có thông tin.
