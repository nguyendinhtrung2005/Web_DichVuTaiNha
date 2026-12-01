# Bàn giao kỹ thuật

Nguồn: `fix/cleanhome-unified-integration`, HEAD `9476482699e81e0e517a9b2edbd683e97813acf0`. Nhánh bàn giao `handoff/cleanhome-team-20261201`; không tự merge main.

## Nhận source

```powershell
git clone --branch handoff/cleanhome-team-20261201 --single-branch https://github.com/nguyendinhtrung2005/Web_DichVuTaiNha.git
cd Web_DichVuTaiNha
```

Nếu đã clone, giữ an toàn WIP trước, fetch rồi checkout/worktree riêng từ nhánh remote; không reset/clean để ép đồng bộ. Làm theo [SETUP_LOCAL](SETUP_LOCAL.md) và [PROJECT_STATUS](PROJECT_STATUS.md). Môi trường mới không cần truy cập ổ D/E, credential hay backup private của owner.

## Contract cần giữ

- Cash, booking, Admin CRUD và reserve/release đã REAL_PASS; không giao lại như chưa triển khai. Code liên quan thay đổi phải regression.
- Phân biệt portal/native Auth/Order/Staff: cùng database nhưng URL, issuer/audience, internal credentials đúng từng tầng.
- Delivery assignment độc lập booking; ACK khớp UUID/action/revision, journal COMMITTED và projection.
- Unknown commit: đối chiếu operation/receipt/journal trước; không retry write mù.
- Flag OFF giữ nguyên đến khi đủ schema/quyền/approval. Migration không chạy ở startup.
- 009 DRAFT là lịch sử; dùng bản chính thức trong `databases/migrations`. 010 đã thử clone; 011/012 còn proposal. Không import SQL bằng wildcard.

## Checklist nhóm

| Nhóm | Việc tiếp theo |
| --- | --- |
| Customer | Login synthetic trên DB riêng; session/F5/cart/address; checkout/receipt/cancel theo guard, giữ booking/Cash đã PASS |
| Admin | Giữ Accounts/Services/Reviews/Staff Verification API thật; nghiệm thu Catalog012 và Product010, version/idempotency |
| Staff | Native Auth + employee VERIFIED; jobs/income read/session; Staff011 delivery và ACK/restart |
| Backend | Đồng nhất Gateway/service/UI; coordinator/fence/atomic stock, RBAC/ownership và recovery unknown commit |
| Database | Schema local sạch, FK/CHECK, review từng proposal/quyền tối thiểu, backup/restore FK vòng; không dùng production |
| Product Fulfillment | Scope fixture/recovery riêng; reserve/consume/release, CASH evidence, cancel unpaid/undelivered, concurrency/restart |
| QA | Mock trước, typecheck/build tuần tự, API/MySQL và browser thật đúng source, manifest ID/cleanup; giữ audit/receipt bất biến |

## Git và PR

Tạo nhánh nhỏ theo contract từ handoff. Đọc `BACKEND_TEAM_RULES.md`, xác định owner service/bảng và consumer trước khi sửa. PR ghi vấn đề, hành vi, schema/flag tác động, test mock/real tách riêng và recovery. Cần review backend/database khi đổi contract. Không endpoint trùng, không tự merge hoặc force-push.

Trên máy owner giữ nguyên watchdog: C > 8,63 GiB, RAM >= 3 GiB, giảm C < 0,5 GiB theo baseline cố định; cần dư địa thực tế lớn hơn khi build/Chrome. Không reset baseline, tự đóng ứng dụng hay dùng launcher owner khi thiếu bằng chứng/quyền. Thành viên thiết lập giám sát phù hợp máy riêng. Không public MySQL/Admin/Staff hoặc `/internal`.

Ghi riêng MOCK_PASS / API_MYSQL_REAL_PASS / BROWSER_REAL_PASS / NOT_RUN / BLOCKED. Build PASS không chứng minh nghiệp vụ PASS. Trước QA write: target, fixture, row caps, PK/checksum, quyền và backup/recovery phải rõ; sau QA đối chiếu dependency và shutdown đúng ownership. Không xóa audit/receipt để đạt CLEANUP_PASS.
