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

## Giới hạn bàn giao

Cash, booking fullflow, Admin CRUD và reserve/release có REAL_PASS lịch sử. Product010 đã DDL/restore trên clone nhưng Product FULL E2E chưa đạt; Staff011 và Catalog012 còn proposal/acceptance. Google/VNPay/Bank chờ cấu hình. Refund/payout và hủy đơn đã trả tiền vẫn khóa. Không dùng tài khoản demo localStorage cũ làm tài khoản MySQL.

Không đưa `.env`, private keys, DPAPI, database dump, logs hoặc dữ liệu người dùng vào Git. `docker-compose.yml` hiện chỉ là placeholder; đây chưa phải bản triển khai một lệnh.
