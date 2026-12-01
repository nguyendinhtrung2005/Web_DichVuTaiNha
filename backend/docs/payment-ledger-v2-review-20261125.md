# Review thanh toán và migration 008 — 25/11/2026

Trạng thái: PARTIAL / BLOCKED đối chiếu MySQL sống. Không cho phép áp dụng migration qua tài liệu này.

## Bản SQL được review

- File: `databases/migrations/008_payment_ledger.sql`.
- SHA-256: `9e497df388f087f0ba915efc8550e1d7aa0a53cab755c6e5cc4cd77cbff0fbdc`.
- 6 CREATE TABLE InnoDB + 1 ALTER TABLE product_orders; 6 PK, 14 unique index ngoài PK, 13 FK và 15 CHECK (kể cả CHECK của payment_choice).
- Không có INSERT/backfill, UPDATE dữ liệu cũ, DROP hoặc thay đổi `payments`. Không sửa enum/check `product_orders.payment_method` của migration 004.
- 004 SHA-256: `5b6e8886503d963ccef5360424410d5b0efb822110c288c93c7842635723eba3`.
- Chưa thay đổi 004/008 và chưa chạy DDL/seed/import. Cấu trúc nguồn không phải bằng chứng cấu trúc DB đang chạy.

## Tính tương thích và tác động

| Nội dung | Kết quả review nguồn | Cần kiểm chứng trên QA |
|---|---|---|
| Service booking | intent.booking_id FK bookings.id; unique mỗi booking | BIGINT signed/PK/InnoDB và dữ liệu chủ sở hữu thật |
| Product order | intent.product_order_id riêng, XOR với booking_id | product_orders của 002 và payment_method/check của 004 đã có |
| Payment legacy | payments không bị backfill hoặc tự PAID; paid/provider cũ phải đối soát trước khi tạo ledger | Kiểu cột/query thực tế, số bản ghi và thanh toán cũ |
| Migration 004 | Giữ VARCHAR(16), NULL/CASH/TRANSFER; mới dùng payment_choice VARCHAR(20), NULL/CASH/BANK_TRANSFER/VNPAY | CHECK đúng nội dung, ENFORCED và đúng bảng |
| Số tiền | Whole VND dương <=9.999.999.999; không làm tròn hoặc đổi giá | Đếm tổng legacy bằng 0, vượt giới hạn hoặc có phần lẻ; không tự chuyển đổi |
| Transaction | Row lock order → intent → attempt, receipt/audit trong cùng transaction; rollback/commit uncertainty có guard | InnoDB thực tế, concurrent connections, restart và recovery |
| Dữ liệu hiện hữu | Chỉ thêm cột nullable nên hàng product cũ giữ NULL; không suy PAID | Chưa đọc được row counts hiện tại vì QA3309 OFF/resource guard |

MySQL cần CHECK được thực thi, tối thiểu 8.0.16. Atomic DDL của MySQL không biến cả file nhiều statement thành một transaction có thể rollback chung. Một CREATE/ALTER thành công vẫn có thể tồn tại nếu statement sau thất bại. Nguồn: [CHECK](https://dev.mysql.com/doc/refman/8.0/en/create-table-check-constraints.html), [implicit commit](https://dev.mysql.com/doc/refman/8.0/en/implicit-commit.html), [atomic DDL](https://dev.mysql.com/doc/refman/8.0/en/atomic-ddl.html).

## Những điểm schema cần chủ dự án chốt trước production

Đây là đề xuất, chưa sửa 008 hoặc DB:

1. Cân nhắc FK composite để DB tự bảo đảm receipt.attempt_id thuộc cùng intent và refund.confirmation_id thuộc cùng intent. Hiện FK kiểm tra từng ID riêng; source đã kiểm tra liên kết và tổng receipt nhưng DB chưa tự cưỡng chế hai cặp này.
2. Nếu chọn (1), thêm UNIQUE(id,intent_id) ở payment_attempts/payment_confirmations, rồi FK (attempt_id,intent_id) và (confirmation_id,intent_id). Không cần bỏ FK cũ hoặc backfill; cần cập nhật metadata contract/test cùng bản SQL được duyệt.
3. CHECK bổ sung method/environment ở intent và operation_id NOT NULL cho receipt thủ công sẽ siết các invariant hiện đang được application bảo vệ. Cần duyệt SQL cụ thể trước áp dụng.
4. Index lịch sử theo (customer_id,created_at,id) và (created_at,id) nên đánh giá trước khi có lưu lượng lớn. Unique index hiện tại bảo vệ tiền/operation nhưng không tối ưu mọi bộ lọc báo cáo.
5. refund_transactions mới là cấu trúc chuẩn bị. Không có API thực hiện refund/payout; chỉ mở sau khi có policy/authorization/remaining-balance lock và test. Không thể dùng CHECK với subquery để kiểm tra tổng hoàn tiền xuyên nhiều hàng.

Các điểm (1)–(4) chưa phải migration đã được chủ dự án phê duyệt. Bản 008 hiện tại chỉ có thể được xem xét cho QA sau khi live preflight/backup đạt và người dùng phê duyệt riêng đúng checksum.

## Lỗi source đã sửa trong lượt này

- Replay callback cũ sau một callback khác: dedupe bằng audit key bền vững trước khi ghi. Trước sửa, unique audit có thể gây PAYMENT_OPERATION_CONFLICT và IPN99; sau sửa trả02, không ghi tiền/audit lặp.
- Thông báo trái ngược sau SUCCEEDED: ghi PROVIDER_STATUS_CONFLICT, giữ nguyên receipt, trả reconciliationRequired. Không nhận thêm tiền giả, không tự suy đã hoàn; đổi/hủy đơn bị chặn PAYMENT_RECONCILIATION_REQUIRED. QueryDR không tự xóa cảnh báo; xử lý mâu thuẫn cần quy trình được duyệt.
- PAID nhưng thiếu receipt/tổng receipt không khớp: đọc fail closed thay vì hiển thị đã thu. Refund helper từ chối receipt thuộc intent khác.
- Feature thanh toán OFF: giữ quyền đọc lịch sử/audit khi schema hợp lệ; confirm/retry/reconcile vẫn bị khóa. Không dùng OFF để che nghĩa vụ tài chính.
- Tài khoản ngân hàng nhận thay đổi sau khởi tạo: binding hash server-side của bankCode/accountNumber được giữ trong request_hash hiện có. Không tự hiện hướng dẫn của tài khoản mới hoặc PAID theo tài khoản khác. Hash không trả cho frontend. Tên hiển thị không làm đổi định danh ngân hàng/chứng từ.
- Preflight phân biệt NOT_APPLIED, PARTIAL, INCOMPATIBLE, DEPENDENCY_NOT_READY và BLOCKED_VERSION. Không còn gộp áp dụng dở dang thành chưa áp dụng.

Không thay FSM booking/assignment, giá dịch vụ/DEMO income, Auth/security policy, Groq, production hoặc automation 006.

## Preflight, backup, postflight và recovery

Tất cả thao tác dưới đây là kế hoạch; chưa chạy MySQL/backup/DDL ở lượt review.

1. **Tài nguyên:** giữ disk-baseline.json hiện tại; C >8,63 GiB, RAM >=3 GiB, C không giảm >=0,5 GiB từ baseline. Ưu tiên C khoảng10 GiB. Đo >=3 lần, watchdog cũ phải hoạt động. Không reset baseline hoặc dừng ứng dụng khác tự động.
2. **Isolate:** instance 127.0.0.1:3309, schema cleanhome_unified_qa_20261123, datadir E:/CleanHome_Unified_QA/mysql/data; UUID/attestation trùng. Kiểm tra cấu hình trước pool; không sử dụng 3306/3307/3308 hoặc fixture dich_vu_ve_sinh.
3. **Chỉ đọc:** chạy `node qa/unified/payment-preflight.mjs`. Guard chạy trước credential/DB và không nạp merchant key. Kết quả REVIEW_READY chỉ là đủ điều kiện xem xét, luôn applicationApproved=false/backupVerified=false, không có đường thực thi DDL.
4. **Kiểm tra sâu:** parent table/cột/PK/signedness/InnoDB, migration004, đủ6 bảng, nullable/length/collation/millisecond precision, exact unique key (không prefix/unexpected unique), FK đúng schema/action, CHECK đúng bảng/nội dung/ENFORCED. Chỉ trạng thái không có cả6 bảng và cột mới mới là NOT_APPLIED.
5. **Backup riêng:** dừng các writer QA do script sở hữu, không dừng MySQL khác. Sau khi được phép backup, dùng mysqldump với defaults-extra-file local được duyệt; host/port/schema chính xác, single-transaction, no-tablespaces, set-gtid-purged=OFF và result-file trên D. Không dùng password trong command line hoặc PowerShell redirect làm đổi encoding. Nếu còn bảng không InnoDB/concurrent DDL thì không tuyên bố snapshot nhất quán.
6. **Xác minh backup:** size + SHA-256 + restore thử ở target disposable khác được duyệt riêng; không restore đè QA đang có. Backup không vào Git hoặc báo cáo công khai; quyền local hạn chế.
7. **Xin duyệt đúng SQL:** gửi checksum, preflight, dữ liệu ảnh hưởng và chứng cứ backup. Người dùng duyệt migration008 riêng. Không chạy seed hoặc migration001–007 lại để chữa lỗi008.
8. **Áp dụng có kiểm soát (chưa được phép):** tắt payment/automation, dừng writers, kiểm tra lại target+SQL hash; thực hiện từng statement đã duyệt, ghi kết quả trên D; dừng ngay khi lỗi. Không --force, không IF NOT EXISTS để che schema khác, không bọc transaction rồi kỳ vọng rollback toàn file.
9. **Postflight:** chạy lại inspector; chỉ READY với cấu trúc trùng SQL được duyệt mới đi tiếp. So sánh row counts/hash có kiểm soát của bảng legacy/product data; hàng product cũ vẫn NULL ở payment_choice, payments cũ không tự PAID. Kiểm tra grants, FK/unique/CHECK/InnoDB; chưa tự bật provider.
10. **Lỗi/gián đoạn:** đọc metadata và từng statement receipt để phân biệt chưa áp dụng/dở dang/hoàn tất nhưng mất response. Giữ payment OFF. Không DROP/rerun mù hoặc ghi đè dữ liệu. Chỉ tiếp tục statement còn thiếu hoặc restore sang target mới sau phê duyệt kế hoạch riêng. Nếu bảng ledger đã có dữ liệu thì bảo toàn receipt/audit/refund trước mọi recovery.

## Ma trận nghiệm thu sau khi đủ điều kiện

| Nhóm | Ca bắt buộc | Điều kiện / phân loại |
|---|---|---|
| Cash dịch vụ | CustomerA UNPAID; B không đọc/sửa được; Admin đúng amount/reference/received; duplicate/replay/concurrent confirm; audit | REAL_PASS chỉ khi HTTP/MySQL QA thật, số tiền vẫn synthetic QA |
| Cash sản phẩm | Header/product FK riêng; giữ idempotency/stock rollback; không gắn product vào booking_id | Chưa có REAL_PASS ledger mới |
| Bank Transfer | Không cấu hình ->503/disabled/no instruction; cấu hình được duyệt ->PENDING; đúng chứng từ, amount/order; trùng chứng từ/concurrency; đổi receiver bị chặn | Thiếu ngân hàng được duyệt: NOT_CONFIGURED; không dùng số tài khoản giả để tuyên bố REAL_PASS |
| VNPay | Chữ ký/merchant/ref/amount/currency/status; Return không PAID; IPN trùng/đến muộn; QueryDR timeout; pending/failed/restart | Unit/HTTP doubles chỉ MOCK_PASS; SANDBOX_PASS cần merchant thật + IPN HTTPS nhận từ VNPay |
| Hủy/hoàn | Unpaid không tạo refund; paid ghi liability đúng receipt trong transaction; callback sau cancel; no duplicate/no over-refund | Chỉ liability; refund execution và payout giữ OFF |
| Lỗi giao dịch | Audit failure rollback; commit reply mất; rollback failure destroy; retry cùng key; restart persistence | Phân biệt repository double và MySQL thực tế; không kill kết nối ngoài fixture QA được phép |
| Browser | Customer/Admin/Staff context riêng, F5/logout/A/B; responsive375/390/768/1440; keyboard/loading/error/retry | Chrome1 phiên/worker, tuần tự, không song song build |
| Build | Typecheck và Webpack từng frontend; source SHA đúng runtime | Không kế thừa build cũ cho bản vá mới; không chạy khi resource guard chưa đạt |

Giữ bằng chứng provider trong vùng local private, không log URL callback đầy đủ/cookie/secret. Test chuyển khoản thủ công không phải xác minh trực tiếp hệ thống ngân hàng. Nguồn IPN: [VNPay Pay](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html).
