# Vận hành

## Biến môi trường

| Biến             | Mặc định                  | Ý nghĩa                           |
| ---------------- | ------------------------- | --------------------------------- |
| `PORT`           | `3001`                    | Cổng Express                      |
| `HOST`           | `127.0.0.1`               | Chỉ lắng nghe trên máy cục bộ     |
| `DATABASE_PATH`  | `./data/bookstore.sqlite` | Đường dẫn SQLite                  |
| `ADMIN_EMAIL`    | `admin@honviet.local`     | Email admin lúc khởi tạo          |
| `ADMIN_PASSWORD` | Sinh ngẫu nhiên           | Mật khẩu lúc khởi tạo lần đầu     |
| `COOKIE_SECURE`  | `false`                   | Đặt `true` khi chạy qua HTTPS     |
| `SCRAPE_LIMIT`   | `100`                     | Số sách mục tiêu khi chạy scraper |

Thư mục làm việc của các lệnh phải là thư mục gốc dự án. Không commit `.env`, SQLite, file mật khẩu admin hoặc log chứa dữ liệu khách.

## Kiểm tra trước khi dùng

1. Chạy `npm test`, `npm run build`, `npm start`.
2. Mở `/`, chọn gáy sách, mở trang chi tiết và dùng phím Tab để kiểm tra thứ tự di chuyển giữa các nút.
3. Kiểm tra các chiều rộng 390, 768 và 1440 px. Thử bật giảm chuyển động trong cài đặt thiết bị.
4. Tìm sách không dấu; lọc/sắp xếp và chuyển trang.
5. Thêm sách vào giỏ, đặt một đơn thử với thông tin giả, xem tổng tiền và trạng thái.
6. Đăng nhập admin, xác nhận đơn, chuyển giao hàng rồi hoàn thành. Kiểm tra dashboard và lịch sử kho.
7. Đặt một đơn khác, hủy tại bước chờ xác nhận; kiểm tra tồn kho được hoàn lại đúng một lần.
8. Thử ẩn/khôi phục một sách, nhập/xuất kho có lý do, kiểm tra audit.

Các test tự động sử dụng SQLite trong bộ nhớ và server trên cổng ngẫu nhiên. Không tạo tài khoản khách, đơn hoặc biến động kho thử nghiệm trong database chạy thật của dự án.

## Thu thập và nhập dữ liệu

Khi bảng `books` còn trống, hệ thống nạp bộ sách cơ sở từ `data/books.json`. Khi khởi động, hệ thống cũng kiểm tra bộ mở rộng trong `data/book-expansion.json` để bổ sung sách còn thiếu. Giá và tồn kho của sách hiện có do quản trị viên quản lý.

Để đánh giá một bộ dữ liệu cào lại bằng database riêng, dừng server đang chạy rồi dùng một đường dẫn mới:

```powershell
$env:DATABASE_PATH = '.\data\review.sqlite'
npm start
```

Lệnh này tạo database đánh giá mới; database trước đó được giữ nguyên. Không xóa database có đơn để chỉ cập nhật sách. Chỉnh từng đầu sách trong admin nếu muốn thay đổi dữ liệu đang vận hành. Chưa có đồng bộ giá tự động giữa JSON và database đã seed.

## Sao lưu

Dừng tiến trình Node trước khi sao chép `data/bookstore.sqlite` để có bản sao nhất quán. Nếu sao lưu khi database đang hoạt động ở WAL mode, cần giải pháp SQLite backup đúng chuẩn; không chỉ sao chép riêng file `.sqlite` đang ghi.

Giữ cả `public/covers`, `data/books.json` và các báo cáo nguồn cùng mã nguồn. Bảo vệ bản sao SQLite vì chứa thông tin nhận hàng và tài khoản.

## Cấu hình nhận chuyển khoản thật

1. Chủ cửa hàng lưu ngân hàng, số tài khoản và tên người nhận trong **Quản trị → Thanh toán QR**. Đơn QR giữ thông tin nhận tiền tại thời điểm đặt hàng.
2. Để tự đối soát, liên kết tài khoản nhận tiền với SePay. Đặt khóa API ít nhất 24 ký tự trong biến máy chủ `SEPAY_WEBHOOK_API_KEY`, khởi động lại API và cấu hình webhook SePay dùng cơ chế **API Key**. Địa chỉ webhook là đường dẫn `/api/payments/sepay/webhook` trên tên miền HTTPS công khai của cửa hàng. [Hướng dẫn webhook SePay](https://docs.sepay.vn/tich-hop-webhooks.html)
3. Khi nhận giao dịch đến ngân hàng với đúng số tài khoản, tổng tiền và nội dung của đơn, hệ thống xác nhận một lần, rồi cập nhật lịch sử thanh toán. Giao dịch cần kiểm tra xuất hiện trong **Thanh toán QR → Giao dịch ngân hàng**. Chủ cửa hàng hoặc nhân viên có quyền đối soát có thể xác nhận thủ công sau khi kiểm tra sao kê.

## Đăng nhập bằng Google và khóa truy cập

Chạy cục bộ ở [localhost:5173/tai-khoan](http://localhost:5173/tai-khoan) để dùng khóa truy cập. Khi triển khai qua HTTPS, đặt `AUTH_ORIGIN` thành origin công khai của cửa hàng và đặt `COOKIE_SECURE=true`. Reverse proxy cần giữ nguyên header `Host` công khai khi chuyển tiếp đến backend.

Để bật Google, điền `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET` trong `.env`. Thêm URL `<AUTH_ORIGIN>/api/auth/google/callback` vào danh sách redirect URI của OAuth client loại Web application, rồi khởi động lại máy chủ. Ví dụ chạy local dùng `AUTH_ORIGIN=http://localhost:5173`. Nút Google xuất hiện tại origin đã cấu hình. Tài khoản tạo qua Google được gắn với định danh Google. Tài khoản email đã đăng ký tiếp tục dùng mật khẩu hoặc khóa truy cập đã lưu. [Hướng dẫn cấu hình Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect).

## Khi triển khai công khai

- Chạy `npm ci`, `npm test`, `npm run build` trên máy chủ.
- Dùng HTTPS và `COOKIE_SECURE=true`; cấu hình reverse proxy giữ host gốc để kiểm tra Origin hoạt động đúng.
- Dùng mật khẩu admin riêng, cất file bootstrap ở nơi riêng tư hoặc gỡ file sau khi đã lưu thông tin an toàn.
- Database phải nằm trên ổ đĩa bền vững và có sao lưu; không lưu trong thư mục build tạm.
- Có thể đặt `HOST=0.0.0.0` khi hạ tầng yêu cầu, nhưng cần tự cấu hình tường lửa/proxy phù hợp.
- Chưa cấu hình `trust proxy`. Khi chạy sau proxy, cấu hình rõ số hop hoặc proxy tin cậy để rate limit nhận IP khách đúng; không bật tin cậy mọi proxy một cách chung chung.
- Tích hợp vận chuyển, thanh toán, email, quy trình trả hàng và thông tin chính sách kinh doanh thật trước khi nhận đơn thực.
- Nếu chạy nhiều instance hoặc tải ghi lớn, chuyển SQLite sang dịch vụ dữ liệu dùng chung, giữ các ràng buộc transaction và idempotency của đơn hàng.

## Lỗi thường gặp

**Không có sách:** kiểm tra `data/books.json`, chạy `npm run scrape` nếu cần, và chắc chắn khởi động tại thư mục gốc.

**Không đăng nhập được admin:** dùng mật khẩu được tạo ở lần chạy đầu trong `data/admin-bootstrap.txt`. Sửa `ADMIN_PASSWORD` sau khi đã có admin không đổi mật khẩu cũ.

**Cổng đã được dùng:** dừng phiên server cũ hoặc đổi `PORT`; khi đổi cổng API ở dev, cập nhật đích proxy trong `vite.config.ts`.

**Scraper trả 403/timeout:** kiểm tra mạng và Python 3. Script không vượt CAPTCHA; nếu nguồn thay đổi cấu trúc cần cập nhật parser và chạy lại test parser. Dữ liệu đang có không bị ghi đè nếu scraper không thu được sách nào.

**Thiếu trường sản phẩm:** trường nguồn không có được để rỗng; không cần điền giá trị phỏng đoán.

## Khôi phục mật khẩu và kiểm duyệt đánh giá

### Thiết lập Gmail trên Windows

1. Bật xác minh 2 bước cho Gmail gửi thư, rồi tạo **mật khẩu ứng dụng** đặt tên Hồn Việt tại <https://myaccount.google.com/apppasswords>. Đây là mật khẩu 16 ký tự dành riêng cho ứng dụng. [Hướng dẫn Google](https://support.google.com/mail/answer/185833?hl=vi).
2. Trong terminal tại thư mục dự án, chạy `npm run smtp:setup`. Nhập địa chỉ Gmail và mật khẩu ứng dụng vào lời nhắc; mật khẩu được ẩn khi nhập và không nằm trong lịch sử lệnh. Không gửi mật khẩu qua chat.
3. Script kiểm tra TLS và đăng nhập tại `smtp.gmail.com:587` trước khi lưu vào `.env`, giữ các thiết lập khác. Nếu kiểm tra thất bại, cấu hình cũ không bị ghi đè. `.env` đã được loại khỏi Git và ZIP chia sẻ.
4. API đang chạy bằng `npm run dev` sẽ tự nạp lại cấu hình sau khi thiết lập thành công; nếu dùng `npm start`, hãy khởi động lại máy chủ. Màn hình Quên mật khẩu tự kiểm tra lại khi quay về cửa sổ hoặc mỗi 10 giây khi email chưa khả dụng. Để kiểm tra cấu hình đã lưu, chạy `npm run smtp:check`; lệnh này chỉ xác minh kết nối/đăng nhập, không gửi thư. Sau đó tự dùng Quên mật khẩu với email của tài khoản đã đăng ký để kiểm tra nhận thư và đổi mật khẩu.
5. Khi chia sẻ web cho người khác, đặt `PUBLIC_APP_URL` thành địa chỉ họ truy cập được. `http://127.0.0.1:5173` chỉ phù hợp khi web chạy trên cùng máy người mở liên kết.

Nếu không thấy mục mật khẩu ứng dụng, kiểm tra xác minh 2 bước và chính sách tài khoản Google (một số tài khoản tổ chức hoặc tài khoản có bảo vệ nâng cao không hỗ trợ). Không tắt bảo mật Gmail để xử lý. Chưa có email gửi thư và mật khẩu ứng dụng hợp lệ thì việc gửi email thật chưa hoạt động.

- Khai báo URL cửa hàng qua biến PUBLIC_APP_URL. Thêm SMTP_HOST, SMTP_PORT, SMTP_FROM và thông tin xác thực SMTP vào .env. Khởi động lại API sau khi đổi cấu hình. Tài khoản cần hộp thư nhận được email và phải có mật khẩu Hồn Việt.
- Liên kết email có hiệu lực 20 phút, chỉ dùng một lần và được lưu dưới dạng hash. Có giới hạn gửi lại theo IP và email; yêu cầu mới thay liên kết cũ. Đổi mật khẩu kết thúc mọi phiên đăng nhập, vô hiệu hóa mã khôi phục cũ và không cho dùng lại mật khẩu hiện tại. Tài khoản quản trị vẫn phải dùng mật khẩu từ 12 ký tự.
- Nếu hộp thư không còn truy cập được, người dùng cần **mã khôi phục đã tạo trước** trong Bảo mật tài khoản. Chỉ biết email, tên hay số điện thoại không đủ để đổi mật khẩu. Tài khoản chỉ liên kết Google cần đăng nhập qua Google. Khi chưa cấu hình SMTP, giao diện thông báo rõ và không báo giả rằng đã gửi thư. Lỗi gửi thư được ghi ở log máy chủ; phản hồi công khai không tiết lộ email có tài khoản hay không.
- Chỉ tài khoản khách có đơn **completed** chứa đúng mã sách mới được gửi/sửa đánh giá. Đơn khách vãng lai, đơn của người khác, đơn hủy và đơn mẫu `DEMO-` không cấp quyền. Mỗi khách có một đánh giá cho mỗi sách; API cũng kiểm tra điều kiện này.
- Nhận xét hợp lệ hiển thị ngay, kể cả đánh giá thấp sao. Bộ lọc từ ngữ trên máy chủ kiểm tra danh sách cụm từ, không dấu, ký tự ẩn và một số cách chèn dấu/khoảng trắng. `REVIEW_FLAG_PHRASES` bổ sung cụm từ, phân cách bằng dấu phẩy. Đây là lọc theo quy tắc, không bảo đảm hiểu hết ngữ cảnh hoặc phát hiện mọi cách viết né; admin vẫn có quyền ẩn nội dung sau khi đăng.
- Nội dung bị chặn trả thông báo để khách sửa, không tạo hàng chờ duyệt và không ghi đè đánh giá hợp lệ trước đó. Các đánh giá cũ chưa hiển thị được giữ lại để khách chỉnh sửa/gửi lại.
- Ảnh chỉ được nhận khi cấu hình `REVIEW_MODERATION_API_KEY`. Ảnh chuẩn hóa được gửi tới dịch vụ kiểm tra OpenAI; ảnh đạt kiểm tra được công bố ngay cùng nhận xét. Nếu ảnh bị đánh dấu hoặc dịch vụ không kiểm tra được, khách cần đổi/gỡ ảnh hoặc thử lại. Khi chưa có khóa, khách vẫn đánh giá bằng chữ. Không đưa khóa vào frontend hoặc ZIP chia sẻ.

## Danh mục và báo cáo bán hàng

- Vào **Quản trị → Danh mục sách** để thêm tên danh mục. Quyền `catalog` cho phép sử dụng chức năng này; danh mục lưu trong SQLite và không cần có sách ngay. Tên trùng sau chuẩn hóa khoảng trắng/chữ hoa thường bị từ chối. Danh mục xuất hiện ở bộ lọc, menu cửa hàng và gợi ý trong form quản lý sách.
- **Tổng quan → Theo tháng** cho chọn tháng/năm; vẫn có tùy chọn 7/30 ngày. Mặc định loại đơn mẫu. Doanh thu trong kỳ là tổng tiền của các đơn hoàn thành còn hiệu lực sau khi loại đơn đã trả hàng, sau giảm giá và gồm phí giao hàng, tính theo `updated_at` lúc hoàn thành ở múi giờ Việt Nam.
- Bảng sách bán chạy xếp hạng theo **số cuốn**, không phải số đơn. Bảng danh mục cộng số cuốn theo thể loại. Giá trị sách bằng đơn giá lúc đặt nhân số lượng, chưa phân bổ mã giảm giá cấp đơn và không gồm vận chuyển; vì vậy không bắt buộc bằng KPI doanh thu.
- Đơn mới lưu tên danh mục trong từng dòng hàng để báo cáo không đổi khi sửa danh mục sách sau này. Đơn cũ chưa có thông tin này dùng danh mục hiện tại của sách. Chỉ số kho và tổng đơn toàn thời gian được ghi nhãn riêng, không giới hạn theo tháng.
