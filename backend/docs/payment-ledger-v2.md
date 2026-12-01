# Thanh toán Cash / Bank Transfer / VNPay Sandbox

Ngày: 25/11/2026. Code triển khai, chưa nghiệm thu MySQL hoặc Sandbox. Không phải chính sách thu/hoàn tiền production.

## Phạm vi và trạng thái

- Dùng Payment Service/Gateway hiện có; API legacy mô phỏng vẫn giữ riêng. Không ghi product order vào `payments.booking_id`.
- CASH: Customer lưu UNPAID; ADMIN active xác nhận khoản thực nhận bằng số tiền chính xác, mã chứng từ và `received:true`. Không tự PAID khi đặt/hoàn thành đơn.
- BANK_TRANSFER: PENDING, hướng dẫn chỉ lấy tài khoản ngân hàng được cấu hình. Chưa có ngân hàng: `BANK_TRANSFER_NOT_CONFIGURED`, không sinh thông tin giả.
- VNPAY: phiên bản 2.1.0, sandbox duy nhất, HMAC-SHA512, attempt bền vững, Return chỉ đọc, IPN xác minh độc lập, QueryDR có chữ ký riêng. Chưa có merchant/IPN: `VNPAY_NOT_CONFIGURED`.
- Production OFF cưỡng chế phía server; bật env trong production vẫn bị từ chối. Automation 006/staffing production không thay đổi.
- Đơn sản phẩm tiếp tục giữ guard fulfillment/cancel/refund chưa có policy. Không có API chạy refund hoặc payout.

## API hiện đã triển khai

Tất cả browser API cần cookie HttpOnly, role và Origin theo contract hiện tại. Không gửi identity hoặc amount khi khởi tạo; amount đọc từ order đã khóa trong DB.

| Quyền | Method + path | Nội dung |
|---|---|---|
| Customer | GET /api/v1/payment-ledger/history | Lịch sử chỉ tài khoản hiện tại, page/limit |
| Customer | GET /api/v1/payment-ledger/capabilities | Phương thức/config/schema khả dụng |
| Customer | POST /api/v1/payment-ledger/orders/:kind/:id | `{method,operationId:UUID}` |
| Customer | GET /api/v1/payment-ledger/orders/:kind/:id | Chỉ đơn của mình; chưa có trả null |
| Customer | POST /api/v1/payment-ledger/:id/attempts | `{operationId:UUID}`; không đổi method/amount |
| Customer | GET /api/v1/payment-ledger/attempts/:reference | Trạng thái đã lưu; kiểm tra ownership |
| Customer | GET /api/v1/payment-ledger/vnpay/return | Kiểm tra chữ ký, đọc trạng thái, không ghi PAID |
| Admin | GET /api/v1/admin/payment-ledger/capabilities | Khả năng schema/phương thức |
| Admin | GET /api/v1/admin/payment-ledger | page/limit, kind/status/method/environment/q/from/to; ngày theo giờ Việt Nam |
| Admin | GET /api/v1/admin/payment-ledger/:id | Khoản thu, chứng từ, actor, audit, refund obligation |
| Admin | POST /api/v1/admin/payment-ledger/:id/confirm | `{operationId,amountVnd,reference,received:true}`, CASH/BANK_TRANSFER duy nhất |
| Admin | POST /api/v1/admin/payment-ledger/:id/reconcile | `{operationId}`, QueryDR có timeout; không retry tự động |
| Order internal | GET /internal/v1/payment-ledger/capabilities | Internal caller allowlist Order |
| VNPay S2S | GET /api/v1/payment-ledger/vnpay/ipn | Raw JSON `{RspCode,Message}`; chữ ký thay cho session/Origin |

`kind=booking|product`. Response amount là chuỗi nguyên VNĐ. Response không chứa API key, HMAC secret, cookie, IP hoặc toàn bộ parameters provider.

## Customer và Admin

Customer checkout có ba lựa chọn, phương thức chưa cấu hình bị khóa. Capabilities lỗi mạng/schema không tự chuyển sang mô phỏng. Khi feature chủ động OFF, legacy vẫn ghi rõ mô phỏng.

Booking tạo qua API hiện tại rồi lưu ledger với request key đã đóng băng; mất response bước hai giữ yêu cầu, retry cùng booking. Product thêm `paymentFlow:ledger_v2` vào request hash và cột `payment_choice`; không đổi hash/contract legacy. VNPAY không được chèn vào enum/check legacy `payment_method`.

Trang `/thanh-toan/ket-qua` loại bỏ query chữ ký sau khi lấy reference; chỉ GET trạng thái thuộc account, không tin `vnp_ResponseCode` trên browser. Không tự polling vô hạn. Customer có thể tiếp tục thanh toán từ chi tiết đơn sau khi tạo đơn.

Admin chế độ API dùng ledger MySQL, không dùng xác nhận local cũ. Có lọc, bảng, chứng từ, xác nhận thu tiền, đối soát, audit. Dữ liệu QA/SANDBOX không cộng thành doanh thu production; báo cáo legacy không tự cộng ledger.

## Transaction, retry và khóa

- Toàn bộ bảng tham gia phải InnoDB; readiness kiểm tra cột, unique index, FK và CHECK enforced; schema thiếu/áp dụng một phần trả 503 trước BEGIN.
- Khóa order trước intent/attempt; account lock khi kiểm soát attempt liên order. READ COMMITTED chỉ áp dụng transaction tiếp theo, tránh snapshot cũ sau chờ khóa.
- Unique intent mỗi order, actor/operation, reference/attempt và evidence chống nhận tiền trùng. 5 attempt/tài khoản/15 phút được tính bền vững; API thêm rate limit mỗi process.
- Sau lỗi không rõ COMMIT: destroy connection, 503 `PAYMENT_COMMIT_UNCERTAIN`; đọc/retry đúng operation key. Rollback lỗi cũng destroy, không release session hỏng về pool.
- Pending hết hạn nhưng chưa đối soát không sinh giao dịch mới. Callback lỗi đã xác minh có thể thử lại; pending/fraud/reversal phải giữ đối soát.
- Callback duplicate không cộng tiền lại. Thành công muộn/sai thời điểm/order hủy hoặc đã đổi amount: ghi khoản thực nhận, REVIEW_REQUIRED và refund obligation, không bịa PAID.
- Hủy dịch vụ trước bắt đầu: Order dùng guard ledger trong cùng transaction/connection với booking/assignment/audit/notification để ghi nghĩa vụ hoàn theo từng receipt. Không có HTTP transaction phân tán hoặc chuyển tiền hoàn. Khoản đã xác nhận được giữ nguyên; chưa thu không có refund giả. Payment ledger OFF không bỏ qua bảo vệ dữ liệu đã tồn tại.
- Thay nhân viên/đổi lịch có khoản nhận hoặc online pending giữ `PAYMENT_CHANGE_POLICY_REQUIRED`; chưa tự quyết chính sách tài chính mới. Legacy/voucher/entitlement guard vẫn giữ.
- QueryDR read-only có rate limit và không auto retry. Lặp operation đối soát có thể phát sinh thêm truy vấn provider nhưng khoản thu/audit/refund được dedupe; không coi operation đó là một API ghi tiền mới.

## Migration 008 — chưa áp dụng

`databases/migrations/008_payment_ledger.sql`: 6 bảng mới + `product_orders.payment_choice`; không backfill/UPDATE, không thay enum/check legacy. Phụ thuộc schema Customer/Product hiện có, parent BIGINT signed, MySQL có CHECK enforced.

Trước khi xin áp dụng:
1. Đạt nguyên guard C > 8,63 GiB, RAM >= 3 GiB, baseline cố định; không khởi động QA khi chưa đạt.
2. Chỉ QA `127.0.0.1:3309/cleanhome_unified_qa_20261123`, datadir E và UUID khớp attestation. Chạy `node qa/unified/payment-preflight.mjs` từ bản runtime đã kiểm chứng; chỉ SELECT/metadata.
3. Tạo backup riêng của đúng schema QA theo thao tác được phê duyệt, xác minh checksum và thử restore sang instance/schema disposable riêng trước DDL. Không dump/secret vào Git.
4. Người dùng phê duyệt migration cụ thể sau khi xem SQL + preflight + backup. Không tự chạy migration ở lượt lập trình.
5. MySQL DDL autocommit: áp dụng từng statement đã review, dừng khi lỗi; không chạy lại mù hoặc DROP các bảng tồn tại. Nếu partial, feature giữ OFF, lưu lỗi và kế hoạch owner phục hồi từ backup vào target riêng; không ghi đè DB cũ.
6. Sau migration kiểm chứng FK/index/CHECK/InnoDB, chạy QA SQL thật: Customer A/B, manual receipt, duplicate callback, unique races, audit failure rollback, commit uncertainty/restart, cancel pending/paid và product FK. Không dùng callback tự ký để tuyên bố SANDBOX_PASS.

## Cấu hình cần người dùng cung cấp

Mẫu không chứa credential: `qa/unified/payment.env.example`. File local đích: `E:/CleanHome_Unified_QA/config/payment.env`, không tạo/ghi đè tự động.

- `PAYMENT_V2_ENABLED` và settings `paymentV2Enabled`: chỉ bật QA sau migration và kiểm thử.
- Ngân hàng: `BANK_TRANSFER_ENABLED`, `BANK_TRANSFER_BANK_CODE`, `BANK_TRANSFER_ACCOUNT_NUMBER`, `BANK_TRANSFER_ACCOUNT_NAME` do chủ dự án duyệt.
- VNPay: `VNPAY_ENABLED`, `VNPAY_ENVIRONMENT=sandbox`, `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`, `VNPAY_PAYMENT_URL`, `VNPAY_RETURN_URL`, `VNPAY_IPN_URL`; settings `vnpaySandboxEnabled` đồng ý riêng.
- Payment URL cố định `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html`. Return URL cùng Customer origin, path `/thanh-toan/ket-qua`; IPN HTTPS public exact `/api/v1/payment-ledger/vnpay/ipn`. Đăng ký IPN thực trên merchant portal; localhost không phải IPN public.
- Chỉ nạp server Payment/Order runtime. Không có `NEXT_PUBLIC_*` chứa dữ liệu ngân hàng riêng/secret. Không đổi Groq.

Chưa có SANDBOX_PASS/REAL_PASS cho ledger mới. Full build/Chrome/MySQL phải chạy khi guard cho phép. Các test double chỉ MOCK_PASS.

Nguồn: [VNPay Pay 2.1.0](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html), [QueryDR/Refund](https://sandbox.vnpayment.vn/apis/docs/truy-van-hoan-tien/querydr%26refund.html).


## Bổ sung review 25/11/2026

Xem [review migration và kế hoạch nghiệm thu](payment-ledger-v2-review-20261125.md). SQL008 chưa đổi hoặc áp dụng. Callback được dedupe theo audit bền vững; provider conflict sau receipt có cờ reconciliationRequired, giữ tiền gốc và chặn thao tác tài chính cho đến quy trình đối soát được duyệt. BANK_TRANSFER binding dùng hash định danh bankCode/accountNumber ở server, không tự đổi hướng dẫn nhận tiền sau restart/config change. Master OFF giữ đọc lịch sử khi schema hợp lệ, không mở thao tác ghi. Preflight mới không báo NOT_APPLIED cho schema áp dụng dở dang và chặn trước khi đọc credentials nếu tài nguyên không đạt.
