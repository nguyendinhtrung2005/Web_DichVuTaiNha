# CleanHome Unified QA

Môi trường độc lập: E:\CleanHome_Unified_QA, MySQL3309, schema cleanhome_unified_qa_20261123. Không dùng3306/3307/3308. Dữ liệu synthetic; không dùng để xác nhận production-ready.

Các URL QA đã chạy bằng Webpack production bundles:

- Customer: http://localhost:3401
- Staff: http://localhost:3402
- Admin: http://localhost:3403
- Gateway4300; portal Auth/Order/Staff4301/4304/4305; native Auth/Order/Staff4311/4313/4315.

Giữ API browser trên localhost giống frontend để cookie SameSite hoạt động sau F5. Staff BFF gọi native services bằng loopback phía server. Credential/key/session thật chỉ nằm dưới config/sessions trên E, không đưa vào Git. Không dùng key AI của môi trường khác.

## Khởi động/dừng môi trường hiện có

Từ worktree Unified Integration:

```powershell
.\qa\unified\qa.ps1 -Action status
# Chỉ khi MySQL QA đã dừng:
.\qa\unified\qa.ps1 -Action start-mysql
.\qa\unified\qa.ps1 -Action verify-database
# Chỉ khi backend QA đã dừng:
.\qa\unified\qa.ps1 -Action start-backend
node .\qa\unified\frontend.mjs staff start
node .\qa\unified\frontend.mjs admin start
node .\qa\unified\frontend.mjs customer start
```

Các lệnh frontend là supervisor chạy lâu; dùng terminal riêng cho mỗi lệnh. Để dừng đúng process do QA quản lý:

```powershell
node .\qa\unified\frontend.mjs staff stop
node .\qa\unified\frontend.mjs admin stop
node .\qa\unified\frontend.mjs customer stop
.\qa\unified\qa.ps1 -Action stop-backend
# Đợi backend dừng hẳn rồi mới dừng MySQL:
.\qa\unified\qa.ps1 -Action stop-mysql
```

start-mysql kiểm tra datadir/UUID/config hiện có; không initialize/reset mật khẩu. Không kill tiến trình chiếm cổng hoặc PID bị tái sử dụng. Ba production servers có thể chạy cùng lúc; dev/build yêu cầu các frontend khác đã dừng.

## Khi source thay đổi

```powershell
node .\qa\unified\prepare-runtime.mjs
node .\qa\unified\frontend.mjs staff build
node .\qa\unified\frontend.mjs admin build
node .\qa\unified\frontend.mjs customer build
```

Chuẩn bị source mới tạo runtime E riêng, manifestSHA256, không copy secret/.env/output. Một runtime mới cần build trước khi start; không tự dùng output cũ cho source khác. Build tuần tự, không bỏ qua TypeScript. Với debug dùng `node .\qa\unified\frontend.mjs staff dev` (hoặc admin/customer); chỉ một dev/build được chạy mỗi lúc.

Runtime đã nghiệm thu được pin trong reports/prepared-runtime.json để restart bản đã build. Không chạy initialize/database/seed trên QA hiện có. Môi trường mới chỉ tạo khi toàn bộ thư mục QA chưa tồn tại; không có force/reimport. Migration007 đã áp dụng ở lượt trước; lượt browser hiện tại không migrate/seed.

## Kiểm thử và tài nguyên

- frontend-config.test.mjs: guard C8GiB/drop0,5GiB/RAM/E, whitelist env, cùng hostname, không trùng role;8PASS.
- context-smoke.mjs: GET/batch thật, ownership, redaction, actor binding, Origin/auth và input;10REAL_PASS.
- admin-staffing.browser.mjs:8REAL_PASS readonly/F5/khóa thao tác/responsive.
- staffing-workflow.browser.mjs và staffing-staff.browser.mjs: Customer tạo → Admin chốt2người → Staff A/B nhận/bắt đầu/DONE → Customer hoàn thành. Chỉ booking synthetic được ghi qua API/UI; SQL chỉSELECT.
- production-smoke.browser.mjs:20REAL_PASS trên ba bản Next start, HttpOnly/F5/390px; không business mutation.
- Các script browser cần Chrome QA riêng do browser-cdp.mjs tạo; không attach profile/tiến trình trình duyệt của người dùng. Nếu dữ liệu kịch bản đã tiến triển, không reset hoặc gửi lại yêu cầu mới để làm test PASS.

TEMP/TMP/npm cache/log/browser profile/build đều trên E. Supervisor frontend từ chối tác vụ khi C dưới8GiB, giảm từ0,5GiB so với baseline hoặc thiếu RAM/E. Chỉ dừng process frontend do chính supervisor tạo. Watchdog3309/backend hiện chạy riêng; không mặc định nó đang sống trong phiên mới. Không tự xóa cache hoặc thay pagefile.

Automation006, refresh và workerOFF; staffingV1 chỉ bật trênQA, production business flagOFF. Cash là mô phỏng: SQLCASH/PENDING với paid_atNULL tương ứng DTOunpaid; không phải đã nhận tiền. Thu nhập chính sách minh họa chưa bật trong backend test nên503 INCOME_POLICY_NOT_AVAILABLE là giới hạn rõ ràng. Payout, review/KPIStaff, thay ca và thay đổi kế hoạch đã chốt vẫn cần contract/policy.

Contract: [staffing-v1.md](../../backend/order-service/docs/staffing-v1.md). Ma trận: [functionality-matrix.json](functionality-matrix.json). Báo cáo/bằng chứng/screenshots ở E:\CleanHome_Unified_QA\reports, không đưa private config/accounts/dump vào Git.