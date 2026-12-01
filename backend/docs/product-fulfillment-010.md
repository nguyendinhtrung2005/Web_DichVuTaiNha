# Product Fulfillment 010 — triển khai ứng dụng, chờ QA WRITE

Chỉ áp dụng schema010 đã nghiệm thu trên clone cleanhome_product010_ddlcheck_20261128_a73c9e12. Không tự migration hoặc backfill. PURCHASE PROCESSING/PENDING/FAILED giữ nguyên; fulfillment PENDING/COMPLETED/CANCELLED riêng.

PRODUCT_FULFILLMENT_ENABLED mặc định false, chỉ non-production và cần PAYMENT_V2_ENABLED. Đơn mới ledger_v2 được tạo projection trong transaction hoàn tất purchase; legacy không projection tiếp tục guard. Không tự bật cấu hình.

Order T1 khóa order -> intent -> actor -> projection -> command, kiểm full payment evidence, optimistic revision, UUID/hash/actor replay, strict unpaid fence + audit + PENDING command + active_operation cùng transaction. COMMIT không rõ: discard connection, đọc lại đúng journal;404 không phải bằng chứng chưa ghi.

Catalog T2 lấy context có chứng thực từ Order TRƯỚC transaction, khóa reservation -> terminal receipt -> inventory theo SKU tăng dần, xác thực ownership/itemsHash/amount. COMPLETED giảm physical và reserved, CANCELLED chỉ giảm reserved. Reservation terminal + stock receipt cùng transaction; unique reservation receipt chống consume/release trùng. Mất COMMIT đọc receipt cùng UUID; không viết lại mù.

Order T3 kiểm lại receipt binding, inventory shape và payment evidence, cập nhật projection + COMMITTED/result + clear active_operation cùng transaction. Nếu đã có command mà chốt thất bại, giữ recovery guard; không tạo command mới, không clear/reopen tiền, không refund. Restart được phục hồi thủ công cùng operation trên API Admin, không cần worker tự bật.

API Admin PATCH /api/v1/admin/product-orders/:id/status {operationId,expectedRevision,reason,status}; GET /api/v1/admin/product-orders/:id/fulfillment-operations/:operationId; POST .../:operationId/recover {}. HTTP202 nghĩa là còn PENDING,200 chỉ khi COMMITTED hoặc replay đã xác minh.

Catalog PUT/GET /internal/v1/product-reservations/:operationKey/fulfillment-operations/:operationId chỉ Order. PUT body chỉ productOrderId; action/actor/hash/snapshot lấy từ Order context, không tin body. Order GET /internal/v1/product-orders/:id/fulfillment-context/:operationId chỉ Catalog. Không HTTP khi giữ transaction ghi.

DTO Customer thêm fulfillment công khai, không lộ command actor/hash/operation. Admin có capabilities giao/hủy/recover; UI lưu đúng UUID theo actor/order và chỉ xóa khi COMMITTED đã kiểm chứng hoặc lỗi input/stale được từ chối trước chuẩn bị. F5/đổi tài khoản không tạo mã thay thế hoặc áp kết quả trễ sang actor mới.

Xác nhận giao/nhận là Admin xác nhận khách đã nhận đủ hàng sau biên nhận tiền hợp lệ. Chưa có contract/schema cho Customer tự ký nhận hoặc Staff được giao vận sản phẩm: Staff không có quyền ghi/đọc riêng tư đơn sản phẩm khi không có ownership đã duyệt. Không tạo assignment hay enum giao vận mới.

Đơn đã thu tiền không được hủy, không partial/refund/payout. BANK_TRANSFER/VNPAY giữ NOT_CONFIGURED nếu chưa cấu hình. Chỉ CASH synthetic trong scope QA tương lai; không tiền thật.

Checkpoint QA: PRODUCT_FULFILLMENT_HOLD_AFTER_PREPARE chỉ non-production, giữ command PENDING; endpoint recover tiếp tục khi owner đã restore rehearsal. Profile qa/unified/product-fulfillment-profile.mjs là plan thuần, KHÔNG spawn/query hay đọc credential. Runtime app account mới cần owner duyệt; không dùng root hoặc tài khoản DDL.

Recovery thật cần schema độc lập cleanhome_product010_recoverycheck_20261129_06ecc913. Dump sau010 tại PENDING active command, tạo final54 tables hoãn84FK, insert nguyên trạng, kiểm PK/hash/CHECK rồi ADD84FK. Không chạy010 lần hai, không tắt FK/CHECK, không DROP hoặc restore đè. Chưa thực hiện trong lượt code.

Fixture cap38 hàng/13 bảng theo profile; giữ immutable receipt/audit/COMMITTED command cùng FK graph. Negative chưa commit rollback; không DELETE rộng hoặc xóa audit để báo cleanup. Trước/sau mọi ghi thật kiểm352 protected PK/SHA theo baseline; mọi ghi thật chờ một phê duyệt gộp riêng.

Profile owner-local: qa/unified/product-fulfillment-runtime.mjs là factory inert, chỉ mở pool sau approval gate, kiểm host/port/UUID/datadir/principal/role và callback352PK/SHA. Không dùng runtime source-bound cho profile product. Normal QA luôn PRODUCT_FULFILLMENT_ENABLED=false; profile clone truyền config tới repository và chặn flag Admin CRUD/staffing/worker không liên quan. Gateway chỉ tải app, không giả định có repository. close trả cùng promise và báo PARTIAL nếu chưa xác nhận cleanup; không dừng MySQL watchdog.

Legacy release phải lấy stock-release-context từ Order trước transaction. Order xem ledger_v2 là managed từ thời điểm tạo purchase, kể cả chưa có projection hoặc flag đã OFF, để tránh khoảng đua trước initialize. Không chuyển managed reservation sang RELEASED qua endpoint cũ.

Bảo vệ sau fixture dùng product-fulfillment-protection.mjs: so từng352PK/hash, chỉ cho phép tối đa38 PK mới đã đăng ký/cap13 bảng; không dùng kiểm đếm cũ đòi toàn bộ bảng users luôn cùng số hàng. Audit/receipt và cha FK positive được giữ; rollback negative có kiểm chứng, không xóa audit.

Quyền locking-read: MySQL9.6 sql/sql_select.cc check_locking_clause_access (https://github.com/mysql/mysql-server/blob/mysql-9.6.0/sql/sql_select.cc#L1114) yêu cầu quyền bổ sung cho FOR UPDATE. Vì vậy users và receipt/audit bất biến chỉ FOR SHARE; inventory/order/intent/projection/command vẫn FOR UPDATE. Reserve trong profile010 dùng FOR SHARE OF p,pc FOR UPDATE OF inv để khóa giá/trạng thái danh mục nhưng không xin UPDATE products/categories. Default legacy lock clause giữ nguyên. Ngữ nghĩa S-lock giữ dữ liệu ổn định đến COMMIT theo https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html; cú pháp OF theo https://dev.mysql.com/doc/refman/9.7/en/select.html. Đây là đối chiếu source/doc, chưa phải kiểm chứng MySQL GRANT thật.

ACK và recovery UI: response phải khớp operationId đã yêu cầu; PATCH còn kiểm đúng hành động và revision trước/sau. COMMITTED journal phải khớp action, projection và revision; dữ liệu mâu thuẫn trả lỗi, không hiển thị thành công.

Khi recovery trả404, không suy ra COMMIT cũ đã thất bại và không tự gửi lại. UI chỉ cho Admin chủ động gửi lại nguyên UUID/body đã lưu. Máy chủ begin đối chiếu command/hash dưới khóa trước mọi ghi; không thay UUID, không retry mù. UNKNOWN/503 tiếp tục giữ guard.

Cleanup app QA: mỗi component đóng server và pool độc lập, idempotent; lỗi đóng khi startup thất bại được báo qaCleanup.PARTIAL/keepMySQLWatchdog. Không coi lỗi báo cáo hoặc lỗi đóng server là lý do bỏ qua pool và watchdog.

Chuẩn bị DCL QA ở product-fulfillment-privileges.mjs chỉ là builder thuần và verifier SHOW GRANTS. Tối đa1CREATE USER+21GRANT theo scope đã đề xuất, không thực thi. Schema-level dùng đúng partial_revokes thực tế; table-level qualifier là tên literal. Đối chiếu https://dev.mysql.com/doc/refman/9.7/en/grant.html (đường dẫn9.6 hiện redirect9.7). Kiểm MySQL9.6 thật còn chờ quyền owner.

Giới hạn nghiệm thu theo yêu cầu toàn tuyến: schema010 không có ownership/assignment giao sản phẩm cho employees; bảng assignments hiện ràng buộc bookings. Vì vậy Staff chưa thể nhận/giao đơn sản phẩm, và Customer chưa có endpoint ký nhận độc lập. Không dùng assignment dịch vụ hoặc actor của command để giả làm quyền giao vận. Scope38/13 hiện chỉ nghiệm thu Customer đặt/theo dõi, Admin nhận CASH/xác nhận giao/nhận và hủy hợp lệ, cùng negative Staff access. Không được gọi chuỗi này PRODUCT_FULFILLMENT_FULL_E2E_REAL_PASS khi còn thiếu nhánh Staff theo yêu cầu mới. Cần contract/schema ownership giao vận được duyệt riêng; chưa viết/chạy DDL bổ sung hoặc bật quyền mới.
