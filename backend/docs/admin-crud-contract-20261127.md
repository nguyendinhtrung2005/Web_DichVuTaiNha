# CleanHome — Admin CRUD, review moderation, Staff verification

Quyết định của chủ dự án ngày 27/11/2026. Phạm vi: Unified Integration, branch fix/cleanhome-unified-integration; HEAD nền 9476482699e81e0e517a9b2edbd683e97813acf0. Quyết định nghiệp vụ đã chốt; code đã có regression mock/contract PASS; MySQL/Chrome và typecheck/build mới chưa nghiệm thu. Không suy ra REAL_PASS từ source hay kết quả mock trước thay đổi.

## 1. Trạng thái và quan hệ đã xác minh

- users.id, employees.id, reviews.id và FK hiện hữu dùng BIGINT signed trong metadata QA đã nghiệm thu. users.role/status, employees.status/verification_status là VARCHAR(20), không phải SQL ENUM. Nguồn kiểm tra: databases/schema.sql và SHOW CREATE TABLE đã lưu của QA3309; chưa kết nối lại QA trong lượt này.
- Vai trò tạo qua Admin API: customer -> CUSTOMER, staff -> EMPLOYEE. Không có API nâng thành ADMIN. Mọi tài khoản ADMIN được bảo vệ khỏi CRUD sửa/vô hiệu hóa; self-mutation bị chặn, nên không có đường vô hiệu hóa Admin cuối cùng.
- Nhân viên mới: users INACTIVE + employees PENDING/INACTIVE. Sau xác minh được phép: users ACTIVE + employees VERIFIED/ACTIVE, nguyên tử. Không tự thêm trạng thái hay cột verification vào schema đang dùng.
- Review mới dùng trạng thái PENDING; chỉ APPROVED có quyết định/audit hợp lệ được công khai. REJECTED phải có lý do. Ba giá trị này nằm trong VARCHAR(12)+CHECK của bảng đề xuất, chưa tồn tại như một enum của bảng reviews hiện hữu.
- Review legacy không có moderation row được biểu diễn trong DTO là moderationState:null, legacyUnmoderated:true. Đây là mô tả đọc, không phải trạng thái mới được backfill. Giữ ID, nội dung, rating, employee_id, booking_id và created_at nguyên trạng.

## 2. Review: điều kiện tạo, duyệt và công khai

1. Customer phải sở hữu booking qua Order internal contract hiện có; booking phải completed, có nhân viên đại diện hợp lệ. Body chỉ nhận rating nguyên 1..5 và comment 1..2000; không nhận actor/customer/staff/moderation state từ client.
2. Khóa vật lý hiện hữu là uq_reviews_booking_employee(booking_id,employee_id). Customer API đang áp dụng quy tắc mạnh hơn: một review cho mỗi booking bằng GET_LOCK theo database+booking và kiểm tra review đã tồn tại. Không tuyên bố khóa vật lý này tự bảo đảm duy nhất booking_id; không thêm UNIQUE booking_id hoặc xóa/deduplicate legacy trong009.
3. Thiếu schema moderation => từ chối tạo review mới503 REVIEW_MODERATION_SCHEMA_NOT_READY trước khi mượn connection, không fallback tạo review legacy. Mode khác preapproval => REVIEW_MODERATION_POLICY_REQUIRED. Chưa tự thay cấu hình để bật mode.
4. Khi đủ cấu hình/schema, review và moderation PENDING được tạo trong một transaction, chưa có actor/reason/decision operation. Rollback/commit không rõ kết quả phải đóng connection; retry đọc lịch sử, không tạo bản trùng. Advisory lock phải được giải phóng hoặc session bị đóng.
5. Admin xem được review legacy kể cả khi bảng mới chưa tồn tại; quyết định ghi vẫn bị guard schema/config. PATCH moderation yêu cầu state APPROVED hoặc REJECTED, reason và expectedVersion. Lý do tối thiểu3 ký tự Unicode, tối đa500 đơn vị UTF-16 ở API; CHECK kiểm tra tối thiểu3 ký tự sau TRIM. Không đổi rating/comment hay dữ liệu booking.
6. Khóa review/moderation và đối chiếu version/revision. Cùng operationId/body trả receipt gốc; đổi body/actor/target bị409. Nonce mới cùng trạng thái bị409, concurrent stale edit bị409, không ghi đè kết quả mới.
7. Mỗi quyết định trỏ decision_operation_id đến đúng admin_change_receipts. Public aggregate bắt buộc APPROVED + receipt COMMITTED + đúng resource_kind/action/resource_id/actor + status/operationId/version trong result khớp. Không công khai chỉ vì một marker APPROVED thiếu bằng chứng.
8. Service-summary tiếp tục chỉ lấy booking completed của dịch vụ từ Order. Không có moderation schema => số review đã được duyệt là0; lỗi metadata/partial schema =>503, không coi lỗi DB là danh sách rỗng. Không backfill APPROVED. Không sửa reviews legacy khi Admin duyệt: chỉ thêm/cập nhật moderation và audit.
9. Customer xem được review của chính mình, kể cả pending/rejected/legacy chưa duyệt. Không lộ lý do quyết định nội bộ. Admin filter PENDING gồm các row legacy chưa có moderation khi schema mới đã sẵn sàng; tổng và phân trang sử dụng cùng điều kiện lọc. Không có public comments list mới được tự tạo.

## 3. Staff: xác minh, kích hoạt và quyền nghiệp vụ

- Admin tạo Staff phải chọn branch tồn tại/ACTIVE; băm mật khẩu bằng helper hiện có, không lưu plaintext, không thay password policy/scrypt/JWT/session. Hai row users/employees và receipt tạo chia sẻ transaction.
- Endpoint mới, đã có code nhưng chưa REAL_PASS: PATCH /api/v1/admin/accounts/{userId}/verification. Body chỉ operationId, expectedVersion, reason, verificationStatus='VERIFIED'. Không nhận role/status/password tùy ý. id là users.id; employee.id là employees.id riêng.
- Chỉ principal ADMIN và actor users ACTIVE/ADMIN dưới row lock được thực hiện. Hiện RBAC chỉ có role ADMIN, chưa có permission/scope nhỏ hơn; không tự phát minh quyền branch-admin hay trường quyền DB.
- Chỉ kích hoạt lần đầu tài khoản Staff có receipt account.create COMMITTED với trạng thái ban đầu locked; role vẫn EMPLOYEE, user/employee INACTIVE, verification PENDING, branch ACTIVE và không có assignment lịch sử. Account thiếu receipt, đã từng có công việc, sai trạng thái, Admin/self/Customer đều bị từ chối.
- Xác minh đặt employees VERIFIED/ACTIVE và users ACTIVE cùng transaction với audit account.verify-staff. Bất kỳ CAS/update/audit lỗi đều rollback; không kích hoạt một phần. Concurrent commands dùng row lock + expectedVersion, command replay không thực thi lại. Receipt replay là kết quả lịch sử; client phải tải lại bản ghi hiện tại, không suy ra trạng thái mới nhất từ receipt cũ.
- Staff legacy/đã bị vô hiệu hóa không được dùng verification để vượt ACCOUNT_REACTIVATION_POLICY_REQUIRED. Không reset mật khẩu hoặc phiên cũ để làm cho test PASS.
- Native jobs/schedule, areas, notifications, income đọc state DB hiện tại và đòi ACTIVE user/profile + VERIFIED. Thiếu/unknown verification không được fallback cho phép. Native transition recheck projection của employee/user trước callback Order; giữ lock assignment, không giữ User/Employee locks qua REST để tránh đổi transaction boundary.
- Portal employee/context/prepareTransition cũng đòi VERIFIED và current ACTIVE EMPLOYEE user; nhánh Admin assignment còn thiếu check users đã được bổ sung. Staffing planner/replacement hiện hữu đã kiểm tra điều kiện này; không thay policy nhân sự.
- Native pool không release session khi BEGIN/commit/rollback/transport không xác định. Journal, Idempotency-Key, ACK, FSM và guard409 STAFFING_POLICY_REQUIRED giữ nguyên. RECONCILIATION_REQUIRED tiếp tục dùng cùng operation khi Order đã ghi. Nếu có pending journal của actor chưa VERIFIED, dừng triển khai để chủ dự án xử lý riêng; không bỏ guard để hoàn tất hàng đợi.
- Disable không xóa lịch sử; Staff còn assignment nonfinal bị chặn. Xác minh không tự tạo availability, kỹ năng, booking, notification hoặc nghĩa vụ tài chính.

## 4. API và response

| Method | Path | Contract |
| --- | --- | --- |
| GET | /api/v1/admin/{accounts,services,reviews} | Bounded filter/search/sort/page thật; API mode không local fallback |
| GET | /api/v1/admin/{kind}/capabilities | enabled/reason/create/update/disable/staffCreate/moderation; Accounts thêm staffVerify |
| GET | /api/v1/admin/{accounts,services}/options | Branch/category thật |
| GET | /api/v1/admin/{kind}/{id} | Detail + version; Staff có employee state; review legacy có state:null |
| GET | /api/v1/admin/{kind}/operations/{operationId} | Chỉ receipt của actor hiện tại; UNKNOWN không chứng minh chưa ghi |
| POST | /api/v1/admin/{accounts,services} | Tạo với operationId/reason; service phải có policy rõ ràng |
| PUT | /api/v1/admin/{accounts,services}/{id} | CAS edit; không đổi role/password qua Account CRUD |
| PATCH | /api/v1/admin/{accounts,services}/{id}/status | Disable account; hide/show service; không physical DELETE |
| PATCH | /api/v1/admin/accounts/{userId}/verification | Xác minh+kích hoạt Staff mới theo điều kiện trên |
| PATCH | /api/v1/admin/reviews/{reviewId}/moderation | APPROVED/REJECTED có lý do, version, audit |

Tất cả dùng auth:'admin', JWT/JWKS+introspection/CORS hiện hữu; không endpoint nội bộ công khai hay bypass. Common body: operationId UUID, reason; update thêm expectedVersion 64 hex. Response envelope giữ {data:...}; kết quả ghi {id,version,status?,operationId,replayed}. Không trả password/hash/HMAC key.

Error:400 validation,401/403 quyền,409 version/nonce/policy/provenance/trạng thái,415 media type,503 config/schema/transaction chưa xác nhận. Frontend không tự retry ghi với nonce mới, không lưu form/password vào sessionStorage; F5 chỉ khôi phục metadata operation và đóng băng lệnh mới cho đến khi xác minh. API success không thay bằng local success.

Server config vẫn mặc định OFF: ADMIN_CRUD_ENABLED, ADMIN_CRUD_HMAC_KEY_FILE; ADMIN_STAFF_CREATE_MODE='pending' và REVIEW_MODERATION_MODE='preapproval' chỉ được cấu hình riêng trong tiến trình QA sau khi đủ quyền/schema/resource. visibility không còn là mode hợp lệ. Không thay NEXT_PUBLIC_* hoặc cấu hình Windows/production. HMAC key phải là file private32 byte bên ngoài source/cache; chưa tạo key trong lượt này. NODE_ENV=production vẫn khóa Admin writers.

## 5. SQL, migration và nghiệm thu

SQL đề xuất: databases/proposals/009_admin_crud_review_moderation.DRAFT.sql
SHA-256: 4ba9e92f9c1ba53f59bcd3707a3ab2863c6514a6704ce7a31329cab00b5a4c09
Hai bảng mới InnoDB,4 FK,6 CHECK, unique decision_operation_id. So với bản trước, thêm liên kết quyết định/audit và CHECK metadata quyết định; không sửa users/employees/reviews/008 hay backfill legacy. Từ baseline49/72/29 dự kiến51 bảng/76 FK/35 CHECK,337 legacy nguyên vẹn; chưa thực thi.

Mọi Admin writer đều yêu cầu đủ cả hai bảng/constraint của009; schema PARTIAL chặn Accounts/Services và Reviews. Read-only operation lookup vẫn phục vụ đối chiếu khi chỉ receipt schema còn hợp lệ.

Current test evidence: 131 backend +186 Staff Native +74 frontend MOCK_PASS,0FAIL/0SKIP trong các lượt cuối. Baseline109/68 và FAIL Staff v3 cũ được giữ riêng. Heap Node128MiB, frontend từng file, watchdog/baseline giữ nguyên. Typecheck/build/Chrome/MySQL write vẫn NOT_RUN do headroom/quyền riêng; không dùng mock để báo REAL_PASS. Xem ma trận admin-contract-acceptance-20261127.json và private task admin-contract-20261127-b640a2d9.

READY_FOR_CONTRACT_AND_DDL_CLONE_REVIEW, chưa READY cho DDL nguồn hoặc fixture write. Regression mock đã PASS; cần clone DDL được duyệt riêng và kiểm chứng thật, rồi mới trình apply nguồn/fixture theo lát nhỏ. Nguồn/current QA phải preflight lại, không suy ra từ metadata đã lưu. Giữ337 legacy,008, backup/clone/restore và bằng chứng Cash/FULLFLOW. Các đường Staff thay đổi cần focused regression/real QA mới trước nghiệm thu bản demo; kết quả E2E cũ không bị sửa.
