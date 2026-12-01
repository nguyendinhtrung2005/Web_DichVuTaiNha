# Product Staff Delivery — contract011 đề xuất

Trạng thái: READY_FOR_OWNER_REVIEW. Chưa có endpoint/feature flag Staff delivery hoạt động; chưa chạy DDL hoặc MySQL E2E cho011. Không nằm trong scope38 hàng/13 bảng của010. Đợt Customer/Admin + recovery010 được chuẩn bị độc lập.

## Cơ sở đã đối chiếu

- product_orders giữ purchase PROCESSING/PENDING/FAILED; product_fulfillments giữ PENDING/COMPLETED/CANCELLED riêng.
- assignments có booking_id NOT NULL và FK bookings. Không dùng bảng hoặc ID namespace đó để giao sản phẩm.
- Staff hiện dùng ASSIGNED → ACCEPTED → IN_PROGRESS → DONE.
- Eligibility hiện có: users ACTIVE, role EMPLOYEE/STAFF; employees ACTIVE và verification_status VERIFIED. Thiếu/UNKNOWN phải chặn.
- Admin xác nhận CASH; Staff không có quyền ghi PAID. Receipt/audit/phương thức/số tiền/order/customer phải khớp.
- Mỗi bảng chỉ có một owner ghi. Đề xuất Order Service sở hữu cả3 bảng mới để assignment, payment fence và fulfillment cùng transaction. Staff frontend gọi domain API qua Gateway; không thêm microservice hoặc Staff Service ghi xuyên bảng Order.

Việc dùng projection users/employees chỉ đọc để kiểm lại eligibility trong transaction là phụ thuộc shared-schema cần owner review. Không import repository Staff. Nếu tách database vật lý về sau phải thay bằng protocol eligibility có fencing; không suy diễn snapshot HTTP cũ là khóa nguyên tử.

## Schema đề xuất, không sửa bảng cũ

SQL: databases/proposals/011_product_staff_delivery.PROPOSAL.sql.
3 CREATE TABLE;32 cột;11 index;9 FK;14 CHECK.
Nếu baseline54/84/47 còn đúng, sau011 dự kiến57 bảng/93 FK/61 CHECK. Đây là dự kiến, chưa MySQL PASS.

1. product_delivery_contracts: PK/FK product_order_id → product_orders; contract_version=1.
   Marker bất biến, được tạo cùng transaction INSERT purchase PROCESSING nếu chế độ Staff đã được duyệt.
   Không đợi đến complete/reserve rồi mới quyết định theo flag trong RAM.
   Đơn cũ không marker giữ ADMIN_ATTESTED. Không backfill.
   Marker đã tồn tại thì bắt buộc Staff dù flag bị tắt hoặc service restart.
   Schema UNKNOWN/PARTIAL hoặc version lạ không được coi là legacy.

2. product_delivery_assignments: order, employee, assigned_by, status, revision,
   assigned/accepted/started/delivered_at, void metadata và updated_at.
   FK đến contract + fulfillment + employees + actor users, signed BIGINT đúng parent.
   Một assignment active/order bằng UNIQUE generated active_product_order_id.
   VOID không phải trạng thái lifecycle mới: giữ status cũ và lưu voided_at/by/reason.
   DONE không được sửa/void hoặc gán lại. Lịch sử và FK được giữ.

3. product_delivery_commands: receipt bất biến theo operation UUID, composite FK
   (product_order_id,assignment_id), actor, action, revision trước/sau, request_hash/result_json,
   reason và occurred_at. Chỉ có hàng đã commit; không giả command PENDING sau rollback.
   DONE phải có FK payment_confirmation_id; hành động khác không có receipt tiền.
   Action ASSIGN/ACCEPT/START/DONE/VOID là tên lệnh audit mới trong đề xuất, không sửa enum users hoặc assignments.
   ActorRole/action và revision+1 được CHECK; binding JSON/UUID/hash phải được kiểm tại application.

## FSM và điều kiện nghiệp vụ

Admin ASSIGN: Staff VERIFIED/ACTIVE, order/f PENDING, không active fulfillment operation,
contract Staff tồn tại, chưa có assignment active. Lưu ASSIGNED revision1 cùng receipt ASSIGN.
Chỉ Admin được phân công. Không tự chuyển assignment booking thành delivery.

Staff chỉ được cập nhật assignment có employees.user_id đúng JWT subject hiện tại.
ASSIGNED → ACCEPTED; ACCEPTED → IN_PROGRESS; IN_PROGRESS → DONE.
Không skip, đi lùi, sửa DONE hoặc nhận việc của người khác. Mỗi chuyển bước dùng UUID + expectedRevision.
Staff có thể bắt đầu giao khi CASH chưa thu; DONE phải có receipt CASH hợp lệ do Admin ghi nhận.
Không biến lời báo “đã thu” của Staff/Customer thành PAID.

Đối với đơn có Staff marker, Admin finalization chỉ được thực hiện sau assignment DONE,
receipt DONE bất biến và payment_confirmation_id khớp đúng khoản thu đã được kiểm chứng.
Staff DONE chỉ hiển thị “nhân viên đã báo giao, chờ xác nhận”; Product COMPLETED chỉ sau010T3.
Không phát sinh thu nhập/payout/refund từ delivery DONE; chưa có chính sách tiền công giao hàng.

Đề xuất giới hạn hủy của giai đoạn Staff để owner review:
- Chỉ whole unpaid và trước dispatch: chưa assignment hoặc ASSIGNED/ACCEPTED.
- VOID assignment + receipt VOID trong cùng010T1 với payment fence + fulfillment command.
- Sau đó010T2 chỉ release reserved stock,010T3 chốt CANCELLED.
- Một khi IN_PROGRESS/DONE, giữ guard vì chưa có contract thu hồi hàng đang giao.
- Paid cancellation, partial cancellation, refund/payout tiếp tục khóa.
Đây là chính sách đề xuất cho011, chưa thay chính sách010 hoặc bật cancellation.

Admin disable Staff phải mở rộng STAFF_HAS_OPEN_ASSIGNMENTS guard sang delivery chưa DONE/void.
Không disable để né recovery hoặc sửa lịch sử. Staff đã DONE rồi bị deactivate vẫn giữ bằng chứng hợp lệ
để Admin hoàn tất; không cho Staff inactive thực hiện hành động mới.

## API đề xuất — chưa được triển khai

| API | Quyền | Contract |
| --- | --- | --- |
| POST /api/v1/admin/product-orders/:id/delivery-assignments | Admin | operationId, employeeId, expectedFulfillmentRevision, reason |
| GET /api/v1/admin/product-orders/:id/delivery-context | Admin | policy/assignment/version, không fake capability |
| GET /api/v1/staff/me/product-deliveries | Staff verified | phân trang, lọc chỉ assignment của mình |
| GET /api/v1/staff/me/product-deliveries/:id | Staff verified + ownership |404 khi không sở hữu |
| PATCH /api/v1/staff/me/product-deliveries/:id/status | Staff verified + ownership | operationId, expectedRevision, status |
| GET /api/v1/staff/me/product-deliveries/:id/operations/:uuid | Staff + same actor/order | đối chiếu receipt, không tự retry ghi |

Gateway phải map riêng các route product-deliveries đến Order Service trước prefix Staff hiện hữu.
JWT/CORS/session introspection dùng Auth hiện có. Actor/role/employee binding lấy từ server;
không chấp nhận actorUserId, role, payment receipt hoặc kho từ body client.
Không thêm endpoint Customer tự ký nhận trong giai đoạn này.

DTO riêng ProductDeliveryJob, không tái sử dụng BookingJob hoặc coi delivery ID là booking ID.
Staff chỉ nhận thông tin giao hàng cần thiết; Customer không thấy command/hash/audit reason/employee ID/phone.
UI Staff có màn hình giao sản phẩm riêng; không cộng các việc này vào thu nhập dịch vụ hiện có.
Customer hiển thị purchase và delivery tách biệt, giờ Việt Nam; DB dùng UTC.

## Transaction, concurrency và recovery

Đề xuất cùng Order owner để không có HTTP trong transaction ghi.
Khóa theo thứ tự thống nhất: product_order → payment_intent → actor user →
target Staff user/employee khi cần → fulfillment → contract → assignment → command.
Nhánh Admin đọc actor trước target Staff, tương thích guard Admin CRUD đã có.
Nhánh finalization/void không đòi Staff còn ACTIVE sau DONE; dùng bằng chứng lịch sử đã bind.

Assignment/status mutation và command receipt cùng một InnoDB transaction.
UUID/hash/actor/order/action được đối chiếu trước mutation; exact replay trả stored result.
Receipt DONE phải tái tính request_hash từ actor/order/assignment/action/UUID/revision, không chỉ kiểm dạng64hex.
Đối chiếu dùng metadata đã khóa; không tin hash hoặc receipt do client gửi.
Cùng UUID khác body/actor/order bị từ chối. Unique active order chống2 người được gán active.
CAS revision chống2 status updates; mọi API progress và cancellation phải cùng fulfillment fence.
Không HTTP khi giữ transaction; eligibility được kiểm lại bằng row lock server context.
Không bổ sung UPDATE employees chỉ để đọc khóa: dùng FOR SHARE cho projection chỉ đọc.

Để không cho Staff bắt đầu đồng thời delivery và booking đang IN_PROGRESS,
cần tích hợp mutex theo employee/schema ở cả hai luồng START và kiểm workload hai miền.
Không được chỉ kiểm HTTP snapshot rồi tuyên bố chống race. Phần tích hợp này phải có regression
booking Staff liên quan và MySQL concurrency trước khi bật011; code hiện chưa được sửa/bật.

Commit chưa rõ: destroy connection,503 giữ UUID, GET receipt theo đúng UUID/actor/hash.
Không đổi UUID, không retry tự động, không giả rollback COMMIT. VOID không clear fulfillment fence.
T2/T3 consume/release và recovery010 tiếp tục dùng journal hiện hữu.
Old binary chưa hiểu Staff contract phải bị deployment fence chặn trên schema có011;
không cho rollback binary làm bỏ qua Staff marker.

## Backup/recovery và tương thích

DDL chỉ thêm bảng, không UPDATE/ALTER/backfill legacy. Nguồn010 chưa được áp dụng vẫn giữ nguyên.
011 chỉ được thử sau phê duyệt trên clone riêng dự kiến cleanhome_staffdelivery011_ddlcheck_20261129_product;
tài khoản DDL hiện chưa có quyền target này. Không dùng root để né quyền.

Các FK mới đi một chiều từ contract → order, assignment → contract/fulfillment,
command → assignment/users/payment confirmation. Không thêm vòng FK mới; vòng010 vẫn cần deferred restore.
Sau011 backup phải ghi metadata GENERATED và bỏ active_product_order_id khỏi INSERT,
để server tính lại. Không bỏ cột này khỏi kiểm PK/content/schema sau restore.
DEFAULT_GENERATED timestamp không phải generated expression và vẫn cần phục hồi dữ liệu.
Thiếu metadata generated phải BLOCKED. Không SET FOREIGN_KEY_CHECKS=0.

Nguồn tài liệu: https://dev.mysql.com/doc/refman/9.7/en/create-table-generated-columns.html
(URL9.6 được MySQL redirect9.7; đây là đối chiếu cú pháp, chưa là kiểm thử MySQL9.6 thật).

Đối chiếu snapshot toàn bộ tables/columns/index/FK/CHECK + PK/SHA, timezone/sql_mode/counters.
Giữ receipt/audit và parent graph. Không DROP/DOWN migration hoặc xóa lịch sử để rollback.
Nếu DDL partial: dừng và giữ clone. Nếu deployment lỗi: tắt tạo Staff contract mới,
giữ guard/recovery cho marker đã tồn tại; không bỏ marker hoặc mở lại đơn đã thu tiền.

## Điều kiện nghiệm thu011 về sau

Pure/static tests không chứng minh DB/API hoạt động; đã kiểm shape BIGINT string của mysql2. Cần:
- Owner duyệt contract, SQL checksum và scope clone011/fixture mới.
- DDL clone + backup/restore thật, generated column và composite FK/CHECK enforcement.
- API RBAC/ownership/eligibility, stale version/replay/hash conflict và2request đồng thời.
- Staff START so với booking START; disable Staff so với assign/start; void so với accept/start.
- CASH receipt sai/null, DONE trước PAID, binding receipt khác đơn, Admin finalize trước Staff DONE.
- Mất COMMIT và restart cùng UUID, giữ lịch sử khi inactive.
- Chrome Staff/Admin/Customer trên build đúng source, refresh/account switching và responsive.
- Exact cleanup/retention, không thay nguồn352 hoặc cấu hình tài chính.

Chưa thực thi011, chưa ghi fixture Staff và chưa có STAFF_DELIVERY_REAL_PASS.
