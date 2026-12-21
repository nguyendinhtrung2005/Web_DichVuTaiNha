# Native Auth renewal — đối chiếu nhánh hiện tại

Ngày20/12/2026, nhánh design/cleanhome-ui-20261220. **PARTIAL, renewal không được bật trong Checkpoint C.**

`backend/auth-service/src/app.staff.js` chỉ có health, JWKS, login, introspect; không có refresh/logout/family routes. Login không nhận sessionMode. `config.js`/`runtime.js` không cấu hình refresh store/protocol; credential-vault hiện lưu credential provisioning, không phải refresh-token vault. Native Auth suite hiện chạy46 test PASS, không phải71.

Staff BFF `frontend/apps/staff/lib/server/auth-core.mjs` có renewal code và kiểm thử provider doubles. `frontend/apps/staff/docs/SESSION_RENEWAL.md`/PROPOSAL có các kết quả lịch sử tại môi trường khác và vẫn yêu cầu provider contract riêng. Không dùng những kết quả đó để kết luận Native Auth trong checkout hiện tại đã hỗ trợ renewal. Contract Auth hiện hữu ở `backend/auth-service/docs/auth-contract.md` cũng chưa bao gồm refresh/logout backend.

Owner Auth và consumer Staff cần duyệt contract cụ thể trước khi triển khai phần còn thiếu: endpoint/method; login sessionMode DTO; client authentication cho BFF; family/rotation/reuse semantics; operationId và receipt khi timeout; error/status DTO; logout/revocation; idle/absolute TTL; vault initialization, key protection và restart/recovery. Đề xuất file store trong tài liệu Staff chưa thay thế một DTO/provider contract được chốt.

Trong phạm vi đã có: tiếp tục xác minh login, EMPLOYEE/ACTIVE/VERIFIED gate, RS256/JWKS/introspection, cookie/CSRF và encrypted session persistence đến JWT expiry. Không kéo dài JWT, lưu password để tự login hoặc mock refresh success. Chỉ được báo PASS từng phần đã có bằng chứng; renewal và backend revocation vẫn chưa nghiệm thu.
