# CleanHome

CleanHome là ứng dụng đặt dịch vụ vệ sinh tại nhà và mua sản phẩm, gồm website khách hàng, khu vực nhân viên, trang quản trị và backend Node.js kết nối MySQL.

## Thành phần và địa chỉ local

| Thành phần | URL mặc định | Ghi chú |
| --- | --- | --- |
| Customer | http://localhost:3001 | Website khách hàng |
| Staff | http://localhost:3002 | Giao diện nhân viên; dùng Native Auth và Staff BFF |
| Admin | http://localhost:3003 | Trang quản trị |
| API Gateway | http://localhost:4000 | Backend portal tích hợp Customer/Admin |
| Native Auth | http://localhost:4401 | Xác thực Staff |
| Native Order | http://localhost:4404 | API đơn hàng cho Staff |
| Native Staff | http://localhost:4405 | API công việc nhân viên |

Các service portal nội bộ do `backend start:customer` khởi chạy: Auth 4001, User 4002, Catalog 4003, Order 4004, Staff 4005, Payment 4006 và Review 4007. Chúng không thay thế Native Auth/Order/Staff của website nhân viên. Chỉ mở những stack cần dùng; không chạy hai process cùng cổng.

## Yêu cầu

- Windows PowerShell (các lệnh bên dưới dùng `npm.cmd` để tránh vấn đề Execution Policy).
- Node.js 22.9 trở lên; Node.js 24 được khuyến nghị.
- npm đi kèm Node.js.
- MySQL 8.0 trở lên, đang chạy và có database local `cleanhome_team_local` cùng tài khoản được cấp quyền truy cập.

## Cài dependency

Chạy từ thư mục gốc dự án:

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix backend ci
npm.cmd --prefix backend/auth-service ci
npm.cmd --prefix backend/order-service ci
npm.cmd --prefix backend/staff-service ci
```

Nếu dự án đã có `node_modules` tương ứng và lockfile chưa thay đổi, có thể bỏ qua cài lại.

## Cấu hình local

Tạo file cấu hình từ template chỉ khi file đích chưa có. Các lệnh này giữ nguyên `.env`/`.env.local` đang tồn tại:

```powershell
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
if (-not (Test-Path frontend/apps/customer/.env.local)) { Copy-Item frontend/apps/customer/.env.example frontend/apps/customer/.env.local }
if (-not (Test-Path frontend/apps/admin/.env.local)) { Copy-Item frontend/apps/admin/.env.example frontend/apps/admin/.env.local }
if (-not (Test-Path frontend/apps/staff/.env.local)) { Copy-Item frontend/apps/staff/.env.example frontend/apps/staff/.env.local }
```

Mở `backend/.env` trên máy và điền kết nối MySQL trỏ tới database `cleanhome_team_local` (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`). Dùng đúng cổng MySQL đang chạy trên máy. Không đưa mật khẩu, token hoặc khóa riêng vào Git, README, ảnh chụp hay tin nhắn.

Kiểm tra các origin trong backend khớp với trình duyệt: Customer `http://localhost:3001`, Staff `http://localhost:3002`, Admin `http://localhost:3003`. Frontend Customer/Admin thường gọi `http://localhost:4000/api/v1`; frontend Staff cần các URL native bên trên như hướng dẫn ở mục Staff.

Không dùng `.env` của service khác làm template nếu các service cần cấu hình riêng. Các cấu hình của Native Auth, Native Order và Native Staff phải cùng trỏ tới `cleanhome_team_local`, và tuân theo file `.env.example` trong từng service. Tránh để giá trị cổng MySQL mẫu cũ nếu máy đang dùng cổng khác.

## Kiểm tra database trước khi chạy

Từ thư mục gốc:

```powershell
npm.cmd --prefix backend run check:db
npm.cmd --prefix backend run check:products
```

Đây là các bước kiểm tra kết nối/schema, không tự chạy migration hay seed. Nếu báo thiếu migration/bảng, hãy dừng và đối chiếu migration đã được duyệt cho database `cleanhome_team_local`; không chạy toàn bộ `databases/schema.sql`, không reset database và không áp dụng migration đoán theo tên. Một số chức năng chỉ bật khi schema tương ứng đã có.

## Chạy Customer và Admin

Mở các terminal riêng tại thư mục gốc (hoặc để `--prefix` như dưới đây):

**Terminal 1 — backend portal tích hợp:**

```powershell
npm.cmd --prefix backend run start:customer
```

**Terminal 2 — website khách hàng:**

```powershell
npm.cmd --prefix frontend run dev:customer
```

**Terminal 3 — trang quản trị:**

```powershell
npm.cmd --prefix frontend run dev:admin
```

Mở `http://localhost:3001` hoặc `http://localhost:3003`. Admin cần tài khoản quản trị hợp lệ đã được provision trong database; README không tạo hoặc thay đổi tài khoản.

## Chạy Staff

Giao diện Staff hiện dùng bộ backend native, nên chỉ chạy `start:customer` là chưa đủ để đăng nhập và dùng API Staff. Cần cấu hình `.env` riêng theo template trong `backend/auth-service`, `backend/order-service`, `backend/staff-service`, cùng dùng `cleanhome_team_local`:

- Native Auth: cổng 4401; issuer/audience theo `.env.example`, phát JWKS.
- Native Order: cổng 4404; cấu hình service token theo hướng dẫn service, không đưa token vào repository.
- Native Staff: cổng 4405; trỏ Auth/JWKS/introspection tới Native Auth và Order tới Native Order.
- `frontend/apps/staff/.env.local`: `AUTH_SERVICE_URL=http://127.0.0.1:4401`, `STAFF_SERVICE_URL=http://127.0.0.1:4405`, và origin `http://localhost:3002`.

Nếu Native Auth chưa có khóa local, khởi tạo theo hướng dẫn của service; chỉ chạy lệnh tạo khóa khi chưa có khóa:

```powershell
npm.cmd --prefix backend/auth-service run generate:keys
npm.cmd --prefix frontend/apps/staff run auth:init
```

Sau đó mở terminal riêng cho từng lệnh backend:

```powershell
npm.cmd --prefix backend/auth-service start
npm.cmd --prefix backend/order-service start
npm.cmd --prefix backend/staff-service start
```

Mở terminal khác cho frontend:

```powershell
npm.cmd --prefix frontend run dev:staff
```

Mở `http://localhost:3002`. Cần tài khoản Staff có thông tin xác thực tương thích Native Auth. Đọc README của từng service để biết cấu hình/token và điều kiện readiness cụ thể: [Auth](backend/auth-service/README.md), [Order](backend/order-service/README.md), [Staff](backend/staff-service/README.md).

## Chạy cả ba frontend

Khi backend đã sẵn sàng, mở ba terminal frontend và chạy lần lượt `dev:customer`, `dev:staff`, `dev:admin` như trên. Mỗi website chạy độc lập và có thể dùng song song; Staff cần Native stack, còn Customer/Admin dùng backend portal. Nếu cổng đã bị chiếm, dừng process cũ trước khi chạy lại.

## Build và kiểm tra tĩnh

Các lệnh tùy chọn sau chạy từ thư mục gốc:

```powershell
npm.cmd --prefix frontend run typecheck
npm.cmd --prefix frontend run build
```

Có thể chạy riêng từng app bằng `typecheck:customer`, `typecheck:staff`, `typecheck:admin` hoặc `build:customer`, `build:staff`, `build:admin`.

## Khắc phục nhanh

- **Không kết nối được MySQL:** kiểm tra MySQL đang chạy, host/cổng và `backend/.env`; chạy lại `check:db`.
- **Báo thiếu schema hoặc tính năng chưa sẵn sàng:** không tự chạy DDL. Xác định migration cần thiết và trạng thái của `cleanhome_team_local` trước.
- **Customer/Admin không gọi được API:** kiểm tra backend `start:customer`, `NEXT_PUBLIC_API_URL`, origin/CORS và cổng 4000.
- **Staff không đăng nhập hoặc không tải được dữ liệu:** kiểm tra đủ ba service native ở 4401/4404/4405, cấu hình URL trong `.env.local`, JWT issuer/audience/JWKS, cấu hình cùng database và trạng thái readiness.
- **Cổng đã sử dụng:** đóng tiến trình cũ hoặc tìm service đang chiếm cổng; không khởi động thêm bản thứ hai trên cùng cổng.
- **Thay đổi `.env`:** dừng rồi khởi động lại service tương ứng. Thay đổi biến `NEXT_PUBLIC_*` cần khởi động lại frontend dev server.

## Tài liệu chi tiết

- [Hướng dẫn setup local](docs/SETUP_LOCAL.md)
- [Trạng thái dự án](docs/PROJECT_STATUS.md)
- [Bàn giao nhóm](docs/TEAM_HANDOFF.md)
- [Quy tắc backend và database](BACKEND_TEAM_RULES.md)
- [Backend overview](backend/README.md)
