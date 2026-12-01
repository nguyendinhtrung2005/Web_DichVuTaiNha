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
# Verify resources first; run this watchdog in a separate terminal before QA startup:
$runtime = (Get-Content E:\CleanHome_Unified_QA\reports\prepared-runtime.json -Raw | ConvertFrom-Json).runtimeRoot
node "$runtime/qa/unified/resource-watch.mjs"
# In the controlling terminal, only while the watchdog is alive and MySQL QA is stopped:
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
# Build only if frontend inputs changed or no exact-source existing build is available:
node .\qa\unified\frontend.mjs staff build
node .\qa\unified\frontend.mjs admin build
node .\qa\unified\frontend.mjs customer build
```

Chuẩn bị source mới tạo runtime E riêng, manifestSHA256, không copy secret/.env/output. A new frontend source needs a build. Backend/QA-only changes may reuse an existing build only after exact frontend input-list/SHA-256 checks; each saved source file is rechecked, and Next config uses its original next.worktree.config.mjs. Build outputs are never edited or copied. Build tuần tự, không bỏ qua TypeScript. Với debug dùng `node .\qa\unified\frontend.mjs staff dev` (hoặc admin/customer); chỉ một dev/build được chạy mỗi lúc.

Runtime đã nghiệm thu được pin trong reports/prepared-runtime.json để restart bản đã build. Không chạy initialize/database/seed trên QA hiện có. Môi trường mới chỉ tạo khi toàn bộ thư mục QA chưa tồn tại; không có force/reimport. Migration007 đã áp dụng ở lượt trước; lượt browser hiện tại không migrate/seed.

## Kiểm thử và tài nguyên

- frontend-config.test.mjs: guard C>8.63GiB/drop0.5GiB/RAM>=3GiB/E, environment allowlist, hostname/roles and exact-source build reuse; 17PASS with resource-guards.test.mjs.
- context-smoke.mjs: GET/batch thật, ownership, redaction, actor binding, Origin/auth và input;10REAL_PASS.
- admin-staffing.browser.mjs:8REAL_PASS readonly/F5/khóa thao tác/responsive.
- staffing-workflow.browser.mjs và staffing-staff.browser.mjs: Customer tạo → Admin chốt2người → Staff A/B nhận/bắt đầu/DONE → Customer hoàn thành. Chỉ booking synthetic được ghi qua API/UI; SQL chỉSELECT.
- production-smoke.browser.mjs:20REAL_PASS trên ba bản Next start, HttpOnly/F5/390px; không business mutation.
- Các script browser cần Chrome QA riêng do browser-cdp.mjs tạo; không attach profile/tiến trình trình duyệt của người dùng. Nếu dữ liệu kịch bản đã tiến triển, không reset hoặc gửi lại yêu cầu mới để làm test PASS.

Build/data/session trên E; TEMP/TMP/npm cache/log/browser của tác vụ mới dùng D theo taskStorageRoot khi cấu hình. Startup yêu cầu C>8,63GiB; watchdog dừng khi C<=8,63GiB hoặc giảm từ0,5GiB so baseline, hoặc thiếu RAM/E. Chỉ dừng process frontend do chính supervisor tạo. Watchdog3309/backend hiện chạy riêng; không mặc định nó đang sống trong phiên mới. Không tự xóa cache hoặc thay pagefile.

Automation006, refresh và workerOFF; staffingV1 chỉ bật trênQA, production business flagOFF. Cash là mô phỏng: SQLCASH/PENDING với paid_atNULL tương ứng DTOunpaid; không phải đã nhận tiền. Thu nhập chính sách minh họa chưa bật trong backend test nên503 INCOME_POLICY_NOT_AVAILABLE là giới hạn rõ ràng. Payout, review/KPIStaff, thay ca, đổi lịch/hủy kế hoạch và thay người sau start vẫn cần contract/policy. Thay người trước start đã nghiệm thu riêng, không mở khóa các thao tác legacy.

Contract: [staffing-v1.md](../../backend/order-service/docs/staffing-v1.md). Ma trận: [functionality-matrix.json](functionality-matrix.json). Báo cáo/bằng chứng/screenshots ở E:\CleanHome_Unified_QA\reports, không đưa private config/accounts/dump vào Git.
## Thay nhân viên trước khi bắt đầu

Contract: [staffing-changes.md](../../backend/order-service/docs/staffing-changes.md).

- staffing-replacement.mjs prepare: xác minh backup và instance3309 trước khi tạo một booking synthetic qua API; không seed/reset.
- staffing-replacement.browser.mjs: form Admin, xác nhận, responsive, bàn phím và transport injection. Tùy chọn recover chỉ dùng khi đã xác minh audit của lần UI trước; không gửi lại mutation chưa rõ kết quả. Fault injection ghi MOCK_PASS.
- staffing-replacement.mjs verify: exact snapshot, A/B, context header, notifications, same-key replay và Staff lifecycle thật.
- staffing-replacement-race.mjs: một booking synthetic riêng chạy Admin replacement cạnh Staff start, chấp nhận đúng bên thắng theo trạng thái đã commit. Không ép cả hai thành công.
- Các kịch bản ghi bắt buộc có CLEANHOME_QA_BACKUP_REPORT trỏ tới báo cáo backup riêng trên E; xác minh instance/checksum. Không đặt credential hoặc dump trong source.
- Sau test giữ fixture và journal, không tự cleanup/khôi phục SQL. Muốn chạy mới phải có môi trường/kịch bản được kiểm soát; không đổi requestKey để né guard.
- Bằng chứng nhóm này: staffing-replacement-{prepare,verify,browser,race,restart,roles-browser}.json tại vùng reports ngoài Git. Customer/Staff build cũ được tái dùng sau khi kiểm chứng chỉ source Admin thay đổi; Admin có build+TypeScript mới PASS.

## Đổi lịch trước khi bắt đầu

Contract và kế hoạch nghiệm thu: [staffing-reschedule.md](../../backend/order-service/docs/staffing-reschedule.md).

Đổi lịch đã REAL_PASS HTTP/MySQL/Chrome trên QA3309 sau backup/attestation. Source mặc địnhOFF; QA opt-in đã nghiệm thu, production luônOFF. Không tự bật môi trường khác hoặc sửa secret.

staffing-reschedule.mjs kiểm tra C/E/RAM, exact3309/UUID/E, backupSHA đúng instance và mới1giờ trước khi chạy API. Kịch bản0/1/2 ACCEPTED và Staff-start race tạo booking synthetic riêng; không SQL mutation thủ công, seed hoặc reset. Dữ liệu partial dừng để review.

resource-guards.test.mjs chạy AST Assert-Resources với dữ liệu giả, không thực thi QA start/stop. Startup yêu cầu C>8,63GiB; watcher đang chạy dừng khi C<=8,63GiB hoặc giảm từ0,5GiB so với baseline. E>=1GiB, RAM>=3GiB; frontend startup còn yêu cầu RAM>=3GiB. Không tự sửa baseline, xóa cache hoặc thay pagefile.

## Nghiệm thu đổi lịch 24/11/2026

Xem contract staffing-reschedule.md. Source unit166PASS, ba frontend build+TypeScriptPASS. Lượt mới fixture25: prepare16REAL+3MOCK, Chrome53REAL+3MOCK, verify11REAL; nguyên nhân fault injection luôn tách MOCK khỏi persistence MySQL. Fixture24 CANCELLED là guard fixture tổng hợp, không phải nghiệp vụ hủy. Không reset hoặc xóa fixtures.

Tác vụ mới có thể dùng settings.taskStorageRoot trong D:/CleanHome_Unified_QA_Tasks/<case>; helper chỉ chấp nhận vùng D này, giữ secrets/session/MySQL trên E. Baseline được giữ cố định cho lượt QA. Wait-QaMysqlExit chờ đúng PID/creation-time kết thúc sau SHUTDOWN; port đóng chưa đủ để restart.

## Hủy dịch vụ trước khi bắt đầu

Contract: [service-cancellation-v1.md](../../backend/order-service/docs/service-cancellation-v1.md). Source/API và Chrome đã chạy thật; xem service-cancellation-acceptance-20261124.{json,md} tại E:/CleanHome_Unified_QA/reports. Backend66, frontend63, resource14PASS. Chrome31REAL+3MOCK+1DEMO; sau backend restart21REAL. Lượt Chrome sau bản sửa privacy/tên bị watchdog dừng do C giảm3,43GiB; chưa hoàn tất acceptance và flag QA đã vềOFF. ProductionOFF.

service-cancellation.mjs chỉ tạo fixture mới khi chưa có state; resume chỉ trên đúng pha/scope đã kiểm tra. service-cancellation.browser.mjs kiểm tra form Customer, quyết định Admin, Staff/F5,375/390/768/1440 và cùngkey sau lỗi mạng/mất phản hồi đãcommit. service-cancellation-verify.mjs kiểm tra trạng thái/receipt sau restart, redaction và7booking gốc. service-cancellation-display.browser.mjs là lượt chỉ đọc sau sửa; hiện BLOCKED_RESOURCE_LIMIT. Không xóa/reset dữ liệu để chạy lại.

Chrome helper yêu cầu C qua startup8,63GiB, không giảm từ0,5GiB so baseline cố định và RAM>=3GiB. Sau resource-stop giữ QA dừng; không tự đặt baseline mới. Nhiệm vụ mới dùng TEMP/cache/log D theo setting, database/secret/session vẫn E. Không thay pagefile hoặc dữ liệu trình duyệt người dùng. Stop-backend vẫn hoạt động khi MySQL QA đã shutdown.

## Bảo vệ transaction đơn sản phẩm

product-transaction-safety.test.js thêm17regression. Bộ product/domain/cancellation/privacy liên quan102MOCK_PASS,0FAIL,0SKIP. ROLLBACK chưa xác nhận phải discard connection; không unlock/release hoặc retrySELECT trên connection đó. Không đổi contract đặt hàng, giá, số lượng, giữ hàng hoặc chính sách tiền. Fulfillment/refund vẫn409 PRODUCT_FULFILLMENT_POLICY_REQUIRED; MySQL/Chrome bản vá mớiNOT_RUN_RESOURCE_LIMIT. Xem product-transaction-safety-20261124.{json,md} trong vùngreports ngoàiGit.

## QA recovery 25/11/2026

The fixed disk baseline is unchanged (24/11/2026 10:37 UTC). Startup and running checks require C>8.63GiB and RAM>=3GiB. Start the watchdog from the prepared runtime with its verified existing dependencies; the development checkout has no local backend node_modules. No install or build is required for the watchdog.

product-transaction.mysql.mjs verifies exact3309/schema/UUID/E plus source SHA before opening dedicated read-only test transactions. It forbids business DML/COMMIT, injects controlled faults or closes only its own test connection, and verifies native rollback, discard/no-release and the next pool connection. It does not crash MySQL or mutate inventory/payments. Opt-in: RUN_PRODUCT_TRANSACTION_QA=1. Evidence: 56REAL_PASS and18MOCK_PASS (fault injection); all five inventory/order/payment table reads remain identical.

Current attempt: backend/source regressions76MOCK_PASS, frontend24MOCK_PASS, resource/build-reuse17PASS. An initial harness query used @@in_transaction, which MySQL9.6 rejects; corrected to CONNECTION_ID without claiming unsupported transaction-state introspection. The latest business source is unchanged.

Watchdog actually shut down the owned MySQL/backend when RAM fell to2.839GiB; normal InnoDB shutdown confirmed, no QA listeners remain. Final smoke was BLOCKED_RESOURCE (ECONNREFUSED after shutdown). Fresh reschedule/cancellation Chrome, restart HTTP acceptance, frontend serving/reuse acceptance and full builds remain NOT_RUN for this attempt. Do not automatically restart or reset baseline. Cancellation QA staysOFF; automation006/refresh/workers and production staffing remainOFF. Previous accepted evidence is retained separately.

## Low-memory QA profiles - 25/11/2026

QA ONLY. Keep the fixed baseline and C>8.63GiB/RAM>=3GiB throughout the attempt. Do not start any of the commands below while the resource gate fails; do not close another application's processes automatically. Finish unit/typecheck/build jobs before a browser run.

MySQL3309 already uses a64MiB buffer pool,4MiB temp-table limits,24connections and performance_schemaOFF. Those settings, the datadir and all other MySQL instances were left unchanged. Node max-old-space-size is a heap ceiling, not allocated physical RAM; it does not cap native scrypt memory. No Auth/scrypt/session or heap-limit changes were made.

Choose only the required backend group, while retaining full as the compatibility default:

```powershell
# Only after resource stability/attestation/watchdog checks PASS and MySQL3309 is running:
.\qa\unified\qa.ps1 -Action start-backend -BackendProfile portal
# portal = Auth/User/Catalog/Order/Staff/Payment/Review/Gateway,8 listeners; Customer/Admin views.
# After stopping that owned backend and verifying its PID/ports have exited:
.\qa\unified\qa.ps1 -Action start-backend -BackendProfile staff
# staff = nativeAuth/nativeOrder/nativeStaff,3 listeners; Staff BFF views.
# full (default) = all11; required for a simultaneous cross-role workflow.
```

The QA backend records preflight and before/after each service into taskStorageRoot/logs/backend-startup-<runId>.jsonl: freeRAM/C/E, processRSS/heap/external memory, phase and service name only. These are observations around a startup phase, not proof of exclusive causation: other applications may change RAM concurrently. A failed startup/resource gate closes only the already opened owned services in reverse order. No fixture or database initialization is part of startup. Switching a profile restarts the existing in-memory portal sessions; relogin is expected, and this is not session-persistence acceptance.

For Chrome use one frontend and role at a time, with only one isolated page/context alive:

```powershell
# Example after the portal profile and resource gate are ready:
node .\qa\unified\frontend.mjs customer start
# In the controlling terminal:
$env:CLEANHOME_QA_BROWSER_ROLE='customer'
node .\qa\unified\service-cancellation-display.browser.mjs
node .\qa\unified\frontend.mjs customer stop
# Wait for the owned Customer PID/port to exit before starting Admin.
# Repeat with admin/portal, then staff/staff; keep MySQL/UUID/baseline unchanged.
```

The display script reuses the recorded verified reschedule/cancellation fixtures, checks the exact new UTC schedule/Vietnam wall time, Customer employee-identity/history redaction,375/390/768/1440 layout, keyboard and F5. Business requests are GET only; login remains an authenticated POST. It does not replay assignment/order/notification mutations. Every role's context is disposed before another page opens, including error paths. A single-role report is PARTIAL and cannot prove all three roles passed. Reports service-cancellation-display-<role>.json must be reviewed together with MySQL/restart evidence. Scope all remains available and sequential, but requires the appropriate full backend and frontends.

Build reuse: all587 public frontend inputs were checked against the existing508a90b75b74911b build. One expected mismatch is Next's generated customer next-env.d.ts: dev/types versus types references. The QA checker accepts only the exact known generated template with this difference; extra code, foreign imports, missing markers and other files still fail. Generated declarations, aliases and build outputs were not edited. Static validationPASS is not actual Next.js server/Chrome acceptance.

Current attempt:35 unit/guard testsPASS (15 orchestration/CDP mocks,20 resource/config checks),0FAIL/0SKIP. New backend-profile startup, per-service RAM measurements, browser and build remain NOT_RUN because C is below8.63GiB. Historical MySQL56REAL/18MOCK and other accepted evidence remain separate; the amount of RAM saved has not been measured. No automatic restart or baseline reset.


## QA storage on D - 25/11/2026

Reuse the existing `settings.taskStorageRoot`; this machine already uses
`D:/CleanHome_Unified_QA_Tasks/reschedule-20261124-c9982eb1`.
No new storage configuration file, Windows environment change or parallel runner is needed.

- `temp`, `cache/npm`, `logs`, `browser/<runId>` and `artifacts` are on D.
- The existing wrappers now share this policy, including the backend launcher,
  integration-test child, frontend, Chrome and resource watcher. Process-local
  environment changes in `qa.ps1` are restored even if a command fails.
- New test JSON/log/screenshots use `artifacts`. Historical evidence is retained
  on E; the reschedule evidence reader prefers D and falls back only if absent.
- `start-mysql` overrides only QA3309's temporary directory/error/stdout/stderr
  destinations on the next start (`temp/mysql`, `logs/mysql`). Its existing E
  defaults file, datadir, UUID and attestation remain unchanged. No MySQL process
  is restarted merely to apply this configuration. Redo/binlogs remain with E data.
- Source, Git, dependencies and `.next` stay on E. No junction is used to relocate
  build cache: keep the validated Next/Webpack build-reuse mechanism unchanged.
- Credentials, sessions, fixed baseline, process identity, fixture IDs, replay
  state, runtime pointer and readiness/resource control records stay on E.
  They are persistent safety inputs, not disposable artifacts.
- Startup checks reject junctions/symlinks and unexpected objects in task paths.
  No existing cache, browser profile, Android data or QA evidence is deleted.
- Stop commands remain usable when D is unavailable, using the existing E temp
  directory for the shutdown process only. Diagnostic write failure does not
  prevent an already requested owned shutdown. Personal browsers are untouched.

Safe checks below do not start MySQL, services or Chrome:

```powershell
.\qa\unified\qa.ps1 -Action storage-status
.\qa\unified\qa.ps1 -Action storage-check
```

Prepare the updated public runtime once before a future QA start; this copies
public source only, reuses installed dependencies and preserves old runtimes:

```powershell
node .\qa\unified\prepare-runtime.mjs
```

Run normal `qa.ps1`, `frontend.mjs` and acceptance commands afterwards. Keep the
existing fixed baseline/watchdog: C>8.63GiB, RAM>=3GiB and maximum C drop0.5GiB.
`storage-check` passing is not MySQL/Chrome acceptance and does not permit startup
while resource guards fail. No build/DB/browser was run for the path-only change.
Windows, VS Code/Codex, installed tools and personal browser profiles can still
write their own small OS/application data on C; QA does not alter their settings.
