# Thay nhân viên trước khi bắt đầu — STAFFING_V1

Trạng thái: triển khai và nghiệm thu trên MySQL QA 3309; production OFF. Quyền thay người sau khi bắt đầu, đổi số người, đổi lịch và hủy booking không được suy ra từ API này.

## Contract

`POST /api/v1/admin/orders/:id/staffing/replacements` qua Gateway, session Admin và Origin Admin. Actor lấy từ phiên đã xác thực, không nhận actor/role từ browser.

```json
{
  "expectedPlanId": "UUID kế hoạch đang xem",
  "assignmentId": "ID phân công cần thay",
  "replacementEmployeeId": "ID nhân viên mới",
  "operationId": "UUID riêng của thao tác",
  "reason": "Lý do 3–1000 ký tự"
}
```

Chỉ chấp nhận đúng năm trường trên. Count không được thay đổi. Response 200: `{data:{bookingId,requiredStaffCount,snapshot}}`, tương thích parser kế hoạch hiện có. Snapshot kế tiếp giữ version STAFFING_V1/source ADMIN_EXPLICIT, thêm revision/previousPlanId, thay đúng cặp assignment/employee và giữ nguyên các thành viên khác.

## Điều kiện

- Booking PENDING/CONFIRMED, lịch tương lai hợp lệ, có snapshot chính thức; legacy thiếu snapshot vẫn409.
- Không assignment bắt đầu/hoàn thành, không check-in/out hoặc journal bắt đầu đã ghi nhận.
- Mọi receipt trước đó phải ACK bền vững. Không để lại journal chưa đối soát khi hủy phân công cũ.
- Không có yêu cầu hủy chờ xử lý. Target thuộc đúng snapshot; không chọn người đã có trong đội.
- Nhân viên mới active/verified/đúng chi nhánh, tài khoản EMPLOYEE active, đủ kỹ năng đã xác minh, availability toàn ca và không trùng việc.
- Các thành viên giữ lại vẫn phải active, verified và cùng chi nhánh. Cho phép thay target đã CANCELLED/REJECTED nhưng không âm thầm sửa các thành viên hỏng khác.
- Không sửa giá, payment, policy thu nhập, lịch dịch vụ hoặc số nhân viên bắt buộc.

## Transaction, idempotency, recovery

1. Schema/readiness check chỉ SELECT; không tự chạy migration. Cần schema007, mapping006 và các bảng ghi bookings, assignments, booking_status_history, notifications đều là InnoDB. Guard từ chối trước BEGIN nếu bảng audit không hỗ trợ transaction.
2. READ COMMITTED; khóa tất cả assignment của booking theo ID **trước khi khóa booking**. Thứ tự này tương thích Staff giữ assignment trong khi RPC Order; không khóa booking rồi chờ assignment của Staff.
3. Đọc lại snapshot, receipt và expectedPlanId dưới khóa. Kiểm tra điều kiện; khóa nhân viên mới và phạm vi dịch vụ khi xác minh.
4. Cùng transaction: giữ hàng cũ với CANCELLED, tạo assignment ASSIGNED mới, cập nhật snapshot, ghi audit ADMIN_STAFF_REPLACED chứa hai snapshot, tạo notification cho người cũ/người mới/thành viên còn lại/Customer (không trùng user).
5. Commit một lần. Lỗi notification/audit/assignment làm rollback toàn bộ. Nếu rollback không xác nhận được, hủy connection khỏi pool; không trả về pool.
6. operationId được định danh trong booking. Cùng payload/actor trả receipt đã lưu, kể cả sau restart hoặc sau khi booking hoàn tất. Nội dung/actor khác409 IDEMPOTENCY_CONFLICT. Receipt lịch sử không sửa theo trạng thái hiện tại.
7. expectedPlanId cũ với operation mới409 STAFFING_PLAN_CHANGED. Lock timeout/deadlock409 STAFFING_CONCURRENT_CHANGE; UI giữ key cho retry, không tự retry liên tục.
8. Không thay đổi hoặc xóa journal cũ. Người thay thế phải ACCEPTED trước khi đủ đội. DONE/final ACK và guard legacy giữ contract cũ.

Customer/Staff history chỉ nhận nhãn nghiệp vụ, không nhận reason nội bộ, previous/result snapshot, actor hay request hash. Context Order thu hồi quyền booking của người bị thay khi họ không còn assignment hợp lệ. Staff vẫn có thể xem phân công cũ của chính mình ở trạng thái hủy; không có quyền cập nhật hoặc xem assignment của người mới.

## Mã lỗi

- 400 INVALID_INPUT; 401 phiên thiếu/hết hạn; 403 role/Origin sai; 404 không có đơn.
- 409 STAFFING_POLICY_REQUIRED, STAFFING_POLICY_INVALID, STAFFING_PLAN_CHANGED, STAFFING_CHANGE_NOT_ALLOWED, STAFFING_ACK_PENDING, CANCELLATION_PENDING, TEAM_REPLACEMENT_REQUIRED, IDEMPOTENCY_CONFLICT, STAFFING_CONCURRENT_CHANGE.
- 422 REPLACEMENT_NOT_ELIGIBLE, EMPLOYEE_UNAVAILABLE, EMPLOYEE_SKILL_MISMATCH, EMPLOYEE_NOT_AVAILABLE, SKILLS_UNVERIFIED, SERVICE_NOT_ENABLED.
- 503 STAFFING_SCHEMA_NOT_READY/STAFFING_DATA_INVALID/STAFFING_HISTORY_LIMIT hoặc lỗi dịch vụ an toàn. Không gửi lỗi SQL/credential thô ra browser.

## Bằng chứng 24/11/2026

- Unit/SQL doubles cho thay người, rollback, idempotency/concurrency và pending ACK: MOCK_PASS; không gọi là crash/rollback MySQL thật.
- Booking synthetic17: Customer tạo → Admin chốt A → A nhận/ACK → Admin xác nhận thay B trong Chrome → A CANCELLED/B ASSIGNED → B nhận/bắt đầu/DONE → final ACK COMPLETED. Giữ đúng một audit thay người và ba notification.
- HTTP quyền/validation, A/B, context, replay đồng thời cùng key, payload conflict, giữ history, sau-start409: REAL_PASS.
- Booking synthetic18: chạy đồng thời Admin thay A và Staff A bắt đầu qua hai service/connection thực. Lần quan sát: Staff thắng200, Admin409, snapshot không đổi; hoàn tất đúng một lần. Không khẳng định đã ép hoặc bao phủ mọi interleaving MySQL.
- Restart backend thật, replay receipt vẫn200 và không đổi booking/assignment/history/notifications; pending ACK trống: REAL_PASS.
- Chrome Customer/Admin/Staff A/B: F5, thông báo Staff, chặn thao tác người cũ, mobile390px; form Admin375/390/768/1440 và bàn phím: REAL_PASS.
- Hai thử nghiệm lỗi mạng bị chặn bằng CDP: MOCK_PASS. Harness ban đầu sai escaping/OPTIONS và gọi context bằng query thay vì header; đã giữ bằng chứng lỗi, xác minh DB trước khi tiếp tục, không reset hoặc tạo lần thay người thứ hai. Recovery chỉ đọc xác minh hash audit của lần xác nhận UI đã commit.

Backup SQL/checksum, account, báo cáo và ảnh nằm riêng trên E ngoài Git. Không import/seed/migration/cleanup DB trong nhóm này. QA booking17/18 được giữ nguyên để kiểm tra; không tự xóa sau test. Customer notification đã lưu DB, inbox Customer chưa được nghiệm thu trong nhóm này.

## Còn thiếu

- Thay người sau start, thay required count, đổi lịch hoặc hủy kế hoạch: vẫn giữ guard cũ đến khi có contract/triển khai riêng.
- Replacement của team2+ được kiểm thử bằng SQL double; chưa có worker thứ ba trong fixture3309 để nghiệm thu thay một thành viên của team2 thực tế.
- MySQL process-crash/commit failure/load và mọi interleaving chưa chạy. Không áp dụng nghiệp vụ hoặc migration lên production.

Bổ sung guard audit ngày 24/11/2026: regression tái hiện thiếu kiểm tra engine đã FAIL trước sửa, PASS sau sửa bằng SQL double. Chưa chạy lại MySQL cho guard mới; không thay thế bằng chứng REAL_PASS của luồng trước đó.
