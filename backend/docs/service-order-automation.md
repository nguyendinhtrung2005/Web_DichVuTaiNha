# Tự động xác nhận và điều phối đơn dịch vụ

> Order Service dùng schema 006 để tự quyết định đơn dịch vụ mới khi schema sẵn sàng. Đơn có vùng khớp đúng một chi nhánh, dịch vụ được chi nhánh nhận, cấu hình kỹ năng đã xác minh và nhân viên đủ điều kiện/rảnh sẽ được xác nhận, phân công trong cùng transaction. Trường hợp thiếu hoặc mơ hồ dữ liệu vẫn vào hàng chờ; hệ thống không suy vùng từ chuỗi địa chỉ. Nếu schema 006 chưa có, luồng Customer cũ tiếp tục hoạt động. Migration không tự chạy khi service start.

Đơn dịch vụ tiếp tục dùng `order-service` và API `/api/v1/orders`. Đơn mua hàng tiếp tục dùng `/api/v1/product-orders`; migration, endpoint và nghiệp vụ kho không đổi.

## Quyết định tự động khi tạo đơn

`POST /api/v1/orders` giữ `requestKey`, `expectedUnitPrice`, thông tin khách/nhà, thời điểm, ghi chú và payment simulation hiện tại. Có thể gửi thêm `contact.region` (tên phường/xã/khu vực riêng, tối đa 180 ký tự); field này không bắt buộc và không được suy ra từ chuỗi địa chỉ. Customer UI PR #11 chỉ rõ field này là tùy chọn.

`contact.region` là field tùy chọn riêng trên form đặt lịch. Khi không có vùng hoặc vùng không khớp duy nhất, đơn được gắn `NEEDS_ADMIN`; khi khách chưa nhập trường này, hệ thống không phân tích địa chỉ để đoán. API trả đơn đã lưu, gồm các field bổ sung:

- `decisionState`: `AUTO_CONFIRMED`, `NEEDS_DISPATCH`, `NEEDS_ADMIN`, hoặc `LEGACY` cho dữ liệu cũ.
- `decisionSource`: `SYSTEM`, `ADMIN`, hoặc `LEGACY`.
- `decisionReason`: giải thích cho khách và điều phối.
- `branchId`, `durationMinutes`: có thể `null` nếu chưa xác định an toàn.

`AUTO_CONFIRMED` chỉ được dùng khi server xác minh dịch vụ active, mapping khu vực duy nhất, chi nhánh active/nhận dịch vụ, kỹ năng đã cấu hình, thời lượng, nhân viên active/verified, availability bao phủ toàn khoảng và không có lịch chồng lấn. Đơn đã phân công có booking status `CONFIRMED`; queue vẫn là booking status `PENDING`. Thiếu hoặc mơ hồ vùng, chi nhánh, cấu hình kỹ năng, thời lượng hoặc availability chuyển `NEEDS_ADMIN`; đủ điều kiện chi nhánh nhưng nhân viên không rảnh chuyển `NEEDS_DISPATCH`. Tạo đơn queue vẫn là kết quả tạo đơn thật; response không tuyên bố đã xác nhận. Request key được kiểm tra trước quyết định mới; retry trả về đơn đã lưu, không phân công lần hai.

Khi `AUTO_CONFIRMED`, insert assignment, cập nhật trạng thái và ghi audit quyết định được thực hiện trong transaction tạo đơn. Candidate bị khóa để tránh hai đơn đồng thời nhận cùng nhân viên trong một khoảng thời gian.

## API quản trị

Các endpoint chỉ chấp nhận role `ADMIN` qua middleware JWT/session hiện có:

- `GET /api/v1/admin/orders`: lọc `status`, `decisionState`, `branchId`, `from`, `to`, `reason`, phân trang `page`/`limit`.
- `GET /api/v1/admin/orders/:id`: chi tiết và lịch sử audit quyết định append-only.
- `GET /api/v1/admin/orders/:id/options`: chi nhánh nhận dịch vụ và nhân viên active/verified có kỹ năng; cho biết availability/conflict hiện tại.
- `POST /api/v1/admin/orders/:id/decisions`: action `assign`/`confirm`, `set-branch`, `needs-dispatch`, `needs-admin`, `reschedule`, `update`, `resolve-cancellation`, `reject`, `cancel`. Mọi mutation yêu cầu `reason`; assignment vẫn server-side kiểm tra branch, skill, availability và conflict trong transaction.

Assignment và quyết định booking là hai dữ liệu riêng. Đưa đơn về queue chỉ ngừng assignment chưa được tiếp nhận. Assignment đã ACCEPTED/IN_PROGRESS hoặc đội nhiều người bị chặn bằng STAFFING_POLICY_REQUIRED khi chưa có contract điều phối tương ứng. Chỉ assignment hợp lệ mới xuất hiện trong Staff jobs.

## Dữ liệu vận hành cần xác minh

Migration 006 không tạo seed. Sau khi DB owner áp dụng migration, người phụ trách phải nhập dữ liệu đã được xác nhận:

1. `branch_service_areas`: mỗi khu vực có `region_key` đã chuẩn hóa bởi `canonicalRegionKey` và `region_name`; kiểm tra không có nhiều chi nhánh cùng active cho một khu vực. Script seed chỉ dùng `branches.service_area` đã có, không suy vùng từ địa chỉ booking.
2. `branch_services`: đánh dấu dịch vụ chi nhánh thực sự nhận.
3. `service_auto_assignment_config`: đặt `skills_verified=TRUE` chỉ sau khi người phụ trách xác nhận danh sách kỹ năng. Ghi yêu cầu ở `service_required_skills`; bộ rỗng chỉ có nghĩa “không yêu cầu kỹ năng” khi đã được xác nhận rõ.
4. `employee_availability`: chỉ nhập ca/lịch có thật; nhân viên cần `status=ACTIVE`, `verification_status=VERIFIED`, đúng chi nhánh và đủ `employee_skills`.

Không có vùng/kỹ năng/availability xác nhận thì đơn tiếp tục vào queue. Ứng dụng không tự tạo lịch làm hoặc mapping.

Backend hiện chỉ có role `ADMIN` toàn cục; chưa có branch-admin scope. Vì vậy toàn bộ ADMIN có thể xem/thao tác mọi chi nhánh. Không gửi request xác thực runtime hoặc thay đổi role trong migration này.

## Migration, backup và kiểm thử

Schema 006 đã có trên database `cleanhome_team_local` tại `127.0.0.1:3306`; tác vụ này không chạy lại DDL. Seed đã được áp dụng sau xác nhận cho đúng database đó: mọi chi nhánh ACTIVE nhận mọi dịch vụ ACTIVE, cấu hình dịch vụ được xác minh không yêu cầu skill riêng, và vùng được lấy từ `branches.service_area`. Script `npm run seed:branch-service-defaults -- --target cleanhome_team_local` bị khóa vào target local đã duyệt, dùng transaction và không chạy khi service start. Các database khác cần được duyệt target, backup, kiểm tra preflight và xác nhận nghiệp vụ riêng trước khi chạy.

Không chạy lại migration 006 nếu chưa kiểm tra metadata. Trên target khác, chỉ áp dụng `databases/migrations/006_service_order_auto_assignment.sql` sau khi DB owner xác nhận đúng host/database, tạo backup phù hợp, kiểm tra preflight các cột/bảng/index chưa tồn tại và chọn maintenance window cho `ALTER TABLE`. Xác minh sau migration các cột, foreign key, index và bảng; nếu kết quả DDL không chắc chắn, kiểm tra metadata trước, không chạy lại hoặc drop tự động.

Lệnh kiểm thử unit order và quyết định:

```powershell
cd backend
node --env-file-if-exists=.env --test --test-isolation=none tests/booking-auto-assignment.test.js tests/domain-integrity.test.js
```

`tests/customer-confirmation.test.js`, kiểm thử MySQL gateway và hồi quy kho cần dependency backend đã cài; kiểm thử tích hợp DB chỉ chạy sau khi có phê duyệt riêng cho database và migration 006. Không bật `ALLOW_CUSTOMER_DB_TEST` hoặc chạy migration theo mặc định. `/product-orders` không được dùng làm nguồn dữ liệu hoặc đi qua decision queue dịch vụ.
