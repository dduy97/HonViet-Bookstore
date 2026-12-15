# Gửi thư quên mật khẩu bằng Gmail

## 1. Phân biệt email gửi và email nhận

- **Gmail gửi thư**: tài khoản Google do bạn hoặc nhóm quản lý, dùng để gửi email dưới tên Hồn Việt. Thiết lập một lần trên máy chạy API.
- **Email nhận thư**: email đã đăng ký tài khoản có mật khẩu trên bản web đang chạy. Có thể trùng hoặc khác Gmail gửi thư; bạn phải mở được hộp thư này để kiểm thử.

Mỗi máy giải nén ZIP có database riêng. Tài khoản đã đăng ký trên máy bạn không tự xuất hiện trên máy thành viên khác. Gmail giả không nhận được thư, nên không thể dùng nó để xác minh và đổi mật khẩu. Tài khoản chỉ đăng nhập bằng Google tiếp tục dùng nút đăng nhập Google.

## 2. Tạo mật khẩu ứng dụng Google

1. Đăng nhập Gmail sẽ dùng để gửi thư và bật **Xác minh 2 bước** trong tài khoản Google.
2. Mở <https://myaccount.google.com/apppasswords>.
3. Nhập tên gợi nhớ, ví dụ `Hon Viet - may kiem thu`, chọn **Tạo**.
4. Lấy mật khẩu ứng dụng Google vừa cấp gồm 16 ký tự. Đây không phải tên gợi nhớ, cũng không phải mật khẩu đăng nhập Gmail. Chỉ nhập vào công cụ cấu hình trên máy mình, không gửi trong chat hoặc chụp ảnh mã.

Nếu không thấy mục tạo mật khẩu, xem [hướng dẫn chính thức của Google](https://support.google.com/accounts/answer/185833?hl=vi). Một số tài khoản tổ chức hoặc chế độ bảo vệ tài khoản không hỗ trợ. Đổi mật khẩu Google sẽ thu hồi mật khẩu ứng dụng cũ; khi đó tạo mã mới và thiết lập lại.

## 3. Cấu hình trong dự án

Mở terminal PowerShell tại thư mục chứa `package.json`. Sau khi đã chạy `npm ci`, dùng:

```powershell
npm run smtp:setup
```

Nhập Gmail gửi thư và mật khẩu ứng dụng vừa tạo theo hướng dẫn của terminal. Công cụ kiểm tra đăng nhập SMTP qua TLS và lưu vào `.env`, không hiển thị mật khẩu. Không chép `.env` cho người khác.

Khi thấy thông báo xác thực thành công, khởi động lại web để chắc chắn API nạp cấu hình mới: tại terminal đang chạy dev nhấn **Ctrl+C**, rồi:

```powershell
npm run dev
```

Kiểm tra kết nối lại khi cần:

```powershell
npm run smtp:check
```

`smtp:check` chỉ kiểm tra kết nối và đăng nhập, **chưa gửi email**. Không chạy lại lệnh sao chép `.env.example` đè lên `.env` đã cấu hình.

## 4. Kiểm thử thư thực tế

1. Mở web tại địa chỉ Local trong terminal, thường là `http://127.0.0.1:5173`.
2. Đăng ký tài khoản khách bằng email thật bạn có thể mở hộp thư. Nếu đã có tài khoản trên chính database này thì dùng tài khoản đó.
3. Đăng xuất → **Quên mật khẩu** → nhập email đã đăng ký → gửi yêu cầu.
4. Kiểm tra hộp thư đến, Spam và mục Quảng cáo. Mở liên kết trong thư trên máy đang chạy web.
5. Đặt mật khẩu mới rồi quay lại đăng nhập. Liên kết có hiệu lực 20 phút và chỉ dùng một lần. Yêu cầu thư mới thay thế liên kết cũ.

Hệ thống trả lời chung cho email đã đăng ký và chưa đăng ký để tránh tiết lộ tài khoản. Thông báo tiếp nhận yêu cầu không đồng nghĩa hộp thư đã nhận được thư. Chờ ít nhất 60 giây trước khi yêu cầu lại; sau nhiều lần thử có thể cần chờ 15 phút do giới hạn tần suất.

## 5. Địa chỉ trong email

Trong `.env`, `PUBLIC_APP_URL` phải đúng địa chỉ **giao diện web** mà người nhận sẽ mở:

```dotenv
PUBLIC_APP_URL=http://127.0.0.1:5173
```

Nếu Vite chạy ở 5174, sửa thành `http://127.0.0.1:5174` rồi khởi động lại API. Khi thử trên máy cá nhân, giữ máy chủ chạy và mở email trên chính máy đó. `127.0.0.1` trên điện thoại hoặc máy khác không trỏ về máy chạy web.

Nếu nhóm cùng truy cập một máy qua LAN theo hướng dẫn TEAM_TESTING, đặt `PUBLIC_APP_URL=http://<IPv4-may-chu>:3001`. Khi triển khai thật, dùng địa chỉ HTTPS công khai. Sau mỗi lần đổi địa chỉ phải khởi động lại API và gửi yêu cầu khôi phục mới.

## 6. Xử lý nhanh

| Hiện tượng                         | Cách xử lý                                                                                                                 |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Web báo gửi email chưa khả dụng    | Chạy `npm run smtp:setup`, khởi động lại API, tải lại trang Quên mật khẩu. Kiểm tra đang mở đúng bản dự án.                |
| Công cụ yêu cầu 16 ký tự           | Dùng mật khẩu ứng dụng do Google cấp, không dùng tên ứng dụng hoặc mật khẩu Gmail.                                         |
| Gmail từ chối đăng nhập            | Kiểm tra đúng Gmail, xác minh 2 bước và tạo mật khẩu ứng dụng mới.                                                         |
| SMTP kết nối thất bại              | Kiểm tra Internet, tường lửa và kết nối tới `smtp.gmail.com` cổng 587.                                                     |
| Không nhận được thư                | Kiểm tra Spam, đúng email tài khoản có mật khẩu trong database hiện tại, chạy `smtp:check`, rồi thử lại sau thời gian chờ. |
| Liên kết không mở được             | Kiểm tra máy chủ còn chạy và `PUBLIC_APP_URL` đúng máy/cổng truy cập.                                                      |
| Liên kết hết hạn hoặc không hợp lệ | Gửi yêu cầu mới và dùng thư mới nhất, trong vòng 20 phút.                                                                  |

## 7. Mã khôi phục dự phòng

Trong **Tài khoản → Bảo mật tài khoản**, người dùng có thể xác nhận mật khẩu hiện tại để tạo mã khôi phục ngẫu nhiên gồm **6 chữ số**. Lưu mã ở nơi riêng tư; mã chỉ dùng được một lần và tạo mã mới sẽ thay thế mã cũ.

Tại **Quên mật khẩu → Dùng mã khôi phục**, nhập email đã đăng ký cùng mã đã lưu. Sau 5 lần nhập sai cho cùng mã, mã đó bị vô hiệu hóa; người dùng cần khôi phục qua email hoặc tạo mã mới khi vẫn đăng nhập được. Mã dài được tạo ở phiên bản trước vẫn được hỗ trợ. Cơ chế này độc lập với liên kết khôi phục gửi qua Gmail có hiệu lực 20 phút.

Gói chia sẻ chỉ chứa mã nguồn và cấu hình mẫu. Không chứa Gmail gửi thư, mật khẩu ứng dụng, database cá nhân hoặc tài khoản quản trị của người gửi.

## 8. Đổi email khi còn mật khẩu

Áp dụng cho tài khoản khách hàng đăng nhập bằng mật khẩu Hồn Việt. Hai luồng dưới đây dùng chung cấu hình SMTP với Quên mật khẩu. Dùng hai hộp thư thử do bạn quản lý. Nếu `PUBLIC_APP_URL` là địa chỉ localhost hoặc 127.0.0.1, mở liên kết trên máy đang chạy web.

1. Mở **Tài khoản → Bảo mật tài khoản → Đổi email đăng nhập**. Nhập email mới chưa đăng ký hai lần và mật khẩu hiện tại.
2. Chọn **Gửi liên kết xác nhận**. Kiểm tra tài khoản vẫn dùng email cũ trước khi xác nhận.
3. Mở thư ở hộp thư mới, nhập lại mật khẩu Hồn Việt và chọn **Xác nhận đổi email**. Liên kết chỉ dùng một lần trong 20 phút. Gửi yêu cầu mới sẽ vô hiệu hóa liên kết tự đổi email trước đó.
4. Đăng nhập lại bằng email mới và mật khẩu cũ. Kiểm tra lịch sử đơn, sổ địa chỉ và tạo mã khôi phục mới.

## 9. Khôi phục khi mất cả hộp thư, mật khẩu và mã dự phòng

Dùng hai trình duyệt khác nhau cho khách và chủ cửa hàng. Tài khoản chỉ đăng nhập bằng Google cần dùng luồng khôi phục của Google. Tài khoản quản trị và nhân viên không thuộc phạm vi tính năng này.

1. **Khách hàng** chọn **Quên mật khẩu → Mất cả email và mã khôi phục? Gửi yêu cầu hỗ trợ**. Nhập email đã đăng ký và email mới chưa dùng. Lưu mã yêu cầu 8 chữ số, kể cả số 0 đầu. Liên hệ trực tiếp với nhà sách trong 72 giờ. Mã này chỉ đối chiếu yêu cầu, không thể dùng thay mã khôi phục 6 chữ số.
2. **Chủ cửa hàng** mở **Quản trị → Khách hàng → Hỗ trợ khôi phục tài khoản** và bấm làm mới. Nếu email cũ không thuộc tài khoản khách hợp lệ hoặc email mới đã có người sử dụng, yêu cầu không vào danh sách. Trang công khai trả cùng dạng phản hồi để giữ kín thông tin tài khoản.
3. Chọn **Xem yêu cầu**. Xác minh quyền sở hữu độc lập và xác nhận lại email mới với khách. Đối chiếu trực tiếp với chứng từ gốc, hoặc gọi lại qua liên hệ từ đơn đã hoàn thành trước yêu cầu và đối chiếu chứng từ. Người nhận sách có thể là người khác. Nếu chưa đủ bằng chứng, chọn **Từ chối** rồi xác nhận. Không yêu cầu khách đọc mật khẩu, OTP, mã dự phòng hay liên kết xác nhận.
4. Khi đủ bằng chứng, chọn phương thức đã thực hiện, nhập mã yêu cầu và mật khẩu của chính chủ cửa hàng. Chọn **Duyệt và gửi liên kết**. Nếu SMTP báo lỗi, hồ sơ trở về danh sách chờ để thử lại. Nhân viên có quyền khách hàng không được duyệt.
5. **Khách hàng** mở liên kết trong email mới trong 20 phút và tự đặt mật khẩu mới. Chỉ sau bước này tài khoản mới đổi email và mật khẩu. Liên kết hết hạn thì gửi yêu cầu mới.
6. Kiểm tra lại bằng email mới, mật khẩu mới và xem **Nhật ký hoạt động**. Các phiên đăng nhập, liên kết đặt lại mật khẩu và mã dự phòng cũ đều bị thu hồi. Riêng luồng có chủ cửa hàng hỗ trợ còn gỡ các khóa truy cập cũ. Hệ thống gửi thông báo thay đổi đến hộp thư cũ và tài khoản. Địa chỉ mới không được ghi vào thư cảnh báo cũ.

Kiểm thử API độc lập bằng `node --test tests/email-changes.test.js`. Các ca này dùng SQLite trong bộ nhớ và máy gửi thư mô phỏng.
