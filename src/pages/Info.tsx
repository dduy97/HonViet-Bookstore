import { Link } from 'react-router-dom';
import {
  BookOpen,
  LifeBuoy,
  LockKeyhole,
  PackageSearch,
  QrCode,
  RotateCcw,
  Truck,
  Zap,
} from 'lucide-react';

export default function Info() {
  return (
    <div className="container info-page hv-info">
      <h1>Thông tin nhà sách</h1>
      <section id="gioi-thieu">
        <h2>
          <BookOpen size={22} /> Nhà sách Hồn Việt
        </h2>
        <p>
          Khám phá sách theo chủ đề, xem bìa và thông tin ấn bản, hoặc lưu những cuốn muốn đọc vào
          danh sách yêu thích.
        </p>
        <div className="hv-info-links">
          <Link to="/sach">Xem tủ sách</Link>
          <Link to="/yeu-thich">Mở danh sách yêu thích</Link>
        </div>
      </section>
      <section id="van-chuyen">
        <h2>
          <Truck size={22} /> Phương thức giao hàng
        </h2>
        <div className="shipping-info">
          <article>
            <h3>Giao tiêu chuẩn</h3>
            <p>30.000 ₫. Miễn phí khi tiền sách từ 300.000 ₫.</p>
            <span>2–3 ngày làm việc tại Hà Nội và TP. Hồ Chí Minh. 3–5 ngày ở khu vực khác.</span>
          </article>
          <article>
            <h3>
              <Zap size={16} /> Giao ưu tiên
            </h3>
            <p>49.000 ₫ tại Hà Nội và TP. Hồ Chí Minh.</p>
            <span>Dự kiến 1–2 ngày làm việc.</span>
          </article>
        </div>
        <p>Thanh toán khi nhận hàng (COD). Đây là luồng vận chuyển mô phỏng của Hồn Việt.</p>
      </section>
      <section id="thanh-toan">
        <h2>
          <QrCode size={22} />
          Thanh toán và QR
        </h2>
        <p>
          Bạn có thể chọn COD hoặc chuyển khoản VietQR khi cửa hàng đã mở phương thức này. Mã chuyển
          khoản gắn với số tiền và nội dung riêng của đơn hàng.
        </p>
        <p>
          Sau khi chuyển khoản, chọn “Tôi đã chuyển khoản” trên đơn. Cửa hàng đối soát giao dịch
          trước khi xác nhận nhận tiền. Hủy đơn đã thanh toán cần cửa hàng xử lý hoàn tiền.
        </p>
        <p>
          Vui lòng quét VietQR bằng ứng dụng ngân hàng trong thời gian giữ hàng ghi trên đơn. Nếu
          hết hạn mà chưa ghi nhận thanh toán hoặc thông báo chuyển khoản, hệ thống sẽ hủy đơn và
          trả sách về kho.
        </p>
      </section>
      <section id="theo-doi">
        <h2>
          <PackageSearch size={22} /> Theo dõi đơn hàng
        </h2>
        <p>
          Đăng nhập để theo dõi lịch sử đơn. Nếu đặt với tư cách khách, bạn có thể tra cứu bằng mã
          đơn và mã truy cập riêng.
        </p>
        <Link className="button primary" to="/don-hang">
          Xem đơn hàng của bạn
        </Link>
      </section>
      <section id="doi-tra">
        <h2>
          <RotateCcw size={22} /> Hủy đơn và hoàn tiền
        </h2>
        <p>
          Mở chi tiết đơn hàng để xem trạng thái và thao tác hủy nếu đơn còn đủ điều kiện. Với một
          đơn đã thanh toán, cửa hàng đối soát và hoàn tiền qua ngân hàng hoặc phiếu chi.
        </p>
        <p>
          Với đơn đã hoàn thành, bạn có thể yêu cầu trả toàn bộ đơn hoặc đổi sách lỗi lấy cùng ấn
          bản trong phần chi tiết đơn. Vui lòng chờ hướng dẫn của cửa hàng trước khi gửi lại sách.
        </p>
        <div className="hv-info-links">
          <Link to="/don-hang">Tra cứu tình trạng đơn</Link>
        </div>
      </section>
      <section id="bao-mat">
        <h2>
          <LockKeyhole size={22} /> Bảo mật tài khoản
        </h2>
        <p>
          Quản lý hồ sơ, thông tin giao hàng và mật khẩu trong tài khoản Hồn Việt. Giữ riêng mã truy
          cập đơn hàng khi mua sách với tư cách khách.
        </p>
        <p>
          Để đổi email đăng nhập, vào Bảo mật tài khoản và xác nhận qua hộp thư mới. Nếu bạn quên
          mật khẩu và mất cả email lẫn mã khôi phục, chọn Quên mật khẩu rồi gửi yêu cầu hỗ trợ. Hãy
          lưu mã yêu cầu gồm 8 chữ số và liên hệ nhà sách trong 72 giờ để xác minh.
        </p>
        <div className="hv-info-links">
          <Link to="/tai-khoan?tab=security">Mở cài đặt bảo mật</Link>
        </div>
      </section>
      <section id="lien-he">
        <h2>
          <LifeBuoy size={22} /> Trung tâm hỗ trợ
        </h2>
        <p>
          Xem hướng dẫn giao hàng và thanh toán hoặc mở đơn để kiểm tra tiến độ giao sách. Bạn có
          thể cập nhật địa chỉ nhận sách trong sổ địa chỉ của mình.
        </p>
        <div className="hv-info-links">
          <Link to="/thong-tin#van-chuyen">Phương thức giao hàng</Link>
          <Link to="/thong-tin#thanh-toan">Thanh toán và mã QR</Link>
          <Link to="/don-hang">Tra cứu đơn hàng</Link>
          <Link to="/tai-khoan?tab=addresses">Sổ địa chỉ giao hàng</Link>
        </div>
      </section>
    </div>
  );
}
