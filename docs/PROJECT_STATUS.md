# Trạng thái CleanHome — 01/12/2026

Bằng chứng chi tiết QA của owner được giữ riêng; GitHub chỉ chứa source/tests/tài liệu an toàn. Các kết quả dưới đây là lịch sử nghiệm thu trên target và fingerprint tương ứng, không chứng nhận database mới hoặc code đã thay đổi sau đó.

| Phần | Mức đã đạt | Còn thiếu / guard |
| --- | --- | --- |
| Customer → Admin → Staff booking | FULLFLOW_E2E_REAL_PASS: 40 API/MySQL, 65 browser, booking 36 COMPLETED, 6 ACK; cleanup 15 fixture | Regression khi thay đổi code liên quan, không lặp toàn flow khi không đổi |
| Cash / Payment008 | CASH_FULL_E2E_REAL_PASS: 40 API/MySQL, 5 restart, 21 Chrome | Payment V2 OFF ngoài profile QA được duyệt; không tự chuyển legacy CASH/PENDING sang PAID |
| Admin accounts/services/reviews/Staff verification009 | ADMIN_WRITE_FULL_E2E_REAL_PASS: 113 API/MySQL, 57 browser, 14 receipt restart, 9 fault-injection | Giữ 14 receipt COMMITTED và Admin QA INACTIVE, không dùng Admin này đăng nhập demo |
| Reserve/release stock | REAL_PASS: 34 API/MySQL, 8 fault-injection; SINGLE/MULTI/MALFORMED/restart; cleanup 9 fixture | Chưa chứng minh consume/giao hàng/refund |
| Product010 | DDL clone + restore REAL_PASS: 54 bảng / 84 FK / 47 CHECK; coordinator/fence/consume/recovery có code/regression | Chưa áp dụng QA nguồn, chưa Product FULL E2E ghi DB |
| Staff Delivery011 | Proposal schema, API/DTO/BFF/UI/FSM/authorization đã có code và mock/contract | DDL real và Staff delivery FULL E2E NOT_RUN; assignment sản phẩm phải độc lập booking |
| Catalog012 | Proposal receipt và code contract/UI đã có | DDL clone và nghiệm thu write thật mới NOT_RUN |
| Session/address/cart recovery | Code và regression; Staff BFF có session store riêng | Portal Auth local giữ registry RAM; không hứa mọi phiên sống sau restart; flag mới cần nghiệm thu |
| Leaflet / Google | Leaflet mặc định, Google adapter giữ nguyên | Google REAL E2E NOT_RUN, chờ key/billing/referrer được duyệt |
| Bank Transfer | Adapter/manual confirmation/ledger, mock và preflight | NOT_CONFIGURED khi chưa có ngân hàng được duyệt; E2E NOT_RUN |
| VNPay | Adapter Sandbox/HMAC/IPN/return/idempotency có code | OFF/NOT_CONFIGURED; thiếu merchant/secret/IPN HTTPS; SANDBOX_PASS chưa có |
| Staff income | API/policy/estimate và test có code | Không đồng nghĩa đã payout; cần nghiệm thu chính sách và flow độc lập |
| Refund/payout, hủy đã trả tiền/hủy một phần | Guard giữ nguyên | Không tự chuyển tiền hoặc mở khóa |

## Schema và dữ liệu bảo vệ

QA nguồn tham chiếu `127.0.0.1:3309 / cleanhome_unified_qa_20261123`: 008/009 APPLIED, 010 chưa áp dụng. Baseline QA: 51 bảng / 76 FK / 35 CHECK; gồm bảng QA riêng `qa_migration_history`. Cài local chỉ từ schema nghiệp vụ + 001–009 có **50 bảng / 76 FK / 35 CHECK**; không cần sao chép bảng lịch sử owner.

352 hàng bảo vệ gồm 337 legacy, 14 receipt COMMITTED và một Admin QA INACTIVE. Các lượt nghiệm thu ghi đã báo PK/checksum nguyên vẹn. Lượt handoff Git này không khởi động MySQL, không truy vấn hay ghi DB và không xác minh mới trực tiếp 352 hàng. Backup/clone/recovery private không được xuất lên GitHub.

## Checkpoint gần nhất

Engineering trước bàn giao ghi 943 mock/contract PASS và typecheck/build ba frontend PASS; không cộng vào kết quả test mới của handoff. Lượt read-only gần nhất kiểm tra 8 view Chrome và 3 form login, nhưng thiếu bộ ba tài khoản QA hợp lệ nên LOGIN_REAL_PASS chưa được chứng minh. Watchdog đã shutdown QA khi RAM thấp; không mặc định website vẫn chạy.

Bản handoff chạy regression nhẹ cho gói source/cài đặt; không chạy MySQL/Chrome/build để lặp bằng chứng cũ khi source nghiệp vụ chưa đổi. Công cụ tạo SQL plan được kiểm thử offline; restore cài mới từ plan chưa được chạy thật trong lượt này.

## Blocker ưu tiên

1. Database/demo accounts cách ly và credentials owner-local; Native Staff phải có employee ACTIVE/VERIFIED đúng Auth contract.
2. Duyệt Product010 fixture và recovery độc lập; không mở rộng quyền demo accounts sang Product E2E.
3. Staff011 và Catalog012 cần DDL clone, fixture và acceptance riêng.
4. Session persistence/Auth/UI trên build đúng source, kể cả lỗi, unknown commit và restart.
5. Thu nhập/refund/payout cần chính sách; Google/VNPay/Bank là các nhánh chờ cấu hình, không chặn flow độc lập.
