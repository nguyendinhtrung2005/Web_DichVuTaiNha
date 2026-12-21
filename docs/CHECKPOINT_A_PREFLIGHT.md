# Checkpoint A — kiểm tra chỉ đọc ngày 20/12/2026

> Các biên bản A/B/C là lịch sử nghiệm thu trên môi trường local đã được duyệt, không phải hướng dẫn khởi tạo lại. Kết quả C cuối là 73 hàng/30 bảng. D0.1 chỉ sửa source, test và tài liệu; không khởi động MySQL, seed, replay hoặc thay quyền. Các bản sửa D0.1 chưa được chạy lại trên database thật. [Target / evidence / source pins](CHECKPOINT_TOOLS.md).

**Biên bản preflight trước phê duyệt:** tại thời điểm kiểm tra bên dưới, 0 kết nối MySQL, 0 SQL đã thực thi, chưa khởi động instance hoặc tạo datadir/credential. Sau đó người dùng đã phê duyệt đúng `backend\.private`; Checkpoint A đã thực thi PASS. Xem [biên bản thực thi](CHECKPOINT_A_EXECUTION.md). Các kết quả “chưa tồn tại/chưa chạy” bên dưới mô tả thời điểm preflight, không phải trạng thái hiện tại.

| Mục yêu cầu | Kết quả | Bằng chứng |
| --- | --- | --- |
| 1. Cổng 3310 | PASS | Danh sách TCP listeners của hệ điều hành không có cổng 3310 trên IPv4/IPv6 tại preflight. Sẽ kiểm tra lại trước khởi động, không dừng process khác. |
| 2. Datadir và dữ liệu cần bảo vệ | PASS cho đường dẫn của plan | `backend\.private\mysql-3310\data` chưa tồn tại; cả `.private` và `mysql-3310` chưa tồn tại. Các thư mục cha hiện hữu là directory, không symlink/junction theo lstat. `backend.private\mysql-3310\data` cũng chưa tồn tại nhưng là đường dẫn khác. |
| 3. SQL 001–009 | PASS kiểm tra tĩnh | Lexer bỏ qua comment/string, xác nhận 64 statement, 50 CREATE TABLE, 76 FOREIGN KEY, 35 CHECK. Chỉ CREATE DATABASE/USE `cleanhome_team_local`, bảng/index/FK không tham chiếu schema khác; chỉ có UPDATE bookings của006 cho schema mới rỗng. Không GRANT/seed/DROP/TRUNCATE, không010/011/012. SQL engine validation chưa chạy. |
| 4. Bảo toàn MySQL96/3306 | PASS trong phạm vi kiểm tra | Không kết nối3306, không đọc credential cũ, không thay service/config/datadir, không khởi động/dừng MySQL. Target tương lai chỉ là process mới loopback3310 và runtime riêng trên D. |
| 5. Git và credential | PASS với `backend\.private`; FAIL nếu dùng tên `backend.private` | Không có đường dẫn private/credential/.env/key tương ứng được Git theo dõi. Rule `.gitignore:28: **/.private/` bảo vệ datadir và root.cnf của plan. Tên khác `backend.private` không được rule đó ignore và KHÔNG thuộc phạm vi được đề xuất. |
| 6. DDL thất bại giữa chừng | PASS về thiết kế và unit test độc lập | Helper không tự connect/apply từ CLI. Hàm thực thi chỉ chạy với SHA phê duyệt khớp, callback execute và checkpoint; chạy tuần tự, dừng ngay lỗi đầu, ghi STOPPED_PARTIAL, không retry/DROP/cleanup. Test inject lỗi ở statement3 xác nhận chỉ gọi3 lệnh, đã hoàn tất2, giữ datadir. Chưa thử lỗi bằng MySQL thật. |

## Đường dẫn và phạm vi chính xác để có thể phê duyệt

- Đúng: **`backend\.private\mysql-3310\data`**.
- Không dùng: `backend.private\mysql-3310\data`.
- Binary: MySQL Community 9.6.0 đã đọc bằng `mysqld.exe --version`.
- Instance mới chỉ `127.0.0.1:3310`, không đăng ký hay sửa Windows service.
- Config draft đã chuẩn bị: `mysql-3310.my.ini.review` ([evidence riêng](CHECKPOINT_TOOLS.md#evidence)); MySQL X tắt để tránh đụng33060, buffer pool64MiB, tối đa20 connections, temp/log/datadir đều thuộc runtime mới. Chưa copy vào runtime hoặc chạy mysqld với config này tại thời điểm preflight.
- Khởi tạo datadir mới sẽ tạo các bảng hệ thống MySQL và credential bootstrap riêng trong instance mới. Nếu cần đổi credential bootstrap, chỉ ALTER USER root của instance mới này; không dùng root cho ứng dụng.
- SQL ứng dụng: `cleanhome_team_local.001-009.review.sql` ([private evidence](CHECKPOINT_TOOLS.md#evidence)), SHA-256 `d57d05f557bffd46db8ce85a25599cfa3a67e69154f490d13b36c2136967e234`.
- Có đúng hai lệnh **session-only** `SET FOREIGN_KEY_CHECKS=0` rồi `=1` kế thừa schema nền, chỉ trong bootstrap bảng rỗng. Không SET GLOBAL. Kiểm tra FK được bật lại trước các migration. Không được dùng plan lên target có dữ liệu.
- DDL không rollback nguyên khối. Nếu lỗi, giữ SQL/config/datadir/log/checkpoint, dừng để review metadata; không chạy lại mù, không DROP/RESET/xóa dữ liệu. Chỉ dừng process do task sở hữu khi cần.
- Chưa bao gồm CREATE USER/GRANT tài khoản ứng dụng, seed, tài khoản demo, flow ghi nghiệp vụ, proposal010/011/012, giao dịch/provider thật.

## Lệnh kiểm chứng đã chạy

```powershell
node scripts/check-local-database-plan.mjs backend/.test-artifacts/full-completion/cleanhome_team_local.001-009.review.sql
node --test scripts/check-local-database-plan.test.mjs
```

Kết quả: **4 unit test PASS**, gồm chống target schema khác/global setting/DDL ngoài plan và kiểm tra dừng khi lỗi; inspection báo `databaseConnections:0`, `SQLExecuted:0`, `engineSyntaxVerified:false`.

Xem [plan checkpoint A](LOCAL_DATABASE_APPROVAL_PLAN.md). Yêu cầu PHASE6 của người dùng và `BACKEND_TEAM_RULES.md` mục15 bắt buộc chờ phê duyệt trước thao tác ghi. Kiểm tra này không thay thế phê duyệt.
