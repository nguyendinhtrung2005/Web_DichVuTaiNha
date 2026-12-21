# Checkpoint B — kết quả thực thi ngày20/12/2026

> Các biên bản A/B/C là lịch sử nghiệm thu trên môi trường local đã được duyệt, không phải hướng dẫn khởi tạo lại. Kết quả C cuối là 73 hàng/30 bảng. D0.1 chỉ sửa source, test và tài liệu; không khởi động MySQL, seed, replay hoặc thay quyền. Các bản sửa D0.1 chưa được chạy lại trên database thật. [Target / evidence / source pins](CHECKPOINT_TOOLS.md).

Phê duyệt của người dùng: **“Phê duyệt Checkpoint B đúng phạm vi trên”**, theo [plan quyền](CHECKPOINT_B_ACCESS_PLAN.md). SHA-256 JSON SQL không đổi: `9c21e07ba8f6d63e180d65bd8ecf17e8708d9f5161483272163cc1ddc5eaeae4`.

**Kết quả cuối: CHECKPOINT_B_VERIFIED, exit0.** Đúng `127.0.0.1:3310/cleanhome_team_local`, UUID `target.serverUuid (private profile)`, datadir `backend\.private\mysql-3310\data`. Không có thao tác lên3306.

| Principal mới, host127.0.0.1 | Privilege entries đã đối chiếu | SHOW GRANTS | Kết nối đọc |
| --- | ---: | ---: | --- |
| cleanhome_portal_local | 94 | 43 dòng | PASS |
| cleanhome_auth_local | 2 | 3 dòng | PASS |
| cleanhome_order_local | 8 | 6 dòng | PASS |
| cleanhome_staff_local | 17 | 12 dòng | PASS |

Đã nhận ACK cho **64 DCL: 4 CREATE USER +60 GRANT**, mỗi statement đúng một lần. So sánh thực tế USER_PRIVILEGES/SCHEMA_PRIVILEGES/TABLE_PRIVILEGES/COLUMN_PRIVILEGES với plan; không quyền quản trị, schema-wide grant hoặc GRANT OPTION. Mỗi app principal kết nối thử chỉ SELECT1,port,UUID,DATABASE. Không thử DML phủ định hoặc gọi API ghi dữ liệu.

Metadata ứng dụng vẫn50 bảng/76 FK/35 CHECK ENFORCED, **0 hàng nghiệp vụ** trước và sau DCL. Credential mới lưu DPAPI trong runtime có ACL owner/SYSTEM/Administrators, không in ra chat/log/command line hoặc Git. Không dùng root làm app principal. Sau kiểm tra đã SHUTDOWN có kiểm soát; kiểm tra TCP của hệ điều hành xác nhận **0 listener3310**.

## Chốt PID và bằng chứng không chạy lại DCL

Lần đầu dừng trước kết nối root và trước sinh app credential ở chốt PID launcher khác PID server. Journal gốc chỉ có STARTING và STOPPED/MYSQL_PID_NOT_OWNED_BY_TASK; không ATTEMPTING/ACK DCL, không candidate/receipt. Đã đối chiếu server con dùng đúng binary/config riêng, parent PID của launcher và thời điểm tạo nằm trong cửa sổ STARTING→STOPPED; PID cụ thể chỉ giữ trong journal riêng. MySQL trên Windows dùng hai process để hỗ trợ monitor/RESTART theo [tài liệu Oracle](https://dev.mysql.com/doc/mysql-windows-excerpt/8.0/en/windows-installation.html).

Runner đã sửa để kiểm tra quan hệ cha–con, command line chính xác, PID listener loopback, UUID và datadir. Nhánh tiếp tục chỉ nhận đúng journal **chứng minh0 DCL**, từ chối mọi journal đã có DCL/ACK hoặc candidate/receipt. Nó giữ nguyên journal cũ, tạo `checkpoint-b-continuation.jsonl` mới và xác minh chưa có cả bốn principal trước khi áp dụng DCL lần đầu. Không thay config MySQL, không dùng no-monitor, không bỏ chốt xác minh và không chạy lại DCL đã gửi.

Các test độc lập xác nhận: sai hash/plan thực thi0 lệnh; mất ACK ở DCL3 dừng ngay và giữ chứng cứ; không tiếp tục journal có DCL; quyền Staff chỉ mở đúng cột được duyệt. Đây là kiểm tra công cụ, bổ sung cho đối chiếu privilege MySQL thật ở trên.

Chưa có seed, tài khoản đăng nhập Customer/Admin/Staff trong users/employees, cấu hình chạy app, feature activation, proposal010/011/012 hoặc E2E ghi dữ liệu. Những bước này cần plan/phê duyệt riêng.
