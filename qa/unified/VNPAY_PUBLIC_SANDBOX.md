# CleanHome — HTTPS public cho đăng ký VNPay Sandbox

Trạng thái: chỉ website Customer và IPN transport, chưa VNPay Sandbox E2E. Không có URL mặc định.
Không khởi động MySQL/backend, không cấp quyền DB, tạo fixture, sửa payment flag hoặc gửi callback hợp lệ trong các launcher này.

## Kiến trúc và allowlist

ngrok HTTPS dev domain thực của owner → duy nhất 127.0.0.1:8088.
Proxy chỉ bind loopback. Đích cố định, không lấy upstream từ query/header:
- Trang Customer được route-policy hiện tại cho phép, icon/placeholder/images, Next static → 3401.
- GET /api/v1/payment-ledger/vnpay/ipn chính xác → Gateway4300; raw req.url/query chuyển nguyên byte.
- Các GET Customer trong public-sandbox-policy.mjs → Gateway4300.
- API khác, Admin/Staff/portal-auth, /internal, /health, path lạ, path traversal, CONNECT/upgrade → từ chối.
- Payment4306 chỉ được kiểm /health cục bộ, không có tunnel trực tiếp. Không xuất bản MySQL3309.
- IPN không nhận cookie/Origin/Authorization/internal headers; chữ ký HMAC-SHA512 vẫn do Payment Service kiểm.
- Chỉ GET trên IPN. Không sửa, tái ký, sort hoặc decode/re-encode query tại proxy.
- Proxy không ghi access log, query, cookie hoặc request body. ngrok inspector/log/remote management bị tắt.
- Không thêm ngrok-skip-browser-warning, OAuth, basic auth hay browser challenge cho IPN.

Default công khai chỉ đọc tại reverse proxy; không đổi quyền MySQL hiện có hoặc xóa endpoint backend riêng trên loopback. Không gọi các API ghi cục bộ trong scope đăng ký này.
Danh sách POST cần cho Payment E2E đã kiểm source nhưng CHƯA mở:
auth/login, auth/logout, orders, product-orders, product-orders/:id/retry,
payment-ledger/orders/:kind/:id, payment-ledger/:id/attempts.
Đăng ký tài khoản, sửa hồ sơ, review write, cancellation, Admin confirm/reconcile/refund/payout không được mở.
Muốn E2E ghi cần phê duyệt fixture, target/schema và quyền riêng trước khi sửa policy này.
IPN hợp lệ có thể ghi thanh toán khi VNPay được bật, nên profile đăng ký yêu cầu các payment flag QA vẫn OFF.
Không tạo PAID từ Return URL, probe thiếu chữ ký hoặc dữ liệu mock.

## Customer phải dùng build riêng

Build local cũ đã đóng NEXT_PUBLIC_API_URL=http://localhost:4300/api/v1; browser trên Internet không thể dùng nó.
Profile --public-sandbox chỉ dành cho Customer build/start:
NEXT_PUBLIC_API_URL=/api/v1; NEXT_PUBLIC_CUSTOMER_URL=/.
API cùng hostname HTTPS; không cần mở Gateway cho mọi path hoặc dùng CORS wildcard.
Build ở E:/CleanHome_Unified_QA/frontend-runtime/<fingerprint>-public-customer-v1.
Cache/reuse phải khớp cả source SHA và compileProfile=public-customer-same-origin-v1.
Không dùng nhầm build localhost. Admin/Staff/default frontend profile giữ nguyên.

## Owner chuẩn bị một lần trên Windows PowerShell5.1

1. Tự đăng nhập ngrok, lấy dev domain HTTPS cố định trong Dashboard; không tự nghĩ hostname.
   Đã chuẩn bị ngrok portable tại D:\CleanHome_Unified_QA_Tasks\vnpay-public-20261129-bfae0c16\tools\ngrok.exe từ link chính thức của https://ngrok.com/download/windows, Authenticode Valid/ngrok và SHA256 được lưu trong NGROK_BINARY.json.
   Không thêm PATH/service/cài đặt toàn Windows. Launcher tự dùng binary này, kiểm lại chữ ký/hash và config check trước khi nhận token.
   Nếu không chứng minh được binary, BLOCKED; không đưa token cho executable lạ.
2. Chạy launcher trên D với -Action Setup. Khi hỏi, nhập đường dẫn ngrok.exe, HTTPS origin thật và
   authtoken bằng Read-Host -AsSecureString. KHÔNG dùng ngrok config add-authtoken với secret trên argv.
   Không gửi token vào chat. Không dùng VNPay HashSecret thay ngrok authtoken.
3. Chỉ tạo D:\CleanHome_QA.private\VnpayPublicSandbox\authtoken.xml (DPAPI owner) và public-config.json.
   ACL chỉ owner/SYSTEM. Nếu đã tồn tại, dừng; không overwrite, rotate hoặc xóa tự động.
   Không tạo VNPay credentials hoặc sửa file cấu hình ngrok toàn tài khoản.
4. -Action PlanOnly kiểm source/package, không đọc giá trị DPAPI, không mở tunnel.
   SelfTest chỉ dùng dữ liệu vô hại, không tạo file credential.

Lệnh một lần:
powershell.exe -NoProfile -File "D:\CleanHome_Unified_QA_Tasks\vnpay-public-20261129-bfae0c16\Invoke-PublicSandbox.ps1" -Action Setup

Nếu muốn chỉ rõ executable đã tải, thêm -NgrokExe với đường dẫn thật trên máy.
Không sửa ExecutionPolicy toàn Windows. Parser và SelfTest đã được chạy trong phiên owner PowerShell5.1.

## Khởi động và nghiệm thu transport

Không tự khởi động MySQL/backend từ launcher public. Trước khi Run:
- Owner phải có phiên QA đã được phép, watchdog hoạt động, đúng MySQL3309 và dữ liệu được bảo vệ.
- Gateway4300, Payment4306, GET catalog/services/categories phải đang hoạt động theo phạm vi đã duyệt.
- backend-ready.json phải là phiên QA nguồn đã xác minh, PID/creation-time/source runtime và owner hai cổng phải khớp; từ chối process/schema lạ, PID đổi hoặc thiếu bằng chứng. Launcher public không tạo metadata backend thay thế.
- VNPay/Payment V2 vẫn OFF ở profile đăng ký; không tự mở tiền thật/fixture.
- Customer phải chạy đúng public build, xác minh PID/creation-time và source SHA.

Nếu chưa có public build hoặc source/frontend đã đổi:
powershell.exe -NoProfile -File "D:\CleanHome_Unified_QA_Tasks\vnpay-public-20261129-bfae0c16\Invoke-PublicSandbox.ps1" -Action BuildCustomer

BuildCustomer lấy3 mẫu cách10s, yêu cầu RAM>=5GiB ban đầu, giữ watchdog RAM>=3GiB/C>8.63GiB,
baseline cố định và giới hạn giảm0.5GiB. Build một mình; không MySQL/Chrome/build khác song song.
Nếu bản public build vừa nghiệm thu vẫn khớp SHA thì không build lại.

Backend QA cần nhận origin HTTPS thật, không giả Origin thành localhost. Đã có profile process-local:
CLEANHOME_QA_BACKEND_PROFILE=portal + CLEANHOME_QA_PUBLIC_ORIGIN=origin owner đã lưu.
Profile đặt COOKIE_SECURE=true, CORS Customer đúng origin, giữ Payment V2/VNPay/Bank/Fulfillment/worker OFF.
Settings toàn cục và các profile cũ giữ nguyên. backend-ready ghi marker read-only/origin để public controller đối chiếu.

CHỈ khi owner đã phê duyệt phiên QA read-only, MySQL3309 đang được wrapper/watchdog giám sát:
powershell.exe -NoProfile -File "D:\CleanHome_Unified_QA_Tasks\vnpay-public-20261129-bfae0c16\Invoke-PublicSandbox.ps1" -Action StartBackend -ApprovedReadOnlyQa

Lệnh này không khởi động MySQL; backend tự kiểm target3309 bằng helper hiện có trước khi mở API.
Nó chỉ được dùng sau phê duyệt startup read-only, không biến một cờ CLI thành quyền ghi database.
Backend chạy ở cửa sổ riêng; SourcePrepared/process/PID/owner cổng được kiểm lại trước tunnel.

Cửa sổ Customer:
powershell.exe -NoProfile -File "D:\CleanHome_Unified_QA_Tasks\vnpay-public-20261129-bfae0c16\Invoke-PublicSandbox.ps1" -Action StartCustomer

Cửa sổ tunnel, sau khi các upstream QA đã sẵn sàng theo quyền riêng:
powershell.exe -NoProfile -File "D:\CleanHome_Unified_QA_Tasks\vnpay-public-20261129-bfae0c16\Invoke-PublicSandbox.ps1" -Action Run

StartCustomer và Run giữ cửa sổ chạy; đó là server/tunnel hoạt động, không phải prompt nhập mật khẩu bị treo.
Run preflight trước khi giải mã token DPAPI. Không dùng root hoặc DB credential.
Token đi qua stdin ẩn tới Node owner, rồi NGROK_AUTHTOKEN trong environment riêng của ngrok;
không nằm trên argv/YAML/console/log hoặc env toàn Windows.

Chỉ sau khi DNS public, TLS hợp lệ, website Customer, IPN JSON không redirect/challenge, GET-only,
route deny và marker đúng phiên đều PASS, launcher mới in WEBSITE_URL và VNPAY_IPN_URL.
Probe không gửi chữ ký hợp lệ, không gọi API ghi. 97=invalid signature;99=Payment unavailable khi OFF.
99 upstream lỗi/HTML/redirect/00 giả đều không đạt nghiệm thu probe.
PUBLIC_ACCESS_REAL_PASS chỉ chứng minh transport; không chứng minh merchant Sandbox hay cập nhật PAID.

Ngrok free có thể chèn browser warning. Launcher không giả PASS bằng header/cookie bypass.
Nếu warning làm probe BLOCKED, owner cần endpoint/plan không chèn interstitial để đáp ứng yêu cầu;
không tự bật billing/nâng plan. Không mặc định VNPay có thể gửi header bypass.

Ctrl+C đóng proxy và đúng ngrok child do phiên tạo; không tắt frontend/MySQL/ứng dụng khác.
Watchdog lỗi hoặc owner pipe đóng cũng đóng listener/tunnel. Không force-kill mysqld.
Phiên public tối đa1giờ; ngừng phiên thì domain vẫn thuộc owner nhưng không truy cập được local site.
Kết quả: D:\CleanHome_Unified_QA_Tasks\vnpay-public-20261129-bfae0c16\runs\<uuid>\RESULT.json.
Không báo URL hoạt động sau khi phiên đã đóng; field accessVerified chỉ là bằng chứng lịch sử.

## Sau khi có URL được xác minh

Đăng ký website bằng WEBSITE_URL, IPN bằng VNPAY_IPN_URL launcher đã in.
Return path thực tế của Customer là /thanh-toan/ket-qua, KHÁC IPN.
Cấu hình backend cho E2E sau (process QA riêng, không tự áp dụng):
- CUSTOMER_ORIGIN = origin HTTPS thật đã được xác minh.
- VNPAY_RETURN_URL = origin đó + /thanh-toan/ket-qua.
- VNPAY_IPN_URL = IPN thật đã được xác minh.
- COOKIE_SECURE=true; giữ Customer API cùng origin, không CORS wildcard.
- VNPAY_TMN_CODE/VNPAY_HASH_SECRET do owner nạp cục bộ; không NEXT_PUBLIC, chat hoặc Git.
- Cần scope ghi QA riêng trước PAYMENT_V2_ENABLED/VNPAY_ENABLED và các POST E2E.
Không thay đổi production hoặc schema QA nguồn/migration010 bằng công việc public transport này.

## Nguồn đối chiếu

https://ngrok.com/docs/gateway/domains
https://ngrok.com/docs/gateway/agent/config/v3
https://ngrok.com/docs/gateway/agent/config/index
https://ngrok.com/docs/gateway/agent/cli
https://github.com/ngrok/ngrok-docs/blob/main/pricing-limits/free-plan-limits.mdx
