# Công cụ checkpoint và evidence riêng

Các biên bản A/B/C là lịch sử nghiệm thu trên môi trường local đã được duyệt, không phải hướng dẫn khởi tạo lại. Kết quả C cuối là 73 hàng/30 bảng. D0.1 chỉ sửa source, test và tài liệu; không khởi động MySQL, seed, replay hoặc thay quyền. Các bản sửa D0.1 chưa được chạy lại trên database thật.

## Target profile

Source dùng chung không chứa UUID hoặc đường dẫn tuyệt đối của owner. `checkpoint-target.mjs` yêu cầu đủ host, port, database, serverUuid và dataDirectory; chỉ chấp nhận `127.0.0.1:3310/cleanhome_team_local`, UUID tường minh và datadir tuyệt đối kết thúc bằng `backend/.private/mysql-3310/data`. Không có target mặc định, discovery database hoặc fallback sang 3306/3309. UUID ghi trong biên bản công khai là tham chiếu đến giá trị trong profile riêng, không phải UUID thay thế dùng để kết nối.

Profile JSON riêng chỉ có khóa `target` chứa năm trường trên, không credential. Hai generator offline `local-mysql-access-plan.mjs` và `local-completion-fixture-plan.mjs` nhận lần lượt ba đối số: đường dẫn tuyệt đối đến profile, SHA-256 đã review của profile, đường dẫn output mới. Chúng không connect MySQL, không thực thi SQL và không ghi đè output có sẵn. Một profile đúng cấu trúc không tự cấp phép ghi.

Các executor nhận target và hash plan đã review khi được tạo; mỗi lần gọi vẫn phải có approval khớp. Access executor yêu cầu callback attestation đủ năm trường trước DCL và chụp plan trước khi await để chống thay đổi plan giữa chừng. Seed executor kiểm tra cấu hình connection trước mọi SQL, rồi đối chiếu identity live, FK, metadata và baseline rỗng trước transaction. Không bỏ UUID/datadir attestation để làm unit test chạy được.

## Evidence

JSON review, journal, receipt, SQL đã review, config máy và ảnh nghiệm thu gốc nằm ngoài Git trong `backend/.test-artifacts/full-completion` hoặc `backend/.private/full-completion`. Tài liệu chỉ công bố tên artifact, checksum và kết quả tổng hợp; không chứa credential hoặc bản sao receipt. Thiếu evidence riêng sẽ nhận `PRIVATE_CHECKPOINT_EVIDENCE_REQUIRED`; không được tạo PASS giả hoặc tự seed để thay thế.

Các SHA-256 A/B/C được giữ nguyên để nhận diện đúng plan lịch sử. Source được sửa ở D0.1 có thể không còn khớp source pin của lần nghiệm thu C; đây là drift hợp lệ của bản sửa, không được cập nhật JSON cũ để tuyên bố C đã kiểm chứng source mới. Bản source tại thời điểm D0 được bảo toàn ngoài Git cùng manifest SHA-256 trong `backend/.test-artifacts/d01-preserved/source`. Muốn vận hành ghi lần nữa cần review source/target/evidence và phê duyệt mới, không dùng lại approval cũ.

Unit/contract tests thông thường dùng fixture tổng hợp công khai trong `backend/tests/fixtures/checkpoint-target.mjs`, fake connection và fake journal trong bộ nhớ. Chúng không cần profile, receipt hoặc dữ liệu riêng của owner và không chứng minh MySQL thật PASS. Tests kiểm tra trường hợp thiếu evidence phải từ chối rõ ràng.

## Local operators

Ba file `backend/scripts/local-mysql-checkpoint-a.mjs`, `local-mysql-checkpoint-b.mjs`, `local-mysql-checkpoint-c.mjs` là operator một lần gắn với approval, máy và source pin lịch sử. Chúng được giữ nguyên tại máy owner và có bản sao kiểm tra checksum trong vùng bảo toàn nêu trên; ba đường dẫn được ignore chính xác, không ignore cả thư mục source. Không đưa chúng vào whitelist commit, không xóa, không chạy lại.

Các helper thuần về config, target, access, transaction và acceptance harness vẫn có trong Git. Không source hoặc unit test công khai nào import ba operator local. Clean checkout phải chạy được lint/unit/contract/typecheck/build mà không có chúng. Clean checkout không phải bộ triển khai tự động của database owner.

## Executable QA

`scripts/qa-executable.mjs` chỉ kiểm tra file, không chạy executable. Chrome nhận đường dẫn tuyệt đối qua `STAFF_BFF_CHROME_PATH` hoặc `CLEANHOME_CHROME_PATH`; nếu không cấu hình, chỉ xét vị trí cài Chrome chuẩn của hệ điều hành. Đường dẫn tường minh bị thiếu sẽ báo lỗi, không fallback. MySQL dump bắt buộc cấu hình `CLEANHOME_MYSQLDUMP_PATH`, không tìm qua PATH hoặc tự dò database. File không hợp lệ, UNC, script thay executable hoặc symlink đều bị từ chối.

QA browser/backup vẫn là công cụ opt-in, phải tuân thủ target/role/origin guard và phê duyệt nghiệp vụ của từng suite. UC12 legacy chỉ nhận database test riêng `cleanhome_staff_test` tại 3306 theo contract cũ; đây không phải fallback của checkpoint 3310 và không được chạy với approval A/B/C. D0.1 không chạy backup, browser opt-in hoặc bất kỳ suite ghi MySQL nào.

## Kiểm chứng thông thường

Chạy test theo package trong `backend/package.json` và `frontend/package.json`; các test database/browser thật có opt-in riêng và phải SKIP khi chưa được duyệt. Dùng Node 24 như môi trường kiểm chứng D0.1, hoặc phiên bản đáp ứng engine của toàn bộ dev tooling; yêu cầu tối thiểu runtime cũ không tự bảo đảm ESLint 10 chạy được.

Không đưa `.private`, `.env` thật, DPAPI/key, datadir, dump/backup, log, screenshot, Chrome profile, `.test-artifacts`, `node_modules`, `.next` hoặc `dist` vào commit.
