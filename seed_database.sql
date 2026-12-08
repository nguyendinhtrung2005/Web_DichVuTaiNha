-- =====================================================================
-- SEED DỮ LIỆU DEMO - HỆ THỐNG DỊCH VỤ VỆ SINH TẠI NHÀ (MySQL 8.0+)
-- Chỉ dùng cho DB local/demo MỚI, chạy SAU schema mới hoặc migration 010.
-- KHÔNG chạy trên DB đã có dữ liệu thật (script chỉ INSERT, id cố định).
-- Mật khẩu của TẤT CẢ tài khoản demo: 123456
-- password_hash dùng định dạng Scrypt của backend/shared/passwords.js.
-- Cần booking_items.service_category_snapshot từ schema mới hoặc migration 010.
-- =====================================================================
SET NAMES utf8mb4;
USE `cleanhome_team_local`;   -- đổi tên nếu DB của bạn khác (vd: dich_vu_ve_sinh)

SET FOREIGN_KEY_CHECKS = 0;

-- 1. users (1 admin, 3 khách hàng, 4 nhân viên)
INSERT INTO users (id, full_name, phone, password_hash, role, status, created_at) VALUES
(1, 'Nguyễn Quản Trị',  '0900000001', 'scrypt$32768$8$1$aex8-xkaYQ1ioBDxvI55YA$zi0lBgwOVguY9AP8-kbF5MwfBTzYmkS2tdeHFtLwpl4', 'ADMIN',    'ACTIVE', '2026-10-01 08:00:00'),
(2, 'Trần Thị Mai',     '0912345601', 'scrypt$32768$8$1$yko_KV35Ta8S9PUyrQ343w$nltpXa_cn4sSKZICYrtE6P9ctQfL3Bjtiqzp6ba7DR8', 'CUSTOMER', 'ACTIVE', '2026-10-15 09:30:00'),
(3, 'Lê Hoàng Nam',     '0912345602', 'scrypt$32768$8$1$MioPXLz87j8lj4q44Ufi-w$yV02nMbv93KJOmSP45GTzYru4crb4WMxfC8BOLNsNwk', 'CUSTOMER', 'ACTIVE', '2026-10-20 10:15:00'),
(4, 'Phạm Thu Hà',      '0912345603', 'scrypt$32768$8$1$1dHLkQhLz1FS-UoAimp6fg$X-IUZkXdmsHC9Rb53B2VAPCN1by75r2vKLfFIQJIMrg', 'CUSTOMER', 'ACTIVE', '2026-11-02 14:00:00'),
(5, 'Nguyễn Văn Hùng',  '0987000001', 'scrypt$32768$8$1$rv8Z0zrghTLcqimW3DLEyA$0IPmgP17iGVKEKpHReL4KkUzbpIvIq-MNDMgP3Y2fs8', 'EMPLOYEE', 'ACTIVE', '2026-10-05 08:00:00'),
(6, 'Đỗ Thị Lan',       '0987000002', 'scrypt$32768$8$1$no71RueAG9IPv6lmSLBfcQ$1kUS7USJIcIFCcmURIFgwboTsjVS1ZnHuXJ-x_bi_p4', 'EMPLOYEE', 'ACTIVE', '2026-10-05 08:10:00'),
(7, 'Vũ Minh Tuấn',     '0987000003', 'scrypt$32768$8$1$vQFeKcPq6PmuvUrSzqnwdw$zXfOpDy-wsrwoZBZn2fMR4l1aajCFc83uvqKDkpy0ZY', 'EMPLOYEE', 'ACTIVE', '2026-10-06 08:00:00'),
(8, 'Hoàng Thị Yến',    '0987000004', 'scrypt$32768$8$1$eM9UVTgCn774C_m4fCDhNw$fnhw4pr5npdL3coB0EBKXCvAWFPGGrOIMFQIK9jv8k4', 'EMPLOYEE', 'ACTIVE', '2026-10-06 08:15:00');

-- 2. addresses
INSERT INTO addresses (id, user_id, recipient, phone, address_text, latitude, longitude) VALUES
(1, 2, 'Trần Thị Mai', '0912345601', 'Số 25 Trần Thái Tông, Dịch Vọng Hậu, Cầu Giấy, Hà Nội', 21.0345000, 105.7893000),
(2, 2, 'Trần Thị Mai', '0912345601', 'Tòa S1.02 Vinhomes Smart City, Tây Mỗ, Nam Từ Liêm, Hà Nội', 21.0066000, 105.7430000),
(3, 3, 'Lê Hoàng Nam',  '0912345602', 'Số 120 Nguyễn Trãi, Thanh Xuân Trung, Thanh Xuân, Hà Nội', 20.9953000, 105.8110000),
(4, 4, 'Phạm Thu Hà',   '0912345603', 'Số 8 Tôn Thất Tùng, Trung Tự, Đống Đa, Hà Nội', 21.0074000, 105.8307000);

-- 3. branches
INSERT INTO branches (id, name, address_text, service_area, latitude, longitude, status) VALUES
(1, 'CleanHome Cầu Giấy',   'Số 36 Duy Tân, Dịch Vọng Hậu, Cầu Giấy, Hà Nội', '["Cầu Giấy","Nam Từ Liêm","Bắc Từ Liêm","Tây Hồ"]',  21.0306000, 105.7826000, 'ACTIVE'),
(2, 'CleanHome Thanh Xuân', 'Số 90 Khuất Duy Tiến, Thanh Xuân, Hà Nội',        '["Thanh Xuân","Đống Đa","Hà Đông","Hoàng Mai"]',    20.9988000, 105.7992000, 'ACTIVE');

-- 4. employees (user 5..8 -> employee 1..4)
INSERT INTO employees (id, user_id, branch_id, verification_status, experience_years, response_rate, status) VALUES
(1, 5, 1, 'VERIFIED', 5, 96.50, 'ACTIVE'),
(2, 6, 1, 'VERIFIED', 3, 92.00, 'ACTIVE'),
(3, 7, 2, 'VERIFIED', 6, 98.00, 'ACTIVE'),
(4, 8, 2, 'VERIFIED', 2, 89.50, 'ACTIVE');

-- 5. employee_availability
INSERT INTO employee_availability (id, employee_id, starts_at, ends_at, status) VALUES
(1, 1, '2026-12-08 08:00:00', '2026-12-08 17:00:00', 'AVAILABLE'),
(2, 2, '2026-12-09 08:00:00', '2026-12-09 17:00:00', 'AVAILABLE'),
(3, 2, '2026-12-10 08:00:00', '2026-12-10 17:00:00', 'AVAILABLE'),
(4, 3, '2026-12-08 08:00:00', '2026-12-08 17:00:00', 'AVAILABLE'),
(5, 3, '2026-12-10 08:00:00', '2026-12-10 17:00:00', 'AVAILABLE'),
(6, 4, '2026-12-10 08:00:00', '2026-12-10 17:00:00', 'AVAILABLE');

-- 6. service_categories
INSERT INTO service_categories (id, name, description, is_active) VALUES
(1, 'Vệ sinh nhà ở',            'Dọn dẹp, lau chùi nhà cửa, căn hộ định kỳ', TRUE),
(2, 'Chăm sóc',                 'Các dịch vụ chăm sóc nội thất và vật dụng trong nhà', TRUE),
(3, 'Bảo dưỡng',                'Vệ sinh, bảo dưỡng thiết bị gia dụng', TRUE),
(4, 'Vệ sinh phòng trọ',        'Các dịch vụ vệ sinh dành cho phòng trọ', TRUE);

-- 7. services
INSERT INTO services (id, category_id, name, description, unit, base_price, duration_minutes, is_active) VALUES
(1, 1, 'Dọn dẹp nhà theo giờ',        'Nhân viên dọn dẹp, lau sàn, vệ sinh bếp và phòng tắm theo giờ', 'giờ', 70000.00,  120, TRUE),
(2, 1, 'Vệ sinh căn hộ theo m2',      'Vệ sinh toàn bộ căn hộ, tính theo diện tích sàn', 'm2', 15000.00, 240, TRUE),
(3, 1, 'Tổng vệ sinh sau xây dựng',   'Làm sạch bụi bẩn, vết sơn, xi măng sau thi công', 'm2', 25000.00, 360, TRUE),
(4, 3, 'Vệ sinh máy lạnh',            'Vệ sinh dàn lạnh, dàn nóng, kiểm tra gas', 'máy', 150000.00, 60, TRUE),
(5, 2, 'Giặt ghế sofa',               'Giặt hút bụi, khử khuẩn ghế sofa vải/nỉ', 'bộ', 350000.00, 90, TRUE),
(6, 3, 'Vệ sinh máy giặt',            'Tẩy cặn lồng giặt, vệ sinh ống xả và khay xà phòng', 'máy', 250000.00, 60, TRUE);

-- 8. skills
INSERT INTO skills (id, name, description) VALUES
(1, 'Vệ sinh nhà ở',        'Dọn dẹp và vệ sinh nhà ở, căn hộ'),
(2, 'Vệ sinh máy lạnh',     'Tháo lắp, vệ sinh và bảo dưỡng máy lạnh'),
(3, 'Giặt thảm, sofa',      'Giặt hút bụi, khử khuẩn thảm và sofa'),
(4, 'Tổng vệ sinh công trình', 'Vệ sinh sau xây dựng, sau sửa chữa');

-- 9. employee_skills
INSERT INTO employee_skills (employee_id, skill_id, level) VALUES
(1, 1, 'EXPERT'),
(1, 4, 'INTERMEDIATE'),
(2, 1, 'INTERMEDIATE'),
(2, 3, 'BEGINNER'),
(3, 2, 'EXPERT'),
(3, 3, 'EXPERT'),
(4, 1, 'INTERMEDIATE'),
(4, 2, 'INTERMEDIATE');

-- 10. certificates
INSERT INTO certificates (id, employee_id, skill_id, document_url, issued_at, expires_at, verification_status) VALUES
(1, 1, 1, 'https://example.com/certs/hung-ve-sinh-nha-o.pdf',   '2023-03-15', NULL,         'VERIFIED'),
(2, 3, 2, 'https://example.com/certs/tuan-ve-sinh-may-lanh.pdf', '2022-08-01', '2027-08-01', 'VERIFIED'),
(3, 4, 2, 'https://example.com/certs/yen-ve-sinh-may-lanh.pdf',  '2026-09-20', '2029-09-20', 'PENDING');

-- 11. service_packages
INSERT INTO service_packages (id, name, price, validity_days, is_active) VALUES
(1, 'Gói dọn nhà 10 giờ',     650000.00, 90,  TRUE),
(2, 'Gói máy lạnh 4 lần',     520000.00, 180, TRUE);

-- 12. package_items
INSERT INTO package_items (package_id, service_id, included_quantity) VALUES
(1, 1, 10.00),
(2, 4, 4.00);

-- 13. subscriptions (khách Lê Hoàng Nam mua gói dọn nhà 10 giờ)
INSERT INTO subscriptions (id, user_id, package_id, starts_at, expires_at, purchase_price, status) VALUES
(1, 3, 1, '2026-11-15', '2027-02-13', 650000.00, 'ACTIVE');

-- 14. entitlements
INSERT INTO entitlements (id, subscription_id, service_id, purchased_quantity, unit_snapshot) VALUES
(1, 1, 1, 10.00, 'giờ');

-- 15. bookings
-- B1 hoàn thành | B2 hoàn thành | B3 đã xác nhận (có voucher) | B4 chờ xử lý
-- B5 đã hủy | B6 đang thực hiện hôm nay (dùng quyền lợi từ gói)
INSERT INTO bookings (id, customer_id, branch_id, address_snapshot, scheduled_start, scheduled_end, status, total_amount) VALUES
(1, 2, 1, '{"recipient":"Trần Thị Mai","phone":"0912345601","address":"Số 25 Trần Thái Tông, Dịch Vọng Hậu, Cầu Giấy, Hà Nội","latitude":21.0345,"longitude":105.7893}',
   '2026-11-20 08:00:00', '2026-11-20 11:00:00', 'COMPLETED', 210000.00),
(2, 3, 2, '{"recipient":"Lê Hoàng Nam","phone":"0912345602","address":"Số 120 Nguyễn Trãi, Thanh Xuân Trung, Thanh Xuân, Hà Nội","latitude":20.9953,"longitude":105.8110}',
   '2026-11-28 13:00:00', '2026-11-28 17:00:00', 'COMPLETED', 550000.00),
(3, 2, 1, '{"recipient":"Trần Thị Mai","phone":"0912345601","address":"Tòa S1.02 Vinhomes Smart City, Tây Mỗ, Nam Từ Liêm, Hà Nội","latitude":21.0066,"longitude":105.7430}',
   '2026-12-09 09:00:00', '2026-12-09 13:00:00', 'CONFIRMED', 810000.00),
(4, 4, 2, '{"recipient":"Phạm Thu Hà","phone":"0912345603","address":"Số 8 Tôn Thất Tùng, Trung Tự, Đống Đa, Hà Nội","latitude":21.0074,"longitude":105.8307}',
   '2026-12-10 08:00:00', '2026-12-10 09:30:00', 'PENDING', 350000.00),
(5, 4, 2, '{"recipient":"Phạm Thu Hà","phone":"0912345603","address":"Số 8 Tôn Thất Tùng, Trung Tự, Đống Đa, Hà Nội","latitude":21.0074,"longitude":105.8307}',
   '2026-12-02 08:00:00', '2026-12-02 10:00:00', 'CANCELLED', 140000.00),
(6, 3, 2, '{"recipient":"Lê Hoàng Nam","phone":"0912345602","address":"Số 120 Nguyễn Trãi, Thanh Xuân Trung, Thanh Xuân, Hà Nội","latitude":20.9953,"longitude":105.8110}',
   '2026-12-07 13:00:00', '2026-12-07 15:00:00', 'IN_PROGRESS', 0.00);

-- 16. booking_items
INSERT INTO booking_items (id, booking_id, service_id, entitlement_id, service_name_snapshot, service_category_snapshot, quantity, unit_price, unit_snapshot) VALUES
(1, 1, 1, NULL, 'Dọn dẹp nhà theo giờ',      'Vệ sinh nhà ở', 3.00,  70000.00,  'giờ'),
(2, 2, 4, NULL, 'Vệ sinh máy lạnh',          'Bảo dưỡng', 2.00, 150000.00,  'máy'),
(3, 2, 6, NULL, 'Vệ sinh máy giặt',          'Bảo dưỡng', 1.00, 250000.00,  'máy'),
(4, 3, 2, NULL, 'Vệ sinh căn hộ theo m2',   'Vệ sinh nhà ở', 60.00,  15000.00,  'm2'),
(5, 4, 5, NULL, 'Giặt ghế sofa',             'Chăm sóc', 1.00, 350000.00,  'bộ'),
(6, 5, 1, NULL, 'Dọn dẹp nhà theo giờ',      'Vệ sinh nhà ở', 2.00,  70000.00,  'giờ'),
(7, 6, 1, 1,    'Dọn dẹp nhà theo giờ',      'Vệ sinh nhà ở', 2.00,      0.00,  'giờ');

-- 17. assignments
INSERT INTO assignments (id, booking_id, employee_id, assigned_at, check_in_at, check_out_at, status) VALUES
(1, 1, 1, '2026-11-19 16:00:00', '2026-11-20 08:02:00', '2026-11-20 11:05:00', 'COMPLETED'),
(2, 2, 3, '2026-11-27 09:00:00', '2026-11-28 13:05:00', '2026-11-28 16:50:00', 'COMPLETED'),
(3, 3, 2, '2026-12-06 10:30:00', NULL, NULL, 'ASSIGNED'),
(4, 6, 4, '2026-12-06 17:00:00', '2026-12-07 13:00:00', NULL, 'IN_PROGRESS');

-- 18. booking_status_history
INSERT INTO booking_status_history (id, booking_id, changed_by, status, note, created_at) VALUES
(1,  1, 2, 'PENDING',     'Khách hàng tạo đơn',                      '2026-11-19 15:00:00'),
(2,  1, 1, 'CONFIRMED',   'Admin xác nhận và phân công nhân viên',   '2026-11-19 16:00:00'),
(3,  1, 5, 'IN_PROGRESS', 'Nhân viên đã đến và bắt đầu làm việc',    '2026-11-20 08:02:00'),
(4,  1, 5, 'COMPLETED',   'Hoàn thành công việc',                    '2026-11-20 11:05:00'),
(5,  2, 3, 'PENDING',     'Khách hàng tạo đơn',                      '2026-11-27 08:30:00'),
(6,  2, 1, 'CONFIRMED',   'Admin xác nhận và phân công nhân viên',   '2026-11-27 09:00:00'),
(7,  2, 7, 'COMPLETED',   'Hoàn thành vệ sinh máy lạnh và máy giặt', '2026-11-28 16:50:00'),
(8,  3, 2, 'PENDING',     'Khách hàng tạo đơn, áp dụng voucher WELCOME10', '2026-12-06 09:00:00'),
(9,  3, 1, 'CONFIRMED',   'Admin xác nhận và phân công nhân viên',   '2026-12-06 10:30:00'),
(10, 4, 4, 'PENDING',     'Khách hàng tạo đơn, chờ xác nhận',        '2026-12-07 09:15:00'),
(11, 5, 4, 'PENDING',     'Khách hàng tạo đơn',                      '2026-12-01 20:00:00'),
(12, 5, 4, 'CANCELLED',   'Khách hàng hủy do thay đổi lịch',         '2026-12-01 21:30:00'),
(13, 6, 3, 'PENDING',     'Khách hàng đặt lịch bằng gói dịch vụ',    '2026-12-06 16:30:00'),
(14, 6, 1, 'CONFIRMED',   'Admin xác nhận và phân công nhân viên',   '2026-12-06 17:00:00'),
(15, 6, 8, 'IN_PROGRESS', 'Nhân viên đã đến và bắt đầu làm việc',    '2026-12-07 13:00:00');

-- 19. payments
INSERT INTO payments (id, booking_id, subscription_id, amount, method, provider_ref, status, paid_at) VALUES
(1, 1,    NULL, 210000.00, 'CASH',     NULL,             'PAID',    '2026-11-20 11:10:00'),
(2, 2,    NULL, 550000.00, 'TRANSFER', 'TXN20261128001', 'PAID',    '2026-11-28 17:15:00'),
(3, NULL, 1,    650000.00, 'TRANSFER', 'TXN20261115001', 'PAID',    '2026-11-15 10:00:00'),
(4, 3,    NULL, 810000.00, 'TRANSFER', NULL,             'PENDING', NULL);

-- 20. revenue_shares (nhân viên 70%, chi nhánh 30%)
INSERT INTO revenue_shares (id, payment_id, branch_id, employee_id, beneficiary_type, amount, settlement_status) VALUES
(1, 1, NULL, 1,    'EMPLOYEE', 147000.00, 'SETTLED'),
(2, 1, 1,    NULL, 'BRANCH',    63000.00, 'SETTLED'),
(3, 2, NULL, 3,    'EMPLOYEE', 385000.00, 'PENDING'),
(4, 2, 2,    NULL, 'BRANCH',   165000.00, 'PENDING');

-- 21. reviews
INSERT INTO reviews (id, booking_id, employee_id, rating, comment, created_at) VALUES
(1, 1, 1, 5, 'Nhân viên đến đúng giờ, dọn dẹp rất sạch sẽ và nhiệt tình. Sẽ đặt lại!', '2026-11-20 18:00:00'),
(2, 2, 3, 4, 'Máy lạnh chạy mát hẳn, làm việc chuyên nghiệp. Hơi trễ 5 phút so với hẹn.', '2026-11-29 09:00:00');

-- 22. conversations
INSERT INTO conversations (id, booking_id, type, created_at) VALUES
(1, 3,    'SUPPORT', '2026-12-06 11:00:00'),
(2, NULL, 'AI',      '2026-12-07 09:10:00');

-- 23. conversation_members
INSERT INTO conversation_members (conversation_id, user_id, joined_at, last_read_at) VALUES
(1, 2, '2026-12-06 11:00:00', '2026-12-06 11:10:00'),
(1, 1, '2026-12-06 11:00:00', '2026-12-06 11:12:00'),
(2, 4, '2026-12-07 09:10:00', '2026-12-07 09:11:00');

-- 24. messages
INSERT INTO messages (id, conversation_id, sender_id, sender_type, content, created_at) VALUES
(1, 1, 2,    'CUSTOMER', 'Chào bạn, mình muốn hỏi nhân viên có mang theo dụng cụ vệ sinh không ạ?', '2026-12-06 11:01:00'),
(2, 1, 1,    'ADMIN',    'Chào chị Mai, nhân viên sẽ mang đầy đủ dụng cụ và hóa chất vệ sinh ạ.',     '2026-12-06 11:05:00'),
(3, 1, 2,    'CUSTOMER', 'Cảm ơn bạn nhiều!',                                                         '2026-12-06 11:08:00'),
(4, 2, 4,    'CUSTOMER', 'Giặt ghế sofa 3 chỗ giá bao nhiêu vậy?',                                    '2026-12-07 09:10:00'),
(5, 2, NULL, 'AI',       'Dịch vụ giặt ghế sofa có giá 350.000đ/bộ, thời gian khoảng 90 phút. Bạn có muốn đặt lịch không?', '2026-12-07 09:10:05');

-- 25. notifications
INSERT INTO notifications (id, user_id, booking_id, content, read_at, created_at) VALUES
(1, 2, 1,    'Đơn #1 của bạn đã hoàn thành. Hãy đánh giá dịch vụ nhé!',            '2026-11-20 18:00:00', '2026-11-20 11:06:00'),
(2, 2, 3,    'Đơn #3 đã được xác nhận, nhân viên sẽ đến lúc 09:00 ngày 09/12.',   NULL,                  '2026-12-06 10:31:00'),
(3, 4, 4,    'Đơn #4 đã được ghi nhận, vui lòng chờ xác nhận từ chi nhánh.',       NULL,                  '2026-12-07 09:16:00'),
(4, 3, 6,    'Nhân viên Hoàng Thị Yến đã bắt đầu thực hiện đơn #6.',               NULL,                  '2026-12-07 13:01:00'),
(5, 8, 6,    'Bạn được phân công đơn #6 lúc 13:00 ngày 07/12.',                    '2026-12-06 17:10:00', '2026-12-06 17:01:00'),
(6, 6, 3,    'Bạn được phân công đơn #3 lúc 09:00 ngày 09/12.',                    NULL,                  '2026-12-06 10:31:00');

-- 26. vouchers
INSERT INTO vouchers (id, code, name, discount_type, discount_value, max_discount_amount, min_eligible_amount, service_scope, starts_at, expires_at, total_usage_limit, per_user_limit, is_active) VALUES
(1, 'WELCOME10', 'Giảm 10% cho khách mới',          'PERCENT', 10.00,    100000.00, 200000.00, 'ALL',      '2026-11-01 00:00:00', '2027-01-31 23:59:59', 500, 1, TRUE),
(2, 'GIAM50K',   'Giảm 50.000đ vệ sinh theo m2',    'FIXED',   50000.00, NULL,      500000.00, 'SELECTED', '2026-12-01 00:00:00', '2026-12-31 23:59:59', 200, 2, TRUE),
(3, 'TET2027',   'Ưu đãi tổng vệ sinh đón Tết 15%', 'PERCENT', 15.00,    300000.00, 500000.00, 'SELECTED', '2027-01-01 00:00:00', '2027-02-15 23:59:59', 100, 1, TRUE);

-- 27. voucher_services
INSERT INTO voucher_services (voucher_id, service_id) VALUES
(2, 2),
(2, 3),
(3, 2),
(3, 3);

-- 28. voucher_redemptions (đơn #3 giữ mã WELCOME10: 10% của 900.000 = 90.000)
INSERT INTO voucher_redemptions (id, voucher_id, booking_id, code_snapshot, eligible_amount, discount_amount, status, reserved_at, used_at, cancelled_at) VALUES
(1, 1, 3, 'WELCOME10', 900000.00, 90000.00, 'RESERVED', '2026-12-06 09:00:00', NULL, NULL);

-- 29. product_categories
INSERT INTO product_categories (id, name, description, is_active) VALUES
(1, 'Hóa chất tẩy rửa',  'Nước lau sàn, nước rửa chén, tẩy rửa nhà vệ sinh', TRUE),
(2, 'Dụng cụ vệ sinh',   'Chổi, cây lau nhà, khăn lau, găng tay', TRUE),
(3, 'Thiết bị vệ sinh',  'Máy hút bụi, máy phun xịt cầm tay', TRUE);

-- 30. products
INSERT INTO products (id, category_id, name, description, unit, price, status) VALUES
(1, 1, 'Nước lau sàn hương sả chanh 4L',  'Diệt khuẩn 99%, hương sả chanh dịu nhẹ, an toàn cho gia đình', 'can',  129000.00, 'AVAILABLE'),
(2, 1, 'Nước tẩy rửa nhà vệ sinh 900ml',  'Tẩy cặn canxi, ố vàng, khử mùi hiệu quả', 'chai', 45000.00,  'AVAILABLE'),
(3, 2, 'Cây lau nhà xoay 360 độ',         'Thùng vắt inox, tặng kèm 2 bông lau', 'bộ',   249000.00, 'AVAILABLE'),
(4, 2, 'Khăn lau microfiber (set 5 cái)', 'Siêu thấm, không để lại xơ', 'set',  59000.00,  'AVAILABLE'),
(5, 3, 'Máy hút bụi cầm tay mini',        'Công suất 120W, pin sạc, kèm 3 đầu hút', 'cái',  890000.00, 'AVAILABLE'),
(6, 2, 'Găng tay cao su chống hóa chất',  'Size M, bền, chống trơn trượt', 'đôi',  25000.00,  'OUT_OF_STOCK');

-- 31. product_images
INSERT INTO product_images (id, product_id, image_url, is_primary, sort_order) VALUES
(1, 1, 'https://placehold.co/600x600?text=Nuoc+lau+san', TRUE,  0),
(2, 2, 'https://placehold.co/600x600?text=Tay+nha+ve+sinh', TRUE,  0),
(3, 3, 'https://placehold.co/600x600?text=Cay+lau+nha', TRUE,  0),
(4, 3, 'https://placehold.co/600x600?text=Cay+lau+nha+2', FALSE, 1),
(5, 4, 'https://placehold.co/600x600?text=Khan+microfiber', TRUE,  0),
(6, 5, 'https://placehold.co/600x600?text=May+hut+bui', TRUE,  0),
(7, 6, 'https://placehold.co/600x600?text=Gang+tay', TRUE,  0);

-- 32. product_inventory
INSERT INTO product_inventory (id, product_id, quantity, reserved_quantity, min_stock) VALUES
(1, 1, 80,  5, 20),
(2, 2, 120, 10, 30),
(3, 3, 40,  2, 10),
(4, 4, 200, 0, 50),
(5, 5, 15,  1, 5),
(6, 6, 0,   0, 20);

SET FOREIGN_KEY_CHECKS = 1;

-- =====================================================================
-- TÀI KHOẢN DEMO (mật khẩu: 123456)
--   Admin    : 0900000001
--   Khách    : 0912345601 (Trần Thị Mai), 0912345602 (Lê Hoàng Nam), 0912345603 (Phạm Thu Hà)
--   Nhân viên: 0987000001 .. 0987000004
-- =====================================================================
