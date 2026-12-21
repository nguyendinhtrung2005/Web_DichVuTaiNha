# CleanHome — ma trận nghiệm thu chức năng

Ngày21/12/2026; nhánh `design/cleanhome-ui-20261220`. Đây là **65 nhóm chức năng** đối chiếu yêu cầu FULL SYSTEM COMPLETION và contract hiện có, không phải tuyên bố mọi use case nguyên tử đã hoàn tất. Xem [báo cáo/bằng chứng](FULL_COMPLETION_REPORT.md).

`I` = IMPLEMENTED_NOT_VERIFIED (chưa đủ nghiệm thu toàn nhóm); `P` = PARTIAL; `M` = MISSING; `B` = BLOCKED_EXTERNAL; `V` = VERIFIED_COMPLETE. Test “unit/contract” dùng doubles không phải REAL_PASS. Sau các lượt C đã duyệt, **C01–C12 PASS trong phạm vi từng case**, cuối73 hàng/30 bảng; [bằng chứng và giới hạn](CHECKPOINT_C_FINAL_ACCEPTANCE.md). Một case tích cực không tự nâng nhóm nhiều tiêu chí/mọi UI/recovery thành V; các trạng thái nhóm giữ nguyên đến khi đủ nghiệm thu.

Frontend Customer ở `frontend/packages/ui/src/components/customer`, Admin ở `.../admin`, Staff ở `.../staff`. Backend Portal dùng `backend/*-service/src/app.js`/repository.portal; Native dùng app.staff/runtime/repository tương ứng. Test tham chiếu là các suite trong backend/tests, frontend/tests và frontend/apps/staff/test, không phải báo đã chạy flow bằng browser.

| MODULE | FEATURE | FRONTEND | BACKEND | DATABASE | AUTH/RBAC | TEST | REAL E2E | STATUS |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Customer01 | Đăng ký | customer-auth | Portal Auth | users/email001 | Customer | account contract | C01 browser form/HTTP/DB PASS; chưa mọi negative case | I |
| Customer02 | Đăng nhập/đăng xuất | customer-auth/account-service | Auth cookie | users | Session | auth race | C01 logout/login form PASS; broader recovery chưa đủ | I |
| Customer03 | Quên/đặt lại mật khẩu | Chưa có flow | Chưa có channel/contract | Chưa có token policy | Cần quyết định | Chưa | Chưa | M |
| Customer04 | Hồ sơ | customer-profile | PATCH users/me | users | Own Customer | profile contract | Chưa | I |
| Customer05 | Địa chỉ/liên hệ | customer-address-mvp | versioned address guard | addresses | Own Customer | address uncertainty | Chưa bật guard | P |
| Customer06 | Tìm/lọc dịch vụ | service-catalog | Catalog search | services/categories002 | Public read | search DTO | Chưa | I |
| Customer07 | Chi tiết dịch vụ | service-detail | Catalog detail | customer_config002 | Public read | taxonomy/price | Chưa | I |
| Customer08 | Danh sách/tìm/chi tiết sản phẩm | product-pages | Catalog products | products/images002 | Public read | commerce | Chưa | I |
| Customer09 | Giỏ hàng/số lượng/khôi phục | product-pages/core store | Kiểm giá/tồn khi mua | inventory003 | Purchase owner | cart/persistence | Chưa | I |
| Customer10 | Tạo đơn sản phẩm | ProductCheckoutPage | Order + reserve | product_orders003 | Customer/idempotency | purchase uncertainty | C07 API/DB purchase/reserve/duplicate/out-of-stock PASS; UI checkout chưa đủ | I |
| Customer11 | Đặt dịch vụ/chọn gói | customer-booking | Order create | booking003/007 | Customer | booking DTO | C02 form4 bước booking1/Cash PASS; chưa mọi gói | I |
| Customer12 | Thời gian/địa chỉ/tùy chọn | booking form/draft | validation/snapshot | booking_items/address snapshot | Own scope | draft/time/quote | C02 positive PASS; chưa mọi boundary case | I |
| Customer13 | Xác nhận/theo dõi booking | customer-order-detail | Order reads | bookings/history | Object ownership | order contract | C02/C05 Customer đọc booking COMPLETED thật PASS | I |
| Customer14 | Lịch sử/phân trang/lọc | customer-orders | Order list | bookings | Own Customer | filter/race | Chưa | I |
| Customer15 | Hủy theo chính sách | cancellation card | Cancellation gate | booking/history007 | Own + paid guard | cancellation | Chưa bật guard | P |
| Customer16 | Đổi lịch | booking/reschedule | Reschedule gate | staffing/history007 | Snapshot/revision | reschedule | Chưa bật guard | P |
| Customer17 | Cash | checkout/ledger | Payment QA | ledger008 | Owner/manual confirm | payment contracts | C02/C03 Cash QA intent/confirm/duplicate PASS | I |
| Customer18 | Chuyển khoản/xác nhận | ledger instructions | Bank adapter/manual QA | ledger008 | Admin confirm | bank guards | Thiếu cấu hình được duyệt | B |
| Customer19 | VNPay Sandbox | payment return | signed adapter/reconcile | ledger008 | Signed callback | VNPay contracts | Thiếu merchant sandbox | B |
| Customer20 | Review/thông báo/session | review/order status/session | Review009 + Auth; chưa notification center Customer | reviews/notifications | Own/session | review/auth contracts | C10 review/API/DB PASS; notification center thiếu | P |
| Admin01 | Authentication/RBAC | portal-auth | Portal Auth/introspection | users | Admin only | auth/RBAC | C03 form login/đọc/ghi Admin PASS; chưa full RBAC negatives | I |
| Admin02 | Dashboard số liệu thật | admin-api-overview | Report API | bookings/history | Admin | report contracts | Chưa | I |
| Admin03 | CRUD Customer | admin-directory/actions | Admin009 | users/receipts009 | No Admin self-mutation | CRUD/recovery | C08 create/update/lock mới ACK/DB PASS; chưa đủ UI/recovery | I |
| Admin04 | CRUD Staff | admin-directory/actions | Admin009 | users/employees/receipts | Locked/PENDING create | staff account | C08 create pending ACK/DB PASS; chưa đủ CRUD/recovery | I |
| Admin05 | Xác minh Staff | verification action | Admin009 | employees/audit | VERIFIED/ACTIVE gate | verification | C08 verify mới ACK/DB PASS; broader negative chưa đủ | I |
| Admin06 | Quản lý chi nhánh | Chỉ lựa chọn/đọc | Chưa write contract | branches/branch_services | Cần owner | Read contract | Chưa | P |
| Admin07 | Quản lý danh mục | Product categories; service groups chỉ đọc | Catalog basic;012 guard | categories/links | Admin | catalog contracts | C09 basic product-category CRUD API/DB PASS; service category write thiếu | P |
| Admin08 | Dịch vụ/giá | admin-directory | Admin009 | services/receipts | Versioned writes | service CRUD | C08 create/update/inactivate API/DB PASS; mọi UI/recovery chưa đủ | I |
| Admin09 | Sản phẩm | admin-products | Basic catalog +012 guard | products/inventory | Admin | 13 race/uncertainty cases | C09 basic create/update/inactivate API/DB PASS;012 chưa áp dụng | P |
| Admin10 | Reserve/release/consume tồn | inventory/fulfillment controls |003 reserve;010 fulfillment guard |003 có;010 chưa | Owner + transaction | stock/fulfillment | Chưa | P |
| Admin11 | Booking/filter/phân trang | admin-bookings/queue | Order Admin | bookings/decision005 | Admin | booking filters | Chưa | I |
| Admin12 | Phân công/đội/thay/đổi lịch | staffing-plan/calendar |007 staffing gate | assignments/snapshot | Count/revision/workload | staffing suites | C03 explicit team2/snapshot PASS; thay/đổi lịch chưa chạy | I |
| Admin13 | Đơn mua sản phẩm | admin-product-orders | Order product reads | product_orders/items003 | Admin | list race | Chưa | I |
| Admin14 | Theo dõi/phân công giao hàng | product-delivery |011 guard |011 chưa áp dụng | Branch/employee | delivery contracts | Blocked schema/policy | P |
| Admin15 | Cash/bank/đối soát | admin-payment-ledger | Ledger008/reconcile |008 | Admin + immutable receipt | ledger/reconcile | C03 Cash QA/duplicate đúng1 receipt PASS; provider thiếu | P |
| Admin16 | Duyệt review | admin-directory/actions | Moderation009 | review_moderation/receipts | Admin/provenance | moderation | C10 APPROVED API/DB PASS; mọi UI/recovery chưa đủ | I |
| Admin17 | Báo cáo/xuất CSV | reports/calendar | Server booking counts | bookings/history | Admin | CSV injection/report | Chưa | I |
| Admin18 | Audit/concurrency/recovery | pending command controls | receipts/unknown commit |009 | Exact actor/action/version | mutation recovery | Chưa | I |
| Staff01 | Native Auth + BFF | staff-auth-portal | Native Auth/BFF | users/employees | EMPLOYEE/ACTIVE/VERIFIED | Auth+BFF unit | C04 hai Staff form login thật PASS; chưa full auth lifecycle | I |
| Staff02 | Logout/renewal | auth-session | BFF có code; Native Auth chưa có refresh/logout provider | File session vault | CSRF/session bound | BFF mock/contract; Native chỉ46 test hiện hữu | Renewal OFF; thiếu provider contract | P |
| Staff03 | Session/restart/persistence | auth-session | encrypted file store | Private files ngoài Git | Absolute/idle TTL | vault/lifecycle | C06 restart/cùng actor và expiresAt PASS; chưa full expiry/revocation E2E | I |
| Staff04 | Dashboard | Staff portal | jobs/statistics reads | assignments | Own employee | practical/UI | Chưa | I |
| Staff05 | Hồ sơ/xác minh | profile/settings | Auth safe DTO; edit guard | users/employees | Read safe identity | profile isolation | Chưa; edit chưa khả dụng | P |
| Staff06 | Danh sách/filter công việc | jobs-remote | Native Staff list | assignments/items | Own/branch | jobs contract/UI | C04 list/ownership404 PASS; C05 detail chỉ đọc PASS, filter chưa đủ | I |
| Staff07 | Lịch làm việc | schedule-remote | schedule overlaps | assignments/bookings | Own employee | schedule | Chưa | I |
| Staff08 | Nhận công việc | job-status | FSM ASSIGNED→ACCEPTED | Native assignments/Order booking_status_history; Portal006 riêng | Ownership/idempotency | status suites | C05 hai Staff nhận qua UI/Native ACK PASS | I |
| Staff09 | Bắt đầu/tiến độ | job-status/team |007 readiness/start gate | snapshot/assignments | Exact revision/team | team/FSM | C05 hai Staff start qua UI PASS; broader race/recovery chưa đủ | I |
| Staff10 | Hoàn thành + Order ACK | job-status | Staff→Order protocol | Native Order booking_status_history ACK +007 snapshot | Ownership/ACK | recovery/reconcile | C05 DONE2/không hoàn tất sớm/đúng6 ACK PASS; live fault injection chưa đủ | I |
| Staff11 | Lịch sử công việc | history-remote | Completed assignment reads | assignments | Own employee | history | Chưa | I |
| Staff12 | Thông báo/đánh dấu đọc | notifications-remote | Native notifications | notifications | Own + account binding | notification concurrency | Chưa | I |
| Staff13 | Review khách hàng | reviews-remote | Provider contract guard | Chưa cấp read review cho Native | DTO whitelist | unavailable/escaping | Provider chưa được duyệt | P |
| Staff14 | Thành tích/KPI | real statistics + DEMO tách biệt | Assignment metrics; chưa quy chế badge | assignments | Own, no invented KPI | performance/demo guards | Chưa; badge chính thức thiếu | P |
| Staff15 | Thu nhập/thống kê | income-remote | Estimate policy guard | assignments/check times | Không coi estimate là payout | income isolation | Chưa; salary policy thiếu | P |
| Staff16 | Staff Delivery011 | product-deliveries |011 contract guard |011 chưa áp dụng | Assignment/branch | delivery ACK/revision | Blocked schema/policy | P |
| Staff17 | Xác nhận giao sản phẩm | pending delivery command |011 receipt recovery |010/011 chưa | Exact operation/body | delivery uncertainty | Blocked schema/policy | P |
| Staff18 | Ownership/branch/khả dụng | jobs/areas/maps | Native Staff scoped reads | employees/branch/availability | Verified staff gate | A/B/branch/areas | Chưa | I |
| Ops01 | Gateway/DTO/filter/error | Shared API clients | Gateway + service auth | N/A | Caller allowlist | HTTP contracts | C01–C12 tích hợp thật trong scope; chưa mọi filter/error/caller scenario | I |
| Ops02 | Transaction/idempotency/restart | Guarded retry UI | receipt/journal/reconciliation |003/006/008/009 | Exact owner/action | failure injection | C03/C07 duplicate và C06 restart thật PASS; unknown-COMMIT fault injection mới unit | I |
| Ops03 | JWT/JWKS/CSRF/rate limiting | Portal/BFF | Native+Portal guards | Identity/session | Role+object | security regression | C01/C03/C04 auth và C11 role/ownership thật PASS; chưa full security E2E | I |
| Ops04 | Database001–009 | N/A | Checkpoint A tool |50 bảng/76 FK/35 CHECK | New3310 attested | Actual metadata + offline failure tests | MySQL thật; metadata xác minh lại sau C | V |
| Ops05 | Principal least privilege | N/A | Checkpoint B tool |4 users/60 grants | Table/column exact | Actual privileges + readonly connect | MySQL thật; B nguyên vẹn, app connections thật trong C | V |
| Ops06 | ESLint/typecheck |3 website TS | Node ESLint | N/A | N/A | lint0/0,3 typechecks | N/A | V |
| Ops07 | Unit/contract/build | Next16.4.5 |3 Native + Portal | DB tests còn skip | Security/race assertions giữ | PASS suites/build; xem report | Không thay thế E2E | V |
| Ops08 | Responsive/a11y/error/loading | Shared fallback/server404 | Typed unavailable | N/A | No error detail leak | Fallback/route tests;75 guest/responsive checks;80 mẫu chữ/73 focus lượt PASS | C12 thêm9 authenticated views1440/768/390 PASS; mọi màn hình/full a11y audit chưa đủ | P |
| Ops09 | Cài đặt/vận hành/release | Setup + env guide | Local checkpoints | C01–C12 scope C PASS;73 hàng/30 bảng, instance đã dừng | Private config/secret hygiene | Git/diff/audit | Không approval C đang chờ; chưa deploy/full7 flow | P |

Các giới hạn cùng nằm trong nhóm tương ứng: Customer chưa có notification center, reset-password cần channel/token/revocation policy; Admin profile thật hiện chỉ đọc; Staff support/AI, Google Maps cần cấu hình/provider và chính sách dữ liệu đã duyệt. Không dùng DEMO để nâng trạng thái nghiệm thu. Refund/payout và hủy đơn đã thu tiền vẫn giữ guard, không tự đặt chính sách hoặc chuyển tiền.
