# D0.1 — review source và kế hoạch commit

Nhánh `design/cleanhome-ui-20261220`, nền `0e36580ca1d8c6630a5efc08d6ea5e81f77508f7`, PR #17. Đây là kế hoạch trình owner duyệt; chưa stage, commit, push hoặc merge. Không chạy MySQL, Checkpoint C, seed, migration hay thay quyền trong D0.1.

**D0_READY_FOR_COMMIT_APPROVAL: YES.** Đây là mức sẵn sàng trình duyệt source/whitelist, chưa phải phê duyệt commit/push hoặc nghiệm thu production. [Quy tắc target/evidence và bảo toàn operator](CHECKPOINT_TOOLS.md).

## Kiểm kê và blocker

- Đã đối chiếu 230 paths gốc với snapshot D0 và bản sao SHA-256; cả 230 bản gốc được bảo toàn, không mất file.
- D0.1 có thêm 13 paths thay đổi đã xác định nguồn gốc: `.gitignore`, một regression test Catalog đã có trong HEAD, năm helper/fixture/test backend, hai test component frontend, hai helper/test executable và hai tài liệu mới. Không có file chưa rõ nguồn gốc.
- Tổng phạm vi review: **243 paths**. **239 READY_FOR_COMMIT**, **4 LOCAL_ONLY_PRESERVED**, **0 REVIEW_REQUIRED**.
- Git hiện hiển thị 240 paths: 169 modified/71 untracked; ba operator local được ignore chính xác nên không còn trong danh sách untracked. Một modified là generated next-env.d.ts được giữ local; whitelist còn 168 modified/71 untracked.
- **46/46 blocker cũ đã xử lý**: 43 file chuyển vào whitelist; ba operator chuyển LOCAL_ONLY_PRESERVED với bản gốc/checksum được giữ nguyên. Generated next-env.d.ts là file local bổ sung, không thuộc 46 held cũ.

Review tập trung vào nội dung diff và dependencies của từng file; file mới được đọc theo nội dung đầy đủ. Đã đối chiếu các nhánh transaction/COMMIT ACK, locking, pending operation, session, authorization/ownership, contract và lifecycle dùng chung. Tests và các thay đổi hook host được kiểm tra để giữ assertions; không thêm skip nhằm làm xanh test. Phạm vi này không thay thế review toàn bộ code nền hoặc nghiệm thu mọi flow production.

## Các sửa D0.1

1. Tách target, config renderer và access executor thuần khỏi operator máy owner. Profile phải có đủ host/port/UUID/schema/datadir và pin được review; không dùng default target hoặc fallback 3306/3309. Executor access attests target trước DCL và snapshot plan trước await; seed kiểm tra endpoint trước SQL, identity live và baseline trước BEGIN. Giữ nguyên pin approval lịch sử.
2. Unit/contract dùng fixture tổng hợp công khai, không import ba operator local hoặc đọc evidence của owner để PASS. Loader evidence thiếu file trả `PRIVATE_CHECKPOINT_EVIDENCE_REQUIRED`; không tạo receipt/PASS giả. Generator offline nhận profile/hash/output tường minh, không connect hoặc apply SQL.
3. Chrome dùng cấu hình hoặc discovery vị trí cài đặt có giới hạn; mysqldump bắt buộc cấu hình tường minh. Có test Windows path có khoảng trắng, drive-relative/root-relative, UNC, symlink, executable thiếu và không fallback khi explicit path sai. Không chạy executable hoặc backup trong D0.1. UC12 legacy 3306/cleanhome_staff_test vẫn là target test riêng theo contract cũ, không phải fallback của checkpoint 3310 và không thuộc quyền chạy A/B/C.
4. Sửa cleanup `release()`/`destroy()` ở Review, Admin write engine, basic Product Catalog transaction và Catalog receipt engine để không che COMMIT ACK hoặc lỗi nghiệp vụ đã rollback ACK. Regression đã tái hiện lỗi trước sửa; kiểm tra committed receipt, không rollback sau ACK và không tự gửi lại mutation.
5. Khôi phục đóng dialog/xóa preview sau import browser storage đã read-back thành công; giữ preview khi chưa xác minh được. Khôi phục lỗi khoảng ngày Admin, bỏ setter options xóa nhầm lỗi danh sách, fail closed nếu pending command storage không đọc được, ngăn setter sau unmount và vô hiệu hóa options cũ khi đổi đơn/lịch/reload. Khôi phục reset Review Staff theo query/retry. Chuẩn hóa năm bare CR trong Customer profile.
6. Tài liệu công khai dùng đường dẫn tương đối và tham chiếu UUID trong private profile; bỏ liên kết GitHub tới evidence bị ignore. Không đổi JSON review/journal/receipt lịch sử hoặc dùng kết quả C để chứng minh source D0.1.

Các thay đổi API production giữ method/DTO/error/role/ownership và policy gates hiện hữu. Các sửa locking của Checkpoint C được giữ: reference SELECT-only dùng FOR SHARE; aggregate/service/projection cần ghi vẫn khóa exclusive, không tăng GRANT. Dependency runtime Next vẫn **16.4.5**, không thêm runtime dependency trong D0.1; manifest/lockfile ESLint của snapshot được review cùng source đã sửa lint.

## Nhóm commit đề xuất

Các nhóm được áp dụng cộng dồn lên bản sao từ HEAD bằng danh sách file tường minh; không dùng Git index hoặc tạo commit để rehearsal.

| COMMIT GROUP | FILES | PURPOSE | DEPENDENCIES | TEST RESULT | RISK | READY |
| --- | ---: | --- | --- | --- | --- | --- |
| G01 | 50 | Backend validation, transaction cleanup, locking và regression; ESLint backend cùng manifest/lock | HEAD | Clean install đủ backend + ba Native package; lint PASS; backend 1.115 PASS/9 SKIP tại riêng G01 | Cao: transaction/least privilege | YES, chờ owner duyệt |
| G02 | 30 | Helper checkpoint portable, target/evidence guards, checker SQL offline, executable resolver và privacy ignore | G01 | Backend 1.160 PASS/9 SKIP; lint backend/root PASS; tools offline 8 PASS; không có evidence/operator private trong bản sao | Cao: operator phải có approval mới trước vận hành | YES, chờ owner duyệt |
| G03 | 139 | Shared core/UI, Customer/Admin/Staff, routes/fallbacks, test adapters và frontend lint/lock | G01 + G02 | Commerce 327 PASS; Staff 835 PASS/8 SKIP; lint, ba typecheck và ba build PASS sau source cuối | Cao: lifecycle/race nhiều website | YES, chờ owner duyệt |
| G04 | 20 | Báo cáo nghiệm thu lịch sử, giới hạn, hướng dẫn helper và whitelist này | G01 + G02 + G03 | Đối chiếu pin snapshot, privacy và liên kết nội bộ; không chứa raw receipt/private JSON | Vừa: tính chính xác provenance | YES, chờ owner duyệt |

G03 giữ cùng một commit vì frontend lint config phụ thuộc các sửa hook/state trên cả ba website và test host tương ứng. Tách riêng config hoặc shared snapshot trước các consumer sẽ tạo trạng thái lint/test không nhất quán. Không thay hành vi nghiệp vụ chỉ để chia commit.

Message đề xuất theo thứ tự:

1. `fix: preserve transaction outcomes and validate backend contracts`
2. `refactor: make checkpoint helpers portable and fail closed`
3. `fix: stabilize shared UI state across CleanHome websites`
4. `docs: record checkpoint provenance and safe commit plan`

## File được giữ local

| FILE | VAI TRÒ / LÝ DO | BẢO TOÀN / CLEAN CHECKOUT |
| --- | --- | --- |
| `backend/scripts/local-mysql-checkpoint-a.mjs` | Operator A một lần, gắn máy và approval lịch sử | Giữ nguyên file gốc và bản sao/checksum ngoài Git; không phải setup tool chung |
| `backend/scripts/local-mysql-checkpoint-b.mjs` | Operator B một lần, DCL và credential DPAPI | Giữ nguyên file gốc và bản sao/checksum; không chạy lại hoặc chuyển credential vào Git |
| `backend/scripts/local-mysql-checkpoint-c.mjs` | Operator C một lần, journal/receipt/source pin và recovery đã duyệt | Giữ nguyên file gốc và bản sao/checksum; không replay C01–C12 |
| `frontend/apps/customer/next-env.d.ts` | Chỉ thay đổi import type do Next sinh từ dev sang production; file nền đã tracked | Giữ working copy, không stage phần generated diff. Bản sao clean dùng file từ HEAD và Next tự sinh metadata khi build; ba build/typecheck đã PASS |

Bản source gốc và manifest SHA-256 nằm trong `backend/.test-artifacts/d01-preserved/source` và `manifest.json`, ngoài Git. Bản source cuối và manifest review cũng được bảo toàn trong cùng boundary artifact. Không xóa/stash/reset hoặc di chuyển source gốc. Clean checkout đã chạy lint/test/build khi không có ba operator, `backend/.private` hoặc evidence full-completion; không thiếu dependency cho kiểm chứng thông thường. Muốn vận hành lại database là công việc riêng cần approval mới.

Tất cả credential/DPAPI/RSA/HMAC/session key, `.env` thật, datadir/dump/backup, log/screenshot/Chrome profile, `.test-artifacts`, node_modules/.next/dist đều ngoài whitelist. Rule ignore cũng bảo vệ tên nhầm `backend.private`. Không ignore cả thư mục source để che thay đổi.

## Kiểm thử và provenance

| KIỂM TRA | KẾT QUẢ / GIỚI HẠN |
| --- | --- |
| Backend Portal/unit/contract | 1.169 tests: **1.160 PASS, 0 FAIL, 9 SKIP**; kết quả trên bản sao clean sau G02 |
| Commerce/component/contracts | **327 PASS, 0 FAIL, 0 SKIP** sau source cuối |
| Staff frontend/BFF | 843 tests: **835 PASS, 0 FAIL, 8 SKIP**; không opt-in integration thật |
| Native Auth | **46 PASS**, theo script unit; không chạy test MySQL/live |
| Native Order | **110 PASS**, gồm 98 unit và 12 UC12 QA-data offline; không ghi MySQL |
| Native Staff | **186 PASS**, theo script unit; không chạy test seeded/MySQL/HTTP thật |
| DB checker/executable resolver | **8 PASS**, không kết nối database hoặc chạy executable |
| ESLint | Backend, frontend và root tools **0 lỗi/0 cảnh báo** |
| Typecheck / production build | Customer, Staff, Admin **3/3 PASS**, Next 16.4.5, TypeScript build errors không bị bỏ qua |
| Clean install | `npm ci --ignore-scripts` từ lockfile trong bản sao riêng: backend, frontend, Native Auth/Order/Staff PASS; không đổi dependencies của workspace chính |
| Diff / privacy | `git diff --check` PASS; signature/path scan phạm vi whitelist không tìm thấy secret/path owner hoặc artifact private; không bảo đảm tuyệt đối bằng quét mẫu |
| Source pins C | **13/13 khớp snapshot gốc**; năm file current khác pin lịch sử do D0.1, được liệt kê trong manifest local. Không sửa JSON/hash cũ để che drift, không chạy C trên source mới |
| MySQL / role E2E thật | **KHÔNG CHẠY trong D0.1**; không query, khởi động instance, reseed/replay, áp dụng 010/011/012 hoặc thay quyền. 73 hàng/30 bảng là baseline cuối đã nghiệm thu C, không đếm lại ở lượt source freeze |
| npm audit | Không chạy lại registry advisory audit; số 0 của lượt 20/12 là evidence lịch sử, không phải chứng nhận hiện tại |

Các log lệnh, kết quả rehearsal, hash từng file và mapping 46 blocker được giữ local trong `backend/.test-artifacts/d01-preserved`. Lượt cài thử đầu thiếu npm cache, và lần đầu chạy backend trong bản sao chưa cài Native packages nên thiếu cors; đã cài đúng lockfiles/package riêng và chạy lại đạt, không thêm dependency hoặc sửa test để che lỗi môi trường. Không cộng các suite thành một tổng duy nhất vì có phạm vi trùng nhau.

## Checklist và điểm phê duyệt

| MỤC | TRẠNG THÁI | BẰNG CHỨNG / PHẦN CÒN LẠI |
| --- | --- | --- |
| Đúng phạm vi/source preservation | PASS | Đủ 243 paths phân loại; 230 snapshot gốc/checksum không drift |
| Không hồi quy trong kiểm chứng đã chạy | PASS | Các suite, lint/typecheck/build ở trên; SKIP được giữ riêng |
| API contract | PASS cho diff tương thích và unit/contract | Không đổi endpoint/DTO/policy; không tuyên bố mọi integration mới VERIFIED |
| Database | PASS về tuân thủ phạm vi | Không ghi/khởi động MySQL; live metadata/count D0.1 NOT_VERIFIED theo yêu cầu |
| Security/reliability | PASS cho thay đổi đã review/test | Target/ownership/least privilege/pending/COMMIT guards giữ nguyên hoặc tăng kiểm tra; production security/recovery rộng hơn chưa nghiệm thu |
| Evidence | PASS | Pin snapshot và private boundary được giữ; không có PASS thật giả tạo từ unit doubles |
| Git | PASS | Index rỗng, HEAD/branch giữ nguyên, không commit/push/merge/force/reset/clean/stash |
| Handoff | PASS, chờ approval | Whitelist hash pin và bốn nhóm sẵn sàng để owner duyệt |

Owner cần duyệt **toàn bộ whitelist 239 file, thứ tự bốn nhóm và bốn ngoại lệ local** trước staging/commit/push. Owner Customer/Auth/Payment (Thưởng), Admin/Catalog (Trung), Staff/BFF (Tùng) vẫn cần review các miền liên quan theo BACKEND_TEAM_RULES trước merge. Không tự merge PR #17 hoặc main.

Whitelist máy đọc: `backend/.test-artifacts/d01-preserved/final-whitelist.json`; từng file có SHA-256 nội dung working copy, nhóm, module, lý do và trạng thái review. Manifest đầy đủ có cả bốn file local; whitelist chỉ chứa READY_FOR_COMMIT. `approved=false`, `stagingPerformed=false`. Nếu HEAD, file list hoặc hash khác tại lúc duyệt/stage thì dừng để đối chiếu, không tự mở rộng danh sách.

Những phần chưa nghiệm thu production tiếp tục theo [ma trận chức năng](FEATURE_ACCEPTANCE_MATRIX.md): toàn bộ role E2E/UI CRUD/a11y, live unknown-COMMIT/restore, Native renewal, proposal 010/011/012, provider/refund/payout/deployment. ESLint D0.1 đã PASS; MySQL/E2E thật trên source D0.1 chưa được chạy. Các giới hạn này không phải approval cho thao tác database hoặc phát hành.

## Whitelist theo file

Danh sách dưới là tập được trình duyệt; chưa có thao tác stage. Hash tương ứng được khóa trong whitelist local nêu trên.

<!-- D01_FILE_WHITELIST -->

| GROUP | FILE | MODULE |
| --- | --- | --- |
| G02 | [.gitignore](../.gitignore) | Database tooling |
| G01 | [backend/auth-service/src/service.js](../backend/auth-service/src/service.js) | Auth/session, Backend/API |
| G01 | [backend/eslint.config.mjs](../backend/eslint.config.mjs) | Backend/API |
| G01 | [backend/order-service/scripts/uc12-qa-data.mjs](../backend/order-service/scripts/uc12-qa-data.mjs) | Database tooling, Backend/API |
| G01 | [backend/order-service/src/product-delivery-contract.js](../backend/order-service/src/product-delivery-contract.js) | Backend/API |
| G01 | [backend/order-service/src/product-delivery-repository.js](../backend/order-service/src/product-delivery-repository.js) | Backend/API |
| G01 | [backend/order-service/src/product-delivery-routes.js](../backend/order-service/src/product-delivery-routes.js) | Backend/API |
| G01 | [backend/order-service/src/product-delivery-schema.js](../backend/order-service/src/product-delivery-schema.js) | Backend/API |
| G01 | [backend/order-service/src/repository.portal.js](../backend/order-service/src/repository.portal.js) | Backend/API |
| G01 | [backend/order-service/src/runtime.js](../backend/order-service/src/runtime.js) | Backend/API |
| G01 | [backend/order-service/src/server.js](../backend/order-service/src/server.js) | Backend/API |
| G01 | [backend/order-service/src/staffing-planner.js](../backend/order-service/src/staffing-planner.js) | Payment/recovery/locking, Backend/API |
| G01 | [backend/order-service/test/recovery.integration.test.js](../backend/order-service/test/recovery.integration.test.js) | Tests, Backend/API |
| G01 | [backend/package-lock.json](../backend/package-lock.json) | Backend/API |
| G01 | [backend/package.json](../backend/package.json) | Backend/API |
| G01 | [backend/payment-service/src/payment-v2-config.js](../backend/payment-service/src/payment-v2-config.js) | Payment/recovery/locking, Backend/API |
| G01 | [backend/payment-service/src/payment-v2-preflight.js](../backend/payment-service/src/payment-v2-preflight.js) | Payment/recovery/locking, Backend/API |
| G01 | [backend/payment-service/src/vnpay-sandbox.js](../backend/payment-service/src/vnpay-sandbox.js) | Payment/recovery/locking, Backend/API |
| G01 | [backend/review-service/src/moderation.js](../backend/review-service/src/moderation.js) | Backend/API |
| G01 | [backend/review-service/src/repository.js](../backend/review-service/src/repository.js) | Payment/recovery/locking, Backend/API |
| G02 | [backend/scripts/checkpoint-access.mjs](../backend/scripts/checkpoint-access.mjs) | Database tooling, Backend/API |
| G02 | [backend/scripts/checkpoint-configuration.mjs](../backend/scripts/checkpoint-configuration.mjs) | Database tooling, Backend/API |
| G02 | [backend/scripts/checkpoint-target.mjs](../backend/scripts/checkpoint-target.mjs) | Database tooling, Backend/API |
| G02 | [backend/scripts/local-completion-acceptance.mjs](../backend/scripts/local-completion-acceptance.mjs) | Database tooling, Backend/API |
| G02 | [backend/scripts/local-completion-app-process.mjs](../backend/scripts/local-completion-app-process.mjs) | Database tooling, Backend/API |
| G02 | [backend/scripts/local-completion-browser.mjs](../backend/scripts/local-completion-browser.mjs) | Database tooling, Backend/API |
| G02 | [backend/scripts/local-completion-continuation.mjs](../backend/scripts/local-completion-continuation.mjs) | Database tooling, Backend/API |
| G02 | [backend/scripts/local-completion-fixture-plan.mjs](../backend/scripts/local-completion-fixture-plan.mjs) | Database tooling, Backend/API |
| G02 | [backend/scripts/local-completion-runtime.mjs](../backend/scripts/local-completion-runtime.mjs) | Database tooling, Backend/API |
| G02 | [backend/scripts/local-completion-seed-transaction.mjs](../backend/scripts/local-completion-seed-transaction.mjs) | Database tooling, Backend/API |
| G02 | [backend/scripts/local-completion-service-resume.mjs](../backend/scripts/local-completion-service-resume.mjs) | Database tooling, Backend/API |
| G02 | [backend/scripts/local-completion-staff-resume.mjs](../backend/scripts/local-completion-staff-resume.mjs) | Database tooling, Backend/API |
| G02 | [backend/scripts/local-mysql-access-plan.mjs](../backend/scripts/local-mysql-access-plan.mjs) | Database tooling, Backend/API |
| G01 | [backend/scripts/product-fixtures.js](../backend/scripts/product-fixtures.js) | Backend/API |
| G01 | [backend/service-service/src/admin-services.js](../backend/service-service/src/admin-services.js) | Backend/API |
| G01 | [backend/service-service/src/catalog-write-contract.js](../backend/service-service/src/catalog-write-contract.js) | Payment/recovery/locking, Backend/API |
| G01 | [backend/service-service/src/product-repository.js](../backend/service-service/src/product-repository.js) | Payment/recovery/locking, Backend/API |
| G01 | [backend/service-service/src/product-validation.js](../backend/service-service/src/product-validation.js) | Backend/API |
| G01 | [backend/service-service/src/repository.js](../backend/service-service/src/repository.js) | Backend/API |
| G01 | [backend/service-service/test/admin-products.test.js](../backend/service-service/test/admin-products.test.js) | Tests, Backend/API |
| G01 | [backend/shared/admin-write.js](../backend/shared/admin-write.js) | Payment/recovery/locking, Backend/API |
| G01 | [backend/shared/validation.js](../backend/shared/validation.js) | Backend/API |
| G01 | [backend/tests/admin-crud.test.js](../backend/tests/admin-crud.test.js) | Tests, Backend/API |
| G01 | [backend/tests/admin-customer-compat.test.js](../backend/tests/admin-customer-compat.test.js) | Tests, Backend/API |
| G01 | [backend/tests/admin-review-moderation.test.js](../backend/tests/admin-review-moderation.test.js) | Tests, Backend/API |
| G01 | [backend/tests/admin-write-engine.test.js](../backend/tests/admin-write-engine.test.js) | Tests, Payment/recovery/locking, Backend/API |
| G01 | [backend/tests/catalog-write-contract.test.js](../backend/tests/catalog-write-contract.test.js) | Tests, Payment/recovery/locking, Backend/API |
| G01 | [backend/tests/catalog-write-schema.test.js](../backend/tests/catalog-write-schema.test.js) | Tests, Backend/API |
| G02 | [backend/tests/checkpoint-target.test.js](../backend/tests/checkpoint-target.test.js) | Tests, Database tooling, Backend/API |
| G01 | [backend/tests/customer-browser.mysql.mjs](../backend/tests/customer-browser.mysql.mjs) | Tests, Backend/API |
| G01 | [backend/tests/customer-web-data.browser.mjs](../backend/tests/customer-web-data.browser.mjs) | Tests, Backend/API |
| G01 | [backend/tests/customer-web-data.test.js](../backend/tests/customer-web-data.test.js) | Tests, Backend/API |
| G01 | [backend/tests/domain-integrity.test.js](../backend/tests/domain-integrity.test.js) | Tests, Backend/API |
| G02 | [backend/tests/fixtures/checkpoint-target.mjs](../backend/tests/fixtures/checkpoint-target.mjs) | Tests, Database tooling, Backend/API |
| G02 | [backend/tests/local-completion-acceptance.test.js](../backend/tests/local-completion-acceptance.test.js) | Tests, Database tooling, Backend/API |
| G02 | [backend/tests/local-completion-continuation.test.js](../backend/tests/local-completion-continuation.test.js) | Tests, Database tooling, Backend/API |
| G02 | [backend/tests/local-completion-fixture-plan.test.js](../backend/tests/local-completion-fixture-plan.test.js) | Tests, Database tooling, Backend/API |
| G02 | [backend/tests/local-completion-runtime.test.js](../backend/tests/local-completion-runtime.test.js) | Tests, Database tooling, Backend/API |
| G02 | [backend/tests/local-completion-seed-transaction.test.js](../backend/tests/local-completion-seed-transaction.test.js) | Tests, Database tooling, Backend/API |
| G02 | [backend/tests/local-completion-service-resume.test.js](../backend/tests/local-completion-service-resume.test.js) | Tests, Database tooling, Backend/API |
| G02 | [backend/tests/local-completion-staff-resume.test.js](../backend/tests/local-completion-staff-resume.test.js) | Tests, Database tooling, Backend/API |
| G02 | [backend/tests/local-mysql-access-plan.test.js](../backend/tests/local-mysql-access-plan.test.js) | Tests, Database tooling, Backend/API |
| G02 | [backend/tests/local-mysql-checkpoint-a.test.js](../backend/tests/local-mysql-checkpoint-a.test.js) | Tests, Database tooling, Backend/API |
| G02 | [backend/tests/local-mysql-checkpoint-b.test.js](../backend/tests/local-mysql-checkpoint-b.test.js) | Tests, Database tooling, Backend/API |
| G01 | [backend/tests/order-admin-readonly-locks.test.js](../backend/tests/order-admin-readonly-locks.test.js) | Tests, Payment/recovery/locking, Backend/API |
| G01 | [backend/tests/payment-order-consistency.test.js](../backend/tests/payment-order-consistency.test.js) | Tests, Payment/recovery/locking, Backend/API |
| G01 | [backend/tests/payment-v2-http.test.js](../backend/tests/payment-v2-http.test.js) | Tests, Payment/recovery/locking, Backend/API |
| G01 | [backend/tests/product-fulfillment-memory.js](../backend/tests/product-fulfillment-memory.js) | Tests, Backend/API |
| G01 | [backend/tests/products-browser.mysql.mjs](../backend/tests/products-browser.mysql.mjs) | Tests, Backend/API |
| G01 | [backend/tests/service-cancellation.test.js](../backend/tests/service-cancellation.test.js) | Tests, Backend/API |
| G01 | [backend/tests/staffing-planner.test.js](../backend/tests/staffing-planner.test.js) | Tests, Payment/recovery/locking, Backend/API |
| G01 | [backend/tests/staffing-replacement.test.js](../backend/tests/staffing-replacement.test.js) | Tests, Payment/recovery/locking, Backend/API |
| G01 | [backend/tests/staffing-reschedule.test.js](../backend/tests/staffing-reschedule.test.js) | Tests, Payment/recovery/locking, Backend/API |
| G01 | [backend/tests/text-controls.test.js](../backend/tests/text-controls.test.js) | Tests, Backend/API |
| G01 | [backend/user-service/src/customer-address.js](../backend/user-service/src/customer-address.js) | Backend/API |
| G01 | [backend/user-service/src/employee-workload-admin.js](../backend/user-service/src/employee-workload-admin.js) | Backend/API |
| G04 | [docs/CHECKPOINT_A_EXECUTION.md](../docs/CHECKPOINT_A_EXECUTION.md) | Documentation |
| G04 | [docs/CHECKPOINT_A_PREFLIGHT.md](../docs/CHECKPOINT_A_PREFLIGHT.md) | Documentation |
| G04 | [docs/CHECKPOINT_B_ACCESS_PLAN.md](../docs/CHECKPOINT_B_ACCESS_PLAN.md) | Documentation |
| G04 | [docs/CHECKPOINT_B_EXECUTION.md](../docs/CHECKPOINT_B_EXECUTION.md) | Documentation |
| G04 | [docs/CHECKPOINT_C_CONTINUATION_PLAN.md](../docs/CHECKPOINT_C_CONTINUATION_PLAN.md) | Documentation |
| G04 | [docs/CHECKPOINT_C_EXECUTION.md](../docs/CHECKPOINT_C_EXECUTION.md) | Documentation |
| G04 | [docs/CHECKPOINT_C_FINAL_ACCEPTANCE.md](../docs/CHECKPOINT_C_FINAL_ACCEPTANCE.md) | Documentation |
| G04 | [docs/CHECKPOINT_C_FIXTURE_PLAN.md](../docs/CHECKPOINT_C_FIXTURE_PLAN.md) | Documentation |
| G04 | [docs/CHECKPOINT_C_PREFLIGHT.md](../docs/CHECKPOINT_C_PREFLIGHT.md) | Documentation |
| G04 | [docs/CHECKPOINT_C_SERVICE_RESUME_PLAN.md](../docs/CHECKPOINT_C_SERVICE_RESUME_PLAN.md) | Documentation |
| G04 | [docs/CHECKPOINT_C_STAFF_RESUME_PLAN.md](../docs/CHECKPOINT_C_STAFF_RESUME_PLAN.md) | Documentation |
| G04 | [docs/CHECKPOINT_TOOLS.md](../docs/CHECKPOINT_TOOLS.md) | Documentation |
| G04 | [docs/D01_COMMIT_PLAN.md](../docs/D01_COMMIT_PLAN.md) | Documentation |
| G04 | [docs/FEATURE_ACCEPTANCE_MATRIX.md](../docs/FEATURE_ACCEPTANCE_MATRIX.md) | Documentation |
| G04 | [docs/FULL_COMPLETION_CHANGED_FILES.md](../docs/FULL_COMPLETION_CHANGED_FILES.md) | Documentation |
| G04 | [docs/FULL_COMPLETION_OPERATIONS.md](../docs/FULL_COMPLETION_OPERATIONS.md) | Documentation |
| G04 | [docs/FULL_COMPLETION_REPORT.md](../docs/FULL_COMPLETION_REPORT.md) | Documentation |
| G04 | [docs/LOCAL_DATABASE_APPROVAL_PLAN.md](../docs/LOCAL_DATABASE_APPROVAL_PLAN.md) | Documentation |
| G04 | [docs/NATIVE_AUTH_RENEWAL_GAP.md](../docs/NATIVE_AUTH_RENEWAL_GAP.md) | Documentation |
| G04 | [docs/PROPOSAL_010_011_012_REVIEW_PLAN.md](../docs/PROPOSAL_010_011_012_REVIEW_PLAN.md) | Documentation |
| G03 | [frontend/apps/admin/app/[[...slug]]/page.tsx](../frontend/apps/admin/app/[[...slug]]/page.tsx) | Admin |
| G03 | [frontend/apps/admin/app/error.tsx](../frontend/apps/admin/app/error.tsx) | Admin |
| G03 | [frontend/apps/admin/app/global-error.tsx](../frontend/apps/admin/app/global-error.tsx) | Admin |
| G03 | [frontend/apps/admin/app/not-found.tsx](../frontend/apps/admin/app/not-found.tsx) | Admin |
| G03 | [frontend/apps/customer/app/[[...slug]]/page.tsx](../frontend/apps/customer/app/[[...slug]]/page.tsx) | Customer |
| G03 | [frontend/apps/customer/app/admin/[[...slug]]/page.tsx](../frontend/apps/customer/app/admin/[[...slug]]/page.tsx) | Customer |
| G03 | [frontend/apps/customer/app/error.tsx](../frontend/apps/customer/app/error.tsx) | Customer |
| G03 | [frontend/apps/customer/app/global-error.tsx](../frontend/apps/customer/app/global-error.tsx) | Customer |
| G03 | [frontend/apps/customer/app/not-found.tsx](../frontend/apps/customer/app/not-found.tsx) | Customer |
| G03 | [frontend/apps/customer/app/staff/[[...slug]]/page.tsx](../frontend/apps/customer/app/staff/[[...slug]]/page.tsx) | Customer |
| G03 | [frontend/apps/staff/app/[[...slug]]/page.tsx](../frontend/apps/staff/app/[[...slug]]/page.tsx) | Staff |
| G03 | [frontend/apps/staff/app/error.tsx](../frontend/apps/staff/app/error.tsx) | Staff |
| G03 | [frontend/apps/staff/app/global-error.tsx](../frontend/apps/staff/app/global-error.tsx) | Staff |
| G03 | [frontend/apps/staff/app/not-found.tsx](../frontend/apps/staff/app/not-found.tsx) | Staff |
| G03 | [frontend/apps/staff/lib/server/auth-core.mjs](../frontend/apps/staff/lib/server/auth-core.mjs) | Auth/session, Staff |
| G03 | [frontend/apps/staff/lib/server/maps-config.mjs](../frontend/apps/staff/lib/server/maps-config.mjs) | Staff |
| G03 | [frontend/apps/staff/lib/server/support-chat-config.mjs](../frontend/apps/staff/lib/server/support-chat-config.mjs) | Staff |
| G03 | [frontend/apps/staff/lib/server/support-chat-provider.mjs](../frontend/apps/staff/lib/server/support-chat-provider.mjs) | Staff |
| G03 | [frontend/apps/staff/scripts/uc12-qa/backup.mjs](../frontend/apps/staff/scripts/uc12-qa/backup.mjs) | Database tooling, Staff |
| G03 | [frontend/apps/staff/scripts/uc12-qa/browser.mjs](../frontend/apps/staff/scripts/uc12-qa/browser.mjs) | Database tooling, Staff |
| G03 | [frontend/apps/staff/scripts/uc12-qa/run.mjs](../frontend/apps/staff/scripts/uc12-qa/run.mjs) | Database tooling, Staff |
| G03 | [frontend/apps/staff/scripts/uc12-qa/runtime.mjs](../frontend/apps/staff/scripts/uc12-qa/runtime.mjs) | Database tooling, Staff |
| G03 | [frontend/apps/staff/test/auth-browser.integration.mjs](../frontend/apps/staff/test/auth-browser.integration.mjs) | Tests, Auth/session, Staff |
| G03 | [frontend/apps/staff/test/auth-form-browser.integration.mjs](../frontend/apps/staff/test/auth-form-browser.integration.mjs) | Tests, Auth/session, Staff |
| G03 | [frontend/apps/staff/test/auth-http.test.mjs](../frontend/apps/staff/test/auth-http.test.mjs) | Tests, Auth/session, Staff |
| G03 | [frontend/apps/staff/test/auth-lifecycle.integration.test.mjs](../frontend/apps/staff/test/auth-lifecycle.integration.test.mjs) | Tests, Auth/session, Staff |
| G03 | [frontend/apps/staff/test/job-detail-browser.integration.mjs](../frontend/apps/staff/test/job-detail-browser.integration.mjs) | Tests, Staff |
| G03 | [frontend/apps/staff/test/job-detail-ui.test.mjs](../frontend/apps/staff/test/job-detail-ui.test.mjs) | Tests, Staff |
| G03 | [frontend/apps/staff/test/jobs-browser.integration.mjs](../frontend/apps/staff/test/jobs-browser.integration.mjs) | Tests, Staff |
| G03 | [frontend/apps/staff/test/jobs-lifecycle.integration.test.mjs](../frontend/apps/staff/test/jobs-lifecycle.integration.test.mjs) | Tests, Staff |
| G03 | [frontend/apps/staff/test/maps.test.mjs](../frontend/apps/staff/test/maps.test.mjs) | Tests, Staff |
| G03 | [frontend/apps/staff/test/product-delivery-http.test.mjs](../frontend/apps/staff/test/product-delivery-http.test.mjs) | Tests, Staff |
| G03 | [frontend/apps/staff/test/reviews-ui.test.mjs](../frontend/apps/staff/test/reviews-ui.test.mjs) | Tests, Staff |
| G03 | [frontend/apps/staff/test/schedule-browser.integration.mjs](../frontend/apps/staff/test/schedule-browser.integration.mjs) | Tests, Staff |
| G03 | [frontend/apps/staff/test/staff-modules.browser.mjs](../frontend/apps/staff/test/staff-modules.browser.mjs) | Tests, Staff |
| G03 | [frontend/apps/staff/test/staff-navigation.browser.mjs](../frontend/apps/staff/test/staff-navigation.browser.mjs) | Tests, Staff |
| G03 | [frontend/apps/staff/test/staff-real-readonly.browser.mjs](../frontend/apps/staff/test/staff-real-readonly.browser.mjs) | Tests, Staff |
| G03 | [frontend/apps/staff/test/status-browser.integration.mjs](../frontend/apps/staff/test/status-browser.integration.mjs) | Tests, Staff |
| G03 | [frontend/apps/staff/test/support-conversation.test.mjs](../frontend/apps/staff/test/support-conversation.test.mjs) | Tests, Staff |
| G03 | [frontend/apps/staff/test/support-demo-ui.test.mjs](../frontend/apps/staff/test/support-demo-ui.test.mjs) | Tests, Staff |
| G03 | [frontend/apps/staff/test/team.test.mjs](../frontend/apps/staff/test/team.test.mjs) | Tests, Staff |
| G03 | [frontend/eslint.config.mjs](../frontend/eslint.config.mjs) | Shared UI/core |
| G03 | [frontend/package-lock.json](../frontend/package-lock.json) | Shared UI/core |
| G03 | [frontend/package.json](../frontend/package.json) | Shared UI/core |
| G03 | [frontend/packages/core/src/product-commerce.ts](../frontend/packages/core/src/product-commerce.ts) | Shared UI/core |
| G03 | [frontend/packages/core/src/store.ts](../frontend/packages/core/src/store.ts) | Shared UI/core |
| G03 | [frontend/packages/core/src/text-controls.mjs](../frontend/packages/core/src/text-controls.mjs) | Shared UI/core |
| G03 | [frontend/packages/ui/src/common.tsx](../frontend/packages/ui/src/common.tsx) | Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-accounts.tsx](../frontend/packages/ui/src/components/admin/admin-accounts.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-api-overview.tsx](../frontend/packages/ui/src/components/admin/admin-api-overview.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-assignment.tsx](../frontend/packages/ui/src/components/admin/admin-assignment.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-booking-queue.tsx](../frontend/packages/ui/src/components/admin/admin-booking-queue.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-bookings.tsx](../frontend/packages/ui/src/components/admin/admin-bookings.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-calendar-remote.tsx](../frontend/packages/ui/src/components/admin/admin-calendar-remote.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-catalog-command.tsx](../frontend/packages/ui/src/components/admin/admin-catalog-command.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-directory-actions.tsx](../frontend/packages/ui/src/components/admin/admin-directory-actions.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-directory-remote.tsx](../frontend/packages/ui/src/components/admin/admin-directory-remote.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-layout.tsx](../frontend/packages/ui/src/components/admin/admin-layout.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-order-detail.tsx](../frontend/packages/ui/src/components/admin/admin-order-detail.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-payment-ledger.tsx](../frontend/packages/ui/src/components/admin/admin-payment-ledger.tsx) | Payment/recovery/locking, Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-payments.tsx](../frontend/packages/ui/src/components/admin/admin-payments.tsx) | Payment/recovery/locking, Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-product-delivery.tsx](../frontend/packages/ui/src/components/admin/admin-product-delivery.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-product-fulfillment.tsx](../frontend/packages/ui/src/components/admin/admin-product-fulfillment.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-product-orders.tsx](../frontend/packages/ui/src/components/admin/admin-product-orders.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-products.tsx](../frontend/packages/ui/src/components/admin/admin-products.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-reports.tsx](../frontend/packages/ui/src/components/admin/admin-reports.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-reviews.tsx](../frontend/packages/ui/src/components/admin/admin-reviews.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-services.tsx](../frontend/packages/ui/src/components/admin/admin-services.tsx) | Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/admin/admin-staffing-plan.tsx](../frontend/packages/ui/src/components/admin/admin-staffing-plan.tsx) | Payment/recovery/locking, Admin, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/customer/checkout-payment.tsx](../frontend/packages/ui/src/components/customer/checkout-payment.tsx) | Payment/recovery/locking, Customer, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/customer/customer-address-mvp.tsx](../frontend/packages/ui/src/components/customer/customer-address-mvp.tsx) | Customer, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/customer/customer-auth.tsx](../frontend/packages/ui/src/components/customer/customer-auth.tsx) | Auth/session, Customer, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/customer/customer-booking.tsx](../frontend/packages/ui/src/components/customer/customer-booking.tsx) | Customer, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/customer/customer-order-detail.tsx](../frontend/packages/ui/src/components/customer/customer-order-detail.tsx) | Customer, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/customer/customer-orders.tsx](../frontend/packages/ui/src/components/customer/customer-orders.tsx) | Customer, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/customer/customer-profile.tsx](../frontend/packages/ui/src/components/customer/customer-profile.tsx) | Customer, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/customer/home-sections.tsx](../frontend/packages/ui/src/components/customer/home-sections.tsx) | Customer, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/customer/payment-ledger-panel.tsx](../frontend/packages/ui/src/components/customer/payment-ledger-panel.tsx) | Payment/recovery/locking, Customer, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/customer/product-pages.tsx](../frontend/packages/ui/src/components/customer/product-pages.tsx) | Customer, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/customer/service-catalog.tsx](../frontend/packages/ui/src/components/customer/service-catalog.tsx) | Customer, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/customer/site-header.tsx](../frontend/packages/ui/src/components/customer/site-header.tsx) | Customer, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/shared/application-fallback.tsx](../frontend/packages/ui/src/components/shared/application-fallback.tsx) | Shared UI/core |
| G03 | [frontend/packages/ui/src/components/shared/data-setup.tsx](../frontend/packages/ui/src/components/shared/data-setup.tsx) | Shared UI/core |
| G03 | [frontend/packages/ui/src/components/shared/google-branch-map.tsx](../frontend/packages/ui/src/components/shared/google-branch-map.tsx) | Shared UI/core |
| G03 | [frontend/packages/ui/src/components/shared/service-cancellation-card.tsx](../frontend/packages/ui/src/components/shared/service-cancellation-card.tsx) | Shared UI/core |
| G03 | [frontend/packages/ui/src/components/shared/use-browser-snapshot.ts](../frontend/packages/ui/src/components/shared/use-browser-snapshot.ts) | Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-account-settings.tsx](../frontend/packages/ui/src/components/staff/staff-account-settings.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-achievements-demo-adapter.ts](../frontend/packages/ui/src/components/staff/staff-achievements-demo-adapter.ts) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-achievements.tsx](../frontend/packages/ui/src/components/staff/staff-achievements.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-areas-demo-adapter.ts](../frontend/packages/ui/src/components/staff/staff-areas-demo-adapter.ts) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-areas-remote.tsx](../frontend/packages/ui/src/components/staff/staff-areas-remote.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-areas.tsx](../frontend/packages/ui/src/components/staff/staff-areas.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-auth-portal.tsx](../frontend/packages/ui/src/components/staff/staff-auth-portal.tsx) | Auth/session, Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-auth-session.tsx](../frontend/packages/ui/src/components/staff/staff-auth-session.tsx) | Auth/session, Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-branch-map.tsx](../frontend/packages/ui/src/components/staff/staff-branch-map.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-history-remote.tsx](../frontend/packages/ui/src/components/staff/staff-history-remote.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-income-remote.tsx](../frontend/packages/ui/src/components/staff/staff-income-remote.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-job-detail-remote.tsx](../frontend/packages/ui/src/components/staff/staff-job-detail-remote.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-job-detail.tsx](../frontend/packages/ui/src/components/staff/staff-job-detail.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-job-status.tsx](../frontend/packages/ui/src/components/staff/staff-job-status.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-jobs-remote.tsx](../frontend/packages/ui/src/components/staff/staff-jobs-remote.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-jobs.tsx](../frontend/packages/ui/src/components/staff/staff-jobs.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-layout.tsx](../frontend/packages/ui/src/components/staff/staff-layout.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-notifications-demo.tsx](../frontend/packages/ui/src/components/staff/staff-notifications-demo.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-notifications-remote.tsx](../frontend/packages/ui/src/components/staff/staff-notifications-remote.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-performance-remote.tsx](../frontend/packages/ui/src/components/staff/staff-performance-remote.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-product-deliveries.tsx](../frontend/packages/ui/src/components/staff/staff-product-deliveries.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-profile-demo.tsx](../frontend/packages/ui/src/components/staff/staff-profile-demo.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-profile-service.ts](../frontend/packages/ui/src/components/staff/staff-profile-service.ts) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-profile.tsx](../frontend/packages/ui/src/components/staff/staff-profile.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-reviews-contract.mjs](../frontend/packages/ui/src/components/staff/staff-reviews-contract.mjs) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-reviews-remote.tsx](../frontend/packages/ui/src/components/staff/staff-reviews-remote.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-schedule-remote.tsx](../frontend/packages/ui/src/components/staff/staff-schedule-remote.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-settings.tsx](../frontend/packages/ui/src/components/staff/staff-settings.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-support-assistant.tsx](../frontend/packages/ui/src/components/staff/staff-support-assistant.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-support-chat.tsx](../frontend/packages/ui/src/components/staff/staff-support-chat.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-support-conversation.mjs](../frontend/packages/ui/src/components/staff/staff-support-conversation.mjs) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-support-knowledge.tsx](../frontend/packages/ui/src/components/staff/staff-support-knowledge.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-support-widget.tsx](../frontend/packages/ui/src/components/staff/staff-support-widget.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-support.tsx](../frontend/packages/ui/src/components/staff/staff-support.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-team-contract.mjs](../frontend/packages/ui/src/components/staff/staff-team-contract.mjs) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/components/staff/staff-work-statistics-remote.tsx](../frontend/packages/ui/src/components/staff/staff-work-statistics-remote.tsx) | Staff, Shared UI/core |
| G03 | [frontend/packages/ui/src/manage.tsx](../frontend/packages/ui/src/manage.tsx) | Shared UI/core |
| G03 | [frontend/packages/ui/src/orders.tsx](../frontend/packages/ui/src/orders.tsx) | Shared UI/core |
| G03 | [frontend/packages/ui/src/portal.tsx](../frontend/packages/ui/src/portal.tsx) | Shared UI/core |
| G03 | [frontend/tests/admin-directory.unit.test.mjs](../frontend/tests/admin-directory.unit.test.mjs) | Tests |
| G03 | [frontend/tests/admin-guards-component.unit.test.mjs](../frontend/tests/admin-guards-component.unit.test.mjs) | Tests |
| G03 | [frontend/tests/admin-merge.unit.test.mjs](../frontend/tests/admin-merge.unit.test.mjs) | Tests |
| G03 | [frontend/tests/admin-products-race.unit.test.mjs](../frontend/tests/admin-products-race.unit.test.mjs) | Tests |
| G03 | [frontend/tests/admin-profile.unit.test.mjs](../frontend/tests/admin-profile.unit.test.mjs) | Tests |
| G03 | [frontend/tests/application-fallback.unit.test.mjs](../frontend/tests/application-fallback.unit.test.mjs) | Tests |
| G03 | [frontend/tests/customer-browser.cdp.mjs](../frontend/tests/customer-browser.cdp.mjs) | Tests |
| G03 | [frontend/tests/data-setup-component.unit.test.mjs](../frontend/tests/data-setup-component.unit.test.mjs) | Tests |
| G03 | [frontend/tests/final-engineering-contracts.unit.test.mjs](../frontend/tests/final-engineering-contracts.unit.test.mjs) | Tests |
| G03 | [frontend/tests/payment-ledger-component.unit.test.mjs](../frontend/tests/payment-ledger-component.unit.test.mjs) | Tests, Payment/recovery/locking |
| G03 | [frontend/tests/portal-auth-availability.unit.test.mjs](../frontend/tests/portal-auth-availability.unit.test.mjs) | Tests, Auth/session |
| G03 | [frontend/tests/product-fulfillment-component.unit.test.mjs](../frontend/tests/product-fulfillment-component.unit.test.mjs) | Tests |
| G03 | [frontend/tests/products-browser.cdp.mjs](../frontend/tests/products-browser.cdp.mjs) | Tests |
| G03 | [frontend/tests/text-controls.unit.test.mjs](../frontend/tests/text-controls.unit.test.mjs) | Tests |
| G02 | [scripts/check-local-database-plan.mjs](../scripts/check-local-database-plan.mjs) | Database tooling |
| G02 | [scripts/check-local-database-plan.test.mjs](../scripts/check-local-database-plan.test.mjs) | Tests, Database tooling |
| G02 | [scripts/qa-executable.mjs](../scripts/qa-executable.mjs) | Database tooling |
| G02 | [scripts/qa-executable.test.mjs](../scripts/qa-executable.test.mjs) | Tests, Database tooling |
