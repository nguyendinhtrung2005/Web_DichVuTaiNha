# Cài mới và chạy local cho nhóm

Đây là hướng dẫn cho **máy phát triển riêng và database local mới**. Không áp dụng SQL vào production, QA nguồn, clone/recovery của owner hoặc database đã có dữ liệu. Các launcher `qa/unified` chứa đường dẫn/baseline owner và không phải bước cài mới. Tài liệu README cũ ở backend/frontend giữ lịch sử; hướng dẫn này là điểm bắt đầu hiện hành.

## 1. Công cụ và dependencies

Cài Git, Node.js 24 (source yêu cầu tối thiểu 22.9) kèm npm, MySQL có InnoDB/CHECK được thực thi (8.0.16+; QA tham chiếu 9.6.0). Cài MySQL bằng installer/manager của chủ máy, instance riêng chỉ bind loopback; ví dụ dưới dùng **3310** để tránh 3306/3309 đang có. Tự kiểm tra instance/datadir/schema trước SQL; ứng dụng không khởi động hoặc cấu hình MySQL thay bạn.

Tại root repository, chạy lần lượt:

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix backend ci
npm.cmd --prefix backend/auth-service ci
npm.cmd --prefix backend/order-service ci
npm.cmd --prefix backend/staff-service ci
```

Giữ nguyên lockfiles và versions; không dùng `npm audit fix --force`. Native services có dependency/lock riêng; chỉ cài backend root là chưa đủ. Không chép `node_modules` hoặc `.next` từ máy khác.

## 2. Database mới — tạo plan trước, owner thực thi riêng

Không chạy nguyên `databases/schema.sql`: file lịch sử chứa tên `dich_vu_ve_sinh`. Không dùng seed QA cũ hay backup private. Công cụ dưới chỉ đọc schema + migration và ghi **file SQL mới**, không kết nối MySQL, không tạo account hoặc seed:

```powershell
node scripts/prepare-team-database.mjs --database cleanhome_team_local --output "$env:TEMP/cleanhome-team-local.review.sql"
```

File phải chưa tồn tại; nếu đã có, kiểm tra bản cũ hoặc chọn tên file mới, công cụ không ghi đè. Review file và SHA-256 nguồn được in trong manifest. Plan dùng `schema_staff_test.sql` làm cấu trúc nền, đổi duy nhất schema đích và nối migration 001 → 009. 006 có UPDATE booking nhưng target mới chưa có hàng; không dùng plan nâng cấp database cũ. Không có seed/password/GRANT, không gồm proposal010/011/012. Dự kiến 50 bảng nghiệp vụ / 76 FK / 35 CHECK (QA owner có thêm `qa_migration_history`, thành 51 bảng).

Sau khi owner xác nhận instance local mới, schema đích chưa tồn tại và tài khoản quản trị riêng đúng quyền, **owner** chạy MySQL Client với password prompt (không đặt mật khẩu trong lệnh):

```powershell
mysql.exe --no-defaults --protocol=TCP --host=127.0.0.1 --port=3310 --user=YOUR_LOCAL_DDL_USER --password
```

Trong client dùng `SOURCE` với đường dẫn tuyệt đối của file vừa review; không thêm `--force`. Nếu lỗi DDL, dừng và kiểm metadata; không chạy lại plan hoặc DROP để thử lại. DDL MySQL không rollback nguyên khối. Tool sẽ từ chối tên schema QA/production và CREATE DATABASE không có IF NOT EXISTS; đây không thay thế kiểm tra owner. Kiểm bảng/FK/CHECK/InnoDB và target sau khi tạo. Fresh restore bằng plan chưa được REAL_TEST trong lượt handoff.

Tạo app principal riêng trên đúng database bằng quy trình quản trị local; không dùng root cho app và không tự chép GRANT của owner. Quyền read-only đủ xem catalog nhưng không đủ đăng ký, booking hoặc Admin write. Owner duyệt quyền từng flow/schema; 010/011/012 cần approval riêng. Không có bộ ba tài khoản MySQL mặc định trong Git. Customer đăng ký theo API chỉ sau quyền ghi local; Admin/Staff cấp bằng provisioning được duyệt, password băm theo Auth thực tế. Staff cần users EMPLOYEE ACTIVE và employees ACTIVE/VERIFIED với branch hợp lệ. Không dùng mật khẩu demo localStorage làm credential DB. Không cần nhập 352 hàng của owner.

## 3. Portal backend, Customer và Admin

Không ghi đè `.env` đã có. Copy bằng điều kiện:

```powershell
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
if (-not (Test-Path frontend/apps/customer/.env.local)) { Copy-Item frontend/apps/customer/.env.example frontend/apps/customer/.env.local }
if (-not (Test-Path frontend/apps/admin/.env.local)) { Copy-Item frontend/apps/admin/.env.example frontend/apps/admin/.env.local }
if (-not (Test-Path frontend/apps/staff/.env.local)) { Copy-Item frontend/apps/staff/.env.example frontend/apps/staff/.env.local }
```

Nhập DB_USER/DB_PASSWORD cục bộ vào `backend/.env`, DB_PORT=3310, DB_NAME=cleanhome_team_local. Không log file/credential. `CUSTOMER_DEFAULT_BRANCH_ID` chỉ điền branch ACTIVE đã được tạo/duyệt; DB rỗng không thể tạo booking khi thiếu catalog/branch/mapping. CORS origins dùng cùng `localhost`. Các biến NEXT_PUBLIC là công khai, tuyệt đối không chứa secret.

Mỗi lệnh trong terminal riêng:

```powershell
npm.cmd --prefix backend run check:db
npm.cmd --prefix backend run start:customer
npm.cmd --prefix frontend run dev:customer
npm.cmd --prefix frontend run dev:admin
```

`start:customer` mở Gateway4000 và portal Auth4001/User4002/Catalog4003/Order4004/Staff4005/Payment4006/Review4007, tạo caller secrets/RSA ephemeral trong RAM cho local, không chạy migration/seed. Chưa mở native Staff stack. Không chạy thêm start:auth/start:staff lên cùng cổng. Flags Payment V2/staffing/cancellation/reschedule/fulfillment mặc định false; không bật để vượt guard. Catalog trống trên DB mới là đúng, không fallback giả thành dữ liệu MySQL.

## 4. Native Staff — ba service bổ sung

Staff website dùng native Auth và Staff BFF; portal4001/4005 không thay thế được native contract. Chuẩn bị `.env` riêng (copy `.env.example` nếu chưa có) trong `backend/auth-service`, `backend/order-service`, `backend/staff-service`, rồi cấu hình **cùng database local**, tuyệt đối không để MYSQL_PORT=3306 từ template cũ.

| Service | Cấu hình cần đổi |
| --- | --- |
| Native Auth | PORT=4401, MYSQL_HOST/PORT/DATABASE/USER/PASSWORD; JWT_ISSUER=http://localhost:4401, JWT_AUDIENCE=cleanhome-staff-api, JWT_KEY_ID thống nhất, JWT_PRIVATE_KEY_FILE=secrets/auth-private.pem |
| Native Order | PORT=4404; MYSQL_* cùng DB; ORDER_SERVICE_TOKEN_FILE trỏ private file do owner tạo; không bật staffing mới khi chưa được duyệt |
| Native Staff | PORT=4405; MYSQL_* cùng DB; JWT_ALGORITHM=RS256, JWT_ISSUER/AUDIENCE khớp Auth, JWT_JWKS_URL=http://127.0.0.1:4401/.well-known/jwks.json; không đồng thời JWT_PUBLIC_KEY/JWT_SECRET; AUTH_INTROSPECTION_URL=http://127.0.0.1:4401/api/v1/auth/introspect |

Native Staff cần ORDER_SERVICE_URL=http://127.0.0.1:4404 và ORDER_SERVICE_TOKEN khớp private token Native Order để cập nhật trạng thái. Không cấu hình thì chỉ xem phần được hỗ trợ, readiness/status writes có thể bị khóa. Token chỉ tạo tại máy, không trong chat/command line/repo. Reconciliation worker và renewal OFF cho đến khi policy/store được khởi tạo riêng.

Tạo key **chỉ khi chưa tồn tại** và không dùng key production (script từ chối ghi đè):

```powershell
npm.cmd --prefix backend/auth-service run generate:keys
```

Lưu ý npm chạy script từ thư mục service nên paths `secrets/...` tương đối service đó. Trong `frontend/apps/staff/.env.local` đặt AUTH_SERVICE_URL=http://127.0.0.1:4401, STAFF_SERVICE_URL=http://127.0.0.1:4405, STAFF_APP_ORIGIN=http://localhost:3002. Dùng thư mục session riêng; khởi tạo key BFF rồi chạy các terminal riêng:

```powershell
npm.cmd --prefix frontend/apps/staff run auth:init
npm.cmd --prefix backend/auth-service start
npm.cmd --prefix backend/order-service start
npm.cmd --prefix backend/staff-service start
npm.cmd --prefix frontend run dev:staff
```

Không dùng dữ liệu mock để báo đăng nhập native thành công. Staff login cần credential hash tương thích native Auth; cấp tài khoản là bước owner local riêng. Portal Auth mất registry phiên khi restart; Staff renewal/persistence chỉ được coi PASS sau test policy/store thực tế.

## 5. URLs, build và kiểm tra

- Customer http://localhost:3001 — `/dang-nhap`, `/dich-vu`, `/san-pham`.
- Staff http://localhost:3002 — `/dang-nhap`.
- Admin http://localhost:3003 — `/dang-nhap`.
- Gateway http://localhost:4000/api/v1. Các native ports chỉ loopback, không public.

Cổng340x/430x của owner là profile khác. Nếu muốn đổi, đổi đồng thời Next CLI port, CORS, SITE URLs, Staff origin và rebuild; không trộn profile/build. Ctrl+C ở đúng terminal để đóng backend/frontend, không kill service người khác. MySQL do owner/service manager quản lý; không dùng Windows event của PID cũ hay tắt instance không rõ ownership.

Kiểm thử nhẹ, không opt-in DB:

```powershell
node --test scripts/prepare-team-database.test.mjs
npm.cmd --prefix frontend run test:commerce
npm.cmd --prefix frontend run typecheck:customer
npm.cmd --prefix frontend run typecheck:admin
npm.cmd --prefix frontend run typecheck:staff
```

Sau khi cấu hình công cụ và đủ RAM, build lần lượt: `npm.cmd --prefix frontend run build:customer`, rồi build:admin, rồi build:staff. Chạy production bằng start:* sau build (cổng mặc định vẫn 300x); Staff production yêu cầu đường dẫn session/key private tuyệt đối theo config. Không build cùng MySQL/Chrome nếu thiếu dự phòng. DB tests/seed/browser write không nằm trong hướng dẫn chạy tự động này; phải có target/fixture/cleanup được duyệt riêng. `check:db` chỉ kiểm schema, không chứng minh build đang chạy đúng source.

VNPay/Bank/Google provider chờ cấu hình. Leaflet mặc định. Refund/payout và hủy paid/partial giữ guard. Không bật billing hoặc gửi thông báo/giao dịch thật khi chạy local.
