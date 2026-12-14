# CleanHome — bàn giao UI/UX Customer, giai đoạn 1

Ngày kiểm tra: **12/12/2026**, Asia/Saigon. Phạm vi: frontend Customer; owner vai trò theo quy tắc repository: Thưởng. Branch: `design/cleanhome-ui-redesign`; commit nền: `d7e6235`.

## Xem giao diện

- Ứng dụng Customer thật: **http://localhost:3001**. API và auth giữ nguyên. Khi bàn giao, Gateway ở cổng 4000 không kết nối được, nên ứng dụng hiển thị lỗi trung thực theo guard hiện có.
- Preview đầy đủ: **http://127.0.0.1:3101**. Có Trang chủ, Danh mục, Chi tiết, Đặt lịch, Đăng nhập và Đăng ký. Dữ liệu/giá là minh họa, được gắn nhãn trên mọi màn hình; không đăng nhập hoặc lưu đơn được.
- [Hướng dẫn preview](../previews/customer/README.md) giải thích cách chạy và cơ chế cách ly. Preview nằm ngoài production app, từ chối chế độ production, không có `fetch` trong adapter, chặn thao tác ghi và kết nối ngoài origin. Hostname khác `localhost` giúp tách cookie.

Từ thư mục `frontend`, chạy riêng từng Terminal:

```powershell
npm.cmd run dev:customer
npm.cmd run dev --prefix previews/customer
```

## Thay đổi UI/UX

| Màn hình | Kết quả |
| --- | --- |
| Trang chủ | Hero có ảnh chụp thực tế, thông điệp ngắn, CTA rõ; chọn nhanh dịch vụ chỉ giữ trường thực sự dùng để điều hướng; liên kết khám phá và card dịch vụ; quy trình, cam kết và FAQ. |
| Danh mục | Dùng chung card với Trang chủ, hiển thị giá/đơn vị/mức đặt tối thiểu; giữ tìm kiếm qua API hiện có, debounce, abort, lỗi và retry; lọc và sắp xếp; skeleton dạng card. |
| Chi tiết | Gallery có ảnh thu nhỏ, nút trước/sau và thông báo số ảnh; giữ phạm vi, bao gồm/không bao gồm, điều kiện giá, đánh giá và dịch vụ liên quan. |
| Đặt lịch | Giữ state, draft, chuyển bước, validation, idempotency và submit; làm sáng phần tóm tắt; hiển thị tổng chi phí trước nút gửi trên mobile; loading/lỗi/retry giữ phản ánh kết quả thật. |
| Đăng nhập/đăng ký | Bố cục sáng, gọn; giữ API thật và validation; giữ autofill, hiện/ẩn mật khẩu và tự focus trường lỗi. |
| Chung Customer | Be Vietnam Pro cục bộ; primary `#2563EB`, hover `#1D4ED8`, nền `#F8FAFC`, surface trắng, chữ `#16263E`, chữ phụ `#64748B`, viền `#E2E8F0`; hover 180–200 ms, menu 200 ms, focus rõ và reduced motion. |

Ảnh stock là minh họa, không được giới thiệu là đội ngũ hoặc kết quả thực tế của CleanHome. [Nguồn và tác giả ảnh](../apps/customer/public/images/photography/README.md) được ghi lại. Các ảnh upload từ Catalog qua đường dẫn khác vẫn được giữ nguyên.

## File sửa trong lượt tiếp nối

Danh sách này so với trạng thái lúc bắt đầu tiếp nối, không đồng nhất với toàn bộ `git diff HEAD` đã có sẵn.

**11 file nguồn có sẵn được sửa:**

```text
frontend/apps/customer/app/layout.tsx
frontend/packages/ui/src/customer.tsx
frontend/packages/ui/src/components/customer/home-sections.tsx
frontend/packages/ui/src/components/customer/service-card.tsx
frontend/packages/ui/src/components/customer/service-catalog.tsx
frontend/packages/ui/src/components/customer/service-detail.tsx
frontend/packages/ui/src/components/customer/service-pages.tsx
frontend/packages/ui/src/components/customer/customer-booking.tsx
frontend/packages/ui/src/components/customer/customer-auth.tsx
frontend/packages/ui/src/components/customer/site-header.tsx
frontend/packages/ui/src/components/customer/site-footer.tsx
```

**File mới:**

```text
frontend/apps/customer/app/customer.css
frontend/apps/customer/public/images/photography/home-daylight.jpg
frontend/apps/customer/public/images/photography/window-care.jpg
frontend/apps/customer/public/images/photography/kitchen-care.jpg
frontend/apps/customer/public/images/photography/README.md
frontend/packages/ui/src/components/customer/service-photography.ts
frontend/previews/customer/.gitignore
frontend/previews/customer/package.json
frontend/previews/customer/tsconfig.json
frontend/previews/customer/next.config.mjs
frontend/previews/customer/postcss.config.mjs
frontend/previews/customer/preview-data.ts
frontend/previews/customer/preview-store.ts
frontend/previews/customer/preview-api.ts
frontend/previews/customer/preview.tsx
frontend/previews/customer/app/layout.tsx
frontend/previews/customer/app/[[...slug]]/page.tsx
frontend/previews/customer/app/images/[...path]/route.ts
frontend/previews/customer/README.md
frontend/tests/customer-design.browser.mjs
frontend/docs/CUSTOMER_UI_REDESIGN_PHASE1.md
```

`frontend/apps/customer/next-env.d.ts` được Next.js tự sinh lại khi build/dev; không sửa tay. Những file sinh trong preview được loại khỏi Git bằng `.gitignore` của preview.

## An toàn và giữ nghiệp vụ

- Đã xác nhận đúng repository và branch; đã kiểm tra `git status --short --untracked-files=all` trước khi sửa. Ban đầu có 23 file modified và 3 file untracked; Git không cung cấp tác giả của các thay đổi chưa commit.
- Đã lưu bản chụp nội dung và SHA-256 trước khi tiếp nối. Toàn bộ file Staff, `portal.tsx`, theme dùng chung và tài liệu thiết kế có sẵn giữ nguyên byte so với bản chụp. Không ghi đè phần việc Staff.
- Không sửa backend, database, `packages/core`, API contract, route hoặc lớp auth production. Không thêm dependency, không cài animation library.
- Đối chiếu AST xác nhận các hàm `submit`, `change`, `goToStep` và state/draft/payment chính của auth/booking giữ nguyên so với bàn giao.
- API contract: **không thay đổi**; HTTP/E2E nghiệp vụ thật: **NOT_VERIFIED** do backend không sẵn sàng. Migration/seed: **chưa chạy**. Không commit, push, merge hoặc đổi branch.

## Kiểm tra

Lệnh chạy tại `frontend`:

```powershell
npm.cmd run typecheck:customer
npm.cmd run build:customer
npm.cmd run dev:customer
npm.cmd run typecheck --prefix previews/customer
node --test --test-isolation=none tests/booking-routing.unit.test.mjs tests/customer-use-cases.unit.test.mjs tests/customer-session.unit.test.mjs tests/customer-commerce-session.unit.test.mjs tests/customer-optimization.unit.test.mjs tests/checkout-payment.unit.test.mjs
node tests/customer-design.browser.mjs
```

| Kiểm tra | Trạng thái |
| --- | --- |
| TypeScript Customer và preview | PASS — cả hai lệnh exit 0 |
| Build Customer | PASS — webpack compile, TypeScript và tạo trang hoàn tất; exit 0 |
| Dev Customer và preview | PASS — đã khởi động và trả HTTP 200 |
| Unit liên quan | PASS — 41/41 |
| Chrome responsive | PASS — 6 màn preview × 5 kích thước; thêm 2 phép đo màn lỗi ứng dụng thật, tổng 32 phép đo |
| Chrome tương tác | PASS — menu/Escape/focus, tìm/lọc/reset/sắp xếp, gallery, auth validation và toggle, 4 bước booking, sửa lại giữ dữ liệu, reduced motion |
| Cách ly preview | PASS — tách cookie theo hostname, không request API bên ngoài, chặn đăng nhập/lưu đơn, từ chối production |
| Lỗi runtime / tràn ngang / control thiếu tên / nút quá nhỏ trong các màn đo | Không phát hiện trong lượt Chrome đạt |
| `git diff --check` | PASS |
| API/MySQL/role E2E thật | NOT_VERIFIED — Gateway 4000 không kết nối được |

Chrome được chạy thật qua CDP có sẵn của repository. Những lần chạy đầu đã phát hiện và sửa lỗi header tràn ngang 390px, cấu hình Tailwind của preview và chờ hydration trong script; chỉ lượt hoàn tất mới được tính PASS.

Bằng chứng phiên kiểm tra: `C:/Users/Asus/AppData/Local/Temp/cleanhome-customer-YhIy7P/artifacts/report.json` cùng ảnh PNG trong thư mục đó. Đây là artifact cục bộ tạm thời; script có thể chạy lại để tạo bằng chứng mới.

## Giới hạn nghiệm thu

- Chưa kiểm thử đăng nhập/đăng ký thành công, lưu và đọc lại đơn, thanh toán, dữ liệu đánh giá/sản phẩm hoặc phiên hết hạn với backend thật. Preview không chứng minh các luồng này.
- Chưa kiểm thử Firefox, Safari, thiết bị vật lý hoặc trình đọc màn hình. Kiểm tra accessibility hiện gồm tên control, vùng bấm, bàn phím/focus và reduced motion trong Chrome.
- Dừng ở Customer để nghiệm thu. Không triển khai tiếp Admin/Staff.
