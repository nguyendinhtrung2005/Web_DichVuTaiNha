# Checkpoint B — tài khoản MySQL cho ứng dụng local

> Các biên bản A/B/C là lịch sử nghiệm thu trên môi trường local đã được duyệt, không phải hướng dẫn khởi tạo lại. Kết quả C cuối là 73 hàng/30 bảng. D0.1 chỉ sửa source, test và tài liệu; không khởi động MySQL, seed, replay hoặc thay quyền. Các bản sửa D0.1 chưa được chạy lại trên database thật. [Target / evidence / source pins](CHECKPOINT_TOOLS.md).

**ĐÃ PHÊ DUYỆT VÀ THỰC THI PASS** ngày20/12/2026. Người dùng xác nhận: “Phê duyệt Checkpoint B đúng phạm vi trên”. Đã tạo bốn credential/principal mới và60 GRANT; chưa seed, bật tính năng hoặc chạy app. Xem [biên bản thực thi](CHECKPOINT_B_EXECUTION.md).

Target duy nhất là instance Checkpoint A: `127.0.0.1:3310`, MySQL9.6.0, UUID `target.serverUuid (private profile)`, datadir `backend\.private\mysql-3310\data`, database `cleanhome_team_local`.

SQL và quyền từng bảng: `checkpoint-b-access.review.json` ([private evidence](CHECKPOINT_TOOLS.md#evidence)). SHA-256: `9c21e07ba8f6d63e180d65bd8ecf17e8708d9f5161483272163cc1ddc5eaeae4`.

Plan gồm **64 statement: 4 CREATE USER và 60 GRANT**, không có DML dữ liệu nghiệp vụ hoặc DDL bảng/schema. Tham số `IDENTIFIED BY ?` chỉ được bind trong bộ nhớ bằng secret mới sinh 32 byte ngẫu nhiên; các nhãn `NEW_*_SECRET_32_RANDOM_BYTES` trong JSON là loại tham số để review, không phải mật khẩu.

| Principal tại host127.0.0.1 | Quyền và giới hạn |
| --- | --- |
| `cleanhome_portal_local` | SELECT42 bảng phục vụ stack Portal hiện dùng chung cấu hình pool. INSERT/UPDATE theo bảng cần cho Auth/User/Catalog/Order/Staff/Payment/Review; DELETE chỉ bốn bảng Catalog sản phẩm: product_categories, products, product_images, product_services. Không DML branch/service_categories hoặc refund_transactions, không refund/payout. Xem từng GRANT trong JSON. RBAC và invariant nghiệp vụ vẫn được backend thực thi. |
| `cleanhome_auth_local` | Chỉ SELECT users và employees. Không INSERT/UPDATE identity. |
| `cleanhome_order_local` | SELECT users/employees/assignments/bookings/booking_status_history; UPDATE chỉ bookings.status và booking_status_history.note; INSERT booking_status_history. Không ghi assignments hoặc thanh toán. |
| `cleanhome_staff_local` | SELECT11 bảng cần cho Staff; UPDATE chỉ assignments.status/check_in_at/check_out_at và notifications.read_at; INSERT/UPDATE staff_assignment_transition_operations. Không ghi users, employees, bookings, catalog hoặc payment. |

Không cấp ALL, quyền trên `*.*`, GRANT OPTION, FILE, PROCESS, SUPER, SHUTDOWN hoặc DDL cho runtime. Không tạo tài khoản host`%`, không tái dùng account/credential cũ. CREATE USER/GRANT ghi metadata quyền trong instance mới; không kết nối hay sửa MySQL96/3306 hoặc database nghiệp vụ khác.

## Điều kiện thực thi và xác minh

1. Chỉ khởi động process3310 do task sở hữu với config đã duyệt của A; từ chối cổng bị chiếm. Không khởi tạo datadir lại.
2. Xác minh lại version/UUID/datadir/schema, metadata50/76/35 và 0 hàng nghiệp vụ. Đọc credential root mới của A bằng DPAPI trong bộ nhớ, không dùng root cho ứng dụng.
3. Từ chối nếu bất kỳ một trong bốn principal đã tồn tại hoặc checkpoint B/candidate file đã tồn tại. Không CREATE OR REPLACE hoặc IF NOT EXISTS che drift.
4. Sinh bốn credential mới, lưu candidate bằng DPAPI/ACL trong `backend\.private` trước DCL. Không in/log password, không đưa secret vào command line, Git hoặc NEXT_PUBLIC.
5. Chỉ áp dụng đúng JSON được pin SHA, tuần tự có durable checkpoint trước/sau từng DCL. Credential tham số không được thay đổi nội dung SQL/target/privilege.
6. Đối chiếu SHOW GRANTS với đúng tên/host, table/column privileges và không có quyền quản trị; kết nối thử từng principal chỉ `SELECT 1`/đọc metadata, không thử DML phủ định bằng cách ghi dữ liệu. Kiểm lại 0 hàng nghiệp vụ. Dừng process sở hữu sau kiểm tra.

## Recovery và phần chưa nằm trong B

CREATE USER/GRANT không rollback nguyên khối. Target đã có schema rỗng được giữ nguyên; không có dữ liệu người dùng cần backup/di chuyển. Khi một DCL lỗi hoặc ACK không rõ: dừng ngay, giữ datadir/candidate/journal/log, không chạy lại, DROP USER, REVOKE, RESET hoặc xóa dữ liệu. Việc xử lý trạng thái dở dang cần review/phê duyệt riêng.

B **chưa bao gồm** seed/tài khoản đăng nhập demo, đăng ký qua API, booking/order/payment ghi dữ liệu, cấu hình `.env`/khởi động stack ứng dụng, bật AdminCRUD/PaymentV2/staffing/cancellation hoặc proposal010/011/012. Plan seed và test ghi sẽ là checkpoint riêng với SQL/fixture/row caps; không dùng dữ liệu QA cũ.

PHASE6 của yêu cầu người dùng và `BACKEND_TEAM_RULES.md` mục15 yêu cầu phê duyệt trước CREATE USER/GRANT. Chuẩn bị plan và unit test không thay thế phê duyệt này.
