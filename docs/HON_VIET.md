# Kịch bản sử dụng Hồn Việt

[Trang chính](../README.md) · [Kiểm thử tự động](VERIFICATION.md) · [Vận hành](OPERATIONS.md)

## 1. Đặt sách và kiểm tra tổng tiền

Dùng một tài khoản độc giả và một tài khoản quản trị ở hai phiên trình duyệt riêng. Chọn giao tiêu chuẩn và COD. Để kiểm tra đúng ngưỡng miễn phí vận chuyển, có thể tạo một đầu sách thử nghiệm giá 100.000 ₫ và nhập kho 10 cuốn.

| Thao tác                                            | Kết quả mong đợi                                                            |
| --------------------------------------------------- | --------------------------------------------------------------------------- |
| Chọn 2 cuốn, chưa áp dụng mã                        | Tiền sách 200.000 ₫, phí giao 30.000 ₫, tổng 230.000 ₫                      |
| Tăng lên 3 cuốn                                     | Tổng 300.000 ₫, phí giao bằng 0 ₫                                           |
| Áp dụng `HONVIET10` nếu mã còn hiệu lực và còn lượt | Giảm 30.000 ₫, tổng 270.000 ₫. Ngưỡng miễn phí giao hàng xét trước giảm giá |
| Đặt đơn                                             | Hệ thống lưu giá tại thời điểm đặt và giảm tồn kho từ 10 xuống 7 cuốn       |
| Hủy khi còn chờ xác nhận                            | Tồn kho trở về 10 cuốn. Đơn đã hủy được giữ trong lịch sử                   |

Máy chủ tính lại số tiền và kiểm tra tồn kho khi đặt. Nếu giá đã thay đổi và tổng mới khác tổng khách vừa xác nhận, hệ thống yêu cầu khách kiểm tra lại trước khi đặt tiếp.

## 2. Đánh giá sau khi nhận sách

1. Đặt một đơn mới bằng tài khoản độc giả. Trước khi đơn hoàn thành, tài khoản chưa từng mua cuốn này chưa đủ điều kiện đánh giá.
2. Trong **Quản trị → Đơn hàng**, lần lượt xác nhận đơn, chuyển sang đang giao và hoàn thành.
3. Quay lại trang sách bằng tài khoản đã mua. Gửi nhận xét phù hợp và kiểm tra điểm hiển thị. Mỗi tài khoản có một đánh giá cho mỗi đầu sách.
4. Thử sửa nhận xét. Nội dung vi phạm quy tắc bị từ chối và nhận xét hợp lệ trước đó được giữ nguyên. Quản trị viên có quyền có thể ẩn hoặc xóa đánh giá và gửi lý do cho khách.

## 3. Trả hàng và đối chiếu báo cáo

Chọn đơn đã hoàn thành, gửi yêu cầu trả hàng kèm lý do. Người phụ trách duyệt yêu cầu rồi xác nhận đã nhận lại sách. Kiểm tra ba nơi sau khi xử lý.

- **Kho sách** ghi nhận số lượng hoàn lại đúng một lần.
- **Tổng quan** loại đơn trả khỏi doanh thu và số cuốn đã bán. **Khách hàng** loại giá trị đơn khỏi tổng chi tiêu và vẫn giữ số đơn trong lịch sử.
- **Đơn hàng** hiển thị khoản cần hoàn nếu đơn có phát sinh thanh toán. Chỉ ghi nhận hoàn tiền sau khi đối chiếu giao dịch thực tế.

## 4. Phạm vi bản trình diễn

| Hạng mục           | Cách kiểm tra                                                                                                                          |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Giao hàng          | Người vận hành cập nhật trạng thái trên hệ thống. Chưa tích hợp theo dõi của hãng vận chuyển.                                          |
| Chuyển khoản       | VietQR cần tài khoản nhận tiền. Khách báo đã chuyển, người có quyền đối chiếu sao kê hoặc hệ thống nhận webhook SePay khi đã cấu hình. |
| Khôi phục mật khẩu | Xem [hướng dẫn Gmail](GMAIL_PASSWORD_RESET.md) để thiết lập hộp thư riêng cho máy thử nghiệm.                                          |
| Dữ liệu minh họa   | Có thể chạy `npm run demo` trên cơ sở dữ liệu thử nghiệm. Báo cáo mặc định loại đơn mẫu.                                               |

## Nguồn tham khảo

- [Fahasa](https://www.fahasa.com/) cung cấp thông tin và ảnh ấn bản. Xem [bộ dữ liệu và giới hạn của nguồn](DATA.md).
- Hiệu ứng kệ sách tham khảo video và mô tả Shelf Hero trên MotionSites.
- Quy tắc ưu đãi tham khảo [Shopify Discount codes](https://help.shopify.com/en/manual/discounts/discount-methods/discount-codes).
- Bố cục giao nhận tham khảo [Baymard Shipping Timeframe](https://baymard.com/guidelines/2420-shipping-timeframe-for-in-stock-items).
- [Nguồn ảnh nền](../public/editorial/sources.json) · [Giấy phép phông chữ Lora](../public/fonts/Lora-OFL.txt)
