# Hồ sơ và báo cáo công việc Staff

## Hồ sơ

Hợp đồng `GET /api/v1/staff/me/profile` đã được người yêu cầu phê duyệt trước khi triển khai (chi tiết trong backend Staff Service `docs/profile-contract.md`). API chỉ đọc hồ sơ nhân viên được phân giải từ tài khoản trong access token. BFF của ứng dụng Staff không nhận `employeeId` hoặc đường dẫn upstream từ trình duyệt; mã tài khoản gửi kèm chỉ dùng để phát hiện phiên đổi tài khoản và phải khớp với session phía server.

API chỉ trả dữ liệu có trong schema: họ tên, số điện thoại, trạng thái hồ sơ, kinh nghiệm, tỷ lệ phản hồi, chi nhánh, kỹ năng và ngày/trạng thái chứng chỉ. Không trả mật khẩu, email (schema hiện không có cột email), hay URL tài liệu chứng chỉ. Tài khoản không có hồ sơ, chưa xác minh hoặc không còn hoạt động nhận lỗi rõ ràng, không được thay bằng dữ liệu mẫu.

## Báo cáo công việc và thu nhập

Từ phần thống kê công việc có thể xuất CSV cho khoảng ngày đã chọn; trang Thu nhập có lối tắt tới báo cáo này. Báo cáo gồm mã phân công, trạng thái và mốc thời gian; không chứa giá dịch vụ, tiền công, số tiền phải trả hay trạng thái chi trả. Dữ liệu chỉ gồm phân công của nhân viên đang đăng nhập, được lọc theo ngày bắt đầu lịch hẹn giờ Việt Nam. Nếu tải dữ liệu không đầy đủ hoặc không nhất quán, không tạo báo cáo.

CSV là báo cáo vận hành, không phải bảng lương hay lệnh chi trả. Màn hình thu nhập tiếp tục báo chưa khả dụng cho tới khi có chính sách tiền công chính thức và API đối soát/chi trả được phê duyệt. Đánh giá khách hàng cũng chỉ hiển thị khi có provider/API review được cung cấp; hệ thống không tự tạo điểm hoặc đánh giá.
