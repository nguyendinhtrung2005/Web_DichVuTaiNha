# Checkpoint C — kết quả thực thi và điểm dừng

> Các biên bản A/B/C là lịch sử nghiệm thu trên môi trường local đã được duyệt, không phải hướng dẫn khởi tạo lại. Kết quả C cuối là 73 hàng/30 bảng. D0.1 chỉ sửa source, test và tài liệu; không khởi động MySQL, seed, replay hoặc thay quyền. Các bản sửa D0.1 chưa được chạy lại trên database thật. [Target / evidence / source pins](CHECKPOINT_TOOLS.md).

Ngày21/12/2026, người dùng đã chọn “1 — Phê duyệt Checkpoint C đúng plan và phạm vi trên”. Pin fixture: `8c2619636115f6560ab6610213f107ae114c0c2c85ea71acaac0691c125ddab8`.

**Kết quả cuối: CHECKPOINT_C_BOUNDED_ACCEPTANCE_PASS; seed29 hàng và C01–C12 PASS qua các lượt đã duyệt.** Kết thúc73 hàng/30 bảng, giữ mọi dữ liệu và shutdown đúng process; [nghiệm thu và giới hạn](CHECKPOINT_C_FINAL_ACCEPTANCE.md). Phần dưới ghi các lượt lịch sử/điểm dừng/chẩn đoán, không phải hướng dẫn replay. Target vẫn `127.0.0.1:3310/cleanhome_team_local`, UUID `target.serverUuid (private profile)`.

| Giai đoạn/case | Kết quả thực tế |
| --- | --- |
| Live preflight | Đúng binary/config/PID cha–con/listener/UUID/datadir; schema50 bảng/76 FK/35 CHECK ENFORCED; quyền B và kết nối đọc4 principal khớp; business rows0 trước seed |
| Seed |16 INSERT/29 hàng/16 bảng trong một transaction; COMMIT có ACK và read-back đúng.3 account Admin/Staff A/B mới, hash Native; candidate credential DPAPI lưu trước transaction |
| Runtime | Portal/Native Auth/Order/Staff và3 web production khởi động qua launcher bind127.0.0.1; app dùng principal B, root chỉ seed/đối chiếu; provider/renewal/010/011/012 OFF |
| C01 | PASS browser form đăng ký Customer A, logout/login lại, auth session đúng Customer9001004; tổng30 hàng |
| C02 | PASS wizard4 bước đặt dịch vụ9001401 bằng form, lịch22/12/2026 08:00 Việt Nam; booking1; chọn Cash QA và đọc intent UNPAID100.000 VND; tổng35 hàng |
| C03 | Admin login/session và GET booking1 PASS; POST admin/orders/1/decisions set-branch trả503 SERVICE_UNAVAILABLE. Dừng ngay, chưa gọi staffing, xác nhận Cash, Staff FSM, mua sản phẩm hoặc CRUD |
| Kết thúc | Đóng đúng browser/app process của task; journal xác nhận C_OWNED_MYSQL_STOPPED. Giữ datadir, key/config DPAPI và log; không DELETE/DROP/RESET/cleanup |

Private evidence: `backend/.private/full-completion/checkpoint-c.jsonl`, `checkpoint-c-seed-result.json`, `owned-processes.json`, `logs/flow1-customer-booking.png` và logs từng process. Không đưa các file này hoặc credential vào Git. Không đọc credential bằng tool output; operator chỉ decrypt trong RAM để chạy đúng task.

## Trạng thái dữ liệu sau điểm dừng gốc C03

35 hàng trên21 bảng, còn dưới caps237/34.4 users gồm3 seed +1 Customer;1 booking/1 item/1 history;1 Cash intent/1 audit. Assignment, payment_confirmation, payment_attempt, refund, product_order, admin_receipt và review đều0. Booking1=PENDING, decision_state=LEGACY, branch9001201; payment `c974798022844d9f8efd464ad87daf28`=CASH/QA/UNPAID, amount100000, received0. Chưa có xác nhận thu tiền hoặc chuyển tiền thật.

Operation ID của Admin command bị lỗi: `3feffad8-a175-45b7-a837-c7751cfc4b54`. Read-back không có decision/history mới sau lỗi. C01/C02 và seed được giữ nguyên, không tạo lại Customer hoặc booking.

## Chẩn đoán chỉ đọc và bản sửa source

Đã khởi động lại đúng instance để SELECT/EXPLAIN và locking SELECT trong transaction chỉ đọc dữ liệu rồi ROLLBACK; không có SQL INSERT/UPDATE/DELETE/DDL/GRANT hoặc API mutation sau điểm dừng. Cả50 bảng được đếm trước/sau; dữ liệu vẫn35 hàng.

Trên principal Portal B thật:

- EXPLAIN đều thành công, chưa đủ chứng minh quyền locking read.
- SELECT branch/branch_services và service_auto_assignment_config với FOR UPDATE bị `ER_TABLEACCESS_DENIED_ERROR`, errno1142.
- Cùng SELECT với FOR SHARE PASS. Shared lock giữ được dữ liệu tham chiếu ổn định: phiên khác SELECT FOR UPDATE NOWAIT bị3572 ER_LOCK_NOWAIT; sau reader ROLLBACK thì lấy exclusive lock được.
- Phần đọc của `mutateAdmin` source đã sửa chạy hết bằng credential B; adapter chặn DML trước khi gửi tới MySQL. Không gọi lại HTTP mutation thất bại để thử.

Sửa7 locking reads trên dependency chỉ đọc trong [repository.portal.js](../backend/order-service/src/repository.portal.js) và [staffing-planner.js](../backend/order-service/src/staffing-planner.js) sang FOR SHARE. Booking/assignment/employee vẫn giữ FOR UPDATE; không tăng GRANT. Hai regression tests bổ sung,21 test liên quan PASS; full backend sau sửa:1131 PASS/0 FAIL/9 SKIP trên1140 tests, trước4 test guard continuation mới. Cơ chế quyền và shared lock phù hợp [tài liệu MySQL Locking Reads](https://dev.mysql.com/doc/refman/9.7/en/innodb-locking-reads.html), được kiểm tra trực tiếp trên9.6.0 của task.

## Continuation đã duyệt và kiểm tra C05 chỉ đọc

Người dùng phê duyệt “Phê duyệt tiếp tục C từ C03 đúng plan”, pin6d5cb17e…529e1. Operator dùng lại credential/key/config DPAPI và đúng baseline35 hàng, không seed/đăng ký Customer A/tạo booking1. Hai lần kiểm tra resource trước đó dừng trước tạo journal/khởi động MySQL vì RAM thấp; sau khi tài nguyên đạt guard mới thực thi continuation, không hạ ngưỡng để chạy.

| Case | Kết quả thực tế |
| --- | --- |
| C00 | Login Customer9001004 đã có PASS; không đăng ký lại |
| C03 | Admin form login, set-branch cùng operationId cũ PASS; explicit staffing2 người/snapshot assignment1,2 PASS; xác nhận Cash QA và replay cùng body/operationId trả đúng1 confirmation PASS |
| C04 | Staff A/B form login Native Auth+BFF, danh sách đúng assignment1/2, cross-employee detail404 PASS |
| C05 | Dừng tại wait UI do harness dùng `/cong-viec/1` trong khi route thật là `/don/1`; chưa có C_BROWSER_TRANSITION_ATTEMPT hoặc API PATCH Staff |
| Kết thúc | checkpoint-c-continuation.jsonl ghi C_OWNED_MYSQL_STOPPED lúc21/12/2026 01:50:54UTC; giữ mọi dữ liệu/log, không replay |

Live preflight/chẩn đoán sau đó chỉ đọc xác nhận schema50/76/35 ENFORCED/quyền B giữ nguyên và **42 hàng/24 bảng**. Khác baseline35: assignments+2, booking_decision_history+1, booking_status_history+2, payment_confirmations+1, payment_audit+1. Booking1 CONFIRMED, STAFFING_V1 required2; assignment1/2 ASSIGNED/check-in/out NULL. Cash intent QA PAID100000/received100000, đúng1 confirmation. Không tiền/provider thật hoặc Native transition.

Harness đã sửa canonical `/don/:id` và có regression đối chiếu route policy frontend thật. Lượt riêng `--inspect-before-first-staff-mutation` PASS cả hai detail/status/nút tiếp nhận, không click transition; interceptor chặn mọi business write ngoài ba endpoint login, root chỉ SELECT kiểm tra. Cả50 table counts/business states giữ nguyên trước/sau.0 runtime exception/console error/external request/blocked business mutation, bốn actor đăng nhập cũ. Đóng đúng apps/browser/MySQL đã attested, journal checkpoint-c-staff-readonly.jsonl kết thúc C_OWNED_MYSQL_STOPPED; receipt CHECKPOINT_C_STAFF_READONLY_VERIFIED.

Chưa dùng lại hash6d để mở lượt ghi mới. [Plan C05–C12](CHECKPOINT_C_STAFF_RESUME_PLAN.md), pin540a34f8…4140a, giữ42 hàng và bỏ C01–C04, đang chờ phê duyệt theo recovery rule đã duyệt. Không seed lại hoặc lặp Cash confirmation/Admin staffing.

Kiểm tra source cuối lượt: full backend1152 tests gồm1143 PASS/0 FAIL/9 SKIP; ESLint backend0 lỗi/0 cảnh báo; git diff --check PASS. Loader mới đã đối chiếu pin source/evidence và plan540a34f8…4140a bằng thao tác chỉ đọc, không khởi động database hoặc gửi SQL. Working tree225 paths, staging rỗng, không conflict, không private/artifact/.env trong danh sách Git và không thấy secret signature trong các file thay đổi; phép quét mẫu không phải bảo đảm tuyệt đối không có secret.

## Lượt C05 đã duyệt, PASS C05–C07 và điểm dừng C08

Người dùng phê duyệt “Phê duyệt tiếp tục C từ C05 đúng plan”, pin540a34f8…4140a. Baseline42 hàng xác minh lại đúng, không seed hoặc lặp C01–C04.

| Case | Kết quả thực tế |
| --- | --- |
| C05 | PASS6 transition UI, mỗi transition có Native Order journal ACK đúng một lần; booking chưa hoàn tất sau Staff A DONE, chỉ COMPLETED sau Staff B DONE; Customer đọc được trạng thái completed;49 hàng |
| C06 | PASS restart đúng Staff web và đọc session giữ nguyên actor/expiresAt; Native renewal vẫn OFF;49 hàng |
| C07 | PASS API purchase/reserve2, duplicate cùng requestKey trả cùng order1, out-of-stock order2 FAILED; stock20/reserved2;53 hàng. Delivery010/011 chưa bật |
| C08 một phần | Sáu receipt COMMITTED: Customer9001005 create/update/lock, Staff9001006 create/verify và service9001403 create. PUT service9001403 operation444052b3-c4d8-4b02-a6aa-9edb5627905c trả503, không ACK. Dừng ngay và shutdown đúng instance/apps/browser |

Chẩn đoán chỉ đọc sau dừng:63 hàng/28 bảng trước/sau, failed receipt absent, service9001403 vẫn giá110000/active/version tạo ban đầu; sáu Native ACK và sáu receipt C08 COMMITTED còn nguyên. Bản v3 dùng UTC session và chạy chính guard baseline mới: schema/counts/booking COMPLETED/assignments DONE/stock/owners/receipts/service version đều PASS.

Nguyên nhân service1142: SELECT JOIN services/service_categories với FOR UPDATE khóa cả dependency chỉ có SELECT. Sửa thành FOR UPDATE OF s FOR SHARE OF c, giữ service write lock và category stability; actual locking SELECT PASS, writer/read-lock cạnh tranh bị3572. Đồng thời phát hiện review immutable có cùng lỗi: FOR UPDATE1142 trên principal B, FOR SHARE PASS dù chưa có review. Moderation giữ exclusive lock trên review_moderation và expectedVersion, chỉ shared-lock nội dung review. Không tăng GRANT hoặc đổi schema/config. Cơ chế tham chiếu [MySQL locking reads](https://dev.mysql.com/doc/refman/9.7/en/innodb-locking-reads.html), cú pháp/quyền đã kiểm tra trực tiếp trên9.6.0.

31 test Admin CRUD/HTTP và5 recovery tests PASS; full backend1159 tests gồm1150 PASS/0 FAIL/9 SKIP, ESLint0/0 và git diff --check PASS. [Plan tiếp tục C08](CHECKPOINT_C_SERVICE_RESUME_PLAN.md), pin471e65d7…0f4c6f, chờ duyệt. Retry chỉ command service cũ bằng đúng body/version/operationId, bỏ mọi C01–C07 và action C08 đã ACK; không tự mở thêm lượt ghi bằng pin540.

## Lượt C08 đã duyệt và kết quả cuối

Người dùng phê duyệt “Phê duyệt tiếp tục C08 đúng plan”, pin471e65d7…0f4c6f. Guard lại xác minh63 hàng và các receipt/version/owners/native ACK; chỉ retry PUT service bằng body/version/operationId444052b3-c4d8-4b02-a6aa-9edb5627905c cũ. Không lặp C01–C07 hoặc sáu action C08 đã ACK.

| Case | Kết quả thực tế |
| --- | --- |
| C08 | PASS service update rồi inactivate;65 hàng, Customer/Staff/seed giữ nguyên |
| C09 | PASS basic category9001502/product9001603 create/update/inactivate;69 hàng |
| C10 | PASS review1 và moderation APPROVED, không sửa nội dung review;72 hàng |
| C11 | PASS Customer B9001007 đăng ký, cross-owner404/Admin403/invalid400, browser GET network failure/recovery;73 hàng |
| C12 | PASS3 role×3 viewport1440/768/390;0 overflow/runtime/console/external provider request; Admin1 và Cash QA PAID100000/received100000 đúng;73 hàng |

Final receipt CHECKPOINT_C_ACCEPTANCE_RECORDED, checkpoint-c-service-resume.jsonl kết thúc C_OWNED_MYSQL_STOPPED; không có unconfirmed app shutdown. Tổng hợp4 journal chỉ có đúng1 ACK thành công cho mỗi case C01–C12. Source13 pins khớp, seed COMMIT ACK đúng một lần, từng table cap và tổng73/30 dưới237/34. Không ghi MySQL thêm sau khi tổng hợp evidence; datadir/log/credential được giữ nguyên.

## Phần chưa nghiệm thu

Mọi case C01–C12 đã PASS trong phạm vi đã định nghĩa. Chưa nghiệm thu toàn bộ UI CRUD, mọi màn hình authenticated/a11y, live unknown-COMMIT fault injection, restore/deployment. Flow4 delivery vẫn chặn010/011; Native renewal/provider còn thiếu contract/config và giữ OFF. Không kết luận toàn hệ thống hoàn tất.

Theo plan C mục6 và recovery của continuation đã duyệt, lỗi phải dừng phần ghi và giữ bằng chứng. Phê duyệt seed C hoặc continuation C03 không được coi là cho phép tự chạy lại suite sau điểm dừng mới.
