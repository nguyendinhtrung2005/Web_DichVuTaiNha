# CleanHome — bàn giao tích hợp cho nhóm

CleanHome gồm Customer, Admin, Staff; API Gateway; Auth/User/Catalog/Order/Staff/Payment/Review và MySQL. Bản bàn giao ngày 01/12/2026 giữ các luồng Cash, booking và Admin CRUD đã nghiệm thu trên QA cùng code các phần đang hoàn thiện. Chưa tuyên bố demo hoàn tất mọi nghiệp vụ.

- [Cài mới và chạy local](docs/SETUP_LOCAL.md): không cần backup hay thư mục QA riêng của chủ máy.
- [Trạng thái và bằng chứng nghiệm thu](docs/PROJECT_STATUS.md): mock, MySQL, browser và phần chưa chạy.
- [Checklist và bàn giao nhóm](docs/TEAM_HANDOFF.md).
- [Quy tắc dự án](AGENTS.md), [quy tắc backend](BACKEND_TEAM_RULES.md).

## Kiến trúc

| Thư mục | Nội dung |
| --- | --- |
| `frontend/apps/customer`, `admin`, `staff` | Next.js 16 / React 19 / TypeScript / Tailwind; Staff có BFF phía server |
| `frontend/packages/core`, `ui` | Contract, HTTP client, state và giao diện dùng chung |
| `backend` | Node.js ESM, mysql2; tầng portal và native Auth/Order/Staff riêng |
| `databases/migrations` | Migration 001–009, không tự chạy khi start |
| `databases/proposals` | SQL 010/011/012 theo từng mức phê duyệt, không import hàng loạt |
| `qa` | Tests và helper; một số launcher phụ thuộc máy owner |
| `scripts/prepare-team-database.mjs` | Chỉ tạo SQL plan cài mới để review, không kết nối MySQL |

## Bắt đầu

Dùng Node.js 24 đã được kiểm chứng, npm và MySQL 8.0+ có CHECK được thực thi. QA tham chiếu dùng MySQL 9.6.0. Cài đúng lockfile:

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix backend ci
npm.cmd --prefix backend/auth-service ci
npm.cmd --prefix backend/order-service ci
npm.cmd --prefix backend/staff-service ci
```

Đọc [SETUP_LOCAL](docs/SETUP_LOCAL.md) trước khi cấu hình database/credentials. Các cổng npm mặc định là Customer 3001, Staff 3002, Admin 3003, Gateway 4000; cổng 3401/3402/3403/4300 của owner là profile QA riêng.
## Chay Du an
cd Web_DichVuTaiNha
Mở 4 terminal PowerShell riêng biệt trong VS Code. Mỗi terminal chạy một lệnh.
Terminal 1 – Kiểm tra database
Backend

npm.cmd --prefix backend run check:db
Terminal 2 – Khởi chạy backend
Backend

npm.cmd --prefix backend run start:customer


Lệnh này khởi chạy Gateway và các portal services:
- Gateway: 4000
- Auth: 4001
- User: 4002
- Catalog: 4003
- Order: 4004
- Staff: 4005
- Payment: 4006
- Review: 4007
- Terminal 3 – Giao diện Customer
  Frontend
npm.cmd --prefix frontend run dev:customer



Terminal 4 – Giao diện Admin
Frontend

npm.cmd --prefix frontend run dev:admin



Lưu ý: start:customer không tự tạo database, không chạy migration và không seed dữ liệu. Nó cũng chưa khởi chạy Native Staff stack. 
GitHub
Staff có kiến trúc riêng, sử dụng Native Auth và Native Staff BFF. Bạn cần cấu hình thêm ba backend service.

Trước hết, tạo key nếu chưa tồn tại:
npm.cmd --prefix backend/auth-service run generate:keys


Sau đó cấu hình .env riêng trong:
- backend/auth-service
- backend/order-service
- backend/staff-service
Các cổng phải thống nhất như sau:
Service	Cổng
Native Auth	4401
Native Order	4404
Native Staff	4405

Đồng thời cấu hình các biến JWT, JWKS, service token và database theo đúng mục 4 của tài liệu. Không tự tạo token giả hoặc dùng key production.

Khởi tạo session/key BFF cho giao diện Staff:
npm.cmd --prefix frontend/apps/staff run auth:init


Sau đó mở thêm 4 terminal:
npm.cmd --prefix backend/auth-service start


npm.cmd --prefix backend/order-service start


npm.cmd --prefix backend/staff-service start


npm.cmd --prefix frontend run dev:staff


Staff cần tài khoản có thông tin xác thực tương thích với Native Auth; dữ liệu mock không chứng minh đăng nhập thành công
## Giới hạn bàn giao

Cash, booking fullflow, Admin CRUD và reserve/release có REAL_PASS lịch sử. Product010 đã DDL/restore trên clone nhưng Product FULL E2E chưa đạt; Staff011 và Catalog012 còn proposal/acceptance. Google/VNPay/Bank chờ cấu hình. Refund/payout và hủy đơn đã trả tiền vẫn khóa. Không dùng tài khoản demo localStorage cũ làm tài khoản MySQL.

Không đưa `.env`, private keys, DPAPI, database dump, logs hoặc dữ liệu người dùng vào Git. `docker-compose.yml` hiện chỉ là placeholder; đây chưa phải bản triển khai một lệnh.
## VN pay
Gán vô backend .env

PAYMENT_V2_ENABLED=true
VNPAY_ENABLED=true
VNPAY_ENVIRONMENT=sandbox
VNPAY_TMN_CODE=KU0U0WNO
VNPAY_HASH_SECRET=LJUJXGMSCNSDUCWLBNSDEZPXZBJWKMUV
VNPAY_PAYMENT_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html

CUSTOMER_ORIGIN=http://localhost:3001
VNPAY_RETURN_URL=http://localhost:3001/thanh-toan/ket-qua
VNPAY_IPN_URL=https://taylor-missions-survivors-dim.trycloudflare.com/api/v1/payment-ledger/vnpay/ipn

Mở terminal khác và chạy:
cloudflared tunnel --url http://127.0.0.1:4000

## Database Local Trung
- TÀI KHOẢN DEMO (mật khẩu: 123456)
--   Admin    : 0900000001
--   Khách    : 0912345601 (Trần Thị Mai), 0912345602 (Lê Hoàng Nam), 0912345603 (Phạm Thu Hà)
--   Nhân viên: 0987000001 .. 0987000004
-- =====================================================================