# CleanHome — Admin hướng B, điểm dừng duyệt 1

Ngày: **13/12/2026**, Asia/Saigon. Repository: `Web_DichVuTaiNha_GitHub`; branch hiện tại: `design/cleanhome-ui-redesign`.

Theo **mục 7 của prompt**, chỉ hoàn thành nền tảng → khung app → Dashboard, rồi dừng chờ duyệt bằng mắt. Không tiếp tục các màn còn lại trước khi người dùng duyệt.

## 1. App và màn đã làm / chưa làm

**Admin đã làm:** dùng chung theme B; sidebar navy 248px, active item có vạch xanh 4px, thu gọn 88px; header trắng, breadcrumb, tìm nhanh màn hình, tài khoản; menu mobile và skip link; Dashboard ở cả nhánh API mặc định và nhánh demo có sẵn.

Dashboard có panel “Cần xử lý hôm nay”, dải số liệu không bóng, biểu đồ Recharts và bảng tổng hợp trạng thái, bộ lọc ngày, xuất CSV, loading/empty/error/retry. Không thêm thao tác ghi nghiệp vụ. Bộ đếm chưa phân công chưa có trong báo cáo API nên hiển thị **“Chưa khả dụng”**.

**Chưa làm:** giao diện riêng cho Đơn dịch vụ/Chi tiết đơn → Phân công → Lịch làm việc → Đăng nhập. Những màn này vẫn dùng component/hành vi hiện có trong khung Admin mới. Không thiết kế lại Tài khoản, Dịch vụ, Thanh toán, Đánh giá, Báo cáo, Hồ sơ hoặc Dữ liệu.

Chạy từ `frontend`:

```powershell
npm.cmd run dev:admin
```

URL: **http://localhost:3003**. Ứng dụng thật vẫn yêu cầu phiên Admin thật; khi Gateway không sẵn sàng, guard hiện có hiển thị lỗi và không thay bằng dữ liệu mẫu.

Ảnh review trong máy hiện tại:

- [Dashboard toàn trang 1440px](<C:/Users/Asus/AppData/Local/Temp/cleanhome-admin-b-Z1Zv2W/artifacts/admin-dashboard-full-1440.png>)
- [Dashboard 1366px](<C:/Users/Asus/AppData/Local/Temp/cleanhome-admin-b-Z1Zv2W/artifacts/admin-dashboard-1366.png>)
- [Đối chiếu Customer / Admin / Staff](<C:/Users/Asus/AppData/Local/Temp/cleanhome-admin-b-Z1Zv2W/artifacts/brand-comparison.png>)

**Ảnh Dashboard dùng HTTP fixture trong profile Chrome riêng, không phải số liệu kinh doanh thật hay bằng chứng E2E.** Không có mock/fallback mới trong ứng dụng production.

## 2. File đã sửa và file mới

Đường dẫn tính từ `frontend/`. Danh sách so với thời điểm bắt đầu yêu cầu Admin, không phải toàn bộ working tree đã có sẵn từ Customer/Staff.

| File | Thay đổi |
| --- | --- |
| `apps/admin/app/globals.css` | Import thêm đúng file `theme-b.css` hiện có. |
| `apps/admin/app/layout.tsx` | Nạp Be Vietnam Pro 800 từ `@fontsource` cục bộ. |
| `packages/ui/src/theme-b.css` | Mở rộng phạm vi Admin và thêm style cho shell/Dashboard; không đổi token `:root` hay rule dành cho Customer/Staff. |
| `packages/ui/src/components/admin/admin-layout.tsx` | Thêm `ch-app ch-b-app`, sidebar navy, breadcrumb, tìm nhanh màn hình, menu và focus. |
| `packages/ui/src/components/admin/admin-dashboard.tsx` | Áp dụng trình bày B cho nhánh demo hiện có; giữ guard, bộ lọc, phép tính và lựa chọn chế độ API. |
| `packages/ui/src/components/admin/admin-api-overview.tsx` | Thêm trình bày dành riêng Dashboard, giữ props, hook, request, CSV và nguyên JSX của trang Báo cáo. |
| `packages/ui/src/components/admin/admin-dashboard-panels.tsx` — **mới** | Panel ưu tiên, badge biểu tượng + chữ, biểu đồ trạng thái và skeleton Dashboard. |
| `tests/admin-design-b.browser.mjs` — **mới** | Kiểm tra Chrome với HTTP fixture chỉ đọc, profile riêng, xuất screenshot và báo cáo vào thư mục tạm. |
| `docs/ADMIN_DESIGN_B_REVIEW1.md` — **mới** | Báo cáo nghiệm thu theo 7 mục và giới hạn kiểm chứng. |

Next.js tự cập nhật một số `next-env.d.ts` khi build/dev; không sửa tay các file sinh tự động. Không sửa mã nguồn giao diện Customer/Staff, backend, database, `packages/core`, store, API, route hoặc authentication.

## 3. Thành phần dùng lại / mới và ảnh hưởng dùng chung

- Dùng lại `Button`, `Input`, `Logo`, `Avatar`, `Sheet`, `Popover`, `DropdownMenu`, `ToneBadge`, `Skeleton`, `AdminPageHeader`, `AdminEmpty`, routing và hàm tìm kiếm có sẵn. Không sửa mặc định của component UI dùng chung.
- Component mới nằm trong thư mục Admin: panel ưu tiên, biểu đồ trạng thái, badge và skeleton. Tìm nhanh header lọc các **màn hình/route có sẵn**, không giả làm tìm kiếm đơn toàn hệ thống.
- Tiếp tục dùng **một** `theme-b.css`. Selector mới dành cho `.ch-app.admin-app.ch-b-app`; portal của menu/dialog mang scope Admin riêng. Không thêm dependency, animation library hoặc font CDN.
- Đối chiếu SHA-256: **92 file được bảo toàn**, không có thay đổi ngoài danh sách cho phép. Đối chiếu PostCSS, bỏ qua CRLF/LF: toàn bộ **75 rule không thuộc Admin** giữ nguyên selector/declaration/thứ tự và token `:root`.
- Đối chiếu AST: switch API/demo, guard, filter và phép tính legacy giữ nguyên; hook/request/handler của báo cáo API giữ nguyên; JSX nhánh Báo cáo giữ nguyên.

## 4. Khác B / mock và lý do

1. Bản mock chỉ được tham khảo, không import hoặc sao chép nguyên văn. Admin dùng bố cục riêng theo mục 6: sidebar navy, header trắng, mật độ 14px, bảng 48px; không có ticker, vệt sáng hay icon nền xoay. Chỉ panel tóm tắt fade-up 400ms/8px.
2. Tài liệu thiết kế ghi Admin/Customer demo trong trình duyệt, nhưng mã hiện hành dùng API cho Dashboard Admin. Giữ API mặc định theo yêu cầu **không đổi nghiệp vụ**, không chuyển sang demo để làm đầy giao diện.
3. Báo cáo API chỉ cung cấp tổng đơn và năm trạng thái, không có doanh thu, số chưa phân công hoặc danh sách đơn chi tiết. Vì vậy biểu đồ/bảng dùng đúng các số trạng thái; số chưa phân công ghi “Chưa khả dụng”; danh sách đơn vẫn mở bằng liên kết hiện có. Không dùng số đơn đã xác nhận để suy ra số chưa phân công.
4. Tiêu đề “Cần xử lý hôm nay” là khu ưu tiên xử lý; số trong panel theo **khoảng ngày tạo đơn đã chọn**. Chú thích rõ để không ngụ ý đó là số lịch hẹn riêng trong ngày.
5. Giữ focus ring `#60a5fa` dày 3px; thêm viền focus trong bằng `--ch-blue-hover` để đạt tương phản trên nền trắng. Không đổi token chung. Chữ/nền chính đạt 15.21:1; chữ phụ/nền đạt 6.38:1; viền input đạt 3.16:1; focus trong/nền trắng đạt 6.70:1.
6. Customer giữ nguyên diện mạo của giai đoạn trước, bao gồm bo góc 18px, viền 1px và chữ phụ `#64748B` trong CSS Customer riêng. Admin theo B dùng bo góc 24px, viền 1.5px và chữ phụ `#4B5B73`. Không ép Customer thay đổi trong nhiệm vụ Admin.

## 5. Việc cần người dùng / dev quyết định

- **Duyệt khung Admin và Dashboard trong các ảnh trước khi làm tiếp**, đúng điểm dừng đã chỉ định. Phần cần xem: mật độ sidebar 248px, chiều cao panel ưu tiên và vị trí bộ lọc/dải số liệu/biểu đồ.
- Nếu cần bộ đếm chưa phân công, số liệu theo lịch hẹn hôm nay, doanh thu hoặc bảng từng đơn ngay trên Dashboard API, owner cần xác nhận nguồn dữ liệu/hợp đồng phù hợp. Chưa tự thêm request, sửa API hoặc đổi định nghĩa chỉ số.
- Bảng hiện tại là tổng hợp năm trạng thái cố định. Các yêu cầu lọc/sắp xếp/phân trang/hành động hàng loạt cho bảng đơn chi tiết sẽ được xử lý trong màn Đơn dịch vụ sau khi duyệt.
- Workspace hiện không có script hoặc cấu hình lint. Không tự cài dependency hay thêm cấu hình ngoài phạm vi.

## 6. Phần chưa kiểm tra được và vì sao

- Gateway `http://localhost:4000/api/v1/portal-auth/session` không kết nối được lúc kiểm tra. Chưa xác minh phiên Admin thật, dữ liệu MySQL, xác nhận/phân công hoặc thao tác ghi với backend thật. Không có seed/migration/DB write.
- Chrome UI chạy thực tế qua CDP với GET fixture cho phiên kiểm thử và báo cáo, trong profile riêng; không có POST/PUT/PATCH/DELETE. Chỉ chứng minh trình bày và tương tác UI, không chứng minh auth/RBAC/provider thật.
- Chưa kiểm thử Safari, Firefox, thiết bị vật lý, trình đọc màn hình hoặc legacy ở múi giờ khác. Đã kiểm tra bàn phím, tên control, vùng bấm, focus, reduced motion và tương phản token Admin.
- Đã đặt ảnh Customer preview, Admin Dashboard fixture và màn đăng nhập Staff cạnh nhau. Font Be Vietnam Pro và primary `#2563EB` trùng nhau; bố cục Admin sidebar phân biệt với Customer/Staff. **Chưa đối chiếu được Dashboard nghiệp vụ Staff** khi backend chưa sẵn sàng; không khẳng định đã đạt trọn vẹn cả năm tiêu chí thương hiệu cho ba trang chính.
- Artifact cục bộ: `C:/Users/Asus/AppData/Local/Temp/cleanhome-admin-b-Z1Zv2W/`, gồm `artifacts/report.json`, ảnh, `preservation-report.json`, `dashboard-logic-report.json` và `contrast-report.json`. Có thể chạy lại browser script để tạo bằng chứng mới.

## 7. Kết quả typecheck, lint, build

| App | Typecheck | Lint | Build webpack |
| --- | --- | --- | --- |
| Admin | PASS, sau nền tảng / shell / Dashboard | SKIP — không có script/config | PASS |
| Customer | PASS | SKIP — không có script/config | PASS |
| Staff | PASS | SKIP — không có script/config | PASS |

Lệnh từ `frontend`:

```powershell
npm.cmd run typecheck:admin
npm.cmd run typecheck:customer
npm.cmd run typecheck:staff
npm.cmd run build:admin
npm.cmd run build:customer
npm.cmd run build:staff
node --test --test-isolation=none tests/admin-api-overview.unit.test.mjs tests/admin-booking-filters.unit.test.mjs
node tests/admin-design-b.browser.mjs
```

- **Unit: PASS 18/18**, gồm API/demo, dữ liệu thật từ response, CSV, không fallback giả, tài khoản hết hạn, abort/stale request, khoảng ngày và hợp đồng query trạng thái cũ.
- **Chrome UI với HTTP fixture: PASS**, năm kích thước 1366×768, 1440×900, 1920×1080, 768×1024 và 390×844; không phát hiện tràn ngang, control thiếu tên hoặc nút dưới ngưỡng kiểm tra. Sidebar desktop đo đúng 248px.
- Menu mobile/Escape/focus, thu gọn/mở rộng, tìm nhanh không dấu, menu tài khoản, filter ngày/validation, loading, lỗi/thử lại, rỗng, reduced motion và guard hết phiên: **PASS**. Không phát hiện runtime exception hoặc request ghi trong lượt kiểm thử.
- Token contrast và bảo toàn phần không thuộc Admin: **PASS**. `git diff --check`: **PASS**.
- Backend HTTP/MySQL/role E2E: **NOT_VERIFIED**. Không commit, push, merge hoặc đổi branch.

**Dừng tại đây để duyệt khung app + Dashboard; chưa triển khai các màn tiếp theo.**
