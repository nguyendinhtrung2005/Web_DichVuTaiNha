# CleanHome — checkpoint tạo local database cách ly

> Các biên bản A/B/C là lịch sử nghiệm thu trên môi trường local đã được duyệt, không phải hướng dẫn khởi tạo lại. Kết quả C cuối là 73 hàng/30 bảng. D0.1 chỉ sửa source, test và tài liệu; không khởi động MySQL, seed, replay hoặc thay quyền. Các bản sửa D0.1 chưa được chạy lại trên database thật. [Target / evidence / source pins](CHECKPOINT_TOOLS.md).

Trạng thái Checkpoint A: **ĐÃ ĐƯỢC PHÊ DUYỆT VÀ THỰC THI PASS** ngày 20/12/2026. Người dùng xác nhận: “Phê duyệt Checkpoint A với đúng backend\.private”. Plan chỉ phục vụ máy phát triển hiện tại. Xem [bằng chứng thực thi](CHECKPOINT_A_EXECUTION.md).

## Target và nguồn

- Instance mới: `127.0.0.1:3310`, không đăng ký/thay đổi Windows service.
- Binary đã đọc phiên bản: `mysqld.exe (MySQL 9.6.0; private executable configuration)`, MySQL 9.6.0.
- Runtime riêng: `backend\.private\mysql-3310`.
- Datadir mới: `backend\.private\mysql-3310\data`.
- Schema ứng dụng mới: `cleanhome_team_local`.
- Config đã được đối chiếu với draft `mysql-3310.my.ini.review` ([evidence riêng](CHECKPOINT_TOOLS.md#evidence)) và cài trong runtime riêng khi thực thi A. Chỉ loopback3310, MySQL X OFF, buffer pool64MiB và tối đa20 connections; log/temp/datadir đặt trong runtime riêng.
- Cổng 3310 chưa có listener tại lần preflight. Sẽ kiểm tra lại trước thao tác. Không kết nối hoặc sửa MySQL96 cổng 3306, không dùng cấu hình/credential/datadir của service đó.

## SQL đã chuẩn bị để review

File: `cleanhome_team_local.001-009.review.sql` ([private evidence](CHECKPOINT_TOOLS.md#evidence)).

SHA-256: `d57d05f557bffd46db8ce85a25599cfa3a67e69154f490d13b36c2136967e234`.

Nguồn: `schema_staff_test.sql` và đúng migrations 001–009. Bước chuẩn bị bằng `scripts/prepare-team-database.mjs` thực thi **0 SQL, 0 kết nối database**. Sau phê duyệt, runner Checkpoint A đã áp dụng SQL một lần và xác minh thực tế 50 bảng / 76 foreign keys / 35 CHECK, cả 35 CHECK đều ENFORCED. Không có seed, không có proposal 010/011/012, không import dump hoặc backup QA cũ. Migration 006 có UPDATE bookings; chỉ áp dụng vào schema mới đang rỗng.

File kế thừa đúng hai lệnh `SET FOREIGN_KEY_CHECKS = 0` rồi `SET FOREIGN_KEY_CHECKS = 1` từ schema nền. Chúng chỉ áp dụng trên session của instance mới khi tạo các bảng rỗng, không phải SET GLOBAL, và không được dùng để sửa/che lỗi dữ liệu tồn tại. Đây là phần cần ghi nhận rõ khi duyệt file SQL; migration được nối sau bước bật lại kiểm tra FK.

Tên thư mục chính xác là **`backend\.private`**. `backend.private` (không có dấu phân cách trước `.private`) là một đường dẫn khác và không thuộc phạm vi này.

## Phạm vi xin duyệt ở checkpoint A

1. Từ chối nếu datadir/runtime đích đã tồn tại hoặc cổng 3310 đã có listener chưa xác minh.
2. Chuẩn bị `my.ini` mới chỉ trong runtime riêng, bind loopback, dùng log/temp riêng và giới hạn tài nguyên cho local.
3. Khởi tạo datadir MySQL mới; thao tác này tạo các bảng hệ thống và credential quản trị nội bộ. Credential mới sinh được giữ cục bộ ngoài Git, không in ra log/chat hoặc command line. Không đọc credential dự án cũ.
4. Khởi động đúng tiến trình mới do phiên này tạo, xác minh port, datadir, server UUID và version trước SQL ứng dụng.
5. Đổi credential bootstrap bằng `ALTER USER 'root'@'localhost' IDENTIFIED BY <secret mới chỉ truyền trong bộ nhớ>` nếu MySQL yêu cầu. Không dùng root làm tài khoản runtime của ứng dụng.
6. Áp dụng đúng file SQL được pin ở trên: `CREATE DATABASE cleanhome_team_local`, chọn đúng schema, tạo bảng và áp dụng 001–009 một lần. Không dùng `--force` hoặc sửa SQL để bỏ qua lỗi.
7. Đối chiếu metadata thực: engine InnoDB, bảng/cột/index/FK/CHECK, trạng thái CHECK và database đang chọn. Dừng khi có drift hoặc lỗi.

Checkpoint A **chưa bao gồm** CREATE USER/GRANT cho tài khoản ứng dụng, seed hoặc chạy các flow nghiệp vụ ghi dữ liệu. Các phần đó cần plan SQL/quyền/fixture riêng ở checkpoint tiếp theo. Không bật Product010, Staff Delivery011, Catalog012, refund/payout hoặc provider tài chính.

## Backup và recovery

- Đây là target mới, chưa có dữ liệu người dùng để backup/di chuyển; không được dùng plan lên database đang tồn tại.
- Giữ SQL nguồn, manifest/checksum, config và log cục bộ để đối chiếu. Không đưa credential/datadir/dump/log vào Git.
- DDL MySQL không rollback nguyên khối. Nếu bất kỳ bước nào lỗi: dừng SQL, giữ nguyên datadir/log để kiểm tra, không chạy lại mù, không DROP/RESET hoặc xóa datadir.
- Khi cần dừng, chỉ đóng tiến trình mới có handle/ownership đã ghi nhận. Không dừng hoặc sửa service MySQL khác.

## Checkpoint tiếp theo

- Bốn nhóm quyền dự kiến: portal app theo các bảng đang dùng; Native Auth chỉ đọc identity/profile; Native Order theo booking/journal; Native Staff theo assignment/notification/profile được contract cho phép. Sẽ trình chính xác GRANT theo câu SQL thực tế, không cấp ALL hoặc DDL cho runtime.
- Fixture mới gắn marker riêng; cấp Customer/Admin/Staff bằng hash tương thích Auth, không mật khẩu mặc định hoặc plaintext trong database. Phải duyệt danh sách bảng, số hàng, API ghi, row caps và cleanup/recovery trước khi thực hiện.
- 010/011/012 chỉ chuẩn bị kế hoạch clone/metadata/fixture riêng, không được coi checkpoint A là phê duyệt áp dụng các proposal đó.
