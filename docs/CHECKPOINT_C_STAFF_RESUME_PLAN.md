# Checkpoint C — tiếp tục từ C05 sau kiểm tra chỉ đọc

> Các biên bản A/B/C là lịch sử nghiệm thu trên môi trường local đã được duyệt, không phải hướng dẫn khởi tạo lại. Kết quả C cuối là 73 hàng/30 bảng. D0.1 chỉ sửa source, test và tài liệu; không khởi động MySQL, seed, replay hoặc thay quyền. Các bản sửa D0.1 chưa được chạy lại trên database thật. [Target / evidence / source pins](CHECKPOINT_TOOLS.md).

Ngày21/12/2026. **ĐÃ PHÊ DUYỆT VÀ THỰC THI MỘT PHẦN.** Người dùng trả lời “Phê duyệt tiếp tục C từ C05 đúng plan”. Lượt này PASS C05/C06/C07; C08 đã ACK sáu command rồi dừng PUT service9001403 lỗi503/1142, giữ63 hàng/28 bảng và shutdown đúng process. [Plan tiếp tục C08](CHECKPOINT_C_SERVICE_RESUME_PLAN.md) chuẩn bị riêng sau chẩn đoán chỉ đọc; không chạy lại plan42 hàng dưới đây. Nội dung/pin baseline lịch sử được giữ nguyên.

Cập nhật cuối: plan C08 sau đó đã được duyệt và PASS; tổng C01–C12/73 hàng/30 bảng được ghi tại [nghiệm thu C](CHECKPOINT_C_FINAL_ACCEPTANCE.md).

Trước lượt này, continuation C03 đã PASS C03/C04 rồi dừng C05 trước transition vì harness dùng sai `/cong-viec/1`; route hiện hữu `/don/1` đã được sửa và kiểm tra chỉ đọc. Theo recovery đã duyệt, không tự chạy lại lượt ghi sau lỗi.

`checkpoint-c-staff-resume.review.json` ([private evidence](CHECKPOINT_TOOLS.md#evidence)), SHA-256 **`540a34f8080a2ded7c7a8c1a88f44b45fedb930c12f7118ac35beafa1b84140a`**. JSON pin8 file source và4 journal/receipt hiện hữu. [Guard](../backend/scripts/local-completion-staff-resume.mjs) từ chối hash cũ, checksum drift, bằng chứng không khớp, hết hạn hoặc một lần chạy Staff resume đã bắt đầu. Không sửa các JSON review C/B/continuation cũ.

## Bằng chứng trước phê duyệt

- A/B đã PASS; live identity,50 bảng InnoDB/76 FK/35 CHECK ENFORCED và quyền B được xác minh lại bằng SELECT trong lượt kiểm tra chỉ đọc.
- C01/C02 PASS trên lượt gốc. C03 PASS: Admin set-branch bằng operationId cũ, chốt đội2 Staff, Cash QA xác nhận/idempotency đúng1 confirmation. C04 PASS: Native Auth+BFF form login hai Staff và cross-employee read404.
- Journal continuation có0 `C_BROWSER_TRANSITION_ATTEMPT`,0 request ghi Staff; C05 chưa thực hiện FSM. Lượt lỗi đã shutdown đúng MySQL/app/browser của task.
- Kiểm tra chỉ đọc mới PASS cả `/don/1` và `/don/2`: detail thật, status ASSIGNED, allowedStatus ACCEPTED, nút tiếp nhận enabled; không click transition. Bốn session được khôi phục bằng login các actor cũ; không tạo account nghiệp vụ mới.
- Trình duyệt0 runtime exception/console error/external request/blocked business mutation. Interceptor chỉ cho GET/HEAD/OPTIONS và ba endpoint login được liệt kê; mọi request ghi nghiệp vụ bị chặn. Schema và từng count của50 bảng được đối chiếu trước/sau: **42 hàng/24 bảng**, không thay đổi. Journal xác nhận MySQL đã shutdown; datadir/log/credential giữ nguyên.

Evidence private, bị Git ignore: checkpoint-c-continuation.jsonl, checkpoint-c-staff-readonly.jsonl, checkpoint-c-staff-readonly-result.json và logs/readonly-staff-detail-1.png/2.png. JSON review chỉ lưu SHA, không credential.

## Target và baseline bắt buộc

Host **127.0.0.1:3310**, database **cleanhome_team_local**, UUID **target.serverUuid (private profile)**, datadir **backend\.private\mysql-3310\data**. Không thao tác MySQL96/3306.

Giữ42 hàng hiện hữu theo từng table count trong JSON, gồm29 seed, Customer9001004, booking1 và dữ liệu C03. Booking1 CONFIRMED với STAFFING_V1/required count2, assignment1/2 thuộc employee9001101/9001102, đều ASSIGNED, check-in/out NULL. Cash intent c974798022844d9f8efd464ad87daf28 PAID/QA/CASH, amount/received100000 và đúng1 confirmation. Không có Native transition hoặc business outcome chưa rõ. ScheduledAt vẫn22/12/2026 08:00 Việt Nam; plan hết hiệu lực **trước07:00 Việt Nam22/12/2026**.

## Phạm vi ghi đề nghị

Chỉ tiếp tục **C05–C12** trong [harness hiện hữu](../backend/scripts/local-completion-acceptance.mjs):

1. Login các actor đã có; bỏ seed/C01/C02, không tạo lại Customer A/booking1, không chạy lại Admin decision/staffing/Cash C03 hoặc case ownership C04.
2. C05 thực hiện lần đầu6 transition UI trên assignment1/2: nhận cả hai, bắt đầu cả hai, hoàn thành A rồi B; giữ FSM/ownership/team readiness/không hoàn thành sớm/Native Staff→Order ACK. Không cập nhật trạng thái bằng SQL.
3. C06 kiểm tra session sau restart đúng Staff web process; C07 tối đa2 product orders với reservation/ACK duplicate/out-of-stock; C08/C09 CRUD đúng các record mới trong quota C; C10 review/moderation; C11 ownership/validation/read recovery; C12 responsive các role đã đăng nhập và financial invariants.
4. Dùng lại credential/key/config DPAPI, principal B và QA flags C. Native renewal, AI/Maps, bank/VNPay, fulfillment/provider vẫn OFF. Chỉ Cash QA, không tiền/provider thật, refund hoặc payout.

Các request ghi vẫn đi qua contract API/UI của case C05–C12. Bảng có thể tăng/sửa theo original table caps: users, employees, services, product_categories, products, product_images, product_inventory, product_services, assignments, bookings, booking_status_history, payment_intents, payment_audit, product_orders, product_order_items, product_stock_reservations, reviews, review_moderation và admin_change_receipts; các bảng quota còn lại chỉ theo `checkpoint-c-fixture.v2.review.json` ([private evidence](CHECKPOINT_TOOLS.md#evidence)). Không SQL DML trực tiếp. Không sửa seed account/service/branch hoặc tạo seed mới.

Tổng vẫn **tối đa237 hàng/34 bảng, bao gồm42 hàng đã có**; original per-table caps giữ nguyên. Không tăng quota, GRANT, app principal hoặc schema; không010/011/012, không thay database/config3306. Flow4 delivery và flow6 renewal chỉ báo phần đã kiểm chứng.

## Thực thi và khi lỗi

Operator có mode riêng `--resume-reviewed-staff <SHA mới>`, chỉ chạy sau phê duyệt plan này. Tạo journal/manifest/mysql log mới bằng exclusive create; giữ tất cả file cũ. Trước mọi API ghi phải kiểm tra lại source/evidence pins, đúng instance/quyền/schema và baseline42 hàng.

Seed29 hàng đã COMMIT ACK từ lượt trước; không rollback seed hoặc các API đã ACK. Mỗi mutation tiếp theo dùng transaction/idempotency của API hiện hữu, không có transaction nguyên khối bao trùm browser E2E. Nếu API transaction lỗi biết rõ thì để handler rollback theo contract; nếu mất ACK/unknown outcome thì dừng và đọc receipt/journal, không suy đoán rollback hay gửi lại. Bất kỳ lỗi/invariant/cap drift: **dừng phần ghi, giữ datadir/log/receipt; không tự replay/reseed/DELETE/DROP/RESET/cleanup**. Chỉ shutdown process được chứng minh do task tạo.

Việc xin duyệt lại xuất phát từ điều kiện recovery đã được duyệt trong [continuation plan](CHECKPOINT_C_CONTINUATION_PLAN.md) và [BACKEND_TEAM_RULES.md mục15](../BACKEND_TEAM_RULES.md#15-quy-tắc-database-seed-và-triển-khai-an-toàn): “Trước mọi lệnh ghi … rồi chờ phê duyệt.” Phê duyệt cũ đã dùng cho lượt C03 bị dừng; không tự mở thêm lượt ghi bằng hash đó.
