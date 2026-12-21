# Plan review Product010, Delivery011 và Catalog012

**Chỉ chuẩn bị offline, chưa duyệt hoặc thực thi.** Checkpoint A/B và đề nghị C đều không bao gồm các proposal này. Header đường dẫn3309/clone QA lịch sử trong SQL không phải target được phép của lượt này; không sử dụng instance, backup hoặc credential đó.

| Proposal hiện hữu | SQL offline | Ảnh hưởng dự kiến |
| --- | --- | --- |
|010_product_fulfillment.REVIEWED.sql |6 DDL:3 CREATE TABLE,3 ALTER TABLE;8 FK mới;13 CHECK expressions, thay1 CHECK cũ | product_fulfillments/product_fulfillment_commands/product_stock_operations; FK active command; stock RESERVED/RELEASED/CONSUMED; inventory quantity/reserved invariant |
|011_product_staff_delivery.PROPOSAL.sql |3 CREATE TABLE,9 FK,14 CHECK | product_delivery_contracts/assignments/commands; phụ thuộc010; Order sở hữu ghi, Native Staff không được ghi trực tiếp |
|012_catalog_write_receipts.PROPOSAL.sql |1 CREATE TABLE,1 FK,6 CHECK | catalog_write_receipts cho actor/action/hash/version/result; không tự cấp quyền hoặc mở policy Catalog |

Đếm trên statement thật sau bỏ comment, chưa phải metadata MySQL. Nếu áp dụng lần lượt trên schema001–009 nguyên vẹn, kỳ vọng010:53 bảng/84 FK/47 CHECK; thêm011:56/93/61; thêm012:57/94/67. Số CHECK010 tính bỏ chk_product_stock_status cũ trước khi thêm lại; không cộng trùng. Bước thực thi tương lai phải đối chiếu CHECK ENFORCED, index/collation/FK columns và schema checker của từng module, không chỉ đếm.

Checksum SHA-256 của file hiện tại:

-010: `26a9144f346e06de6002b79907aa117f51666b88d26fc7226e2d4654020859b1`.
-011: `4df7ddbec101ce1466e0d9bea6a51e418995e0d373a6ef4710e93265b3e22197`.
-012: `35e10bb57582bebead0cb1c3410ce3aaa947242ce9d325d87a84ebd3a790fb20`.

Trước khi đề nghị duyệt DDL phải có target clone/local mới chính xác, port/UUID/datadir, source baseline đã đối chiếu, backup và restore rehearsal được phép, file SQL pin, quyền từng principal và fixture/API write caps riêng. Chưa có target/phê duyệt cho lượt này nên chưa tạo clone hoặc dump. DDL không rollback nguyên khối: dừng ngay khi lỗi, giữ datadir/log, không tự DROP/RESET/chạy lại. Không dùng IF NOT EXISTS để che drift.

Rehearsal cần kiểm tra thêm:010 payment receipt và stock terminal journal cùng transaction/recovery, không consume hai lần hoặc giải phóng reserve trái quyền;011 branch/employee ownership, assignment revision/FSM/ACK, đồng thời assign/void/deliver và receipt gắn payment;012 exact actor/action/body/version, stale/concurrent mutation, COMMIT ACK/unknown result và recovery không gửi lại lệnh khác. Unit/contract suites hiện PASS chưa thay thế các kiểm tra MySQL/HTTP/browser này.

Policy còn phải chốt riêng gồm cancellation sau thanh toán/refund, nguồn xác nhận delivery, rollout STAFF_REQUIRED cho đơn mới và quyền Catalog command. Giữ guard/runtime OFF cho đến khi schema, policy và acceptance đầy đủ. Không backfill đơn cũ hoặc tự chuyển tiền/refund/payout.
