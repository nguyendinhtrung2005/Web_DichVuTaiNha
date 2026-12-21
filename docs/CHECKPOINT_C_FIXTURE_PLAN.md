# Checkpoint C — fixture mới và tích hợp local có giới hạn

> Các biên bản A/B/C là lịch sử nghiệm thu trên môi trường local đã được duyệt, không phải hướng dẫn khởi tạo lại. Kết quả C cuối là 73 hàng/30 bảng. D0.1 chỉ sửa source, test và tài liệu; không khởi động MySQL, seed, replay hoặc thay quyền. Các bản sửa D0.1 chưa được chạy lại trên database thật. [Target / evidence / source pins](CHECKPOINT_TOOLS.md).

**ĐÃ PHÊ DUYỆT; PHẠM VI CHECKPOINT C ĐÃ PASS.** Người dùng duyệt C gốc ngày21/12/2026 rồi duyệt riêng các lượt tiếp tục từ C03/C05/C08 sau từng điểm dừng. Seed29 hàng COMMIT ACK đúng một lần; C01–C12 có bằng chứng PASS, cuối73 hàng/30 bảng, mọi owned process đã shutdown. [Nghiệm thu và giới hạn](CHECKPOINT_C_FINAL_ACCEPTANCE.md), [biên bản lịch sử](CHECKPOINT_C_EXECUTION.md). Không chạy lại fixture/operator. Pin JSON giữ nguyên; trạng thái lịch sử trong JSON không thay thế approval ghi riêng trong journal. Đây là fixture tổng hợp, không phải dữ liệu khách hàng hoặc tuyên bố toàn hệ thống production ready.

[Preflight ngày21/12/2026](CHECKPOINT_C_PREFLIGHT.md): sáu mục sẵn sàng để phê duyệt, không ghi MySQL. Guard transaction seed và7 failure-injection test đã bổ sung; pin SQL/JSON và phạm vi không đổi. Tổng237 hàng qua API không thuộc một transaction nguyên khối.

## Target và bản SQL cần duyệt

- Duy nhất `127.0.0.1:3310/cleanhome_team_local`, UUID `target.serverUuid (private profile)`.
- Datadir `backend\.private\mysql-3310\data`, config A giữ nguyên. MySQL96/3306 không nằm trong phạm vi.
- `checkpoint-c-fixture.v2.review.json` ([private evidence](CHECKPOINT_TOOLS.md#evidence)), SHA-256 **`8c2619636115f6560ab6610213f107ae114c0c2c85ea71acaac0691c125ddab8`**. File v1 không được sử dụng.
- [Generator/validator chỉ đọc](../backend/scripts/local-completion-fixture-plan.mjs), [3 test offline](../backend/tests/local-completion-fixture-plan.test.js) đã PASS. Đối chiếu cột, số placeholder, FK fixture, password hash bind, target, expiry và phạm vi không cần MySQL. Chưa phải chạy seed thật.
- Chỉ hợp lệ trong khoảng UTC `2026-12-20T00:00:00Z` đến trước `2026-12-27T00:00:00Z`. Availability kết thúc `2026-12-28T00:00:00Z`. Kế hoạch quá hạn phải review lại.

## Seed đúng29 hàng/16 INSERT/16 bảng

| Bảng | Hàng mới | Mục đích |
| --- | ---: | --- |
| users |3 | Admin, Staff A/B mới; số điện thoại tổng hợp0900001001/2/3, email example.invalid |
| branches |1 | Chi nhánh tổng hợp9001201 |
| employees |2 | Staff A/B ACTIVE, VERIFIED, đúng chi nhánh |
| service_categories |1 | Danh mục dịch vụ tổng hợp |
| services |2 | Dịch vụ60/90 phút, giá100.000/150.000 VND để thử đơn |
| skills |1 | Kỹ năng thử nghiệm |
| employee_skills |2 | Hai Staff có kỹ năng trên |
| employee_availability |2 | Khoảng UTC tuần kiểm thử, không thay lịch thật |
| branch_services |2 | Hai dịch vụ tại chi nhánh trên |
| service_auto_assignment_config |2 | skills_verified phục vụ staffing007 |
| service_required_skills |2 | Yêu cầu kỹ năng cho hai dịch vụ |
| product_categories |1 | Danh mục sản phẩm tổng hợp |
| products |2 | Giá10.000/20.000 VND, không giao dịch thật |
| product_images |2 | Asset placeholder local |
| product_inventory |2 | Tồn20/0, reserve ban đầu0 |
| product_services |2 | Liên kết sản phẩm/dịch vụ thử nghiệm |

ID seed tường minh9001001–9001902 theo JSON, marker `FULL_COMPLETION_20261220`. Không seed booking, assignment, payment, review, audit hoặc kết quả hoàn thành. Không seed branch_service_areas: Admin phải xác nhận chi nhánh và tạo staffing snapshot007 qua API; không giả lập auto-assign để bỏ qua kiểm tra.

Tạo ba mật khẩu ngẫu nhiên mới, hash bằng Native Auth scrypt tương thích Portal; SQL chỉ bind hash trong bộ nhớ. Lưu candidate password/hash bằng DPAPI trước transaction để có bằng chứng khi mất ACK. Không lưu plaintext trong MySQL, không in credential, không dùng password/backup QA cũ. Customer mới đăng ký qua API thật.

## Runtime private và cổng

Tạo mới `backend\.private\full-completion` sau khi xác minh không chứa dữ liệu và không phải symlink/reparse point. ACL chỉ tài khoản vận hành hiện tại, SYSTEM, Administrators; kế thừa bị tắt trước khi ghi secret. Không sửa `.env` hiện hữu, không đưa private key/config/log/session vào Git.

Hai RSA2048 key riêng cho Portal/Native; Admin HMAC và BFF session key32 byte riêng; internal tokens mới. Identity/runtime config DPAPI, key file và session vault ACL private. Tham số nhạy cảm chỉ truyền RAM/env của process con hoặc stdin, không command line/log. Root chỉ seed/đối chiếu; app dùng đúng bốn principal B, không CREATE USER/GRANT thêm.

| Thành phần | Loopback port | Kết nối MySQL tối đa |
| --- | --- | ---: |
| Customer/Staff/Admin web production |3001/3002/3003 |0 |
| Portal gateway |4000 |0 |
| Portal Auth/User/Catalog/Order/Staff/Payment/Review |4001–4007 |1 mỗi service |
| Native Auth/Order/Staff |4401/4404/4405 |2 mỗi service |

Trước khi chạy: kiểm tra toàn bộ cổng trống; không dừng process lạ. Tiến trình MySQL phải được đối chiếu binary/config, parent-child PID, listener127.0.0.1:3310, UUID/datadir và schema50/76/35 ENFORCED. Kiểm tra receipt A/B và quyền B không drift, cả50 bảng nghiệp vụ vẫn0 hàng; khác điều kiện thì dừng trước seed.

Backend dùng NODE_ENV=development để kiểm thử các QA guard hiện có; web dùng production build. Chỉ bật PAYMENT_V2_ENABLED, STAFFING_V1_ENABLED, SERVICE_CANCELLATION_V1_ENABLED, STAFFING_RESCHEDULE_ENABLED, ADMIN_CRUD_ENABLED; ADMIN_STAFF_CREATE_MODE=pending, REVIEW_MODERATION_MODE=preapproval. Đây là cấu hình kiểm thử local, chưa phê duyệt production.

Giữ BANK_TRANSFER_ENABLED, VNPAY_ENABLED, PRODUCT_FULFILLMENT_ENABLED, STAFF_SESSION_RENEWAL_ENABLED, STAFF_SUPPORT_AI_ENABLED=false. Delivery011, Catalog012 và address write policy giữ guard chưa duyệt trong source, không giả định một biến env có thể cấp quyền. Không gọi Maps billing/AI/merchant/SMS/email bên ngoài. Staff BFF trỏ Native Auth4401/Staff4405; JWT issuer/audience/key riêng, JWKS/introspection đúng contract. Session file tồn tại qua restart chỉ đến giới hạn JWT/TTL đã kiểm tra; không bật renewal khi Native Auth chưa có endpoint provider tương ứng.

## Phạm vi API ghi sau seed

Chỉ dùng endpoint hiện hữu với auth/CSRF/RBAC thật, thông qua UI/API và lời gọi service-to-service được ứng dụng tạo. Không gửi SQL nghiệp vụ trực tiếp sau seed. Không thay handler hoặc bypass middleware cho E2E. DTO/SQL giữ nguyên các repository đã có trong nhánh.

| Flow | Thao tác được phép | Giới hạn |
| --- | --- | --- |
|1 | POST auth/register/login/logout; PATCH users/me; POST orders; POST payment-ledger/orders/service/:id; Customer đọc kết quả | Tối đa2 Customer, phone0900002001/2; tối đa4 booking tổng cộng |
|2 | Admin portal-auth/login; POST admin/orders/:id/decisions; PUT staffing; POST staffing/replacements hoặc staffing/reschedule; POST admin/payment-ledger/:id/confirm | Chỉ booking mới, đúng revision/operationId; tối đa2 xác nhận CASH, environment QA, không tiền thật |
|3 | Native/BFF login/logout; PATCH staff/me/jobs/:assignmentId/status; notification read/read-all; UC12 prepare/inspect/ACK do Staff gọi Order | Chỉ Staff A/B và assignment mới; giữ FSM, snapshot/count/ownership/ACK, không ép COMPLETED bằng SQL |
|4 | POST product-orders; đọc reservation/tồn; thử duplicate/out-of-stock; release qua contract hiện hữu nếu phát sinh | Tối đa2 product order; không fulfillment/consume/delivery010/011 |
|5 | Admin009 accounts/services POST, PUT/:id, PATCH/:id/status, accounts/:id/verification; Customer POST orders/:id/reviews; Admin PATCH reviews/:id/moderation; basic product/category CRUD | Tối đa1 Customer/1 Staff pending/1 service/1 product/1 product-category mới,1 review; chỉ sửa/vô hiệu hóa record mới tạo trong flow, bảo vệ seed |
|6 | Auth ownership/invalid input/duplicate/stale/parallel cases; khởi động lại đúng process do task tạo, đọc receipt/journal sau timeout | Không tự gửi lại mutation khi kết quả chưa rõ; không refresh giả, không gọi provider |

Caps cuối và từng bước trong JSON: **tối đa237 hàng trên34 bảng** gồm seed và dữ liệu API. Các bảng khác trong schema50 bảng phải tiếp tục rỗng, đặc biệt payments legacy, refund_obligations/refund_transactions. Chưa chấp thuận mở rộng caps, chèn thêm fixture hoặc retry toàn suite nếu vượt giới hạn/lỗi giữa chừng. Các thao tác DELETE chỉ được thực hiện nếu flow basic Catalog cần xóa record mới vừa tạo; không DELETE seed hay dùng cleanup SQL. Không thử hủy booking đã thu tiền để tránh phát sinh refund ngoài phạm vi.

## Transaction, backup và recovery

1. Lưu checksum, private candidate credential và journal trước mọi ghi. Target chưa có dữ liệu người dùng; không import/dump backup cũ, không đọc DB khác.
2. Seed trong đúng một InnoDB transaction, FK/CHECK giữ bật. Không upsert/ignore/retry. Đối chiếu số hàng/ID và FK trong transaction trước COMMIT.
3. Lỗi trước COMMIT: rollback chỉ khi chưa gửi COMMIT và phải có ACK; dừng, giữ candidate/log. Nếu rollback lỗi, discard connection và ghi kết quả chưa rõ.
4. COMMIT đã gửi nhưng mất ACK: discard connection, dừng; không rollback, không chạy lại seed, không tự kết luận thành công. Giữ datadir/log/candidate để kiểm tra chỉ đọc.
5. COMMIT ACK: đối chiếu chính xác29 hàng/16 bảng và không có business rows ngoài seed; chỉ sau đó mới khởi động app/E2E.
6. Mỗi mutation E2E có input/operationId/expected result và read-back bằng API/MySQL, không log secret. Bất kỳ lỗi, row cap/ownership/financial invariant sai: dừng phần ghi, giữ dữ liệu/receipt/log, không chạy lại suite hoặc cleanup tự động.
7. Cuối lượt dừng có kiểm soát đúng process có ownership đã chứng minh; giữ MySQL datadir, fixture, config, session và bằng chứng private. Không DROP/RESET/TRUNCATE, không tự xóa dữ liệu, không tác động MySQL96/3306.

010/011/012, schema/GRANT mới, reset-password policy, Native refresh protocol, refund/payout, provider sandbox và deployment vẫn ngoài Checkpoint C. Kết quả flow4/6 chỉ được báo theo phần đã kiểm chứng; không REAL_PASS toàn flow nếu còn thiếu delivery/renewal.
