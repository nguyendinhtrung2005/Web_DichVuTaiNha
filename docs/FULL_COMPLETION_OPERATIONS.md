# Cài đặt, kiểm thử và điều kiện phát hành

Ngày21/12/2026. **Chưa production ready.** Hướng dẫn cài mới chung: [SETUP_LOCAL](SETUP_LOCAL.md). Báo cáo hiện tại: [FULL_COMPLETION_REPORT](FULL_COMPLETION_REPORT.md), [ma trận65 nhóm](FEATURE_ACCEPTANCE_MATRIX.md). Không dùng launcher QA có đường dẫn owner/máy cũ làm hướng dẫn cho instance mới.

## Trạng thái môi trường đang có

MySQL local riêng3310 đã qua Checkpoint A/B: schema001–009,50 bảng/76 FK/35 CHECK ENFORCED, bốn app principal theo bảng/cột. Sau [Checkpoint C PASS trong phạm vi đã duyệt](CHECKPOINT_C_FINAL_ACCEPTANCE.md), hiện có73 hàng/30 bảng, gồm29 seed và C01–C12 đã ACK. Instance đã dừng. Credential DPAPI, datadir và log trong backend/.private, bị Git ignore, ACL private. A/B/seed C là thao tác một lần đã hoàn tất; không chạy lại provisioning/seed hoặc các operator acceptance để khởi động app.

Credential đăng nhập tổng hợp, RSA/HMAC/session keys và runtime mới đã được tạo trong private boundary sau duyệt C; không in hoặc đưa vào Git. C01–C12 PASS qua các lượt đã duyệt và các lần dừng/chẩn đoán được ghi tại [biên bản C](CHECKPOINT_C_EXECUTION.md). Không còn approval C đang chờ. Không tự chạy lại operator ghi cũ hoặc test opt-in MySQL/browser lên baseline73 hàng. Không dùng root làm account runtime, không đổi MYSQL_PORT về3306 từ template cũ.

Giá trị public hợp lệ: Customer/Staff/Admin localhost3001/3002/3003, Gateway loopback4000, Portal4001–4007, Native4401/4404/4405. NEXT_PUBLIC_* chỉ được chứa cấu hình công khai, không DB password/token/key. Mỗi service dùng credential B tương ứng; web không có quyền DB. Khóa JWT Portal/Native độc lập; internal service token, Admin HMAC và Staff session key riêng, không ghi command line/log. Cấu hình secret không nằm trong tài liệu này.

## Kiểm tra source không opt-in database

Cài đúng dependencies/lockfiles theo SETUP_LOCAL; dùng npm.cmd trên PowerShell. ESLint đã được thiết lập trong backend/frontend; không dùng --force/--legacy-peer-deps, không tắt rule hoặc bỏ assertion để đạt PASS.

```powershell
npm.cmd --prefix backend run lint
npm.cmd --prefix frontend run lint
npm.cmd --prefix backend test
npm.cmd --prefix frontend run test:commerce
npm.cmd --prefix frontend run typecheck
node --test scripts/check-local-database-plan.test.mjs scripts/prepare-team-database.test.mjs
```

Backend npm test không bật DB integration nếu thiếu opt-in; SKIP phải được báo riêng. Native suites và Staff BFF/frontend có script riêng trong package.json của từng workspace. Build lần lượt Customer/Admin/Staff để giới hạn bộ nhớ, không khởi động toàn stack khi chỉ kiểm tra source. npm audit cần truy cập registry; kết quả0 advisory không thay thế review bảo mật.

## Hướng dẫn demo và bằng chứng

Hiện có75 kiểm tra browser guest production tại1440/768/390, gồm HTTP404, lỗi runtime/console/asset, overflow, nhãn input/control. Log/screenshot chỉ ở frontend/.test-artifacts/full-completion, ngoài Git. Đây là kiểm thử guest/unavailable states, chưa là demo nghiệp vụ hay chứng nhận WCAG.

Seed29 hàng COMMIT ACK; Customer form đăng ký/login/booking, Admin staffing/Cash QA/CRUD, Native+BFF Staff login, FSM UC12/Order ACK, session restart, product purchase/reserve, review/moderation và negative/read recovery đã PASS trong scope C. C12 bổ sung9 role views/viewport PASS; chưa chạy mọi UI CRUD hoặc audit WCAG đầy đủ. Mỗi case có expected/actual/API status, ID/receipt, MySQL read-back và screenshot đã loại credential. Không quay/chụp mật khẩu, token hoặc Network Authorization headers. Phiên hết hạn hoặc dependency lỗi phải hiển thị trạng thái thật, không fallback demo success.

Flow sản phẩm chỉ có purchase/reserve trước010/011; [plan proposal](PROPOSAL_010_011_012_REVIEW_PLAN.md) chưa duyệt. [Native renewal](NATIVE_AUTH_RENEWAL_GAP.md) còn thiếu provider contract; không coi restart đến JWT expiry là refresh PASS. Payment CASH ở QA không phải thu tiền thật; Bank/VNPay/Google/AI vẫn chờ cấu hình/phê duyệt bên ngoài.

## Checklist bảo mật và release

| Hạng mục | Trạng thái và điều kiện còn lại |
| --- | --- |
| Auth/RBAC/object ownership/CSRF | Unit/contract, C01–C04 auth/ownership và C11 cross-Customer404/Admin403 PASS; chưa mọi security scenario; không mở bypass |
| SQL scope/least privilege | A/B và live read-back PASS; các app đã kết nối thật với principal B, C03 FOR SHARE PASS không tăng quyền |
| Secret hygiene | Không thấy secret theo signature trong các file thay đổi; private/.env/artifact không staged; không suy ra không thể có secret bằng cách quét mẫu |
| Dependency audit |0 advisories ở backend/frontend gồm dev; tiếp tục review code và môi trường |
| Transaction/idempotency | Failure-injection/race PASS; cần MySQL/HTTP timeout/restart và receipt recovery thật |
| Financial integrity | Provider/refund/payout không bật; cần policy/credential riêng trước mọi thử nghiệm tiếp theo |
| Browser/a11y | Guest checks/focused keyboard-contrast và9 authenticated responsive views PASS; mọi UI CRUD/màn hình/keyboard-contrast và audit WCAG chưa đủ |
| Backup/recovery | A/B/C giữ datadir/log; seed ACK và API receipts giữ nguyên; C06 session restart PASS, chưa restore hoặc live unknown-COMMIT fault injection. Production cần backup/restore rehearsal và RPO/RTO do owner chốt |
| Deployment | Chưa deploy; QA-only feature flags không được coi là production support |

Trước phát hành: chốt toàn bộ blocker trong ma trận, chạy role E2E/recovery trên target được duyệt, xác minh HTTPS/cookie/CORS/proxy origins, key/credential rotation và private storage bền vững; có observability không lộ dữ liệu, readiness và phương án khôi phục đã diễn tập. Không merge PR17 hoặc triển khai khi chưa được yêu cầu và chưa có các bằng chứng này.

Khi test lỗi: dừng mutation, giữ dữ liệu/receipt/log, xác định COMMIT ACK hay unknown outcome rồi chỉ đọc để đối chiếu. Không tự reseed/DELETE/DROP/RESET, không kill process ngoài task, không thay đổi MySQL96/3306.
