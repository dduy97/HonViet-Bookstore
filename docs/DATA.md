# Dữ liệu và nguồn

## Bộ dữ liệu bàn giao

Bộ dữ liệu gồm 300 đầu sách. Trong đó, 100 đầu sách ban đầu nằm trong `data/books.json` và 200 đầu sách bổ sung nằm trong `data/book-expansion.json`.

Đợt đầu tiên thu thập 100 đầu sách từ các trang công khai của [Fahasa](https://www.fahasa.com/) ngày **22/11/2026** (giờ Việt Nam), thuộc các nhóm:

- Văn học
- Tâm lý & Kỹ năng sống
- Kinh tế
- Thiếu nhi
- Tiểu sử & Hồi ký

Mỗi sản phẩm có `sourceUrl`, `sourceImage` và `scrapedAt`. Ảnh được tải về `public/covers` để website không cần tải ảnh từ Fahasa mỗi lần xem. Mỗi sản phẩm có ID duy nhất, thường là mã hàng; một số combo dùng slug vì nguồn không có mã hàng.

## Album và bộ lọc trên 300 đầu sách

Danh mục hiện có 300 đầu sách thuộc 22 nhóm. Album lưu cục bộ 1.373 ảnh sản phẩm bổ sung và 1.195 trang xem thử, ngoài ảnh bìa. Tính cả bìa, 50 cuốn có ít nhất 10 ảnh sản phẩm và 103 cuốn có ít nhất 10 ảnh khi tính thêm trang xem thử. Chỉ tải ảnh và trang xem thử đã được nguồn công khai gắn vào đúng trang sản phẩm.

`data/book-galleries.json` ghi URL, đường dẫn ảnh trong `public/book-images`, độ phủ theo số ảnh và các tệp nguồn gặp lỗi. Chạy `npm run scrape:galleries` để rà lại hoặc `npm run scrape:galleries -- --retry` để thử lại những cuốn có lỗi. Backend nhập album khi khởi động.

Các nhóm lọc lấy thông tin từ thông số, nhà cung cấp, nhà xuất bản và danh mục con. Lớp và cấp học có thể lấy từ tên sách khi tên ghi rõ. Thương hiệu, nơi sản xuất và xuất xứ thương hiệu hiện thiếu dữ liệu ở nguồn. Số lượng đã bán được tính từ các đơn hoàn thành, loại trừ đơn mẫu và đơn đã trả hàng.

Các danh mục được lấy lần lượt để có phân bố đa dạng. Các liên kết series không phải sản phẩm bán riêng bị bỏ qua. Báo cáo cào ghi lại những lần không parse được; không tạo sách giả để lấp chỗ trống.

## Trường dữ liệu

### Mô tả sản phẩm — cập nhật ngày 06/12/2026

Đã kiểm tra lại 300 trang sản phẩm. `data/book-enrichment.json` có 295 mục lấy được toàn bộ văn bản trong `#desc_content`, giữ đoạn văn, tiêu đề, chữ đậm và danh sách. Bộ cào không còn giới hạn ba đoạn đầu, 1.400 ký tự hoặc dùng nội dung SEO thay thế. Giao diện dùng Nunito Sans 16 px, giãn dòng 28 px, có Xem thêm/Thu gọn; nội dung được render bằng React, không chèn HTML từ nguồn.

Năm mục chưa có mô tả đầy đủ trên nguồn, tiếp tục giữ bản giới thiệu đã có và được đánh dấu `descriptionComplete: false` cùng lý do trong `failures`:

| Mã sách       | Sản phẩm                                  | Tình trạng nguồn    |
| ------------- | ----------------------------------------- | ------------------- |
| 9786040338860 | Tiếng Việt 1 — Tập 2 (Kết Nối Tri Thức)   | Chỉ có tên sách     |
| 9786040338846 | Toán 1 — Tập 2 (Kết Nối)                  | Chỉ có tên sách     |
| 9786040338839 | Toán 1 — Tập 1 (Kết Nối Tri Thức)         | Chỉ có tên sách     |
| 8935209613909 | 64 Cước Pháp Thực Chiến Thiếu Lâm — Tập 1 | Không có khối mô tả |
| 9786043462029 | Giáo Trình Marketing Quốc Tế (Tái Bản)    | Chỉ có tên sách     |

Chạy `npm run scrape:details`, sau đó khởi động lại API để nhập nội dung mới. Mô tả do quản trị viên biên tập được giữ lại; bản nhập chỉ thay thế nội dung khớp với các phiên bản cào trước. Đã đối chiếu API đang chạy với cả 300 mục trong tệp enrichment, kiểm tra mở rộng/thu gọn trên trình duyệt. Xem [kiểm thử của bản bàn giao](VERIFICATION.md).

Danh mục nơi nhận sách được lưu tại `public/address/vietnam.json` từ [Province Open API](https://provinces.open-api.vn/). Dữ liệu v1 cung cấp 63 tỉnh/thành với quận/huyện và phường/xã cho địa chỉ cũ. Dữ liệu v2 cung cấp 34 tỉnh/thành và phường/xã theo địa giới sau tháng 7/2025. Hộp chọn tải dữ liệu từ Hồn Việt khi mở.

Thông tin cơ bản: mã hàng, tiêu đề, tác giả, dịch giả, nhà xuất bản, nhà cung cấp, năm xuất bản, ngôn ngữ, số trang, kích thước, trọng lượng, hình thức, giá bán, giá bìa, ảnh, trích đoạn mô tả, điểm đánh giá tổng hợp và số đánh giá.

Không phải sản phẩm nào cũng cung cấp tất cả trường. Hai sản phẩm chưa có số trang tại nguồn:

- Combo Tuổi Thơ Dữ Dội - Tập 1 Và 2 (Tái Bản 2019) (Bộ 2 Tập).
- Bộ Chuyện Bốn Mùa “Miền Dâu Dại”.

Thông tin thiếu giữ chuỗi rỗng và giao diện hiển thị “Chưa có thông tin”. Giá là giá tại thời điểm thu thập, không phải kết nối thời gian thực. Điểm đánh giá là metadata nguồn, có thể không phản ánh đánh giá mới nhất trên website gốc.

`stock=30`, `active=true` và `featured` là dữ liệu khởi tạo riêng cho cửa hàng này. Không được diễn giải tồn kho trong bộ dữ liệu là tồn kho của Fahasa.

## Nguồn cảm hứng và tài sản

- Cấu trúc thông tin sản phẩm: [Fahasa](https://www.fahasa.com/).
- Hiệu ứng kệ sách: [MotionSites Shelf Hero / vasari-vhs-hero](https://motionsites.ai/?prompt=vasari-vhs-hero). Hiệu ứng được viết lại bằng CSS 3D và React, không nhúng trang hoặc sao chép mã nguồn trả phí.
- Font: Be Vietnam Pro và Noto Serif, phân phối theo SIL Open Font License. Bản giấy phép lưu tại `public/fonts`.
- Icon: Lucide React từ gói npm `lucide-react`.
- Favicon và bìa sách minh họa trong trang đăng nhập: SVG/CSS được viết trong dự án.

Ảnh bìa, tên sách và phần giới thiệu thuộc chủ sở hữu tương ứng. Bộ dữ liệu phục vụ bản dựng học tập theo yêu cầu; khi phát hành thương mại cần có quyền sử dụng và nhận diện thương hiệu phù hợp.
