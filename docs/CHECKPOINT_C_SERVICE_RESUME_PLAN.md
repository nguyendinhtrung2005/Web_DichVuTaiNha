# Checkpoint C — tiếp tục cập nhật dịch vụ C08 và C09–C12

> Các biên bản A/B/C là lịch sử nghiệm thu trên môi trường local đã được duyệt, không phải hướng dẫn khởi tạo lại. Kết quả C cuối là 73 hàng/30 bảng. D0.1 chỉ sửa source, test và tài liệu; không khởi động MySQL, seed, replay hoặc thay quyền. Các bản sửa D0.1 chưa được chạy lại trên database thật. [Target / evidence / source pins](CHECKPOINT_TOOLS.md).

Ngày21/12/2026. **ĐÃ PHÊ DUYỆT VÀ THỰC THI PASS.** Người dùng trả lời “Phê duyệt tiếp tục C08 đúng plan”. Operator giữ baseline63 hàng, retry đúng command dịch vụ cũ và PASS C08–C12; kết thúc73 hàng/30 bảng, mọi owned process đã shutdown. [Nghiệm thu C cuối](CHECKPOINT_C_FINAL_ACCEPTANCE.md). Phần dưới giữ phạm vi/điều kiện được phê duyệt; không chạy lại operator.

Trước lượt này, plan C05 SHA540a34f8…4140a đã PASS C05/C06/C07; C08 ACK sáu command rồi PUT service9001403 trả503/1142. Operator đã dừng/shutdown, giữ dữ liệu và không tự replay.

`checkpoint-c-service-resume.review.json` ([private evidence](CHECKPOINT_TOOLS.md#evidence)), SHA-256 **`471e65d7289d83a0e9abbba1cca7d8a4ae161a7f5c00803d772452a67e0f4c6f`**. Pin13 source/test files và4 bằng chứng private. [Guard](../backend/scripts/local-completion-service-resume.mjs) và `local-mysql-checkpoint-c.mjs` ([local operator](CHECKPOINT_TOOLS.md#local-operators)) từ chối hash540 cũ, mọi checksum/baseline/receipt/version drift, hết hạn hoặc một lần service-resume đã bắt đầu. Tất cả JSON/journal cũ giữ nguyên.

## Bằng chứng đã đối chiếu

- C01–C04 đã PASS trước đó. C05 PASS đủ6 transition UI, Native Staff→Order ACK, không hoàn thành sớm sau DONE của Staff A; booking1 COMPLETED sau Staff B. C06 PASS session có cùng actor/expiry sau restart Staff web. C07 PASS purchase/reserve2, duplicate trả cùng order, out-of-stock FAILED.
- Sáu receipt C08 COMMITTED: Customer9001005 create/update/lock; Staff9001006 create/verify (employee9001103); Service9001403 create. Không lặp sáu command này.
- Command lỗi là **PUT /api/v1/admin/services/9001403**, operationId **444052b3-c4d8-4b02-a6aa-9edb5627905c**. Live receipt cho ID này không tồn tại; dịch vụ vẫn active, giá110000, tên tạo ban đầu và version `20a8772edd693f85302c52f51f599d98813248f1f616d538fda8abbf76b67424`.
- Chẩn đoán chỉ đọc bằng đúng principal Portal B tái hiện1142: JOIN services/service_categories dùng FOR UPDATE không phân biệt alias. Sửa thành FOR UPDATE OF s FOR SHARE OF c; locking SELECT thật PASS, root writer/read-lock cạnh tranh đều bị3572 khi phù hợp, chứng minh write lock của service và shared lock của category được giữ. Không tăng GRANT.
- Review bất biến có cùng vấn đề quyền trước C10: FOR UPDATE bị1142 dù bảng đang rỗng; FOR SHARE PASS. Source moderation chỉ shared-lock nội dung review, giữ FOR UPDATE trên review_moderation và expectedVersion. Chưa tạo review hoặc chạy moderation thật.
- **31 test Admin CRUD/HTTP và5 test recovery mới PASS**; full backend1159 tests:1150 PASS/0 FAIL/9 SKIP; ESLint0/0. Live guard của chính plan này đã PASS bằng SELECT trên cả50 bảng và business state, không khởi động ứng dụng hoặc gửi API ghi.

Private receipt checkpoint-c-service-readonly-v3-result.json: counts trước/sau đúng63 hàng/28 bảng, sáu Native ACK, sáu receipt C08 đã COMMIT, failed receipt absent và ownedMysqlStopped=true. Giữ các bản chẩn đoán v1/v2; v3 dùng UTC session khi chiếu TIMESTAMP. Credential không xuất hiện trong JSON review hoặc báo cáo.

## Target và baseline

Chỉ **127.0.0.1:3310/cleanhome_team_local**, UUID **target.serverUuid (private profile)**, datadir **backend\.private\mysql-3310\data**. Schema001–009 vẫn50 bảng InnoDB/76 FK/35 CHECK ENFORCED; quyền B/config A giữ nguyên. Không tác động MySQL96/3306.

Giữ nguyên63 hàng/28 bảng theo từng count của JSON:29 seed và các kết quả C01–C08 đã ACK. Booking1/assignment1,2 COMPLETED/DONE; đúng6 Native journal ACK; product orders1/2 PENDING/FAILED cùng Customer9001004; inventory9001601 quantity20/reserved2. Customer CRUD9001005 INACTIVE, Staff CRUD9001006 ACTIVE; service9001403 chưa cập nhật. Cash QA booking1 vẫn PAID100000/received100000 với1 confirmation. Không outcome chưa rõ được phép bỏ qua.

## Phạm vi ghi đề nghị

1. Dùng lại credential/key/config DPAPI và login các actor cũ. Bỏ toàn bộ C01–C07 và sáu action C08 đã ACK; không seed, đăng ký lại Customer A, tạo booking, chạy Native transition, tạo product order, staffing hoặc xác nhận Cash lại.
2. Chỉ retry service update đã lỗi bằng **đúng operationId/body/expectedVersion cũ** trong JSON: service9001403, category9001301, tên `FULL_COMPLETION_20261220 CRUD service updated`, giá120000, unit lan,60 phút và customerConfig nguyên yêu cầu cũ. Khi ACK, inactivate đúng dịch vụ mới bằng version trả về và operationId mới của action status chưa từng gửi.
3. C09 tạo/cập nhật/inactivate đúng1 product-category và1 product mới trong quota C; C10 tạo1 review rồi moderation; C11 đăng ký Customer B còn lại, ownership/validation/read recovery; C12 responsive views và final invariants. Không API ghi ngoài các case còn lại.
4. Bảng còn có thể ghi: services/admin_change_receipts (C08); product_categories/products/product_images/product_inventory/product_services (C09); reviews/review_moderation/admin_change_receipts (C10); users (Customer B C11). Các side effects chỉ được nằm trong original34 table caps của C, không thêm quota. C12 chỉ đọc/chụp evidence.

Tổng vẫn **tối đa237 hàng/34 bảng, bao gồm63 hàng hiện hữu**. Không tạo thêm DB principal/GRANT/schema/seed hoặc credential; không010/011/012,3306, Native renewal, refund/payout, bank/VNPay/AI/Maps/provider hoặc tiền thật. Flow4 delivery/flow6 renewal vẫn chỉ báo phần đã kiểm chứng. Giữ các QA flags C và provider OFF.

## Thực thi và recovery

Mode riêng `--resume-reviewed-service <SHA mới>`, chỉ chạy sau phê duyệt plan này. Tạo journal/manifest/mysql log mới bằng exclusive create; kiểm tra lại target/quyền/schema,13 source pins,4 evidence pins,63 counts và toàn bộ receipt/service version trước API ghi đầu tiên. Guard test đã chạy harness thật với adapters: request ghi đầu tiên duy nhất là PUT service cũ; không lặp Native/product/account writes.

Không có transaction toàn browser suite và không rollback seed/API đã COMMIT. Mỗi API dùng transaction/idempotency hiện hữu. Lỗi trước COMMIT do handler rollback khi có ACK; mất ACK hoặc outcome chưa rõ phải dừng để đọc receipt/journal, không suy đoán rollback và không tự gửi lại. Bất kỳ lỗi/cap drift/invariant sai: **dừng ghi, giữ datadir/log/receipt, không tự replay/reseed/DELETE/DROP/RESET/cleanup**. Cuối lượt chỉ shutdown đúng process đã attested.

Hết hiệu lực **trước07:00 Việt Nam22/12/2026**, cùng cửa sổ C trước đó. Phê duyệt mới cần thiết theo recovery của [plan C05 đã duyệt](CHECKPOINT_C_STAFF_RESUME_PLAN.md) và [BACKEND_TEAM_RULES.md mục15](../BACKEND_TEAM_RULES.md#15-quy-tắc-database-seed-và-triển-khai-an-toàn): “Trước mọi lệnh ghi … rồi chờ phê duyệt.” Không dùng lại hash540 để mở lượt ghi khác sau lỗi.
