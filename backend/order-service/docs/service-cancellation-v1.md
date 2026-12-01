# SERVICE_CANCELLATION_V1 — yêu cầu và quyết định hủy trước khi bắt đầu

Phạm vi do người phụ trách dự án giao ngày24/11/2026: Customer gửi yêu cầu; chỉ Admin quyết định hủy. Chưa hủy khi đã IN_PROGRESS/DONE/COMPLETED, chưa xử lý tiền đã trả, hoàn quyền gói/voucher, refund hoặc payout. Không tạo phí hủy hay giao dịch tiền thật.

Hiện trạng24/11/2026: luồng Customer tạo/gửi yêu cầu → Admin duyệt → Staff thấy hủy đã chạy thật trên MySQL3309/Chrome. Chrome cuối sau sửa tên và redaction bị watchdog dừng vì C giảm quá0,5GiB; giữ trạng thái PARTIAL_RESOURCE_BLOCKED và trả flag QA vềOFF. Hai cờ STAFFING_V1_ENABLED và SERVICE_CANCELLATION_V1_ENABLED phải cùngtrue trong non-production; mặc địnhOFF và productionOFF. Không thay endpoint legacy hoặc tự chạy migration.

## API

- GET /api/v1/orders/:id/cancellation: session Customer, chỉ đơn của mình.
- POST /api/v1/orders/:id/cancellations: Customer; đúng3trường operationId(UUID), expectedScheduledAt(UTC ISO), reason(3–1000ký tự).
- GET /api/v1/admin/orders/:id/cancellation: session Admin.
- POST /api/v1/admin/orders/:id/cancellation-decisions: Admin; đúng6trường operationId, action(cancel/approve/reject), expectedStatus(PENDING/CONFIRMED), expectedPlanId(UUID|null), requestId(UUID/legacy:ID|null), reason(3–1000ký tự). Phản hồi/lý do xử lý được gửi cho Customer theo contract hiện có.

Actor lấy từ phiên; không nhận actor, role, employeeId hoặc quyền tài khoản từ browser. Context trả version SERVICE_CANCELLATION_V1, bookingId/status/schedule, pendingRequest, canRequest/canDecide/canCancel và các lý do chặn. PlanId chỉ cấp cho Admin. Nếu featureOFF trả503 SERVICE_CANCELLATION_DISABLED, không giả thành công.

POST trả receipt version, bookingId, operationId, kind REQUESTED/CANCELLED/REJECTED, requestId, bookingStatus và thông tin phân công đóng khi hủy. Receipt là sự kiện lịch sử bền vững; client phải tải trạng thái hiện tại sau khi nhận receipt. Timeout chỉ retry đúng payload/key; không tự sinh key khác.

## Transaction và cạnh tranh

1. Kiểm tra InnoDB/schema có sẵn; không CREATE/ALTER/migrate. Cần snapshot007, notifications, payments và các bảng quyền gói/voucher của schema chung.
2. Ghi: READ COMMITTED, khóa assignments theoID trước bookings. Đọc context: snapshot REPEATABLE READ, không ghi.
3. Kiểm tra snapshot/membership, mọi phân công còn trước start và journal không ghi start/DONE. Đơn legacy có bất kỳ phân công nhưng không có snapshot vẫn409.
4. Customer request chỉ ghi CUSTOMER_CANCEL_REQUESTED + thông báo nguyên tử. Không đổi booking hoặc assignment; pendingrequest tiếp tục chặn Staff bắt đầu qua contract Order hiện có.
5. Admin approve/cancel chỉ sau khi tất cả receipt Staff đã ACK bền vững; đổi mọi ASSIGNED/ACCEPTED hiện tại thànhCANCELLED, bookingCANCELLED, đóng snapshot bằng termination. Giữ planId/số người và toàn bộ journal cũ. Không tạo ACK giả cho thao tác Admin.
6. Một transaction ghi resolution/audit/receipt/notifications. Admin reject chỉ giải quyết yêu cầu và thông báo, giữ lịch/snapshot/assignment. Bất kỳ lỗi nào rollback toàn bộ; rollback không xác minh được thì destroy connection.
7. Chỉ thông báo Customer và nhân viên thuộc snapshot hiện tại; không gửi sự kiện đội mới cho người đã bị thay. Request còn thông báo Admin đang hoạt động.
8. Cùng operationId/body/actor trả receipt cũ, kể cả sau restart/đơn đã hủy. Khác payload/actor, plan/status/request cũ hoặc thao tác đồng thời trả409. Không tự retry liên tục.

## Giới hạn tài chính và mọi đường ghi

- Cho phép không có payment, hoặc đúng một CUSTOMER_SIM_V1:<bookingId> cònPENDING/UNPAID, paid_at null, CASH/TRANSFER và amount khớp. Đây chỉ là lựa chọn mô phỏng chưa nhận tiền; giữ nguyên bản ghi, không xác nhận/xóa/hoàn tiền.
- Bất kỳ PAID/provider độc lập/trạng thái không hiểu, voucher hoặc entitlement đang dùng đều409; Admin có thể từ chối yêu cầu nếu chưa có quy trình phù hợp.
- Guard tài chính được tái dùng ở thao tác hủy legacy, để không bypass bằng endpoint cũ. Phân công legacy chưa có snapshot tiếp tục bị chặn.
- Payment simulation khóa/đọc lại booking trước ghi, sau khi đã kiểm tra owner/status/amount. Điều này ngăn ghi mô phỏng từ snapshot REST cũ sau khi Order đã hủy. Không đổi chính sách thanh toán.
- Transaction phối hợp dựa trên schema MySQL dùng chung hiện tại và FK có sẵn. Nếu tách database vật lý phải thiết kế lại outbox/saga; không tuyên bố transaction phân tán đã hoàn thiện.

## Nghiệm thu và phần còn thiếu

Unit/doubles: strict validation, A/B, pendingACK, legacy, paid/benefit, snapshot/notice rollback, idempotency, concurrency và commit-response loss. Sau PASS phải chạy fixture MySQL3309 được attested/backup, rồi Chrome Customer tạo/gửi yêu cầu → Admin quyết định → Staff thấy hủy. Tách REAL_PASS khỏi lỗi được inject/MOCK_PASS. Giữ productionOFF đến khi có cấu hình, policy và kiểm thử triển khai được phê duyệt.

Bằng chứng: Backend66PASS, frontend63PASS, guard14PASS; Chrome31REAL +3MOCK +1DEMO; sau restart21REAL. Ba frontend Webpack/TypeScriptPASS. Paid/benefit guard MySQL và physical commit-crash NOT_RUN; giữ guard. Xem qa/unified/service-cancellation*.mjs và báo cáo riêng tại vùng QA ngoài Git. Không đưa account/dump/private config vào repository.
