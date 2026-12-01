# Đổi lịch STAFFING_V1 trước khi bắt đầu

Quyết định người phụ trách dự án ngày 24/11/2026: Admin được đổi lịch khi đội còn ASSIGNED/ACCEPTED; tất cả phải xác nhận lại. Không đổi sau khi có IN_PROGRESS/DONE, booking đã bắt đầu/hoàn thành/hủy hoặc còn ACK chưa đối soát.

**Hiện trạng:** luồng đổi lịch đã nghiệm thu HTTP/MySQL/Chrome trên QA3309; chỉ QA có kiểm soát đang bật. Mặc định và production vẫn OFF. Không phải xác nhận production-ready.

## API

`POST /api/v1/admin/orders/:id/staffing/reschedule`, session/Origin Admin. Body chỉ gồm:

```json
{
  "expectedPlanId": "UUID của kế hoạch đang xem",
  "scheduledAt": "2027-01-01T02:00:00.000Z",
  "operationId": "UUID của thao tác",
  "reason": "Lý do đổi lịch"
}
```

ID/ngày trong ví dụ chỉ minh họa contract. Lịch UTC phải hợp lệ, tương lai, theo khung giờ Customer hiện có (07:00–10:30 hoặc 13:00–16:00, mỗi 30 phút theo giờ Việt Nam). Giữ nguyên thời lượng, nhân viên, requiredStaffCount, branch/service, giá và các dữ liệu tài chính. Không đổi qua API legacy khi có snapshot.

GET/PUT staffing và response thay người/đổi lịch có `capabilities.reschedule` do server xác định. Client cũ vẫn tương thích; thiếu capability nghĩa là UI không bật. `STAFFING_RESCHEDULE_ENABLED` cần cùng staffingV1 mới có hiệu lực, cả hai cưỡng chế OFF trong production. QA loader chỉ đọc `settings.staffingRescheduleEnabled === true`; không tự bật bằng khởi động hoặc request browser.

## Atomicity và xác nhận lại

- Khóa assignments theo ID trước booking, cùng chiều khóa Staff→Order RPC; kiểm tra expectedPlanId dưới khóa.
- Không cho đổi nếu snapshot/assignment sai, có check-in/out, journal bắt đầu, pending ACK hoặc yêu cầu hủy chờ. Legacy không snapshot tiếp tục409.
- Xác minh toàn bộ nhân viên active/verified/cùng chi nhánh, kỹ năng, availability toàn lịch mới và không trùng việc; khóa employee theo ID ổn định.
- Trong **một transaction**: hủy các phân công lịch cũ; tạo phân công ASSIGNED mới cho đúng các employeeId cũ; cập nhật UTC start/end + snapshot revision/planId; ghi audit hai snapshot/lịch; tạo thông báo yêu cầu nhận lại cho toàn bộ nhân viên và Customer.
- AssignmentId mới là thế hệ xác nhận mới. Không đổi trực tiếp ACCEPTED về ASSIGNED trên hàng cũ, không sửa/xóa receipt cũ. Native Staff từ chối key cũ trên assignment CANCELLED trước khi gọi Order; key cũ không thể xác nhận phân công mới. Scope journal/BFF hiện có theo assignmentId được giữ nguyên.
- Sau khi chỉ A nhận lịch mới, guard TEAM_NOT_READY tiếp tục chặn A bắt đầu. Chỉ khi cả đội mới ACCEPTED thì luồng DONE/ACK đã nghiệm thu được dùng; không tự hoàn tất booking.
- Notification/insert/audit lỗi làm rollback cả lịch, generation và snapshot. Rollback không xác minh được thì destroy connection. Same key/body/actor đọc receipt bền vững; khác nội dung409. Competing operation trên plan cũ409; không tự retry liên tục.
- Entitlement/voucher đang hiệu lực trả `RESCHEDULE_BILLING_POLICY_REQUIRED`; không suy chính sách gói, ưu đãi hoặc phí đổi lịch. Không ghi payment/refund/thu nhập.

Không cần migration mới: DDL assignments trong backup QA xác nhận không có UNIQUE(booking_id,employee_id); các thế hệ cũ giữ CANCELLED. Đây là bằng chứng schema baseline, không thay cho kiểm thử MySQL thực tế. Chỉ current assignment được dùng cho start/DONE; income không tính CANCELLED và công thức completionRate hiện loại CANCELLED khỏi mẫu số.

## Nghiệm thu QA ngày 24/11/2026

- HTTP/MySQL:76 REAL_PASS cho0/1/2 nhân viên đã nhận, generation mới, key cũ, retry đồng thời, Staff-start race và DONE/finalACK.
- Lượt regression mới sau sửa runner, fixture25: prepare16 REAL_PASS +3 MOCK_PASS; Chrome53 REAL_PASS +3 MOCK_PASS; SQL cuối11 REAL_PASS. Không dùng kết quả mock làm bằng chứng MySQL.
- Fault injection thực thi trên kết nối MySQL thật: lỗi insert thứ hai và notification thứ hai rollback đúng mọi row; giả lập mất phản hồi sau COMMIT được HTTP retry phục hồi. Ba nguyên nhân lỗi được inject là MOCK_PASS, kết quả persistence/rollback được đối chiếu MySQL là REAL_PASS; không phải thử crash mysqld.
- Fixture23 được hoàn thành qua Chrome và đối chiếu sau restart MySQL/backend:12 REAL_PASS. Fixtures19–25 được giữ nguyên, không cleanup/reset. Fixture24 CANCELLED được dựng riêng và đánh dấu QA_TERMINAL_GUARD_FIXTURE để kiểm thử guard:11 REAL_PASS, bao gồm availability, Staff403, missing-session401 và CANCELLED409. Đây không phải nghiệm thu luồng hủy nghiệp vụ.
- Chrome kiểm tra Admin form và Customer/Staff tại375/390/768/1440, F5, thông báo, UTC/Vietnam, A/B404, không lộ journal/audit và0 JavaScript exceptions. Customer tạo dữ liệu bằng API thật; thao tác Admin/Staff và Customer xem kết quả qua giao diện thật. Lượt Customer tạo từ form được kiểm tra tiếp trong nhóm hủy.
- Unit/regression: Order98 +Backend liên quan44 +frontend11 +QA guard13 =166 PASS/0FAIL/0SKIP. Đây là unit/HTTP doubles riêng với các evidence REAL ở trên.
- Webpack +TypeScript cả Customer/Admin/Staff PASS cho cùng source fingerprint082596f8c09c107d. Sau đó chỉ bổ sung QA scripts/docs và guard restart, không thay source frontend business.

## Giới hạn và cách chạy lại

- Production, automation006 và refresh vẫnOFF. Không sửa policy tiền công, payment/refund/payout hoặc schema. Các gói/voucher có guard tài chính riêng.
- MySQL3309, schema cleanhome_unified_qa_20261123, datadirE được attested trước mọi ghi. Có backup nhất quán mới/SHA-256 trước test; không chạy fixture3306 hoặc migrate/reset.
- C>=8,5GiB trước startup; dừng khi C<8GiB hoặc giảm từ0,5GiB. TEMP/cache/log/browser mới ở D; database, secrets và session ở E. Baseline chỉ đổi một lần sau khi người dùng giải phóng C và ba mẫu ổn định.
- QA shutdown đã sửa lỗi restart trước khi mysqld cũ nhả ibdata1: đợi PID/creation-time cũ thoát, chặn start trùng. Process doubles và restart thật đều PASS; không đổi ACL hoặc datadir.
- staffing-reschedule-acceptance.mjs prepare/verify/restart; staffing-reschedule.browser.mjs; staffing-reschedule-display.browser.mjs chỉ cho phần read-only nếu đã xác minh DONE/ACK; staffing-reschedule-terminal.mjs dựng một fixture mới có marker riêng.
- CLEANHOME_QA_RUNTIME_ROOT phải là runtime E attested, CLEANHOME_QA_BACKUP_REPORT là backup riêng mới1giờ. CLEANHOME_QA_CASE_NAME chỉ nhận base hoặc final-regression-20261124; mỗi namespace từ chối prepare lại khi state đã tồn tại. Không đổi key/state để né kết quả chưa rõ.
- Các lỗi runner cũ (Enter, selector h3 đã cũ, biến thời gian trong resume) đã được sửa và giữ log. Lượt mới từ đầu fixture25 PASS cả ba stage; không che các lần runner thất bại.
- Stress, mọi interleaving và crash DB thật:NOT_RUN. Chưa có bằng chứng triển khai production hoặc tài chính thật.
