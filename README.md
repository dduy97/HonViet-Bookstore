<p align="center">
  <img src="public/brand/hon-viet-lotus.webp" width="80" alt="Biểu trưng Hồn Việt">
</p>

# Hồn Việt — Nhà sách trực tuyến

**Bài tập lớn · Phân tích thiết kế hướng đối tượng**

Hồn Việt kết nối trải nghiệm chọn sách của độc giả với quy trình xử lý đơn của nhà sách. Độc giả có thể tìm sách, đặt mua và gửi đánh giá sau khi nhận hàng. Chủ cửa hàng theo dõi tồn kho, doanh thu và phân quyền cho nhân viên.

[Chạy dự án](#1-chạy-dự-án) · [Trình diễn](#2-trình-diễn-sản-phẩm) · [Kiểm thử](#3-kiểm-thử-và-đóng-gói) · [Mã nguồn](#4-cấu-trúc-mã-nguồn) · [Tài liệu](#5-tài-liệu)

## 1. Chạy dự án

Cài **Node.js 24.x** kèm npm. Giải nén toàn bộ tệp ZIP vào một thư mục riêng. Mở PowerShell tại thư mục chứa cả `package.json` và `package-lock.json`. Lần cài đặt đầu tiên cần Internet để tải thư viện.

```powershell
node --version
npm ci
if (-not (Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
npm run dev
```

Giữ cửa sổ lệnh đang chạy. Khi Vite và API đã sẵn sàng, mở **[Cửa hàng Hồn Việt](http://127.0.0.1:5173/)**. Nếu cổng 5173 đang bận, dùng địa chỉ ở dòng `Local` của Vite.

| Điểm truy cập                                      | Mục đích                                             |
| -------------------------------------------------- | ---------------------------------------------------- |
| [Cửa hàng](http://127.0.0.1:5173/)                 | Khám phá 300 đầu sách thuộc 22 nhóm                  |
| [Tài khoản](http://127.0.0.1:5173/tai-khoan)       | Đăng ký độc giả hoặc đăng nhập bằng tài khoản đã cấp |
| [Quản trị](http://127.0.0.1:5173/admin)            | Quản lý cửa hàng theo quyền của tài khoản            |
| [Trạng thái API](http://127.0.0.1:3001/api/health) | Kiểm tra máy chủ qua giá trị `status` bằng `ok`      |

**Đăng nhập quản trị lần đầu.** Khi tạo cơ sở dữ liệu mới với cấu hình mặc định, máy chủ tạo tài khoản `admin@honviet.local` và lưu mật khẩu ngẫu nhiên trong `data/admin-bootstrap.txt`. Dùng trang đăng nhập chung, sau đó mở mục Quản trị. Giữ kín tệp này và đổi mật khẩu sau khi đăng nhập.

SQLite đi kèm Node.js. Ứng dụng tự khởi tạo dữ liệu từ các tệp JSON. Có thể chạy toàn bộ kịch bản mua hàng trả tiền khi nhận sách (COD) với cấu hình mặc định.

> **Nếu thấy `Cannot GET /` ở cổng 3001**, hãy mở địa chỉ của Vite ở cổng 5173. Nếu `npm ci` báo thiếu tệp khóa, kiểm tra thư mục hiện tại bằng `Get-ChildItem package.json, package-lock.json`.

## 2. Trình diễn sản phẩm

Mở hai cửa sổ trình duyệt, trong đó một cửa sổ ở chế độ riêng tư để tách phiên đăng nhập.

| Bước          | Độc giả                                                         | Quản trị viên                                          |
| ------------- | --------------------------------------------------------------- | ------------------------------------------------------ |
| 1 · Chọn sách | Đăng ký, tìm một cuốn còn hàng và thêm vào giỏ.                 | Ghi nhận tồn kho ban đầu của sách.                     |
| 2 · Đặt đơn   | Chọn sản phẩm, nhập địa chỉ thử nghiệm, chọn COD và lưu mã đơn. | Tìm đơn theo mã và đối chiếu số sách đã trừ trong kho. |
| 3 · Xử lý     | Theo dõi đơn trong tài khoản cá nhân.                           | Xác nhận đơn, chuyển sang đang giao rồi hoàn thành.    |
| 4 · Đối chiếu | Mở lại đúng cuốn sách và gửi đánh giá bằng chữ.                 | Kiểm tra đánh giá, báo cáo tháng và nhật ký hoạt động. |

Xem [các tình huống kiểm tra bổ sung](docs/HON_VIET.md) để thử hủy đơn, trả hàng và kiểm tra quyền đánh giá.

**Dịch vụ tùy chọn.** Để gửi thư khôi phục qua Gmail trên Windows, chạy `npm run smtp:setup`, khởi động lại API rồi chạy `npm run smtp:check`. Xem [hướng dẫn Gmail](docs/GMAIL_PASSWORD_RESET.md) và [cấu hình VietQR, SePay, đăng nhập Google](docs/OPERATIONS.md). Chỉ dùng dữ liệu thử nghiệm khi trình diễn. Hệ thống ghi nhận việc hoàn tiền sau khi người vận hành thực hiện giao dịch bên ngoài.

## 3. Kiểm thử và đóng gói

| Lệnh                         | Chức năng                                                     |
| ---------------------------- | ------------------------------------------------------------- |
| `npm run format:check`       | Kiểm tra quy cách trình bày mã nguồn và tài liệu              |
| `npm run typecheck`          | Kiểm tra kiểu TypeScript và khai báo chưa sử dụng             |
| `npm run test:unit`          | Chạy riêng các kiểm thử đơn vị về nghiệp vụ                   |
| `npm test`                   | Chạy toàn bộ kiểm thử Node.js, API và giao diện React         |
| `npm run build`              | Kiểm tra TypeScript và tạo giao diện triển khai trong `dist/` |
| `npm run package:submission` | Tạo bản ZIP nộp bài mới trong `artifacts/` trên Windows       |

Để chạy bản đã biên dịch, dừng `npm run dev` bằng `Ctrl+C`, chạy `npm run build` rồi `npm start`. Mở [http://127.0.0.1:3001/](http://127.0.0.1:3001/). Ở chế độ này Express phục vụ cả giao diện và API. Nếu kiểm tra liên kết trong email, đặt `PUBLIC_APP_URL` theo địa chỉ đang dùng trước khi khởi động máy chủ.

Bản nộp gồm mã nguồn, tệp khóa thư viện, dữ liệu sách, ảnh, kiểm thử, tài liệu và quy trình GitHub Actions. Mỗi máy khởi tạo cơ sở dữ liệu riêng. Các tài khoản, đơn hàng, sách tự thêm trong SQLite, tệp tải lên và cấu hình bí mật trên máy phát triển đều được giữ ngoài bản ZIP.

## 4. Cấu trúc mã nguồn

| Điểm bắt đầu                                                                       | Trách nhiệm                                           |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------- |
| [src/main.tsx](src/main.tsx) → [src/App.tsx](src/App.tsx)                          | Khởi tạo React 19, điều hướng cửa hàng và quản trị    |
| [src/pages](src/pages) · [src/components](src/components) · [src/admin](src/admin) | Các trang, thành phần dùng chung và màn hình quản trị |
| [server/index.js](server/index.js) → [server/app.js](server/app.js)                | Khởi động Express 5, kết nối dữ liệu và đăng ký API   |
| [server/routes](server/routes) · [server/services](server/services)                | Tiếp nhận yêu cầu, kiểm tra quyền và xử lý nghiệp vụ  |
| [server/db.js](server/db.js) · [data](data)                                        | Khởi tạo SQLite, giao dịch và dữ liệu danh mục        |
| [tests](tests) · [ci-cd.yml](.github/workflows/ci-cd.yml)                          | Kiểm thử tự động và cấu hình GitHub Actions           |

## 5. Tài liệu

- **Phân tích và thiết kế** · [Backlog và tiêu chí chấp nhận](docs/AGILE.md) · [Kiến trúc](docs/ARCHITECTURE.md) · [API](docs/API.md)
- **Kiểm thử** · [Phạm vi và kết quả](docs/VERIFICATION.md) · [Hướng dẫn cho thành viên](docs/TEAM_TESTING.md)
- **Vận hành** · [Cài đặt và bảo trì](docs/OPERATIONS.md) · [CI/CD và triển khai](docs/CI_CD.md) · [Nguồn dữ liệu](docs/DATA.md)

Quy trình GitHub Actions khai báo bước cài đặt, kiểm thử và biên dịch khi có push hoặc pull request. Việc triển khai máy chủ demo cần cấu hình môi trường và kích hoạt thủ công trên nhánh `main`. Kết quả kiểm thử cục bộ được ghi riêng trong tài liệu kiểm thử.

### Nguồn tham khảo và công cụ hỗ trợ

Dự án phục vụ mục đích học tập. Thông tin và hình ảnh sách có nguồn từ [Fahasa](https://www.fahasa.com/). Xem [nguồn tham khảo](docs/HON_VIET.md#nguồn-tham-khảo) để tra cứu thêm. ChatGPT và Codex hỗ trợ xây dựng giao diện, xử lý nghiệp vụ, rà soát mã, viết kiểm thử và biên soạn tài liệu.
