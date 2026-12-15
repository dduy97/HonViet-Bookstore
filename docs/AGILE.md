# Backlog Hồn Việt

> Các tiêu chí dưới đây ghi lại yêu cầu theo từng giai đoạn. Đối chiếu tính năng hiện hành với [kịch bản sử dụng](HON_VIET.md) và [bộ kiểm thử](VERIFICATION.md).

**Mục tiêu sản phẩm** — Độc giả khám phá sách, mua được đúng giá và theo dõi đơn. Người vận hành quản lý sách, khuyến mãi và tồn kho từ cùng một bảng điều khiển.

| Sprint       | User story                                                                                | Tiêu chí chấp nhận                                                                                                                                                                       |
| ------------ | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 · Khám phá | Là độc giả, tôi muốn duyệt kệ và xem nội dung một cuốn sách trước khi mua.                | Kệ có khoảng 20 đầu sách duy nhất và cuộn vòng. Duyệt bằng nút, phím, kéo, vuốt hoặc thao tác cuộn ngang. Chọn bìa mở chi tiết và hỗ trợ giảm chuyển động. Từng mô tả có liên kết nguồn. |
| 2 · Bán hàng | Là độc giả, tôi muốn biết sách nào bán chạy và đặt theo giá ưu đãi còn hiệu lực.          | Xếp hạng từ đơn đã hoàn thành. Tách số lượng mẫu bằng nhãn. Giá và hạn mức flash sale do backend quyết định. Hủy đơn trả suất theo trạng thái và không xử lý lặp.                        |
| 3 · Vận hành | Là quản trị viên, tôi muốn cập nhật ảnh, lên lịch ưu đãi và xem doanh thu theo thời gian. | Chọn ảnh trên máy hoặc URL, xem trước và lưu. Tạo hoặc dừng ưu đãi với quyền admin. Dashboard chuyển 7/30 ngày và có thể loại đơn mẫu. Đăng ký xác nhận mật khẩu.                        |

## Sprint review

### Sprint 4 · Nhận diện, tài khoản và đặt hàng

- Đã đối chiếu video người dùng gửi với chuỗi xoay sách và mở trang từ vị trí mặt bìa. Đã thêm hover nhô lớn, ngả theo con trỏ, vòng mở sách, nền ảnh thư viện và font Lora cho tiêu đề.
- Album riêng cho 100 đầu sách được lưu trong `public/book-images`, có ảnh thu nhỏ và phóng lớn.
- Backend kiểm tra mã phần trăm, số tiền cố định và miễn phí giao hàng theo số tiền tối thiểu, thời hạn và lượt dùng. Hủy đơn giải phóng lượt mã. Admin tạo, bật, tắt mã.
- Khách sửa tên hồ sơ và lưu, sửa, xóa địa chỉ. Checkout dùng địa chỉ đã lưu và báo giá vận chuyển theo khu vực.
- Giữ đường dẫn nguồn tham khảo tại từng ấn bản. Ghi rõ giao hàng hiện là quy trình mô phỏng trong trang thông tin.

### Sprint 5 · Trưng bày, không gian độc giả và QR

- Cắt khoảng trắng thừa cho 100 ảnh bìa; giữ nguyên ảnh gốc. Album tăng lên 385 ảnh cho 100 sản phẩm, lưu trên máy. Ba ảnh chưa tải được được ghi trong manifest.
- Nền trang trắng, thanh đầu mục đỏ, phối Lora và Be Vietnam Pro; thẻ sách bo góc có chiều sâu. Sách ngoài kệ mở phóng lớn thẳng. Kệ khởi đầu bằng gáy sách và mở bìa sau thao tác rê, lướt, phím hoặc nút.
- Bỏ mục nguồn tham khảo khỏi giao diện; giữ metadata trong dữ liệu nhập để vận hành.
- Không gian tài khoản gồm hồ sơ, địa chỉ, mật khẩu, đơn hàng, thông báo từ đơn thật và ví mã đang hiệu lực. Đổi mật khẩu kết thúc các phiên khác, kiểm tra mật khẩu hiện tại và giới hạn yêu cầu.
- QR sách được tạo và tải PNG. Máy quét đọc camera hoặc ảnh trên máy, chỉ mở URL sách/đơn Hồn Việt hợp lệ.
- Admin cấu hình ngân hàng, số tài khoản và chủ tài khoản. Đơn QR chốt thông tin nhận tiền tại thời điểm đặt. Khách báo chuyển khoản; chỉ admin được xác nhận sau đối soát. Đơn chưa nhận tiền QR không được chuyển sang giao hàng. Đơn đã nhận tiền rồi hủy được gắn cờ cần hoàn tiền.
- 36 kiểm thử vượt qua, gồm QR tạo/giải mã, quyền truy cập, đối soát không lặp và mật khẩu. Build production được kiểm tra.

### Sprint 6 · Đọc chi tiết, gợi ý và cân chỉnh bố cục

- Trang sản phẩm dùng hai cột trên desktop. Ảnh nằm trong vùng sticky của cột trái; cột phải hiển thị phần mua sách, giao hàng, thông số và mô tả liên tục. Khi vùng thông tin kết thúc, ảnh rời khỏi vị trí giữ trước mục sách gợi ý. Trên màn hình từ 800 px trở xuống, ảnh chuyển về vị trí bình thường phía trên thông tin.
- API gợi ý tối đa 8 sách, loại trừ sách đang xem và sách đã ẩn, ưu tiên sách còn hàng, tác giả, thể loại và số bán. Chọn sách gợi ý mở trang chi tiết mới, đặt lại số lượng về 1.
- Bộ lọc dùng cột cố định cho radio, icon và số lượng, cùng cột co giãn cho tên. Tiêu đề fieldset không còn dùng float. Đồng bộ icon Lucide một màu giữa danh mục trang chủ và bộ lọc.
- Đổi tông ruby với lớp sáng trên nút và thanh tiêu đề. Các tiêu đề nội dung được thu gọn; khoảng cách, lưới sách, ô sắp xếp và header có quy tắc riêng cho desktop, tablet và mobile.
- Kệ bổ sung mặt giấy và mặt trên, giảm độ nghiêng và mức nhô khi hover; ánh sáng bìa thay đổi theo con trỏ. Kệ vẫn khởi đầu bằng gáy sách và hỗ trợ phím, kéo, vuốt, nút cùng chế độ giảm chuyển động.
- Kết quả kiểm thử của bản bàn giao có trong [tài liệu xác minh](VERIFICATION.md).

- Đã kiểm tra trực tiếp bằng Chrome. Ảnh bám bên trái trong cả trang chi tiết và hộp thoại mở từ kệ, rồi rời vị trí trước mục gợi ý. Đã sửa tràn ở header khung 320 và 360 px. Trang chủ, danh mục và chi tiết đều vừa khung ở 320, 360, 390, 768, 1.024 và 1.280 px. Camera thật vẫn cần kiểm tra trên thiết bị.

1. Demo kệ → trang chi tiết → giỏ → đặt hàng.
2. Tạo ưu đãi cho một sách, đặt thử đến giới hạn, hủy qua admin và kiểm tra suất được trả lại.
3. Đổi ảnh bìa bằng file rồi bằng URL. Tải lại trang để kiểm tra dữ liệu lưu bền.
4. Đổi kỳ dashboard, tắt nguồn dữ liệu mẫu và kiểm tra chỉ số. Thử đăng ký với mật khẩu nhập lại không khớp.

### Sprint 7 · Nhận diện, album và khám phá sách

- Dùng logo hoa sen gốc cho đầu trang, chân trang và biểu tượng tab. Menu đầu trang dẫn đến 22 nhóm sách. Chân trang có liên kết tra cứu, giao hàng, thanh toán QR và hồ sơ.
- Bổ sung lọc nhiều giá trị theo thuộc tính, giữ lựa chọn trong URL và ẩn số đầu sách ở trang danh mục.
- Thêm ảnh đại diện trong hồ sơ và đầu trang. Người dùng có thể tải lên, đổi hoặc xóa ảnh. Kiểm tra quyền truy cập và chuẩn hóa ảnh trên server.
- Giữ kệ khởi đầu bằng gáy sách, cải thiện ánh sáng và chiều sâu, bảo toàn tỷ lệ bìa khi mở. Danh sách gợi ý xuất hiện trên trang chủ và dưới thông tin chi tiết.
- Rà album công khai của 300 cuốn. Báo cáo độ phủ phân biệt ảnh sản phẩm với trang xem thử. Những cuốn thiếu ảnh tiếp tục dùng các ảnh có thật từ đúng ấn bản.

**Definition of Done** — Thao tác đã nối vào dữ liệu lưu bền khi cần. API kiểm tra phân quyền, giá, và trạng thái. Luồng lỗi có phản hồi rõ. Build và kiểm thử liên quan vượt qua. Ghi riêng các mục còn cần review trực quan hoặc kiểm tra trên thiết bị thật.
