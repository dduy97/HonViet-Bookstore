# CI/CD Hồn Việt

Workflow nằm trong `.github/workflows/ci-cd.yml`. Mỗi lượt push hoặc pull request chạy `npm ci`, `npm test` và `npm run build` trên Ubuntu với Node.js 24. Lượt chạy thành công trên `main` hoặc tag `v*` tạo artifact `hon-viet-<commit>` chứa gói triển khai. Gói lấy danh sách tệp từ `scripts/package-release.sh`, gồm `dist`, mã server, lockfile và dữ liệu sách khởi tạo.

## Bật CI trên kho GitHub của nhóm

1. Đưa mã nguồn và thư mục `.github` lên kho, giữ `.env`, SQLite, uploads và các gói ZIP ngoài Git.
2. Mở **Actions → Hon Viet CI/CD**. Chọn lượt chạy của commit cần xem. Mở **Test and build** để xem từng bước và tải gói trong **Artifacts** nếu lượt chạy ở `main` hoặc tag `v*`.
3. Nếu kho hỗ trợ bảo vệ nhánh, đặt `Test and build` là kiểm tra bắt buộc trước khi gộp PR. Gắn tag phiên bản vào commit đã review khi cần lưu mốc bàn giao.

## Chuẩn bị máy chủ demo Linux một lần

Dùng một tài khoản triển khai riêng có quyền SSH, Node.js 24 và npm trên PATH của cả SSH và systemd, kèm `bash`, `tar`, `flock` và `curl`. Máy chủ phải nhận kết nối SSH từ GitHub Actions. Chạy các bước sau bằng tài khoản triển khai, từ thư mục mã nguồn hoặc sau khi sao chép hai tệp trong `scripts` đến máy chủ:

```bash
mkdir -p "$HOME/hon-viet/shared" "$HOME/.config/systemd/user"
chmod 700 "$HOME/hon-viet/shared"
install -m 700 scripts/deploy-demo.sh "$HOME/hon-viet/deploy-demo.sh"
install -m 644 scripts/hon-viet.service "$HOME/.config/systemd/user/hon-viet.service"
systemctl --user daemon-reload
systemctl --user enable hon-viet.service
```

Tạo `~/hon-viet/shared/.env` riêng, đặt quyền `600`. Đặt `ADMIN_EMAIL` và `ADMIN_PASSWORD` trước lần chạy đầu tiên. Nếu có tên miền demo HTTPS, đặt `PUBLIC_APP_URL` tương ứng, `COOKIE_SECURE=true` và cấu hình reverse proxy đến `127.0.0.1:3001`. Thiết lập `loginctl enable-linger` cho tài khoản triển khai nếu cần giữ dịch vụ hoạt động sau khi phiên SSH đóng.

Trong GitHub **Settings → Environments**, tạo môi trường `demo` và đặt:

| Loại     | Tên                | Giá trị                                                 |
| -------- | ------------------ | ------------------------------------------------------- |
| Variable | `DEMO_SSH_TARGET`  | `deploy-user@hostname`, SSH cổng 22                     |
| Secret   | `DEMO_SSH_KEY`     | Khóa SSH riêng dùng cho máy demo                        |
| Secret   | `DEMO_KNOWN_HOSTS` | Dòng `known_hosts` của máy chủ đã đối chiếu dấu vân tay |

Chỉ cấp khóa này cho tài khoản demo chuyên dụng. Có thể bật **Required reviewers** nếu gói GitHub của kho hỗ trợ. Nút **Run workflow** là thao tác chủ động kích hoạt triển khai. Yêu cầu người khác duyệt là thiết lập riêng của môi trường.

## Triển khai và kiểm tra

Vào **Actions → Hon Viet CI/CD → Run workflow**, chọn `main` và bật `deploy_demo`. CI phải qua trong chính lượt chạy đó thì gói của commit đó mới được chuyển tới máy chủ. Script cài dependencies production, sao lưu SQLite nếu đã có dữ liệu, chuyển thư mục chạy, khởi động dịch vụ rồi kiểm tra `/api/health` và `/`.

Mỗi bản phát hành nằm trong `~/hon-viet/releases`. `current` trỏ tới bản đang chạy. `.env`, SQLite và uploads dùng chung trong `~/hon-viet/shared`. Nếu bản mới không phản hồi, script thử quay về mã của bản trước. Migration database có thể cần xử lý riêng. Bản backup nằm trong `shared/backups`; chỉ cân nhắc phục hồi sau khi kiểm tra vì có thể mất giao dịch sau thời điểm sao lưu. Xem log bằng `journalctl --user -u hon-viet.service`.
