# Đưa Hồn Việt lên mạng lần đầu

Bản đã build chạy cả giao diện và API qua `server/index.js` trên cổng 3001. SQLite và ảnh tải lên cần ổ đĩa lưu lâu dài. Hướng dẫn này dùng một VPS Ubuntu có systemd, một tên miền và Caddy trên cùng VPS. Cổng 5173 chỉ dùng lúc phát triển.

**Nếu đã có VPS được cấu hình và GitHub đã có môi trường `demo`**, đi thẳng đến bước 4 sau khi đưa mã lên `main`. Nếu chưa có VPS, vẫn có thể chạy thử bản build và tải gói đã qua CI ở bước 1.

## 1. Kiểm tra và đưa bản sửa lên GitHub

Trên máy Windows, mở PowerShell trong thư mục dự án. Nếu đang chạy `npm run dev`, bấm Ctrl+C trước khi chạy bản build để tránh trùng cổng 3001.

```powershell
Set-Location D:\CNPM
git status --short --branch
git fetch origin
git diff --stat HEAD origin/main
npm test
npm run build
npm start
```

Kiểm tra [trang chủ](http://127.0.0.1:3001/) và [API](http://127.0.0.1:3001/api/health). API phải trả về `"status":"ok"`. Lệnh `npm start` dùng dữ liệu và cấu hình cục bộ. Bấm Ctrl+C khi kiểm tra xong.

Nếu còn thay đổi chưa commit trên `main`, có thể tạo nhánh mới từ trạng thái hiện tại. Ví dụ dưới đây gom cả các sửa đổi quản trị, địa chỉ, danh mục và số điện thoại trong đợt này. Xem kỹ danh sách tệp trước khi commit. Bỏ qua bước tạo nhánh nếu đã có nhánh đang làm.

```powershell
git switch -c fix/store-validation
git add -- src server tests docs/API.md docs/DEPLOY_DEMO.md .env.example
git diff --cached --stat
git diff --cached --check
```

Chỉ tiếp tục nếu danh sách đúng phạm vi. Phải có `server/book-fields.ts`, `server/phone.ts` và `src/components/PhoneInput.tsx`. Không đưa `.env`, mật khẩu, SSH key, dữ liệu khách, SQLite hoặc `admin-bootstrap.txt` lên Git. Nếu chọn nhầm tệp, chạy `git restore --staged -- duong-dan-tep` để bỏ khỏi danh sách commit.

```powershell
git commit -m "fix: kiểm tra số điện thoại và hoàn thiện quản lý sách, đơn hàng"
git push -u origin fix/store-validation
```

Mở [tạo pull request](https://github.com/dduy97/HonViet-Bookstore/compare/main...fix/store-validation), chọn nhánh đích `main`, kiểm tra Files changed và chờ Test and build thành công. Sau khi nhóm duyệt và gộp, chạy trên máy Windows có cây làm việc sạch đối với các tệp được Git quản lý.

```powershell
git switch main
git pull --ff-only origin main
git rev-parse HEAD
```

Đối chiếu mã commit với [GitHub Actions](https://github.com/dduy97/HonViet-Bookstore/actions/workflows/ci-cd.yml). Workflow khi push lên `main` chạy kiểm thử, build và đóng gói. Trạng thái `Deploy demo — Skipped` ở lần push này là đúng. Để lên mạng, dùng bước 4 hoặc 5.

## 2. Chuẩn bị VPS một lần

Ví dụ dùng tài khoản Linux riêng `deploy` có quyền SSH cổng 22 và thư mục home riêng. Thay `vps.example.com` bằng IP hoặc tên máy chủ thật. Thay `sach.example.com` bằng tên miền web thật trong mọi lệnh. Các lệnh `sudo` dành cho người quản lý máy chủ.

- Trỏ bản ghi A của tên miền web đến IPv4 của VPS. Chỉ thêm AAAA nếu IPv6 hoạt động. Cho phép HTTP và HTTPS qua cổng 80 và 443. Giữ cổng 3001 nội bộ.
- Cài [Node.js 24 và npm](https://nodejs.org/en/download) vào PATH dùng chung của hệ thống, cùng `bash`, `tar`, `flock`, `curl`. Cài [Caddy cho Ubuntu](https://caddyserver.com/docs/install#debian-ubuntu-raspbian).
- Trên VPS, quản trị viên chạy `sudo loginctl enable-linger deploy` để dịch vụ của tài khoản này tiếp tục chạy khi đăng xuất. Đăng nhập SSH trực tiếp bằng tài khoản `deploy`.

**PowerShell trên Windows** — chuyển hai tệp vận hành lên VPS. Với lần SSH đầu tiên, đối chiếu dấu vân tay với bảng điều khiển VPS trước khi chấp nhận.

```powershell
Set-Location D:\CNPM
ssh deploy@vps.example.com "node -v && npm -v && command -v flock"
scp scripts/deploy-demo.sh scripts/hon-viet.service deploy@vps.example.com:
ssh deploy@vps.example.com
```

**Trong phiên SSH trên VPS**, kiểm tra `node -v` là v24.x và `systemctl --user` hoạt động.

```bash
mkdir -p "$HOME/hon-viet/shared" "$HOME/.config/systemd/user"
chmod 700 "$HOME/hon-viet/shared"
install -m 700 "$HOME/deploy-demo.sh" "$HOME/hon-viet/deploy-demo.sh"
install -m 644 "$HOME/hon-viet.service" "$HOME/.config/systemd/user/hon-viet.service"
systemctl --user daemon-reload
systemctl --user enable hon-viet.service
systemd-run --user --wait --pipe /usr/bin/env node --version
umask 077
touch "$HOME/hon-viet/shared/.env"
chmod 600 "$HOME/hon-viet/shared/.env"
nano "$HOME/hon-viet/shared/.env"
```

Điền cấu hình sau với email và mật khẩu quản trị mới do bạn tự đặt trước lần chạy đầu. Không dùng nguyên giá trị mẫu. Trong nano, nhấn Ctrl+O, Enter, Ctrl+X để lưu và thoát.

```dotenv
ADMIN_EMAIL=quantri@example.com
ADMIN_PASSWORD="THAY_BANG_MAT_KHAU_RIENG_DAI_VA_NGAU_NHIEN"
PUBLIC_APP_URL=https://sach.example.com
AUTH_ORIGIN=https://sach.example.com
COOKIE_SECURE=true
TRUST_LOCAL_PROXY=true
```

`ADMIN_PASSWORD` chỉ khởi tạo tài khoản khi cơ sở dữ liệu chưa có admin. Tệp dịch vụ đã đặt `DATABASE_PATH` và `UPLOAD_PATH` trong `~/hon-viet/shared`. Lần chạy đầu tạo dữ liệu sách mẫu, không chép tài khoản hoặc đơn hàng từ máy cá nhân. Nếu cần gửi thư xác minh hoặc khôi phục mật khẩu, điền thêm các biến SMTP theo `.env.example` trong tệp riêng trên VPS. Sau khi sửa cấu hình của dịch vụ đang chạy, dùng `systemctl --user restart hon-viet.service`.

## 3. Kết nối tên miền với ứng dụng

Trên VPS, quản trị viên thêm khối sau vào `/etc/caddy/Caddyfile`. Giữ nguyên các website khác trên máy chủ.

```caddyfile
sach.example.com {
    reverse_proxy 127.0.0.1:3001
}
```

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

[Caddy tự cấp HTTPS](https://caddyserver.com/docs/automatic-https) khi DNS và các cổng đã sẵn sàng. Chỉ bật `TRUST_LOCAL_PROXY=true` với proxy trên cùng VPS và ứng dụng chỉ nghe ở địa chỉ nội bộ. Cấu hình này giúp [Express xác định IP khách](https://expressjs.com/en/guide/behind-proxies.html) khi giới hạn tần suất truy cập. Trước lần triển khai đầu tiên, Caddy có thể trả về 502 vì ứng dụng chưa chạy.

## 4. Triển khai qua GitHub Actions

**Nếu kho riêng tư dùng GitHub Free và thiếu Environments**, dùng bước 5. Không cần chuyển kho sang public. Xem [điều kiện sử dụng Environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments).

Trên PowerShell, tạo khóa SSH riêng chỉ dành cho GitHub Actions. Đặt tên khác nếu tệp đã có. Không ghi đè khóa cũ. Workflow hiện tại cần khóa không có passphrase, nên nhấn Enter hai lần khi hỏi passphrase và chỉ dùng khóa này cho tài khoản triển khai riêng.

```powershell
ssh-keygen -t ed25519 -f "$HOME\.ssh\honviet_demo" -C "honviet-actions"
Get-Content "$HOME\.ssh\honviet_demo.pub" | ssh deploy@vps.example.com "umask 077; mkdir -p ~/.ssh; tr -d '\r' >> ~/.ssh/authorized_keys"
ssh -i "$HOME\.ssh\honviet_demo" -o IdentitiesOnly=yes deploy@vps.example.com "node -v && npm -v"
ssh-keygen -F vps.example.com -f "$HOME\.ssh\known_hosts"
```

Trong [Settings → Environments](https://github.com/dduy97/HonViet-Bookstore/settings/environments), tạo `demo`. Giới hạn deployment branch về `main` nếu có tùy chọn. Đặt ba giá trị sau theo đúng loại. Không gửi nội dung khóa qua tin nhắn, không chụp màn hình khóa.

| Loại                 | Tên                | Nội dung                                                                                                                                          |
| -------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Environment variable | `DEMO_SSH_TARGET`  | `deploy@vps.example.com` sau khi thay máy chủ thật                                                                                                |
| Environment secret   | `DEMO_SSH_KEY`     | Toàn bộ nội dung tệp riêng `honviet_demo`, gồm dòng đầu và cuối. Không dùng tệp `.pub` ở đây.                                                     |
| Environment secret   | `DEMO_KNOWN_HOSTS` | Dòng khóa máy chủ đã xác minh từ kết quả `ssh-keygen -F`, bỏ dòng chú thích bắt đầu bằng `#`. Dùng đúng hostname hoặc IP trong `DEMO_SSH_TARGET`. |

Mở [Actions → Hon Viet CI/CD](https://github.com/dduy97/HonViet-Bookstore/actions/workflows/ci-cd.yml). Chọn **Run workflow → main**, tích **Deploy this main commit to the demo server after CI** rồi bấm **Run workflow**. Xem [hướng dẫn chạy thủ công của GitHub](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow). Đợi cả **Test and build** và **Deploy demo** thành công rồi kiểm tra bước 6. Các lần cập nhật sau chỉ cần gộp mã vào `main` và chạy lại workflow. Nếu chỉnh chính script triển khai hoặc tệp dịch vụ, cài lại hai tệp theo bước 2.

## 5. Cách dự phòng khi không dùng Environments

Vẫn thực hiện bước 2 và 3. Tại [Actions](https://github.com/dduy97/HonViet-Bookstore/actions), mở lần **push lên main** thành công, đối chiếu SHA với `git rev-parse HEAD`. [Tải artifact](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts) tên `hon-viet-<SHA>` và giải nén ZIP vào một thư mục riêng để lấy `hon-viet.tar.gz`. Giữ nguyên tệp tar.gz. Mở PowerShell trong thư mục đó.

```powershell
$sha = git -C D:\CNPM rev-parse HEAD
Get-Item .\hon-viet.tar.gz
scp .\hon-viet.tar.gz deploy@vps.example.com:hon-viet-$sha.tar.gz
ssh deploy@vps.example.com "bash hon-viet/deploy-demo.sh $sha < hon-viet-$sha.tar.gz"
```

Chỉ chạy lệnh SSH sau khi SCP thành công và SHA trùng với artifact đã tải. Đây là triển khai thủ công gói do CI tạo. GitHub sẽ không hiển thị một job Deploy demo thành công theo cách này.

## 6. Xác nhận bản đang chạy

Trên VPS, kiểm tra thư mục hiện hành chứa SHA đúng và dịch vụ đang hoạt động.

```bash
readlink "$HOME/hon-viet/current"
systemctl --user status hon-viet.service --no-pager
curl -fsS http://127.0.0.1:3001/api/health
journalctl --user -u hon-viet.service -n 40 --no-pager
```

Trên điện thoại dùng 4G, mở `https://sach.example.com/api/health` để kiểm tra `status` là `ok`, sau đó vào trang chủ, đăng nhập, thử nhập 11 chữ số trong sổ địa chỉ và kiểm tra web báo lỗi. Nếu API nội bộ chạy nhưng bên ngoài lỗi, kiểm tra DNS, Caddy và tường lửa. Nếu SSH lỗi, kiểm tra tài khoản, khóa và tên máy chủ đã xác minh. Nếu dịch vụ lỗi, xem log và kiểm tra Node.js 24 trong systemd.

Mỗi lần triển khai sau, script sao lưu SQLite vào `~/hon-viet/shared/backups` trước khi chuyển bản. Nếu bản mới không vượt qua kiểm tra, script thử chạy lại mã cũ. Việc này không tự hoàn tác thay đổi dữ liệu. Sao lưu riêng thư mục ảnh, cấu hình và cơ sở dữ liệu trước khi thay đổi lớn.
