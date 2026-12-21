# CleanHome — báo cáo hoàn thiện đang thực hiện

Ngày21/12/2026, nhánh `design/cleanhome-ui-20261220`. **Checkpoint C trong phạm vi được duyệt đã PASS; toàn hệ thống chưa production ready.** Không có commit/push/merge mới trong lượt FULL COMPLETION.

Cập nhật sau snapshot: [review và kế hoạch commit D0.1](D01_COMMIT_PLAN.md). Kết quả MySQL/E2E C bên dưới thuộc source được pin tại lần nghiệm thu lịch sử. D0.1 có sửa source và chỉ kiểm chứng offline/unit/contract/build, không chạy lại C hoặc thay đổi 73 hàng database.

[Nghiệm thu Checkpoint C](CHECKPOINT_C_FINAL_ACCEPTANCE.md): seed29 hàng COMMIT ACK đúng một lần và C01–C12 PASS qua các lượt đã duyệt. Sau mỗi lỗi đã dừng/đối chiếu chỉ đọc và chỉ tiếp tục đúng plan được duyệt; không seed/replay action đã ACK. Dữ liệu cuối **73 hàng/30 bảng**, trong cap237/34; mọi owned process đã shutdown, không tác động MySQL96/3306. Phần delivery/Native renewal/provider và phạm vi UI/recovery rộng hơn còn giới hạn như dưới đây.

## Kết quả đã có bằng chứng

| Kiểm tra | Kết quả |
| --- | --- |
| Backend Portal/unit/contract |1150 PASS,0 FAIL,9 SKIP /1159 test; log backend/.test-artifacts/full-completion/backend-tests-checkpoint-c-service.log; đã gồm regression khóa dependency và5 guard/harness tests C08 |
| Frontend commerce/contract |323 PASS,0 FAIL,0 SKIP; log frontend/.test-artifacts/full-completion/commerce-tests-final.log; đã gồm profile1/payment race2 mới |
| Staff frontend/BFF |835 PASS,0 FAIL,8 SKIP /843 test; log frontend/.test-artifacts/full-completion/staff-tests-verification.log |
| Native Auth/Order/Staff |46/98/186 PASS,0 FAIL,0 SKIP |
| ESLint |Backend và frontend0 lỗi/0 cảnh báo; backend đã chạy lại sau mọi thay đổi C08, log lint-checkpoint-c-service.log exit0; frontend source giữ nguyên từ lượt lint/build PASS |
| Typecheck |Customer/Admin/Staff PASS; production builds cũng chạy TypeScript |
| Production build |Customer/Admin/Staff PASS với Next16.4.5; Customer đã build lại sau thay đổi shared profile |
| npm audit |Lượt20/12: backend0 và frontend0 advisories, gồm dev dependencies; dependency không đổi sau đó, chưa truy vấn lại registry trong lượt C. Không suy ra hệ thống không có lỗ hổng |
| git diff --check |PASS sau chuẩn hóa dòng/whitespace ở các file đã sửa; không đổi cấu hình Git |
| MySQL Checkpoint A |PASS thực tế50 bảng/76 FK/35 CHECK ENFORCED,0 business rows |
| MySQL Checkpoint B |PASS thực tế4 principal mới/60 GRANT,64 DCL ACK đúng một lần, đối chiếu quyền và kết nối đọc từng user;0 business rows |
| MySQL Checkpoint C |BOUNDED PASS: seed29 hàng/16 bảng COMMIT ACK, C01–C12 ACK/PASS, cuối73 hàng/30 bảng dưới cap237/34. Đối chiếu4 journal/13 source pins/final receipt, giữ datadir/log và shutdown đúng owned process |
| Browser/E2E |75 guest checks PASS trên25 route×1440/768/390; C01/C02 form thật, C05 Staff FSM thật và C12 thêm9 authenticated views PASS.0 runtime exception/console error/external provider request ở lượt C cuối; chưa REAL_PASS toàn bộ7 flow hoặc mọi form CRUD |
| Keyboard/contrast guest |6 trang/viewport1440 và390 PASS:80 mẫu chữ trên nền màu đạt ngưỡng,73 lượt Tab có focus trong viewport; Customer menu mở Enter/đóng Escape/trả focus.0 request mutation/runtime error; chưa là WCAG audit toàn bộ màn hình |

Logs/test artifacts là file local bị ignore. Bằng chứng database: [Checkpoint A](CHECKPOINT_A_EXECUTION.md), [Checkpoint B](CHECKPOINT_B_EXECUTION.md), [Checkpoint C](CHECKPOINT_C_EXECUTION.md).0 business rows của A/B là tại thời điểm từng checkpoint, không phải dữ liệu hiện tại. Không đưa credential vào báo cáo; DPAPI chỉ được operator giải mã trong RAM cho đúng target đã duyệt. Instance3310 đã shutdown có kiểm soát; không sửa MySQL96/3306.

## Chức năng và thay đổi

[Ma trận65 nhóm chức năng](FEATURE_ACCEPTANCE_MATRIX.md):4 VERIFIED_COMPLETE,39 IMPLEMENTED_NOT_VERIFIED,19 PARTIAL,1 MISSING,2 BLOCKED_EXTERNAL. Bốn nhóm V chỉ ở phạm vi tương ứng: schema mới, principal/quyền local, lint/typecheck, unit/contract/build. C01–C12 có bằng chứng thật trong phạm vi từng case; nhóm nhiều tiêu chí, mọi form UI hoặc live recovery chưa kiểm tra đủ không được tự nâng thành hoàn tất. Không báo tỷ lệ100%.

Đã triển khai/sửa trực tiếp:

- Thiết lập ESLint cho Next16.4.5/TypeScript và Node với script max-warnings0, không tắt rule để đạt PASS. eslint10.17.0/config-next16.4.5 được pin; frontend override eslint giải quyết peer metadata của plugin, không dùng --force hoặc --legacy-peer-deps.
- Loại bỏ sync reset thừa trong effect; ràng buộc state theo request/filter/session; cập nhật ref sau commit, giữ mutex chống cùng-render double-submit. Test race/unknown-commit giữ nguyên assertion và đã bắt được một setter sai vị trí trong quá trình sửa; lỗi đó đã được sửa và test chạy lại PASS.
- Giữ key thanh toán sau kết quả chưa rõ khi tải lại cùng đơn; chặn thay phương thức đến khi đối chiếu. Pending command/receipt vẫn gắn actor, body, version, operationId; không tự gửi lại mutation.
- Thêm error/global-error/not-found cho cả ba website; server catch-all từ chối đường dẫn không hợp lệ trước cấu hình trang; fallback không đọc hoặc hiển thị thuộc tính error. Có test privacy/retry/server-route.
- Chuyển storage snapshot sang useSyncExternalStore cho các luồng cần hydrate; không dùng timer để che lint. Đổi ảnh phù hợp sang Next Image, thêm key cho các cell JSX và sửa chuỗi selector/evaluate browser bị escape sai.
- Thay regex control-byte bằng helper giữ nguyên chính xác C0/DEL/TAB/LF/CR policy; test bao phủ mọi mã0–255. Không thay validation nghiệp vụ theo ý riêng.
- Review transaction: cleanup/destroy lỗi không được ghi đè COMMIT đã ACK hoặc typed unknown-commit/rollback error; có failure-injection regression. Cleanup QA file không throw trong finally đè lỗi gốc.
- Admin profile ở API mode chỉ đọc thông tin đã xác minh, thông báo sửa chưa khả dụng; không gửi Customer mutation cho Admin. Không mở rộng users/me hoặc quyền tự sửa Admin. Avatar Customer chưa có server contract nên vẫn vô hiệu hóa và loại pipeline upload không được sử dụng.
- Sửa màu đoạn giới thiệu trên Customer login do browser đo contrast4,26:1; build Customer lại và browser keyboard/contrast PASS. Menu Enter/Escape không có lỗi source; sửa harness gửi đúng Enter character để kiểm chứng. Tiêu chí tham chiếu [W3C Contrast Minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) và [Focus Visible](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html).
- Thực hiện đúng schema001–009 sau duyệt A và principal/grant sau duyệt B. Sau duyệt C seed29 hàng tổng hợp, tạo runtime/credential private mới và chạy C01/C02; sau duyệt continuation chạy C03/C04. Không010/011/012, không sửa global MySQL config/service, không giao dịch/provider thật.
- Sửa7 dependency locking reads của Admin/staffing từ FOR UPDATE sang FOR SHARE theo quyền SELECT-only; giữ write locks và GRANT B. Regression và locking read thật trên MySQL9.6 PASS; C03 command trước đó lỗi1142 nay đã PASS. Sửa route harness C05 và bổ sung guard/bằng chứng0 Staff mutation, chặn tự mở lại lượt ghi sau lỗi.
- Sửa service mutation dùng FOR UPDATE riêng alias services và FOR SHARE riêng category; moderation shared-lock review bất biến, giữ write lock trên projection/version.31 Admin CRUD/HTTP tests và actual MySQL locking reads PASS; C08/C10 sau đó PASS trên đúng principal B, không tăng quyền. C05–C07/C08–C12 chỉ tiếp tục sau từng phê duyệt, giữ receipt/version/operationId cũ khi retry command lỗi.

## Những điểm chặn còn lại

1. C đã hoàn thành phạm vi được duyệt, không có approval C còn chờ. Flow5 CRUD/review có HTTP/DB PASS và browser role views, chưa chạy mọi form CRUD bằng UI; authenticated responsive9 views không thay thế mọi màn hình hoặc audit WCAG. Không chạy lại operator trên73 hàng; mọi mở rộng ghi/fixture mới cần plan riêng.
2. Flow4 phần giao/hoàn tất sản phẩm cần010/011 và quyết định chính sách tương ứng;012 cho Catalog write contract nâng cao cũng chưa được phê duyệt/áp dụng. Chỉ chuẩn bị plan, không tự migrate.
3. Bank/VNPay Sandbox/Google/AI provider cần credential và cấu hình hợp lệ được duyệt. Refund/payout và hủy đơn đã thu tiền cần policy; giữ guard và không chuyển tiền.
4. Quên/reset mật khẩu, branch/service-category write, Customer notification center, profile edit Native/Admin, Staff review provider/badge/salary policy còn thiếu contract hoặc quyết định owner. Không tự phát minh channel, quyền hoặc quy tắc tài chính để tuyên bố xong.
5. Native Auth nhánh hiện tại chưa có refresh/logout/sessionMode provider dù tài liệu Staff ở môi trường cũ mô tả renewal. BFF có code và mock tests; [đối chiếu source và contract thiếu](NATIVE_AUTH_RENEWAL_GAP.md). Giữ renewal OFF, không gán số test71 hoặc E2E lịch sử cho nhánh này.
6. Role E2E1–7 chưa hoàn tất dù C01–C12 trong scope C đã PASS: flow4 delivery chưa bật, flow6 renewal thiếu provider, flow7 blocked. C06 session restart/C11 read recovery đã kiểm chứng; live unknown-COMMIT/restore, keyboard/contrast tất cả màn hình và deployment chưa nghiệm thu. Các SKIP không được đổi thành PASS.

## Git và PR

HEAD hiện tại: `0e36580ca1d8c6630a5efc08d6ea5e81f77508f7` là commit audit14 file từ yêu cầu trước. Các sửa FULL COMPLETION vẫn trong working tree:230 paths,167 modified/63 new. Không stage/commit/push, không đổi branch hoặc merge [PR17](https://github.com/nguyendinhtrung2005/Web_DichVuTaiNha/pull/17). PR ở lần đối chiếu trước là OPEN, không draft, mergeable, chưa merged và cùng HEAD; trạng thái remote chưa được kiểm tra lại trong lượt C05 chỉ đọc. Các sửa working tree chưa có trên PR. [Danh sách file](FULL_COMPLETION_CHANGED_FILES.md) là snapshot, không phải một commit đã tạo.

Rà soát các file thay đổi không phát hiện signature private key/token thật hoặc path .env/private/artifact trong danh sách Git; đây là kiểm tra theo mẫu, không chứng minh tuyệt đối không có secret. Private credential/runtime/log bị ignore, staging rỗng, không có conflict, git diff --check PASS. Các file next-env.d.ts được Next tạo lại khi build là metadata type đã được theo dõi từ trước; không thêm .next/build artifact vào Git.
