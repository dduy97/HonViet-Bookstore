# API

## Sách gợi ý

`GET /api/books/:id/recommendations` nhận ID hoặc slug và trả mảng tối đa 8 sách đang hoạt động, không có sách hiện tại. Thứ tự ưu tiên: còn hàng, trùng tác giả, trùng thể loại, số bán và mức giá gần sách đang xem. Trả 404 nếu sách gốc không tồn tại hoặc đã ẩn. Giá trả về đã áp dụng flash sale còn hiệu lực như danh mục.

## Bộ lọc danh mục

Danh mục bổ sung: `GET /api/admin/categories` trả danh sách tên và số đầu sách; `POST /api/admin/categories` nhận `{ "name": "Tên danh mục" }`, cần quyền `catalog`. Tên đã tồn tại trả 409; tên không hợp lệ trả 400. `GET /api/categories` bao gồm cả danh mục mới chưa có sách.

Báo cáo: `GET /api/admin/overview?month=2026-12&demo=false` cần quyền `overview`; trả `periodStart`, `periodEnd`, `revenue`, `completedOrders`, `soldUnits`, `days`, `topBooks`, `categorySales` bên cạnh số liệu kho/đơn toàn thời gian. Không truyền `month` thì dùng `days=7|30`. Doanh thu và xếp hạng tính trên đơn hoàn thành, loại các đơn đã trả hàng.

Đánh giá: `GET /api/books/:id/reviews` trả thêm `canReview` theo tài khoản và `photoEnabled`. `PUT` yêu cầu tài khoản khách đã mua đúng sách trong đơn hoàn thành (không tính đơn mẫu). Không đủ điều kiện trả 403; nội dung bị bộ lọc từ chối hoặc ảnh chưa kiểm tra được trả 422 và không thay đánh giá cũ. Nội dung hợp lệ lưu `published` ngay. `DELETE` vẫn cho phép chủ đánh giá xóa nội dung của mình.

Quên mật khẩu: `GET /api/auth/password-reset/options` trả khả năng gửi thư. `POST /api/auth/password-reset/request` nhận email, trả cùng phản hồi 202 cho tài khoản tồn tại/không tồn tại, giới hạn gửi lại. `POST /api/auth/password-reset/validate` nhận `{token}` để kiểm tra hạn dùng trước khi mở form. `POST /api/auth/password-reset/confirm` nhận `{token,password}` hoặc `{email,code,password}`; kiểm tra mật khẩu và thu hồi mọi phiên sau khi đổi thành công.

`GET /api/books?facets=true` trả thêm `facets`. Các khóa gồm `genre`, `brand`, `supplier`, `madeIn`, `origin`, `age`, `school`, `grade`, `publisher` và `format`. Truyền khóa nhiều lần để chọn một trong các giá trị cùng nhóm. Sách phải khớp tất cả các nhóm đã chọn.

## Ảnh đại diện

Tài khoản đã đăng nhập dùng `PUT /api/account/avatar` để tải ảnh JPEG, PNG hoặc WebP tối đa 4 MB. Gửi trực tiếp nội dung ảnh với `Content-Type` phù hợp. API chuẩn hóa ảnh thành WebP 256 × 256 và trả URL có phiên bản. `GET /api/account/avatar` đọc ảnh của phiên hiện tại. `DELETE /api/account/avatar` xóa ảnh và trả `{ "avatar": null }`.

## Ưu đãi, địa chỉ và báo giá

| Method       | Endpoint                 | Chức năng                                                     |
| ------------ | ------------------------ | ------------------------------------------------------------- |
| GET          | `/promotions`            | Mã công khai và mã còn hiệu lực dành cho tài khoản hiện tại   |
| POST         | `/orders/quote`          | Báo giá theo sách, mã giảm giá, thành phố và phương thức giao |
| PATCH        | `/account/profile`       | Cập nhật họ tên của tài khoản đang đăng nhập                  |
| GET / POST   | `/account/addresses`     | Liệt kê hoặc tạo địa chỉ của tài khoản                        |
| PUT / DELETE | `/account/addresses/:id` | Sửa hoặc xóa địa chỉ thuộc tài khoản                          |
| GET / POST   | `/admin/coupons`         | Liệt kê hoặc tạo mã giảm giá                                  |
| PATCH        | `/admin/coupons/:code`   | Bật/tắt mã bằng `{ active }`                                  |

`POST /orders/quote` nhận `{ items, city, deliveryMethod, couponCode }`, trả tổng tiền, mức giảm, phí giao và các cách giao hợp lệ. `POST /orders` nhận thêm `couponCode`, `deliveryMethod` và `expectedTotal`. Tổng dự kiến không khớp báo giá hiện tại trả `409`. Khách cũ bỏ các trường tùy chọn vẫn đặt theo giao tiêu chuẩn.

Đơn mới trả thêm `discount`, `couponCode` và `delivery`. Các đơn cũ có mức giảm bằng 0 và thông tin giao hàng là `null`. Hủy đơn trước vận chuyển trả lượt mã vì số lượt chỉ đếm đơn chưa hủy.

Base URL: `/api`. Request/response dùng JSON. Lỗi có dạng `{ "message": "..." }`.

## Công khai

| Method | Endpoint           | Chức năng                             |
| ------ | ------------------ | ------------------------------------- |
| GET    | `/health`          | Trạng thái dịch vụ                    |
| GET    | `/categories`      | Danh mục đang bán và số sách          |
| GET    | `/books`           | Tìm, lọc, sắp xếp, phân trang         |
| GET    | `/books/:idOrSlug` | Chi tiết sách đang bán                |
| POST   | `/auth/register`   | Đăng ký khách hàng                    |
| POST   | `/auth/login`      | Đăng nhập                             |
| GET    | `/auth/me`         | User an toàn hoặc `null`              |
| POST   | `/auth/logout`     | Thu hồi phiên                         |
| POST   | `/orders`          | Đặt hàng; bắt buộc `Idempotency-Key`  |
| GET    | `/orders`          | Danh sách đơn của tài khoản đăng nhập |
| GET    | `/orders/:id`      | Chi tiết đơn với quyền truy cập       |

`GET /books` hỗ trợ `q`, `category`, `min`, `max`, `available=true`, `featured=true`, `sort`, `page`, `limit`. `limit` tối đa 100. `sort` gồm `featured`, `price-asc`, `price-desc`, `title`, `discount`. Response: `{ items, total, page, pages }`.

Register: `{ name, email, password }`. Login: `{ email, password }`. Trả user `{ id, name, email, role }` và cookie HttpOnly; không trả mật khẩu hoặc hash.

### Tạo đơn

Header `Idempotency-Key` là UUID ngẫu nhiên hoặc chuỗi 32–80 ký tự gồm chữ, số và dấu gạch ngang. Giữ nguyên key khi thử lại cùng payload, tạo key mới khi đổi nội dung. Key phải được giữ riêng tư vì tham gia tạo token truy cập đơn.

```json
{
  "customer": {
    "name": "Người nhận",
    "phone": "0901234567",
    "email": "",
    "address": "123 Đường Ví Dụ, Phường Ví Dụ",
    "city": "TP. Hồ Chí Minh"
  },
  "items": [{ "bookId": "8935235247376", "quantity": 1 }],
  "note": "Giao trong giờ hành chính"
}
```

Response: `{ order, accessToken, repeated }`. Lần đầu `201`, gửi lại đúng key/payload `200`. `quantity` mỗi đầu sách tối đa 20 sau khi gộp dòng trùng. Số điện thoại trong hồ sơ, sổ địa chỉ, thông tin khách hàng và đơn hàng được lưu theo dạng 10 chữ số, bắt đầu bằng `0` và chữ số thứ hai khác `0`. Ví dụ `+84 901 234 567` được chuyển thành `0901234567`. Số điện thoại bắt buộc khi lưu địa chỉ và đặt hàng.

Để xem đơn khách: gửi `X-Order-Token: <accessToken>` tới `GET /orders/:id`. Tài khoản chủ đơn và admin được xem qua cookie. Không có quyền nhận `404`, tránh tiết lộ đơn có tồn tại hay không.

## Quản trị

Tất cả endpoint dưới đây bắt buộc phiên có `role=admin`.

| Method | Endpoint                      | Chức năng                             |
| ------ | ----------------------------- | ------------------------------------- |
| GET    | `/admin/overview`             | Thống kê và dữ liệu biểu đồ           |
| GET    | `/admin/books`                | Tất cả sách, kể cả đã ẩn              |
| POST   | `/admin/books`                | Tạo sách, tồn kho ban đầu bằng 0      |
| PUT    | `/admin/books/:id`            | Cập nhật thông tin và giá             |
| PATCH  | `/admin/books/:id/visibility` | `{ active: true/false }`              |
| POST   | `/admin/books/:id/stock`      | `{ delta: 10, reason: "Nhập hàng…" }` |
| GET    | `/admin/orders`               | 20 đơn mỗi trang, xem bộ lọc bên dưới |
| PATCH  | `/admin/orders/:id/status`    | `{ status: "confirmed" }`             |
| GET    | `/admin/customers`            | Tài khoản, số đơn và tổng chi tiêu    |
| GET    | `/admin/inventory`            | 300 biến động kho gần nhất            |
| GET    | `/admin/audit`                | Nhật ký và nhóm người thực hiện       |

Nhật ký hỗ trợ `day=YYYY-MM-DD` theo giờ Việt Nam, `role=owner|staff|customer|system|unknown` và `page`. Khi gửi `page`, API trả tối đa 201 mục để giao diện biết có trang tiếp theo hay không. Mỗi trang hiển thị 200 mục.

`POST /api/admin/flash-sales` nhận `startsAt`, `endsAt` và mảng `books` với tối đa 50 mục `{ bookId, price, quota }`. API lưu toàn bộ lịch trong cùng một giao dịch. Yêu cầu một sách qua `bookId`, `price`, `quota` vẫn dùng được.

Schema sách được khai báo trong `server/validation.js`. Các trường tối thiểu là `title`, `category`, `price`, `originalPrice`, `image`. `originalPrice >= price`, giá là số nguyên dương. Ảnh dùng HTTPS hoặc `/covers/<filename>`. Thông tin nguồn cũ được giữ khi sửa sách; `stock` không thể sửa thông qua endpoint thông tin sách.

## Mã trạng thái

| HTTP | Ý nghĩa                                                             |
| ---- | ------------------------------------------------------------------- |
| 400  | Đầu vào không hợp lệ                                                |
| 401  | Chưa đăng nhập                                                      |
| 403  | Không đủ quyền hoặc mutation khác origin                            |
| 404  | Không tìm thấy hoặc không được truy cập đơn                         |
| 409  | Thiếu tồn, sai chuyển trạng thái, trùng email hoặc key khác payload |
| 429  | Vượt giới hạn yêu cầu                                               |
| 500  | Lỗi nội bộ; chi tiết chỉ ghi ở máy chủ                              |

## Hồ sơ và thanh toán QR

- `GET /api/account/profile`, `PATCH /api/account/profile`: tên, điện thoại, giới tính, ngày sinh; chỉ hồ sơ đang đăng nhập.
- `POST /api/account/password`: `{currentPassword,newPassword}`; giới hạn 10 yêu cầu/15 phút, băm bcrypt và thu hồi các phiên khác.
- `GET /api/payment-config`: cấu hình nhận tiền công khai; `enabled` điều khiển lựa chọn QR.
- `PUT /api/admin/payment-config`: admin lưu `{bank,account,holder}`, kiểm tra mã thuộc danh sách VietQR.
- `POST /api/orders`: thêm `paymentMethod: "cod" | "qr"`, mặc định COD; không nhận trạng thái hay số tiền thanh toán từ client.
- `POST /api/orders/:id/payment-report`: chủ đơn hoặc `X-Order-Token`; chỉ báo đã chuyển, không ghi nhận đã nhận tiền.
- `PATCH /api/admin/orders/:id/payment`: `{confirmed:true}`, chỉ admin, ghi nhật ký đối soát một lần, từ chối đơn đã hủy.
- Trạng thái payment: `pending`, `reported`, `paid`, `refund_required`, `refunded`. QR chưa paid không được giao. Đơn QR đã trả rồi hủy cần hoàn tiền ngoài hệ thống.

## Đặt hàng, đổi trả và xác minh đăng ký

Các đường dẫn dưới đây dùng tiền tố `/api`.

- `GET /auth/signup/options` trả `required`. Khi cần xác minh, gửi `POST /auth/signup/code` với `{email}`, rồi thêm trường `code` dạng chuỗi 6 chữ số vào `POST /auth/register`.
- `POST /admin/coupons` hỗ trợ `scope` là `public`, `private` hoặc `personal`. Mã cá nhân cần trường `email` của khách đã đăng ký. `perUser` là giới hạn lượt cho mỗi tài khoản, để trống nếu không giới hạn.
- `GET /orders/lookup/HV-XXXXXX` yêu cầu `X-Order-Token`. Khi tìm đúng một đơn, dùng mã đầy đủ trong kết quả cho các thao tác sau.
- Đơn có tổng 0 ₫ nhận `payment.method=free`. Đơn QR mới có `expiresAt` khi còn chờ chuyển khoản.
- `GET /admin/orders` trả `{items,counts,total,page,pages}`. Dùng `page` từ 1, `q` tìm tên, điện thoại hoặc mã đơn, `status` lọc trạng thái và `demo=true` để bao gồm đơn mẫu. Bộ lọc `task` nhận `returns`, `refunds` hoặc `reports`. `counts` đếm theo trạng thái trước khi áp dụng bộ lọc tìm kiếm và công việc.
- `POST /orders/:id/return` nhận `{kind,reason}` từ chủ đơn hoặc người có mã truy cập. Chọn `return` hoặc `exchange`.
- `PATCH /admin/orders/:id/return` nhận `{state,note}`. Nhân viên có quyền đơn hàng chọn `approved` hoặc `rejected`. Chỉ đơn đã duyệt mới nhận `received` để cập nhật kho.
- `PATCH /admin/orders/:id/refund` nhận `{reference}`. Cần cả quyền đơn hàng và thanh toán. Chỉ chuyển từ `refund_required` sang `refunded` với mã đối soát chưa dùng. API chỉ ghi nhận giao dịch đã thực hiện.
- `GET /books/:id/reviews?page=2` trả tối đa 20 đánh giá công khai. Số lượng và điểm trung bình tính trên tất cả các trang.
- `POST /admin/books` và `PUT /admin/books/:id` nhận thêm `cost` và `threshold`. Báo cáo `GET /admin/overview` có thêm lãi gộp ước tính `grossProfit` và số đơn thiếu giá vốn `missingCosts`.

## Hỗ trợ tài khoản và thay đổi email

Các đường dẫn dưới đây dùng tiền tố `/api/auth`. Phản hồi và nhật ký không chứa liên kết xác nhận. Máy chủ chỉ lưu giá trị băm của mã yêu cầu và mã trong liên kết.

- `POST /recovery-support` nhận `{email,newEmail}` và trả 202 kèm `receipt` dạng chuỗi 8 số. Thời hạn xét duyệt là 72 giờ.
- `GET /recovery-support?page=1` chỉ dành cho chủ cửa hàng, trả `{items,more,available}`, tối đa 10 hồ sơ mỗi trang.
- `POST /recovery-support/:id` chỉ dành cho chủ cửa hàng. Gửi `{action:"reject"}` để từ chối, hoặc `{action:"approve",proof,receipt,password}` để duyệt. `proof` là `in_person` hoặc `callback`. Mật khẩu ở đây là mật khẩu của chủ cửa hàng.
- `POST /email-change/request` nhận `{newEmail,password}` của khách đang đăng nhập.
- `POST /email-change/validate` nhận `{kind,token}`. Loại `support` tương ứng khôi phục có xét duyệt, `email` tương ứng tự đổi email.
- `POST /email-change/confirm` nhận thêm `password`. Khách đặt mật khẩu mới nếu dùng `support` hoặc xác nhận mật khẩu hiện tại nếu dùng `email`. Liên kết có hiệu lực 20 phút, chỉ dùng một lần.
