# CleanHome - Hệ thiết kế hướng B "Tin cậy" (dùng chung 3 website)

Tài liệu này là NGUỒN SỰ THẬT về diện mạo cho cả 3 website: Customer (khách hàng),
Admin (quản trị), Staff (nhân viên). Cả ba cùng một thương hiệu và cùng một "ngôn ngữ"
thiết kế, nhưng mỗi app có mật độ và bố cục khác nhau (xem mục 6).

Mẫu tham chiếu hình ảnh: `B-tin-cay.dc.html` (trang chủ Customer). Mock đó chỉ là NGUỒN
THAM KHẢO, không import, không copy nguyên văn. Mock không có sẵn màn hình Admin và Staff,
nên với hai app này phải DỊCH ngôn ngữ của B sang bố cục làm việc theo mục 6.

Phạm vi: chỉ lớp trình bày. Không đổi route, props công khai, validation, store, API.
Web desktop (1366, 1440, 1920). Chỉ light mode. Tiếng Việt, VND, Asia/Ho_Chi_Minh.

---

## 1. Tinh thần của B (đọc trước khi thiết kế)

- Rõ ràng, có cấu trúc, như một ấn phẩm biên tập: chữ lớn đậm, đường kẻ mảnh chia vùng,
  số thứ tự, khoảng trắng rộng rãi.
- Thông điệp xuyên suốt: "người dùng luôn biết chuyện gì đang diễn ra". Trạng thái, bước
  hiện tại và hành động tiếp theo luôn nổi bật.
- Cấu trúc bằng ĐƯỜNG KẺ và HÀNG, không bằng thẻ nổi bóng dày. Thẻ chỉ dùng cho khối cần
  tách riêng (panel hành động, tracker).
- Một khối navy đậm để kéo mắt vào việc quan trọng nhất của trang (không tô navy cả trang).
- Chuyển động có chủ đích và kiềm chế. Mọi chuyển động đều tắt được.

## 2. Token

### 2.1 Màu

| Vai trò | Giá trị | Ghi chú |
| :- | :- | :- |
| Mực (chữ chính, logo) | `#16263e` | tương phản trên trắng 15.2:1 |
| Xanh chính | `#2563eb` | nút chính; chữ trắng trên nền này 5.2:1 |
| Xanh hover/liên kết | `#1d4ed8` | trên trắng 6.7:1 |
| Navy đậm (panel, sidebar, footer) | `#0f1f3d` | chữ trắng 16.4:1 |
| Navy nhạt (đường kẻ, ô chưa đạt trên nền navy) | `#2a3b5e` | |
| Chữ phụ trên navy | `#c7d4ec` | 10.9:1 |
| Điểm nhấn trên navy | `#93c5fd`, `#60a5fa` | 9.1:1 và 6.4:1 |
| Chữ phụ trên sáng | `#4b5b73` | trên trắng 6.9:1, trên `#f4f6fa` 6.4:1 |
| Chữ nhãn nhỏ/ chỉ mục | `#526077` | 6.4:1 |
| Chữ điều hướng | `#334155` | |
| Đường kẻ mảnh | `#dbe2ee`, đậm hơn `#cdd6e4` | chỉ để phân vùng, không mang thông tin |
| Viền ô nhập, nút phụ | `#8392a8` | 3.2:1, đạt mức tối thiểu cho thành phần giao diện |
| Nền trang | `#ffffff` | |
| Nền vùng xen kẽ | `#f4f6fa`, hero `#f4f8ff` | |
| Nền hover hàng | `#f1f6ff` | |
| Nền tint xanh (badge, ô chọn) | `#eaf1ff`, viền `#bfdbfe` | |
| Vòng focus | `#60a5fa`, dày 3px, lệch 2px | luôn hiện khi dùng bàn phím |

Trạng thái (ngữ nghĩa). Luôn đi kèm BIỂU TƯỢNG và CHỮ, không chỉ dựa vào màu:

| Ngữ nghĩa | Chữ | Nền | Tương phản |
| :- | :- | :- | :- |
| Thông tin / đang diễn ra | `#1d4ed8` | `#eaf1ff` | 5.9:1 |
| Thành công / hoàn thành | `#166534` | `#dcfce7` | 6.5:1 |
| Cảnh báo / chờ xử lý | `#92400e` | `#fef3c7` | 6.4:1 |
| Lỗi / hủy / nguy hiểm | `#b91c1c` | `#fee2e2` | 5.3:1 |
| Trung tính / nháp | `#334155` | `#e8edf5` | 8.8:1 |

Tên và nhãn trạng thái LẤY TỪ HỆ THỐNG (enum/giá trị thật). Chỉ chọn màu theo bảng trên,
tuyệt đối không tự đặt tên trạng thái mới.

Khai báo tất cả thành biến CSS dùng chung (tiền tố `--ch-`), không rải mã màu trong component.

### 2.2 Chữ

Font: Be Vietnam Pro, cài cục bộ bằng `@fontsource` (weights 400, 500, 600, 700, 800). Không dùng CDN.

| Dùng cho | Cỡ / đậm / giãn chữ |
| :- | :- |
| Tiêu đề hiển thị (Customer hero, CTA) | 56-60px / 800 / -0.035em, line-height 1.06-1.08 |
| Tiêu đề mục (h2) | 44px / 800 / -0.025em, line-height 1.12 |
| Tiêu đề hàng danh sách | 26px / 700 / -0.01em |
| Tiêu đề thẻ, bước | 20-21px / 700 |
| Thân bài | 16px (Customer 16-19), line-height 1.5-1.6 |
| Nhãn nhỏ, chú thích | 13px / 600-700 |
| Eyebrow | 13px / 700 / chữ HOA / giãn 0.12em, xanh `#1d4ed8` (hoặc `#93c5fd` trên navy), đứng sau một vạch dài 28px dày 2px |
| Chỉ mục số | 15px / 700 / giãn 0.08em, màu `#526077`, hover chuyển xanh |

Admin và Staff dùng thang chữ nhỏ hơn (mục 6) nhưng giữ cùng font, cùng độ đậm và cùng nhịp.

### 2.3 Bo góc, đường kẻ, bóng, khoảng cách

- Bo góc: nút 10-14px, ô nhập 12px, thẻ/panel nhỏ 24px, panel lớn 28px, chip hình thuốc 99px,
  vòng mũi tên tròn 50%, ô chỉ mục 12px.
- Độ dày đường kẻ và viền: **1.5px** (đặc trưng của B).
- Bóng: panel navy `0 30px 70px #0f1f3d40`; thẻ sáng `0 20px 50px #0f1f3d14`;
  nút chính khi hover `0 12px 26px #2563eb55`. Ngoài các trường hợp này, ưu tiên không bóng.
- Khoảng cách theo nhịp 4: 4, 8, 12, 16, 24, 32, 56, 72, 96. Chiều rộng nội dung tối đa 1240px
  với lề 32px (Customer).

## 3. Mẫu thành phần (rút từ B)

1. **Eyebrow + tiêu đề**: nhãn HOA có vạch, bên dưới là tiêu đề đậm, bên phải (nếu cần) một đoạn mô tả.
2. **Nút chính**: nền `#2563eb`, chữ trắng 700, bo 12px, cao 52-56px (Customer) hoặc 40-44px (Admin/Staff);
   hover nổi lên 2px kèm bóng xanh, đổi `#1d4ed8`.
3. **Nút phụ (ghost)**: nền trắng, viền 1.5px `#8392a8`, chữ mực; hover đổi sang nền navy `#16263e`, chữ trắng.
4. **Ô nhập**: cao 50px (Customer) hoặc 40px (Admin/Staff), bo 12px, viền 1.5px `#8392a8`;
   trên nền navy dùng ô trắng không viền. Mọi ô có nhãn thật (label) và trạng thái lỗi kèm chữ.
5. **Hàng danh sách (row)**: lưới `[chỉ mục] [nội dung] [giá/thông tin phụ] [vòng mũi tên]`, kẻ trên 1.5px,
   hover: nền `#f1f6ff`, nội dung dịch sang phải 12px, chỉ mục chuyển xanh, vòng mũi tên đổ xanh và xoay -45 độ.
6. **Chip chỉ mục**: ô vuông bo 12px, nền mực `#16263e`, chữ trắng; bước hiện tại nền xanh `#2563eb`.
7. **Panel navy hành động**: nền `#0f1f3d`, bo 28px, tiêu đề, thanh tiến độ 4 đoạn (đã qua `#60a5fa`,
   chưa tới `#2a3b5e`), ô nhập trắng, hàng chân kẻ `#2a3b5e` chứa giá/tổng và nút chính.
8. **Tracker dọc**: đường trục 4px, mốc hiện tại có thanh xanh và dải nền `#eaf1ff` viền `#bfdbfe`
   bo 14px; danh sách trạng thái cao đều 64px. (Trong sản phẩm thật: mốc hiện tại lấy từ dữ liệu thật,
   không chạy vòng lặp giả.)
9. **Khối cam kết/tính năng**: nền navy, số lớn 56px/800 màu `#60a5fa`, tiêu đề 21px, mô tả `#c7d4ec`,
   kẻ trên có vệt sáng quét.
10. **Badge trạng thái**: hình thuốc, nền theo bảng 2.1, có biểu tượng Lucide cỡ 14px + chữ 13px/700.
11. **Biểu tượng**: Lucide, nét 2-2.2px. Logo: ô vuông bo 10px nền mực (header) hoặc nền xanh (footer chân trang)
    chứa biểu tượng Sparkles trắng, chữ "CleanHome" 800.

## 4. Chuyển động

Easing mặc định `cubic-bezier(.2,.7,.2,1)`. Thời lượng: tương tác 200-350ms, xuất hiện 600-900ms.
Chỉ animate `transform` và `opacity` (trừ vẽ gạch chân).

| Hiệu ứng | Customer | Admin | Staff |
| :- | :- | :- | :- |
| Fade-up khi vào trang (dịch 26px, 0.9s) | có | chỉ khối tóm tắt đầu trang, 0.4s, dịch 8px | chỉ khối "việc tiếp theo", 0.4s, dịch 8px |
| Gạch chân tự vẽ ở từ nhấn | có | không | không |
| Hover nút (nổi 2px + bóng) | có | có, bóng nhẹ | có, bóng nhẹ |
| Hover hàng (dịch phải, vòng mũi tên xoay) | có | chỉ đổi nền hàng và chỉ mục | chỉ đổi nền hàng |
| Ticker chạy ngang (marquee) | có (Customer) | KHÔNG | KHÔNG |
| Vệt sáng quét, biểu tượng xoay nền | có (khối cam kết, panel) | KHÔNG | KHÔNG |
| Tracker có mốc di chuyển | có | có (timeline đơn) | có (timeline việc), mốc chuyển theo dữ liệu thật |
| Chấm "live" nhấp nháy | không | chỉ khi có dữ liệu cập nhật thật | chỉ khi chờ ACK từ backend |

Bắt buộc: `@media (prefers-reduced-motion: reduce)` tắt mọi animation và transition chuyển động.
Hiệu ứng cuộn chỉ dùng IntersectionObserver, mặc định phải HIỆN nội dung (không ẩn khi SSR hay khi JS lỗi).
Không dùng thư viện chuyển động mới.

## 5. Quy tắc nội dung và trung thực

- Không bịa số liệu, đánh giá, lời chứng thực, tên khách hàng. Nơi chưa có dữ liệu thật: bỏ khối
  hoặc ghi "Chưa khả dụng".
- Chữ mẫu trong mock (ví dụ "Từ [Giá]", "Minh họa") phải được thay bằng dữ liệu thật của hệ thống.
- Customer và Admin dùng kho dữ liệu demo trong trình duyệt, KHÔNG đồng bộ với nhau hay với Staff.
  Không viết câu chữ ngụ ý đã gửi sang app khác.
- Staff: không hiển thị "thành công" trước khi nhận ACK từ backend; trong lúc chờ phải có trạng thái chờ rõ ràng.
- Thao tác nguy hiểm (hủy đơn, xóa, xác nhận thanh toán) phải có hộp thoại xác nhận.
- Mọi khối có dữ liệu động cần đủ trạng thái: đang tải (skeleton), rỗng, lỗi (kèm cách thử lại), vô hiệu.
- Định dạng ngày giờ theo Asia/Ho_Chi_Minh, tiền theo VND, dùng hàm format sẵn có của dự án.

## 6. Núm chỉnh theo từng app: dịch B sang bố cục phù hợp

Giữ NGUYÊN: bảng màu, font, độ đậm, đường kẻ 1.5px, bo góc, nút, ô nhập, badge, chip chỉ mục, tracker,
quy tắc a11y. Chỉ đổi: bố cục, mật độ, cỡ chữ, nơi dùng navy, và mức chuyển động.

### Customer (hướng ra công chúng, thoáng)
- Bố cục: header trắng trên cùng, hero chữ lớn + panel navy đặt lịch nhanh, ticker, khối cam kết navy,
  danh mục dạng hàng có chỉ mục, quy trình + tracker, CTA, footer navy. Đã có mock tham chiếu.
- Cỡ chữ: theo bảng 2.2. Nút cao 52-56px. Chuyển động đầy đủ (mục 4).
- Navy dùng cho: panel đặt nhanh, khối cam kết, footer.

### Admin (làm việc cả ngày, mật độ cao)
- Điều hướng: sidebar cố định bên trái 248px nền navy `#0f1f3d`; mục đang chọn nền `#1e3a6e` kèm vạch xanh `#60a5fa`
  4px bên trái; chữ `#c7d4ec`, mục đang chọn chữ trắng. Header trắng, kẻ dưới 1.5px, chứa breadcrumb, tìm kiếm, tài khoản.
- Trang: nền trắng/`#f4f6fa`. Tiêu đề trang 28-32px/800 với eyebrow. Thân bài 14px, hàng bảng cao 44-48px.
- Đầu trang dashboard: một PANEL NAVY "Cần xử lý hôm nay" (đơn chờ xác nhận, đơn chưa phân công) làm điểm nhấn,
  bên dưới là dải số liệu dạng ô kẻ đường (không bóng), rồi biểu đồ Recharts (màu theo bảng 2.1) và bảng đơn.
- Bảng: kẻ ngang 1.5px `#dbe2ee`, tiêu đề cột 12-13px HOA giãn 0.08em màu `#526077`, hover hàng `#f1f6ff`,
  badge trạng thái, cột thao tác bên phải; có lọc, sắp xếp, phân trang, hành động hàng loạt.
- Chi tiết đơn: bố cục 2 cột (thông tin | tracker dọc kiểu B), nút hành động chính cố định rõ ràng.
- Không dùng: ticker, vệt sáng quét, biểu tượng xoay, số 56px trang trí.

### Staff (tập trung việc của tôi hôm nay)
- Điều hướng: thanh trên cùng trắng, kẻ dưới 1.5px, các mục dạng chữ 15px/600, mục đang chọn gạch chân xanh 3px.
  (Khác Admin có chủ đích để hai app dễ phân biệt.)
- Trang tổng quan: PANEL NAVY "Việc tiếp theo" (giờ hẹn, địa chỉ, dịch vụ, nút hành động chính cỡ lớn),
  bên cạnh/dưới là danh sách việc dạng hàng có chỉ mục và badge trạng thái, rồi số liệu tóm tắt.
- Chi tiết việc: 2 cột. Trái: khách, địa chỉ, giờ hẹn, nhóm làm cùng. Phải: tracker dọc ASSIGNED, ACCEPTED,
  IN_PROGRESS, DONE theo kiểu B và khu hành động. Nút hành động theo trạng thái hiện tại
  (Nhận việc, Bắt đầu, Hoàn thành), cao 48px, có trạng thái "Đang chờ xác nhận" khi chưa có ACK.
- Thân bài 15-16px, thông tin quan trọng thấy ngay không cần cuộn.
- Không dùng: ticker, vệt sáng quét, biểu tượng xoay, trang trí không phục vụ công việc.

## 7. Kiểm tra "cùng một thương hiệu"

Trước khi báo xong mỗi app, đặt ảnh chụp 3 app cạnh nhau và tự trả lời:
1. Màu, font, độ đậm, bo góc, đường kẻ, nút, badge có giống nhau không?
2. Mỗi app có đúng một khối navy làm điểm nhấn của trang chính không?
3. Admin dày hơn Staff, Staff dày hơn Customer đúng như mục 6 không?
4. Người nhìn có phân biệt được app nào là app nào trong 2 giây không?
5. Tương phản chữ đạt 4.5:1, thành phần giao diện đạt 3:1, bàn phím dùng được toàn bộ không?
