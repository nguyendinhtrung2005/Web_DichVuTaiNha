# Checkpoint C — plan tiếp tục từ C03

> Các biên bản A/B/C là lịch sử nghiệm thu trên môi trường local đã được duyệt, không phải hướng dẫn khởi tạo lại. Kết quả C cuối là 73 hàng/30 bảng. D0.1 chỉ sửa source, test và tài liệu; không khởi động MySQL, seed, replay hoặc thay quyền. Các bản sửa D0.1 chưa được chạy lại trên database thật. [Target / evidence / source pins](CHECKPOINT_TOOLS.md).

**ĐÃ PHÊ DUYỆT VÀ THỰC THI MỘT PHẦN.** Người dùng trả lời “Phê duyệt tiếp tục C từ C03 đúng plan” ngày21/12/2026. [Lượt C gốc](CHECKPOINT_C_EXECUTION.md) đã seed và PASS C01/C02, rồi dừng C03 do1142. Continuation này PASS C03/C04 và dừng C05 trước mutation Staff do harness sai route, giữ42 hàng/24 bảng. Các lượt C05/C08 được duyệt sau đó đã hoàn tất C01–C12 trong scope C, cuối73 hàng/30 bảng: [nghiệm thu cuối](CHECKPOINT_C_FINAL_ACCEPTANCE.md). Không chạy lại plan35 hàng dưới đây; pin JSON/baseline lịch sử giữ nguyên.

`checkpoint-c-continuation.review.json` ([private evidence](CHECKPOINT_TOOLS.md#evidence)), SHA-256 **`6d5cb17e26b23d78cda517e583430eb93510cabdf0fa6d531bfd1a4a5fc529e1`**. Generator/guard: [local-completion-continuation.mjs](../backend/scripts/local-completion-continuation.mjs). SQL fixture8c261963…ddab8 và GRANT B không thay đổi.

## Target và điều kiện bắt buộc

- Đúng loopback3310/cleanhome_team_local, UUID `target.serverUuid (private profile)`, backend/.private/mysql-3310/data; không3306.
- Baseline live phải đúng35 hàng/21 bảng theo JSON, cả29 hàng seed và Customer9001004/booking1/Cash intent hiện hữu. Schema50/76/35 ENFORCED; quyền B nguyên vẹn. Không có assignment hoặc cash confirmation.
- Booking1 vẫn PENDING/LEGACY, branch9001201, không snapshot/required count, scheduledAt `2026-12-22T01:00:00.000Z`; Cash intent `c974798022844d9f8efd464ad87daf28` vẫn QA/CASH/UNPAID100000, received0, đúng Customer.
- Journal C gốc đúng checksum, chứng minh đã dừng và shutdown. Chưa có continuation journal/result. Source pin hai file fix phải khớp JSON.
- Hết hiệu lực trước UTC `2026-12-22T00:00:00Z` (07:00 Việt Nam22/12), để còn lịch tương lai. Drift hoặc hết hạn thì dừng trước API ghi, không tự đổi giờ fixture.

## Thay đổi được đề nghị

1. Khởi động đúng instance sở hữu và kiểm tra live toàn bộ điều kiện trên. Chỉ dùng lại private runtime C, DPAPI identities/config, RSA/HMAC/session keys và bốn principal B; không sinh lại credential/key/account seed hoặc sửa `.env`.
2. Login lại Customer9001004 và Admin9001001 qua form để có session thật sau restart. Bỏ C01/C02, không đăng ký lại Customer A hoặc tạo lại booking1.
3. Tiếp tục C03 bằng **cùng** Admin operationId `3feffad8-a175-45b7-a837-c7751cfc4b54` và body set-branch9001201/expectedStatus=pending/reason cũ. Dữ liệu chỉ đọc đã chứng minh command cũ chưa tạo decision hoặc assignment. Source sửa FOR SHARE đã unit/readonly MySQL PASS; giữ GRANT B.
4. Thực hiện các case còn lại C03–C12: staffing hai seed Staff; Cash QA confirmation/idempotency; Native+BFF login/ownership và FSM→Order ACK; session restart; purchase/reserve/out-of-stock; CRUD các record mới theo quota C; review/moderation; các negative/transport/read recovery và responsive screens.
5. Giữ nguyên **tổng tối đa237 hàng/34 bảng và từng table cap gốc**. Không tăng thêm budget35 hàng đã có. Vẫn tối đa2 Customer đăng ký tổng cộng,4 booking,2 product order,2 Cash confirmation và1 bộ CRUD mới như C. Customer A/booking1 được tính trong quota đã dùng.

Không DDL/schema/GRANT mới, không010/011/012, Native renewal hoặc provider/tiền thật. Flow4/6 vẫn chỉ nghiệm thu phần được hỗ trợ. Root không chạy app, không SQL DML trực tiếp sau seed đã có.

## Chốt thực thi và recovery

Operator chỉ nhận chế độ riêng `--continue-approved-acceptance <SHA>`, không dùng lại `--apply-approved-fixture`. Tạo mới checkpoint-c-continuation.jsonl bằng exclusive create, giữ nguyên journal cũ. Guard từ chối mọi baseline/count/value/source/config drift; tuyệt đối không gọi seed helper trong nhánh này. Các process/log/receipt mới có tên riêng, file hiện hữu được giữ lại.

Mutation được ghi intent/operationId và chỉ ACK khi nhận kết quả đúng; mỗi bước đọc lại counts/caps. Bất kỳ lỗi bất ngờ, unknown outcome hoặc invariant sai: dừng phần ghi, giữ dữ liệu/journal/log, không tự replay/reseed/cleanup/DELETE/DROP/RESET. Cuối lượt dừng có kiểm soát đúng process đã attested; không dừng service/process khác.

Các guard continuation ban đầu có4 unit tests PASS: thiếu approval từ chối trước đọc private path; baseline35 đúng chỉ SELECT; thêm hàng hoặc đổi booking/amount nhận/giờ quá hạn đều từ chối. C03 sau sửa FOR SHARE đã PASS trên instance thật bằng quyền B nguyên vẹn; C04 Native/BFF login và ownership404 PASS. Journal continuation kết thúc C_OWNED_MYSQL_STOPPED, không có Staff transition intent. Các test bổ sung phân biệt case chưa gửi mutation và unknown outcome, kiểm tra baseline42 hàng và chặn dùng lại hash cũ để mở thêm lượt ghi.
