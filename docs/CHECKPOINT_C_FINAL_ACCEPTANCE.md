# Checkpoint C — nghiệm thu phạm vi local đã phê duyệt

> Các biên bản A/B/C là lịch sử nghiệm thu trên môi trường local đã được duyệt, không phải hướng dẫn khởi tạo lại. Kết quả C cuối là 73 hàng/30 bảng. D0.1 chỉ sửa source, test và tài liệu; không khởi động MySQL, seed, replay hoặc thay quyền. Các bản sửa D0.1 chưa được chạy lại trên database thật. [Target / evidence / source pins](CHECKPOINT_TOOLS.md).

Ngày21/12/2026. **CHECKPOINT_C_BOUNDED_ACCEPTANCE_PASS.** Đủ12 case C01–C12 có ACK/PASS trên MySQL thật qua các lượt đã duyệt, không seed lại hoặc replay các action đã ACK. Đây là nghiệm thu phạm vi C; **chưa phải toàn dự án production ready**.

Target duy nhất: **127.0.0.1:3310/cleanhome_team_local**, UUID **target.serverUuid (private profile)**, datadir **backend\.private\mysql-3310\data**. A/B vẫn50 bảng/76 FK/35 CHECK ENFORCED và4 principal theo bảng/cột, không tăng GRANT. Seed29 hàng/16 bảng đã COMMIT ACK đúng một lần. Kết thúc **73 hàng/30 bảng**, trong cap237 hàng/34 bảng và từng table cap gốc.

## Case và bằng chứng thực tế

| Case | Kết quả |
| --- | --- |
| C01 | PASS Customer form đăng ký, logout/login và session thật |
| C02 | PASS form4 bước đặt booking1, Cash QA intent100000 UNPAID |
| C03 | PASS Admin login/set-branch, explicit team2/snapshot, Cash QA confirm và duplicate đúng1 confirmation |
| C04 | PASS Native Auth+BFF hai Staff, list đúng assignment và cross-employee detail404 |
| C05 | PASS6 transition qua UI,6 Native Order journal ACK, chặn hoàn thành sớm; booking COMPLETED sau cả hai Staff DONE, Customer đọc completed |
| C06 | PASS restart Staff web, session giữ nguyên actor/expiresAt; renewal vẫn OFF |
| C07 | PASS API purchase/reserve2, duplicate cùng order, out-of-stock FAILED; inventory quantity20/reserved2 |
| C08 | PASS Customer create/update/lock, Staff pending create/verify, service create/update/inactivate; giữ seed và sáu receipt đã ACK khi tiếp tục |
| C09 | PASS basic category/product create/update/inactivate, chỉ record mới;012 không áp dụng |
| C10 | PASS1 review và Admin moderation APPROVED qua API/DB; không sửa nội dung review |
| C11 | PASS Customer B đăng ký, cross-owner404/Admin403/invalid400 và browser GET network recovery |
| C12 | PASS9 authenticated views: Customer order/Admin accounts/Staff jobs ×1440/768/390;0 body overflow,0 runtime exception/console error/external provider request; Admin vẫn đúng1 và Cash QA PAID100000/received100000 |

Flow1–3 có bằng chứng trong phạm vi trên. Flow4 chỉ purchase/reserve/duplicate/out-of-stock; delivery bị chặn010/011. Flow5 có HTTP/DB CRUD/review và browser role views; **chưa thao tác mọi form CRUD bằng UI**. Flow6 có session restart/ownership/duplicate/read recovery; Native renewal OFF và unknown-COMMIT fault injection chỉ ở unit. Flow7 provider chưa cấu hình/duyệt. Không báo REAL_PASS toàn bộ7 flow hoặc WCAG audit toàn bộ.

## Các lần dừng và bản sửa

- C03 gốc503/1142: dependency branch/config chỉ có SELECT bị FOR UPDATE. Sửa7 reads sang FOR SHARE, giữ write locks và GRANT; retry đúng Admin operationId sau duyệt continuation6d5cb17e…529e1.
- C05 đầu dừng trước mọi Staff mutation do harness sai route. Sửa canonical `/don/:id`, kiểm tra chỉ đọc42 hàng và xin duyệt lượt540a34f8…4140a; không lặp C01–C04.
- C08 service update503/1142: JOIN khóa cả category chỉ có SELECT. Dùng FOR UPDATE OF services alias/FOR SHARE OF category alias; đọc/locking tests thật PASS và chặn writer cạnh tranh. Review immutable sửa sang FOR SHARE, giữ review_moderation FOR UPDATE/version. Sau duyệt471e65d7…0f4c6f, retry đúng PUT/body/version/operationId cũ, bỏ C01–C07 và sáu action C08 đã COMMIT.

Mọi điểm dừng đều giữ datadir/log/receipt và shutdown process do task sở hữu. Không tự replay/reseed/DELETE/DROP/RESET. Native/payment idempotency và financial guards giữ nguyên; không010/011/012, MySQL96/3306, tiền/provider thật, refund hoặc payout.

## Kiểm tra và lưu trữ

- Full backend1159 tests: **1150 PASS/0 FAIL/9 SKIP**;31 Admin CRUD/HTTP và5 recovery tests nằm trong suite này. ESLint backend0 lỗi/0 cảnh báo; frontend lint/typecheck/3 production builds Next16.4.5 đã PASS, frontend source không đổi trong các bản sửa C.
- Guest production75 checks PASS; keyboard/contrast guest6 trang/2 viewport:80 mẫu chữ/73 lượt focus PASS từ lượt trước. Authenticated C12 bổ sung9 views; ảnh mobile ba role đã xem trực tiếp. Admin dùng bảng cuộn ngang trong container; chưa là audit accessibility đầy đủ.
- `checkpoint-c-final-acceptance.json` ([private evidence](CHECKPOINT_TOOLS.md#evidence)) đã đối chiếu4 journal,12 ACK, seed receipt, final counts/caps,13 source pins và mọi owned process đã shutdown. Artifact này bị Git ignore, không chứa credential.
- Journal/receipt/screenshot gốc nằm trong backend/.private/full-completion, ACL private và ngoài Git. RSA/HMAC/session keys, credential DPAPI giữ nguyên; không in secret hoặc sửa `.env`.
- Không commit/push/merge, không đổi branch. [Báo cáo tổng thể](FULL_COMPLETION_REPORT.md) và [ma trận chức năng](FEATURE_ACCEPTANCE_MATRIX.md) liệt kê phần chưa nghiệm thu/contract cần owner quyết định.
