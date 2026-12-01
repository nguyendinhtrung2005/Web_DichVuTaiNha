# Staffing V1 — hợp đồng QA đã triển khai

Phạm vi: phân công thủ công do Admin chốt; chỉ bật trong QA. Automation 006 vẫn OFF. Không dùng quantity hoặc số assignment quan sát được làm số người bắt buộc.

## API và snapshot

- `GET /api/v1/admin/orders/:id/staffing`: đọc kế hoạch; chỉ quyền Admin.
- `PUT /api/v1/admin/orders/:id/staffing`: `{requiredStaffCount, employeeIds, operationId, reason}`. Count 1–20, danh sách đúng số lượng, ID duy nhất, operationId UUID. Không nhận actor từ browser.
- Migration 007 thêm `bookings.required_staff_count`, `bookings.staffing_snapshot` và index assignment. Không backfill booking cũ. Không tự chạy migration khi khởi động.
- Snapshot chứa version STAFFING_V1, planId, source ADMIN_EXPLICIT, count, cặp employeeIds/assignmentIds, branch/service, Admin và fingerprint request. Chỉ Admin nhận DTO đầy đủ; Staff chỉ nhận count, readiness và phần việc của chính mình.
- Transaction chốt kế hoạch khóa booking, kiểm tra chưa có assignment, chi nhánh/dịch vụ active, kỹ năng đã xác minh, availability toàn ca và trùng lịch; khóa nhân viên theo thứ tự ID. Không ghi đè phân công cũ.
- Cùng operationId/nội dung/actor trả kế hoạch cũ; đổi nội dung trả409 IDEMPOTENCY_CONFLICT. Kế hoạch được giữ qua các revision và không thay đổi qua thao tác legacy. API thay nhân viên trước khi bắt đầu đã triển khai riêng, có expectedPlanId/idempotency/transaction; xem [staffing-changes.md](staffing-changes.md). Đổi số lượng, đổi lịch, hủy và thay người sau start vẫn bị khóa.

## Thực hiện và journal

1. Tất cả thành viên bắt buộc phải ACCEPTED hoặc trạng thái sau đó; chỉ đủ số người quan sát được chưa phải quyền bắt đầu.
2. Order kiểm tra snapshot và membership dưới transaction khóa booking. Staff khóa riêng assignment của mình; Order không FOR UPDATE các assignment để tránh khóa vòng giữa hai service.
3. PUT transition ghi journal bất biến trước khi Staff commit assignment. DONE receipt luôn giữ booking IN_PROGRESS.
4. Staff commit assignment/timestamp rồi gửi ACK. Lỗi ACK trả202 PENDING_ACKNOWLEDGEMENT, không báo đã đồng bộ.
5. ACK transaction cuối chỉ chuyển booking COMPLETED sau khi toàn bộ assignment bắt buộc physically DONE và mọi DONE receipt đúng plan đã ACK bền vững. ACK update, booking update và history STAFF_TEAM_COMPLETED cùng transaction.
6. Retry cùng key đọc receipt cũ; pending tồn tại sau restart. Booking legacy thiếu snapshot vẫn409 STAFFING_POLICY_REQUIRED. Không xóa journal để thử lại.
7. BFF không nhận policy từ request browser: lấy detail thuộc nhân viên, kiểm chứng STAFFING_V1 trước khi tạo operation mới. Recovery của operation cũ vẫn giữ nguyên key/receipt.

Bốn endpoint nội bộ vẫn giữ GET/PUT `/internal/v1/bookings/:bookingId/assignment-transitions/:operationId`, POST cùng path thêm `/acknowledgement`, GET `/internal/v1/assignment-transitions/pending`. Bearer nội bộ, actor binding và contract validation vẫn bắt buộc. Context GET `/internal/v1/bookings/:id/staff-context` và POST `/internal/v1/bookings/staff-context/batch` đọc snapshot nhất quán, kiểm tra ownership và không trả journal thô.

## Guard và lỗi

- `STAFFING_FEATURE_DISABLED` / `STAFFING_SCHEMA_NOT_READY`:503 khi chưa bật hoặc thiếu schema.
- `STAFFING_POLICY_REQUIRED`:409 cho booking legacy hoặc feature tắt.
- `STAFFING_POLICY_INVALID`, `TEAM_NOT_READY`, `TEAM_REPLACEMENT_REQUIRED`, `CANCELLATION_PENDING`, `STAFFING_PLAN_FROZEN`:409; không sửa dữ liệu để vượt guard.
- Các lỗi input/role/ownership vẫn400/401/403/404. Lỗi không rõ của upstream không được chuyển nguyên thông điệp nội bộ ra browser.

## Kích hoạt và bằng chứng

`STAFFING_V1_ENABLED` mặc định false; cả runtime portal và native cưỡng chế OFF trong NODE_ENV=production. QA3309 chỉ bật sau migration007 và regression. Tắt giữa chừng giữ pending completion, cần bật lại đúng contract để recovery.

QA đã kiểm chứng HTTP thật + MySQL3309 cho1/2 nhân viên, chặn bắt đầu sớm, DONE cá nhân, ACK cuối, retry trùng, A/B và journal. Fault injection ACK503 giữ pending; sau restart backend thật, concurrent retries hoàn tất đúng một lần. Fault503 là chủ động giả lập, không phải outage thật. Rollback/commit-failure injection bằng repository double là MOCK_PASS; không nhận là bằng chứng lỗi đĩa hoặc MySQL crash.

UI Admin và chuỗi Customer → Admin → Staff → Customer đã REAL_PASS trên Chrome + MySQL3309 (cùng booking synthetic). F5/keyboard/responsive375/390/768/1440 và production-bundle smokePASS; chỉ các unit dùng double được ghi MOCK_PASS. Còn thiếu: thay người sau khi bắt đầu, đổi lịch/hủy sau khi chốt, deadlock/load/kill-MySQL recovery diện rộng và nghiệm thu production. Không đổi thu nhập, payout, payment/refund hay quyền Auth.
Context history: repository ép session MySQL UTC. Chuỗi dateStrings dạng SQL được đổi rõ sang UTC; ISO phải có timezone. Regression chứng minh không lệch7giờ giữa hostUTC/Vietnam, từ chối ngày không tồn tại và datetime mơ hồ. Không sửa timestamp trong DB hoặc FSM.

Đổi lịch và yêu cầu toàn bộ nhận lại đã có implementation riêng, mặc định OFF và chưa nghiệm thu MySQL/Chrome: [staffing-reschedule.md](staffing-reschedule.md). Không mở khóa thao tác legacy.
