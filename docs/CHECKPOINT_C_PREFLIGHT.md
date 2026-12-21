# Checkpoint C — preflight trước phê duyệt

> Các biên bản A/B/C là lịch sử nghiệm thu trên môi trường local đã được duyệt, không phải hướng dẫn khởi tạo lại. Kết quả C cuối là 73 hàng/30 bảng. D0.1 chỉ sửa source, test và tài liệu; không khởi động MySQL, seed, replay hoặc thay quyền. Các bản sửa D0.1 chưa được chạy lại trên database thật. [Target / evidence / source pins](CHECKPOINT_TOOLS.md).

Kiểm tra ngày21/12/2026, chỉ đọc bằng chứng/private metadata và chạy unit tests. **CHECKPOINT_C_READY_FOR_APPROVAL** theo phạm vi [plan C](CHECKPOINT_C_FIXTURE_PLAN.md), pin JSON không đổi: `8c2619636115f6560ab6610213f107ae114c0c2c85ea71acaac0691c125ddab8`.

## Sáu mục đã đối chiếu

| Mục | Kết quả | Bằng chứng và giới hạn |
| --- | --- | --- |
|1. A/B hoàn tất | PASS | Receipt A=CHECKPOINT_A_VERIFIED, B=CHECKPOINT_B_VERIFIED. Journal B có đúng64 ACK duy nhất, index1–64 theo thứ tự:4 CREATE USER/60 GRANT. Không chạy lại DCL. |
|2. Đúng instance | PASS | UUID trong data/auto.cnf khớp `target.serverUuid (private profile)`; my.ini khớp nguyên cấu hình A: loopback3310, đúng backend/.private/mysql-3310/data, X OFF. Hiện0 listener3310, không khởi động MySQL trong lượt này. MySQL96 vẫn Running, không tác động3306. |
|3. Schema/quyền | PASS theo bằng chứng thực thi A/B | MySQL thật đã xác minh50 bảng/76 FK/35 CHECK ENFORCED; B đối chiếu privilege từng bảng/cột và kết nối đọc cả4 principal. Privilege entries Portal/Auth/Order/Staff=94/2/8/17; không admin/schema-wide/GRANT OPTION. Đây là metadata lần thực thi A/B, chưa query live lại vì instance đang dừng. Phải tái kiểm trực tiếp trước seed. |
|4. Transaction/scope | PASS cho thiết kế và guard seed |29 hàng/16 INSERT cố định, hash/pin kiểm tra trước SQL; đúng connection database/port/UUID/datadir, FK bật, schema và50 bảng rỗng trước BEGIN. Seed một transaction, đối chiếu số hàng trước COMMIT và đọc lại sau ACK. API E2E tối đa237 hàng/34 bảng là nhiều transaction theo service, không có rollback nguyên khối237 hàng. Root chỉ seed; app principal B không có quyền ghi database khác. |
|5. Identity/flags/credential | PASS về kế hoạch cách ly; chưa kích hoạt | Chưa tạo3 account ứng dụng hoặc runtime C. Mật khẩu mới/hash Native riêng; candidate DPAPI, private ACL trước ghi key/config; QA flags chỉ ở process riêng theo plan. Bank/VNPay/fulfillment/renewal/AI OFF, không provider/tiền thật. A/B credential hiện ngoài Git, chỉ owner/SYSTEM/Administrators được Allow; file kế thừa từ thư mục private đã tắt kế thừa ở boundary. Không đọc/decrypt credential trong lượt này. |
|6. Dữ liệu/fixture hiện hữu | PASS với chốt từ chối ghi đè | A/B xác minh0 business rows; B seed=false/featureActivation=false. Runtime backend/.private/full-completion chưa tồn tại, không có journal C. Guard seed từ chối bất kỳ hàng hiện hữu nào trên cả50 bảng trước INSERT, không upsert/reseed; nếu phát sinh drift/trùng fixture thì dừng. Tài khoản hệ thống/root và bốn principal B được giữ nguyên. |

## Bằng chứng source/unit bổ sung

[Guard transaction seed](../backend/scripts/local-completion-seed-transaction.mjs) không có CLI hoặc tự gọi, không sinh credential/khởi động process. Operator tương lai phải xác minh process sở hữu, receipt B, private ACL/candidate DPAPI và journal mới độc quyền trước khi gọi sau phê duyệt. Guard tiếp tục tự đối chiếu connection live trước DML, pin SQL/plan và từ chối dữ liệu hiện hữu.

[7 failure-injection tests](../backend/tests/local-completion-seed-transaction.test.js) PASS với fake connection: thiếu phê duyệt/plan drift/private proof/hash không hợp lệ thực thi0 SQL; connection3306 hoặc data đã tồn tại thực thi0 DML;16 INSERT/29 hàng trong đúng1 transaction; lỗi INSERT rollback ACK rồi dừng; mất COMMIT ACK discard và không rollback/retry; BEGIN/ROLLBACK không ACK thì discard; lỗi journal/read-back sau COMMIT ACK giữ trạng thái đã commit, không rollback giả. Không dùng kết quả unit này thay cho rehearsal MySQL thật.

11 test fixture/access/A/B cũng PASS trong lượt kiểm tra. Chưa seed, chưa bật flag, chưa tạo account ứng dụng, chưa gọi API mutation hay thực thi helper lên MySQL. Khi được duyệt phải tái xác minh live UUID/schema/quyền/0 hàng và cổng runtime trước ghi đầu tiên; khác điều kiện sẽ dừng và báo lại.

Lỗi trước COMMIT chỉ được báo rollback thành công khi nhận ACK. Mất COMMIT ACK không thể cam kết rollback: giữ datadir/candidate/log, dừng để đối chiếu chỉ đọc, không tự chạy lại. Các mutation API đã ACK trước lỗi của flow khác sẽ được giữ nguyên; không cleanup/DROP/RESET/DELETE dữ liệu để làm lại suite.
