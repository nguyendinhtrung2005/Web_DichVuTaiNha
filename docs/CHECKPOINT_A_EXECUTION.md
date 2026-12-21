# Checkpoint A — kết quả thực thi ngày 20/12/2026

> Các biên bản A/B/C là lịch sử nghiệm thu trên môi trường local đã được duyệt, không phải hướng dẫn khởi tạo lại. Kết quả C cuối là 73 hàng/30 bảng. D0.1 chỉ sửa source, test và tài liệu; không khởi động MySQL, seed, replay hoặc thay quyền. Các bản sửa D0.1 chưa được chạy lại trên database thật. [Target / evidence / source pins](CHECKPOINT_TOOLS.md).

Người dùng đã phê duyệt: **“Phê duyệt Checkpoint A với đúng backend\.private”**, theo [preflight](CHECKPOINT_A_PREFLIGHT.md) và [plan](LOCAL_DATABASE_APPROVAL_PLAN.md).

Runner: `backend/scripts/local-mysql-checkpoint-a.mjs`. Lệnh áp dụng đã kết thúc với exit code **0**, trạng thái **CHECKPOINT_A_VERIFIED**. Không được chạy lại lệnh khởi tạo: runtime hiện đã tồn tại và runner phải từ chối target này.

| Kiểm tra | Kết quả thực tế |
| --- | --- |
| Instance | MySQL Community 9.6.0, `127.0.0.1:3310`, process riêng, không đăng ký Windows service |
| Datadir | `backend\.private\mysql-3310\data` |
| Server UUID | `target.serverUuid (private profile)` |
| Database | `cleanhome_team_local` |
| SQL SHA-256 | `d57d05f557bffd46db8ce85a25599cfa3a67e69154f490d13b36c2136967e234` |
| Metadata | 50 bảng, 76 FK, 35 CHECK; 35 CHECK ENFORCED |
| Dữ liệu nghiệp vụ | 0 hàng, chưa seed |
| Tài khoản ứng dụng | Chưa tạo, chưa GRANT |
| Proposal010/011/012 | Chưa áp dụng |
| Khi runner hoàn tất | Đã shutdown có kiểm soát process do runner sở hữu; kiểm tra TCP sau đó không có listener3310. Datadir được giữ nguyên. |

Trước khi áp dụng SQL, runner xác minh `@@port`, `@@datadir`, server UUID mới và schema chưa tồn tại. Credential bootstrap mới chỉ xử lý trong bộ nhớ và lưu bằng Windows DPAPI trong runtime có ACL riêng; không được đưa vào Git, log/chat hoặc command line. Không đọc credential cũ hoặc kết nối/sửa MySQL96 trên3306.

Thực thi tuần tự có checkpoint trước mỗi statement. Nếu lỗi sẽ giữ datadir/log và dừng, không DROP/RESET, không tự chạy lại. Đây là bằng chứng schema mới áp dụng thành công trên MySQL thật; chưa phải nghiệm thu nghiệp vụ hoặc E2E.

Bằng chứng lấy từ stdout của lần thực thi thành công và đã được đối chiếu lại với `checkpoint-a-result.json` private: state VERIFIED, UUID/version,50/76/35,0 hàng nghiệp vụ,0 app users,seed=false đều khớp. Chỉ đọc các trường receipt không chứa bí mật, không đọc credential hoặc log MySQL.

Checkpoint tiếp theo phải có SQL/quyền/fixture và phê duyệt riêng trước khi tạo tài khoản ứng dụng, GRANT hoặc seed. Không dùng root làm tài khoản ứng dụng.
