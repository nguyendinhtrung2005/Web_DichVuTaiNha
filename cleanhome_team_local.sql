-- REVIEW ONLY: never apply over an existing database. DDL is not atomic.
-- No accounts, passwords, seed or production data are included.
CREATE DATABASE `cleanhome_team_local` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `cleanhome_team_local`;
-- =====================================================================
-- CSDL HỆ THỐNG CUNG CẤP VÀ QUẢN LÝ DỊCH VỤ VỆ SINH TẠI NHÀ (MySQL 8.0+)
-- 32 bảng - tạo theo thứ tự phụ thuộc khóa ngoại
-- =====================================================================


SET FOREIGN_KEY_CHECKS = 0;

-- 1. users
CREATE TABLE users (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT 'Mã định danh',
  full_name     VARCHAR(100) NOT NULL COMMENT 'Họ và tên',
  phone         VARCHAR(20)  NOT NULL COMMENT 'Số điện thoại',
  password_hash VARCHAR(255) NOT NULL COMMENT 'Mật khẩu đã băm',
  role          VARCHAR(20)  NOT NULL COMMENT 'Vai trò tài khoản (CUSTOMER/EMPLOYEE/ADMIN)',
  status        VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE' COMMENT 'Trạng thái',
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm tạo',
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_phone (phone)
) ENGINE=InnoDB COMMENT='Tài khoản khách hàng, nhân viên, quản trị viên';

-- 2. addresses
CREATE TABLE addresses (
  id           BIGINT        NOT NULL AUTO_INCREMENT,
  user_id      BIGINT        NOT NULL COMMENT 'Mã người dùng',
  recipient    VARCHAR(100)  NOT NULL COMMENT 'Tên người nhận',
  phone        VARCHAR(20)   NOT NULL COMMENT 'Số điện thoại',
  address_text TEXT          NOT NULL COMMENT 'Địa chỉ',
  latitude     DECIMAL(10,7) NOT NULL COMMENT 'Vĩ độ',
  longitude    DECIMAL(10,7) NOT NULL COMMENT 'Kinh độ',
  PRIMARY KEY (id),
  KEY idx_addresses_user (user_id),
  CONSTRAINT fk_addresses_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB COMMENT='Địa chỉ sử dụng dịch vụ của khách hàng';

-- 3. branches
CREATE TABLE branches (
  id           BIGINT        NOT NULL AUTO_INCREMENT,
  name         VARCHAR(150)  NOT NULL COMMENT 'Tên',
  address_text TEXT          NOT NULL COMMENT 'Địa chỉ',
  service_area JSON          NOT NULL COMMENT 'Khu vực phục vụ',
  latitude     DECIMAL(10,7) NOT NULL COMMENT 'Vĩ độ',
  longitude    DECIMAL(10,7) NOT NULL COMMENT 'Kinh độ',
  status       VARCHAR(20)   NOT NULL DEFAULT 'ACTIVE' COMMENT 'Trạng thái',
  PRIMARY KEY (id)
) ENGINE=InnoDB COMMENT='Chi nhánh/đối tác và khu vực phục vụ';

-- 4. employees
CREATE TABLE employees (
  id                  BIGINT       NOT NULL AUTO_INCREMENT,
  user_id             BIGINT       NOT NULL COMMENT 'Mã người dùng',
  branch_id           BIGINT       NOT NULL COMMENT 'Mã chi nhánh/đối tác',
  verification_status VARCHAR(20)  NOT NULL DEFAULT 'PENDING' COMMENT 'Trạng thái xác minh',
  experience_years    INT          NOT NULL DEFAULT 0 COMMENT 'Số năm kinh nghiệm',
  response_rate       DECIMAL(5,2) NOT NULL DEFAULT 0 COMMENT 'Tỷ lệ phản hồi',
  status              VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE' COMMENT 'Trạng thái',
  PRIMARY KEY (id),
  UNIQUE KEY uq_employees_user (user_id),
  KEY idx_employees_branch (branch_id),
  CONSTRAINT fk_employees_user   FOREIGN KEY (user_id)   REFERENCES users(id),
  CONSTRAINT fk_employees_branch FOREIGN KEY (branch_id) REFERENCES branches(id)
) ENGINE=InnoDB COMMENT='Hồ sơ nghiệp vụ nhân viên';

-- 5. employee_availability
CREATE TABLE employee_availability (
  id          BIGINT      NOT NULL AUTO_INCREMENT,
  employee_id BIGINT      NOT NULL COMMENT 'Mã nhân viên',
  starts_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm bắt đầu',
  ends_at     TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm kết thúc',
  status      VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE' COMMENT 'Trạng thái',
  PRIMARY KEY (id),
  KEY idx_avail_employee_time (employee_id, starts_at, ends_at),
  CONSTRAINT fk_avail_employee FOREIGN KEY (employee_id) REFERENCES employees(id)
) ENGINE=InnoDB COMMENT='Lịch làm việc của nhân viên';

-- 6. service_categories
CREATE TABLE service_categories (
  id          BIGINT       NOT NULL AUTO_INCREMENT,
  name        VARCHAR(100) NOT NULL COMMENT 'Tên',
  description TEXT         NOT NULL COMMENT 'Mô tả',
  is_active   BOOLEAN      NOT NULL DEFAULT TRUE COMMENT 'Đang hoạt động',
  PRIMARY KEY (id)
) ENGINE=InnoDB COMMENT='Danh mục dịch vụ';

-- 7. services
CREATE TABLE services (
  id               BIGINT        NOT NULL AUTO_INCREMENT,
  category_id      BIGINT        NOT NULL COMMENT 'Mã danh mục',
  name             VARCHAR(150)  NOT NULL COMMENT 'Tên',
  description      TEXT          NOT NULL COMMENT 'Mô tả',
  unit             VARCHAR(20)   NOT NULL COMMENT 'Đơn vị tính',
  base_price       DECIMAL(12,2) NOT NULL COMMENT 'Giá cơ bản',
  duration_minutes INT           NOT NULL COMMENT 'Thời lượng (phút)',
  is_active        BOOLEAN       NOT NULL DEFAULT TRUE COMMENT 'Đang hoạt động',
  PRIMARY KEY (id),
  KEY idx_services_category (category_id),
  CONSTRAINT fk_services_category FOREIGN KEY (category_id) REFERENCES service_categories(id)
) ENGINE=InnoDB COMMENT='Dịch vụ cung cấp';

-- 8. skills
CREATE TABLE skills (
  id          BIGINT       NOT NULL AUTO_INCREMENT,
  name        VARCHAR(100) NOT NULL COMMENT 'Tên',
  description TEXT         NOT NULL COMMENT 'Mô tả',
  PRIMARY KEY (id)
) ENGINE=InnoDB COMMENT='Kỹ năng nhân viên';

-- 9. employee_skills
CREATE TABLE employee_skills (
  employee_id BIGINT      NOT NULL COMMENT 'Mã nhân viên',
  skill_id    BIGINT      NOT NULL COMMENT 'Mã kỹ năng',
  level       VARCHAR(20) NOT NULL COMMENT 'Mức độ kỹ năng',
  PRIMARY KEY (employee_id, skill_id),
  KEY idx_es_skill (skill_id),
  CONSTRAINT fk_es_employee FOREIGN KEY (employee_id) REFERENCES employees(id),
  CONSTRAINT fk_es_skill    FOREIGN KEY (skill_id)    REFERENCES skills(id)
) ENGINE=InnoDB COMMENT='Kỹ năng và mức độ thành thạo của nhân viên';

-- 10. certificates
CREATE TABLE certificates (
  id                  BIGINT      NOT NULL AUTO_INCREMENT,
  employee_id         BIGINT      NOT NULL COMMENT 'Mã nhân viên',
  skill_id            BIGINT      NOT NULL COMMENT 'Mã kỹ năng',
  document_url        TEXT        NOT NULL COMMENT 'Đường dẫn tài liệu',
  issued_at           DATE        NOT NULL COMMENT 'Ngày cấp',
  expires_at          DATE        NULL COMMENT 'Ngày hết hạn',
  verification_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT 'Trạng thái xác minh',
  PRIMARY KEY (id),
  KEY idx_cert_employee (employee_id),
  KEY idx_cert_skill (skill_id),
  CONSTRAINT fk_cert_employee FOREIGN KEY (employee_id) REFERENCES employees(id),
  CONSTRAINT fk_cert_skill    FOREIGN KEY (skill_id)    REFERENCES skills(id)
) ENGINE=InnoDB COMMENT='Chứng nhận của nhân viên';

-- 11. service_packages
CREATE TABLE service_packages (
  id            BIGINT        NOT NULL AUTO_INCREMENT,
  name          VARCHAR(150)  NOT NULL COMMENT 'Tên',
  price         DECIMAL(12,2) NOT NULL COMMENT 'Giá',
  validity_days INT           NOT NULL COMMENT 'Thời hạn (ngày)',
  is_active     BOOLEAN       NOT NULL DEFAULT TRUE COMMENT 'Đang hoạt động',
  PRIMARY KEY (id)
) ENGINE=InnoDB COMMENT='Gói dịch vụ';

-- 12. package_items
CREATE TABLE package_items (
  package_id        BIGINT        NOT NULL COMMENT 'Mã gói dịch vụ',
  service_id        BIGINT        NOT NULL COMMENT 'Mã dịch vụ',
  included_quantity DECIMAL(10,2) NOT NULL COMMENT 'Số lượng bao gồm',
  PRIMARY KEY (package_id, service_id),
  KEY idx_pi_service (service_id),
  CONSTRAINT fk_pi_package FOREIGN KEY (package_id) REFERENCES service_packages(id),
  CONSTRAINT fk_pi_service FOREIGN KEY (service_id) REFERENCES services(id)
) ENGINE=InnoDB COMMENT='Dịch vụ nằm trong gói';

-- 13. subscriptions
CREATE TABLE subscriptions (
  id             BIGINT        NOT NULL AUTO_INCREMENT,
  user_id        BIGINT        NOT NULL COMMENT 'Mã người dùng',
  package_id     BIGINT        NOT NULL COMMENT 'Mã gói dịch vụ',
  starts_at      DATE          NOT NULL COMMENT 'Thời điểm bắt đầu',
  expires_at     DATE          NOT NULL COMMENT 'Ngày hết hạn',
  purchase_price DECIMAL(12,2) NOT NULL COMMENT 'Giá mua',
  status         VARCHAR(20)   NOT NULL DEFAULT 'ACTIVE' COMMENT 'Trạng thái',
  PRIMARY KEY (id),
  KEY idx_sub_user (user_id),
  KEY idx_sub_package (package_id),
  CONSTRAINT fk_sub_user    FOREIGN KEY (user_id)    REFERENCES users(id),
  CONSTRAINT fk_sub_package FOREIGN KEY (package_id) REFERENCES service_packages(id)
) ENGINE=InnoDB COMMENT='Gói dịch vụ khách hàng đã mua';

-- 14. entitlements
CREATE TABLE entitlements (
  id                 BIGINT        NOT NULL AUTO_INCREMENT,
  subscription_id    BIGINT        NOT NULL COMMENT 'Mã gói khách hàng',
  service_id         BIGINT        NOT NULL COMMENT 'Mã dịch vụ',
  purchased_quantity DECIMAL(10,2) NOT NULL COMMENT 'Số lượng đã mua',
  unit_snapshot      VARCHAR(20)   NOT NULL COMMENT 'Đơn vị tại thời điểm chốt',
  PRIMARY KEY (id),
  KEY idx_ent_sub (subscription_id),
  KEY idx_ent_service (service_id),
  CONSTRAINT fk_ent_sub     FOREIGN KEY (subscription_id) REFERENCES subscriptions(id),
  CONSTRAINT fk_ent_service FOREIGN KEY (service_id)      REFERENCES services(id)
) ENGINE=InnoDB COMMENT='Quyền sử dụng dịch vụ từ gói';

-- 15. bookings
CREATE TABLE bookings (
  id               BIGINT        NOT NULL AUTO_INCREMENT,
  customer_id      BIGINT        NOT NULL COMMENT 'Mã khách hàng',
  branch_id        BIGINT        NOT NULL COMMENT 'Mã chi nhánh/đối tác',
  address_snapshot JSON          NOT NULL COMMENT 'Địa chỉ tại thời điểm đặt',
  scheduled_start  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời gian bắt đầu dự kiến',
  scheduled_end    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời gian kết thúc dự kiến',
  status           VARCHAR(20)   NOT NULL DEFAULT 'PENDING' COMMENT 'Trạng thái',
  total_amount     DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT 'Tổng tiền',
  PRIMARY KEY (id),
  KEY idx_bk_customer (customer_id),
  KEY idx_bk_branch (branch_id),
  KEY idx_bk_status_start (status, scheduled_start),
  CONSTRAINT fk_bk_customer FOREIGN KEY (customer_id) REFERENCES users(id),
  CONSTRAINT fk_bk_branch   FOREIGN KEY (branch_id)   REFERENCES branches(id)
) ENGINE=InnoDB COMMENT='Đơn đặt dịch vụ';

-- 16. booking_items
CREATE TABLE booking_items (
  id                    BIGINT        NOT NULL AUTO_INCREMENT,
  booking_id            BIGINT        NOT NULL COMMENT 'Mã đơn đặt dịch vụ',
  service_id            BIGINT        NOT NULL COMMENT 'Mã dịch vụ',
  entitlement_id        BIGINT        NULL COMMENT 'Mã quyền sử dụng',
  service_name_snapshot VARCHAR(150)  NOT NULL COMMENT 'Tên dịch vụ tại thời điểm đặt',
  quantity              DECIMAL(10,2) NOT NULL COMMENT 'Số lượng',
  unit_price            DECIMAL(12,2) NOT NULL COMMENT 'Đơn giá',
  unit_snapshot         VARCHAR(20)   NOT NULL COMMENT 'Đơn vị tại thời điểm chốt',
  PRIMARY KEY (id),
  KEY idx_bi_booking (booking_id),
  KEY idx_bi_service (service_id),
  KEY idx_bi_entitlement (entitlement_id),
  CONSTRAINT fk_bi_booking     FOREIGN KEY (booking_id)     REFERENCES bookings(id),
  CONSTRAINT fk_bi_service     FOREIGN KEY (service_id)     REFERENCES services(id),
  CONSTRAINT fk_bi_entitlement FOREIGN KEY (entitlement_id) REFERENCES entitlements(id)
) ENGINE=InnoDB COMMENT='Dịch vụ thuộc đơn đặt';

-- 17. assignments
CREATE TABLE assignments (
  id           BIGINT      NOT NULL AUTO_INCREMENT,
  booking_id   BIGINT      NOT NULL COMMENT 'Mã đơn đặt dịch vụ',
  employee_id  BIGINT      NOT NULL COMMENT 'Mã nhân viên',
  assigned_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm phân công',
  check_in_at  TIMESTAMP   NULL COMMENT 'Thời điểm nhận việc',
  check_out_at TIMESTAMP   NULL COMMENT 'Thời điểm hoàn thành',
  status       VARCHAR(20) NOT NULL DEFAULT 'ASSIGNED' COMMENT 'Trạng thái',
  PRIMARY KEY (id),
  KEY idx_as_booking (booking_id),
  KEY idx_as_employee (employee_id),
  CONSTRAINT fk_as_booking  FOREIGN KEY (booking_id)  REFERENCES bookings(id),
  CONSTRAINT fk_as_employee FOREIGN KEY (employee_id) REFERENCES employees(id)
) ENGINE=InnoDB COMMENT='Phân công nhân viên';

-- 18. booking_status_history
CREATE TABLE booking_status_history (
  id         BIGINT      NOT NULL AUTO_INCREMENT,
  booking_id BIGINT      NOT NULL COMMENT 'Mã đơn đặt dịch vụ',
  changed_by BIGINT      NOT NULL COMMENT 'Người thực hiện thay đổi',
  status     VARCHAR(20) NOT NULL COMMENT 'Trạng thái',
  note       TEXT        NOT NULL COMMENT 'Ghi chú',
  created_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm tạo',
  PRIMARY KEY (id),
  KEY idx_bsh_booking (booking_id),
  KEY idx_bsh_changed_by (changed_by),
  CONSTRAINT fk_bsh_booking FOREIGN KEY (booking_id) REFERENCES bookings(id),
  CONSTRAINT fk_bsh_user    FOREIGN KEY (changed_by) REFERENCES users(id)
) ENGINE=InnoDB COMMENT='Lịch sử trạng thái đơn';

-- 19. payments
CREATE TABLE payments (
  id              BIGINT        NOT NULL AUTO_INCREMENT,
  booking_id      BIGINT        NULL COMMENT 'Mã đơn đặt dịch vụ',
  subscription_id BIGINT        NULL COMMENT 'Mã gói khách hàng',
  amount          DECIMAL(12,2) NOT NULL COMMENT 'Số tiền',
  method          VARCHAR(20)   NOT NULL COMMENT 'Phương thức thanh toán',
  provider_ref    VARCHAR(100)  NULL COMMENT 'Mã giao dịch từ đơn vị thanh toán',
  status          VARCHAR(20)   NOT NULL DEFAULT 'PENDING' COMMENT 'Trạng thái',
  paid_at         TIMESTAMP     NULL COMMENT 'Thời điểm thanh toán',
  PRIMARY KEY (id),
  UNIQUE KEY uq_payments_provider_ref (provider_ref),
  KEY idx_pay_booking (booking_id),
  KEY idx_pay_subscription (subscription_id),
  CONSTRAINT fk_pay_booking      FOREIGN KEY (booking_id)      REFERENCES bookings(id),
  CONSTRAINT fk_pay_subscription FOREIGN KEY (subscription_id) REFERENCES subscriptions(id)
) ENGINE=InnoDB COMMENT='Giao dịch thanh toán';

-- 20. revenue_shares
CREATE TABLE revenue_shares (
  id                BIGINT        NOT NULL AUTO_INCREMENT,
  payment_id        BIGINT        NOT NULL COMMENT 'Mã thanh toán',
  branch_id         BIGINT        NULL COMMENT 'Mã chi nhánh/đối tác',
  employee_id       BIGINT        NULL COMMENT 'Mã nhân viên',
  beneficiary_type  VARCHAR(20)   NOT NULL COMMENT 'Loại đối tượng nhận doanh thu',
  amount            DECIMAL(12,2) NOT NULL COMMENT 'Số tiền',
  settlement_status VARCHAR(20)   NOT NULL DEFAULT 'PENDING' COMMENT 'Trạng thái quyết toán',
  PRIMARY KEY (id),
  KEY idx_rs_payment (payment_id),
  KEY idx_rs_branch (branch_id),
  KEY idx_rs_employee (employee_id),
  CONSTRAINT fk_rs_payment  FOREIGN KEY (payment_id)  REFERENCES payments(id),
  CONSTRAINT fk_rs_branch   FOREIGN KEY (branch_id)   REFERENCES branches(id),
  CONSTRAINT fk_rs_employee FOREIGN KEY (employee_id) REFERENCES employees(id)
) ENGINE=InnoDB COMMENT='Phân chia doanh thu';

-- 21. reviews
CREATE TABLE reviews (
  id          BIGINT      NOT NULL AUTO_INCREMENT,
  booking_id  BIGINT      NOT NULL COMMENT 'Mã đơn đặt dịch vụ',
  employee_id BIGINT      NOT NULL COMMENT 'Mã nhân viên dịch vụ',
  rating      SMALLINT    NOT NULL COMMENT 'Điểm đánh giá (1-5)',
  comment     TEXT        NOT NULL COMMENT 'Nội dung đánh giá',
  created_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm tạo',
  PRIMARY KEY (id),
  UNIQUE KEY uq_reviews_booking_employee (booking_id, employee_id),
  KEY idx_rv_employee (employee_id),
  CONSTRAINT chk_reviews_rating CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT fk_rv_booking  FOREIGN KEY (booking_id)  REFERENCES bookings(id),
  CONSTRAINT fk_rv_employee FOREIGN KEY (employee_id) REFERENCES employees(id)
) ENGINE=InnoDB COMMENT='Đánh giá của khách hàng';

-- 22. conversations
CREATE TABLE conversations (
  id         BIGINT      NOT NULL AUTO_INCREMENT,
  booking_id BIGINT      NULL COMMENT 'Mã đơn đặt dịch vụ',
  type       VARCHAR(20) NOT NULL COMMENT 'Loại (SUPPORT/AI/...)',
  created_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm tạo',
  PRIMARY KEY (id),
  KEY idx_cv_booking (booking_id),
  CONSTRAINT fk_cv_booking FOREIGN KEY (booking_id) REFERENCES bookings(id)
) ENGINE=InnoDB COMMENT='Hội thoại hỗ trợ / AI';

-- 23. conversation_members
CREATE TABLE conversation_members (
  conversation_id BIGINT    NOT NULL COMMENT 'Mã hội thoại',
  user_id         BIGINT    NOT NULL COMMENT 'Mã người dùng',
  joined_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm tham gia',
  last_read_at    TIMESTAMP NULL COMMENT 'Thời điểm đọc cuối',
  PRIMARY KEY (conversation_id, user_id),
  KEY idx_cm_user (user_id),
  CONSTRAINT fk_cm_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id),
  CONSTRAINT fk_cm_user         FOREIGN KEY (user_id)         REFERENCES users(id)
) ENGINE=InnoDB COMMENT='Thành viên hội thoại';

-- 24. messages
CREATE TABLE messages (
  id              BIGINT      NOT NULL AUTO_INCREMENT,
  conversation_id BIGINT      NOT NULL COMMENT 'Mã hội thoại',
  sender_id       BIGINT      NULL COMMENT 'Mã người gửi',
  sender_type     VARCHAR(20) NOT NULL COMMENT 'Loại người gửi',
  content         TEXT        NOT NULL COMMENT 'Nội dung',
  created_at      TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm tạo',
  PRIMARY KEY (id),
  KEY idx_msg_conv_time (conversation_id, created_at),
  KEY idx_msg_sender (sender_id),
  CONSTRAINT fk_msg_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id),
  CONSTRAINT fk_msg_sender       FOREIGN KEY (sender_id)       REFERENCES users(id)
) ENGINE=InnoDB COMMENT='Tin nhắn';

-- 25. notifications
CREATE TABLE notifications (
  id         BIGINT    NOT NULL AUTO_INCREMENT,
  user_id    BIGINT    NOT NULL COMMENT 'Mã người dùng',
  booking_id BIGINT    NULL COMMENT 'Mã đơn đặt dịch vụ',
  content    TEXT      NOT NULL COMMENT 'Nội dung',
  read_at    TIMESTAMP NULL COMMENT 'Thời điểm đọc',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm tạo',
  PRIMARY KEY (id),
  KEY idx_nt_user (user_id),
  KEY idx_nt_booking (booking_id),
  CONSTRAINT fk_nt_user    FOREIGN KEY (user_id)    REFERENCES users(id),
  CONSTRAINT fk_nt_booking FOREIGN KEY (booking_id) REFERENCES bookings(id)
) ENGINE=InnoDB COMMENT='Thông báo';

-- 26. vouchers
CREATE TABLE vouchers (
  id                  BIGINT        NOT NULL AUTO_INCREMENT,
  code                VARCHAR(50)   NOT NULL COMMENT 'Mã voucher',
  name                VARCHAR(150)  NOT NULL COMMENT 'Tên',
  discount_type       ENUM('PERCENT','FIXED') NOT NULL COMMENT 'Loại giảm giá',
  discount_value      DECIMAL(12,2) NOT NULL COMMENT 'Giá trị giảm',
  max_discount_amount DECIMAL(12,2) NULL COMMENT 'Mức giảm tối đa',
  min_eligible_amount DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT 'Giá trị đơn tối thiểu',
  service_scope       ENUM('ALL','SELECTED') NOT NULL DEFAULT 'ALL' COMMENT 'Phạm vi áp dụng dịch vụ',
  starts_at           DATETIME      NOT NULL COMMENT 'Thời điểm bắt đầu',
  expires_at          DATETIME      NOT NULL COMMENT 'Ngày hết hạn',
  total_usage_limit   INT           NULL COMMENT 'Tổng số lượt sử dụng tối đa',
  per_user_limit      INT           NULL COMMENT 'Số lượt tối đa/người dùng',
  is_active           BOOLEAN       NOT NULL DEFAULT TRUE COMMENT 'Đang hoạt động',
  created_at          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm tạo',
  PRIMARY KEY (id),
  UNIQUE KEY uq_vouchers_code (code)
) ENGINE=InnoDB COMMENT='Mã giảm giá';

-- 27. voucher_services
CREATE TABLE voucher_services (
  voucher_id BIGINT NOT NULL COMMENT 'Mã voucher',
  service_id BIGINT NOT NULL COMMENT 'Mã dịch vụ',
  PRIMARY KEY (voucher_id, service_id),
  KEY idx_vs_service (service_id),
  CONSTRAINT fk_vs_voucher FOREIGN KEY (voucher_id) REFERENCES vouchers(id),
  CONSTRAINT fk_vs_service FOREIGN KEY (service_id) REFERENCES services(id)
) ENGINE=InnoDB COMMENT='Dịch vụ được áp dụng voucher';

-- 28. voucher_redemptions
CREATE TABLE voucher_redemptions (
  id              BIGINT        NOT NULL AUTO_INCREMENT,
  voucher_id      BIGINT        NOT NULL COMMENT 'Mã voucher',
  booking_id      BIGINT        NOT NULL COMMENT 'Mã đơn đặt dịch vụ',
  code_snapshot   VARCHAR(50)   NOT NULL COMMENT 'Mã voucher tại thời điểm áp dụng',
  eligible_amount DECIMAL(12,2) NOT NULL COMMENT 'Giá trị được giảm',
  discount_amount DECIMAL(12,2) NOT NULL COMMENT 'Số tiền được giảm',
  status          ENUM('RESERVED','USED','CANCELLED') NOT NULL DEFAULT 'RESERVED' COMMENT 'Trạng thái',
  reserved_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm giữ mã',
  used_at         DATETIME      NULL COMMENT 'Thời điểm sử dụng',
  cancelled_at    DATETIME      NULL COMMENT 'Thời điểm hủy',
  PRIMARY KEY (id),
  UNIQUE KEY uq_vr_booking (booking_id),
  KEY idx_vr_voucher (voucher_id),
  CONSTRAINT fk_vr_voucher FOREIGN KEY (voucher_id) REFERENCES vouchers(id),
  CONSTRAINT fk_vr_booking FOREIGN KEY (booking_id) REFERENCES bookings(id)
) ENGINE=InnoDB COMMENT='Voucher đã giữ/sử dụng trên đơn';

-- 29. product_categories
CREATE TABLE product_categories (
  id          BIGINT       NOT NULL AUTO_INCREMENT COMMENT 'Mã định danh danh mục sản phẩm',
  name        VARCHAR(100) NOT NULL COMMENT 'Tên danh mục sản phẩm',
  description TEXT         NULL COMMENT 'Mô tả danh mục',
  is_active   BOOLEAN      NOT NULL DEFAULT TRUE COMMENT 'Trạng thái hoạt động',
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm tạo',
  updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT 'Thời điểm cập nhật',
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_categories_name (name)
) ENGINE=InnoDB COMMENT='Danh mục sản phẩm';

-- 30. products
CREATE TABLE products (
  id          BIGINT        NOT NULL AUTO_INCREMENT COMMENT 'Mã định danh sản phẩm',
  category_id BIGINT        NOT NULL COMMENT 'Mã danh mục',
  name        VARCHAR(200)  NOT NULL COMMENT 'Tên sản phẩm',
  description TEXT          NULL COMMENT 'Mô tả chi tiết',
  unit        VARCHAR(50)   NOT NULL COMMENT 'Đơn vị tính',
  price       DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT 'Giá bán',
  status      ENUM('AVAILABLE','OUT_OF_STOCK','INACTIVE') NOT NULL DEFAULT 'AVAILABLE' COMMENT 'Trạng thái',
  created_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm tạo',
  updated_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT 'Thời điểm cập nhật',
  PRIMARY KEY (id),
  KEY idx_products_category (category_id),
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES product_categories(id)
) ENGINE=InnoDB COMMENT='Sản phẩm';

-- 31. product_images
CREATE TABLE product_images (
  id         BIGINT       NOT NULL AUTO_INCREMENT COMMENT 'Mã hình ảnh',
  product_id BIGINT       NOT NULL COMMENT 'Mã sản phẩm',
  image_url  VARCHAR(500) NOT NULL COMMENT 'URL hình ảnh',
  is_primary BOOLEAN      NOT NULL DEFAULT FALSE COMMENT 'Ảnh đại diện chính',
  sort_order INT          NOT NULL DEFAULT 0 COMMENT 'Thứ tự hiển thị',
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm thêm',
  PRIMARY KEY (id),
  KEY idx_pimg_product (product_id),
  CONSTRAINT fk_pimg_product FOREIGN KEY (product_id) REFERENCES products(id)
) ENGINE=InnoDB COMMENT='Hình ảnh sản phẩm';

-- 32. product_inventory
CREATE TABLE product_inventory (
  id                BIGINT    NOT NULL AUTO_INCREMENT COMMENT 'Mã bản ghi tồn kho',
  product_id        BIGINT    NOT NULL COMMENT 'Mã sản phẩm',
  quantity          INT       NOT NULL DEFAULT 0 COMMENT 'Tổng số lượng hiện có',
  reserved_quantity INT       NOT NULL DEFAULT 0 COMMENT 'Số lượng đã giữ cho đơn hàng',
  min_stock         INT       NOT NULL DEFAULT 0 COMMENT 'Mức tồn kho tối thiểu để cảnh báo',
  updated_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT 'Thời điểm cập nhật',
  PRIMARY KEY (id),
  UNIQUE KEY uq_pinv_product (product_id),
  CONSTRAINT fk_pinv_product FOREIGN KEY (product_id) REFERENCES products(id)
) ENGINE=InnoDB COMMENT='Tồn kho sản phẩm';

SET FOREIGN_KEY_CHECKS = 1;

-- MIGRATION 001_users_email.sql
-- Customer phone/email sign-in: additive migration, apply once after owner approval.
-- Target for this session: 127.0.0.1:3306 / dich_vu_ve_sinh.
-- Preflight: users.email and uq_users_email must not already exist.
-- Existing accounts retain their phone login; NULL email values are allowed.
-- No data backfill, seed, deletion, or schema.sql modification.
ALTER TABLE users
  ADD COLUMN email VARCHAR(254) NULL AFTER phone,
  ADD UNIQUE KEY uq_users_email (email);


-- MIGRATION 002_services_product_orders.sql
-- Owners: TV2 Catalog (services metadata, product links, stock journal)
--         TV3 Order (purchase headers/items). Requires their approval before apply.
-- Additive only. Do not import schema.sql or run on service startup.
-- Preflight: customer_config and all four named tables must be absent.
ALTER TABLE services ADD COLUMN customer_config JSON NULL;

CREATE TABLE product_services (
  product_id BIGINT NOT NULL,
  service_id BIGINT NOT NULL,
  PRIMARY KEY (product_id, service_id),
  KEY idx_product_services_service (service_id),
  CONSTRAINT fk_product_services_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_product_services_service FOREIGN KEY (service_id) REFERENCES services(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE product_stock_reservations (
  id BIGINT NOT NULL AUTO_INCREMENT,
  operation_key VARCHAR(100) NOT NULL,
  customer_id BIGINT NOT NULL,
  request_hash CHAR(64) NOT NULL,
  items_snapshot JSON NOT NULL,
  total_amount DECIMAL(12,2) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'RESERVED',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_stock_operation (operation_key),
  CONSTRAINT chk_product_stock_amount CHECK (total_amount >= 0),
  CONSTRAINT chk_product_stock_status CHECK (status IN ('RESERVED','RELEASED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE product_orders (
  id BIGINT NOT NULL AUTO_INCREMENT,
  customer_id BIGINT NOT NULL,
  request_key CHAR(36) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  items_request JSON NOT NULL,
  contact_snapshot JSON NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PROCESSING',
  total_amount DECIMAL(12,2) NULL,
  error_code VARCHAR(80) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_order_request (customer_id, request_key),
  KEY idx_product_order_customer (customer_id, id),
  CONSTRAINT chk_product_order_amount CHECK (total_amount IS NULL OR total_amount >= 0),
  CONSTRAINT chk_product_order_status CHECK (status IN ('PROCESSING','PENDING','FAILED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE product_order_items (
  id BIGINT NOT NULL AUTO_INCREMENT,
  product_order_id BIGINT NOT NULL,
  product_id BIGINT NOT NULL,
  product_code_snapshot VARCHAR(50) NOT NULL,
  product_name_snapshot VARCHAR(200) NOT NULL,
  unit_snapshot VARCHAR(50) NOT NULL,
  quantity INT NOT NULL,
  unit_price DECIMAL(12,2) NOT NULL,
  line_total DECIMAL(12,2) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_order_item (product_order_id, product_id),
  CONSTRAINT fk_product_order_item_order FOREIGN KEY (product_order_id) REFERENCES product_orders(id),
  CONSTRAINT chk_product_order_item_quantity CHECK (quantity > 0),
  CONSTRAINT chk_product_order_item_amount CHECK (unit_price >= 0 AND line_total >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- MIGRATION 003_booking_idempotency.sql
-- Customer booking retry safety. Requires MySQL 8.0.16+; legacy bookings keep NULL keys.
-- Preflight: verify both columns and uq_booking_customer_request are absent.
-- Do not apply automatically or import schema.sql over an existing database.
ALTER TABLE bookings
  ADD COLUMN customer_request_key CHAR(36) NULL,
  ADD COLUMN customer_request_hash CHAR(64) NULL,
  ADD UNIQUE KEY uq_booking_customer_request (customer_id, customer_request_key),
  ADD CONSTRAINT chk_booking_request_pair CHECK (
    (customer_request_key IS NULL AND customer_request_hash IS NULL)
    OR (customer_request_key IS NOT NULL AND customer_request_hash IS NOT NULL)
  );


-- MIGRATION 004_product_checkout_payment.sql
-- Proposed additive migration; apply only after owner and exact-target approval.
-- MySQL 8.0.16+. No startup migration, seed, backfill or automatic rollback.
-- Preflight: product_orders exists; payment_method and the named CHECK are absent.
-- Existing product orders keep NULL (no payment method has been chosen).
ALTER TABLE product_orders
  ADD COLUMN payment_method VARCHAR(16) NULL AFTER contact_snapshot,
  ADD CONSTRAINT chk_product_order_payment_method
    CHECK (payment_method IS NULL OR payment_method IN ('CASH', 'TRANSFER'));


-- MIGRATION 005_staff_assignment_transition_operations.sql
-- Owner: TV3 Staff (assignment transition journal), coordinated with Order.
-- Additive only. Apply manually after backup and owner review; never at startup.
-- Preflight: MySQL 8.0.16+; assignments exists; journal table is absent.
CREATE TABLE staff_assignment_transition_operations (
  id BIGINT NOT NULL AUTO_INCREMENT,
  operation_id CHAR(36) NOT NULL,
  assignment_id BIGINT NOT NULL,
  employee_id BIGINT NOT NULL,
  booking_id BIGINT NOT NULL,
  request_hash CHAR(64) NOT NULL,
  from_status VARCHAR(20) NOT NULL,
  to_status VARCHAR(20) NOT NULL,
  phase VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  result_snapshot JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_staff_transition_operation (operation_id),
  KEY idx_staff_transition_assignment_phase (assignment_id, phase, id),
  CONSTRAINT fk_staff_transition_assignment
    FOREIGN KEY (assignment_id) REFERENCES assignments(id),
  CONSTRAINT chk_staff_transition_phase
    CHECK (phase IN ('PENDING', 'COMPLETED', 'FAILED')),
  CONSTRAINT chk_staff_transition_status
    CHECK (
      from_status IN ('ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'DONE')
      AND to_status IN ('ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'DONE')
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- MIGRATION 006_service_order_auto_assignment.sql
ALTER TABLE bookings
  MODIFY COLUMN branch_id BIGINT NULL,
  MODIFY COLUMN scheduled_end TIMESTAMP NULL,
  ADD COLUMN decision_state VARCHAR(32) NOT NULL DEFAULT 'LEGACY',
  ADD COLUMN decision_source VARCHAR(16) NOT NULL DEFAULT 'LEGACY',
  ADD COLUMN decision_reason TEXT NULL,
  ADD COLUMN duration_minutes INT NULL,
  ADD KEY idx_booking_decision_branch_start (decision_state, branch_id, scheduled_start);

UPDATE bookings
SET duration_minutes = TIMESTAMPDIFF(MINUTE, scheduled_start, scheduled_end)
WHERE scheduled_end IS NOT NULL AND scheduled_end > scheduled_start;

ALTER TABLE assignments
  ADD KEY idx_assignment_employee_status_booking (employee_id, status, booking_id);

CREATE TABLE branch_services (
  branch_id BIGINT NOT NULL,
  service_id BIGINT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (branch_id, service_id),
  KEY idx_branch_services_service (service_id, is_active, branch_id),
  CONSTRAINT fk_branch_services_branch FOREIGN KEY (branch_id) REFERENCES branches(id),
  CONSTRAINT fk_branch_services_service FOREIGN KEY (service_id) REFERENCES services(id)
) ENGINE=InnoDB;

CREATE TABLE branch_service_areas (
  id BIGINT NOT NULL AUTO_INCREMENT,
  branch_id BIGINT NOT NULL,
  region_key VARCHAR(180) NOT NULL,
  region_name VARCHAR(180) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (id),
  UNIQUE KEY uq_branch_service_area (branch_id, region_key),
  KEY idx_service_area_region (region_key, is_active, branch_id),
  CONSTRAINT fk_service_area_branch FOREIGN KEY (branch_id) REFERENCES branches(id)
) ENGINE=InnoDB;

CREATE TABLE service_auto_assignment_config (
  service_id BIGINT NOT NULL,
  skills_verified BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (service_id),
  CONSTRAINT fk_auto_assignment_service FOREIGN KEY (service_id) REFERENCES services(id)
) ENGINE=InnoDB;

CREATE TABLE service_required_skills (
  service_id BIGINT NOT NULL,
  skill_id BIGINT NOT NULL,
  PRIMARY KEY (service_id, skill_id),
  KEY idx_service_required_skill (skill_id, service_id),
  CONSTRAINT fk_required_skill_config FOREIGN KEY (service_id) REFERENCES service_auto_assignment_config(service_id),
  CONSTRAINT fk_required_skill_skill FOREIGN KEY (skill_id) REFERENCES skills(id)
) ENGINE=InnoDB;

CREATE TABLE booking_decision_history (
  id BIGINT NOT NULL AUTO_INCREMENT,
  booking_id BIGINT NOT NULL,
  actor_type VARCHAR(16) NOT NULL,
  actor_id BIGINT NULL,
  action VARCHAR(32) NOT NULL,
  previous_status VARCHAR(20) NULL,
  next_status VARCHAR(20) NOT NULL,
  previous_decision VARCHAR(32) NULL,
  next_decision VARCHAR(32) NOT NULL,
  reason TEXT NOT NULL,
  details JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_booking_decision_history_booking_time (booking_id, created_at, id),
  KEY idx_booking_decision_history_actor (actor_type, actor_id, created_at),
  CONSTRAINT fk_booking_decision_history_booking FOREIGN KEY (booking_id) REFERENCES bookings(id),
  CONSTRAINT fk_booking_decision_history_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;


-- MIGRATION 007_booking_staffing_snapshot.sql
-- Additive staffing capability. No backfill and no automatic policy inferred for old bookings.
-- Only applied to the separately attested disposable QA in this development phase.
ALTER TABLE bookings
  ADD COLUMN required_staff_count SMALLINT UNSIGNED NULL,
  ADD COLUMN staffing_snapshot JSON NULL,
  ADD CONSTRAINT chk_booking_staffing_pair CHECK (
    (required_staff_count IS NULL AND staffing_snapshot IS NULL)
    OR (required_staff_count IS NOT NULL AND required_staff_count BETWEEN 1 AND 20 AND staffing_snapshot IS NOT NULL)
  );
CREATE INDEX idx_assignment_booking_employee_status ON assignments(booking_id,employee_id,status);


-- MIGRATION 008_payment_ledger.sql
-- REVIEW CANDIDATE ONLY: not applied and not authorized for execution.
-- Original draft preserved in the verified external WIP backup; schema/checker contract synchronized.
-- Exact QA3309 attestation, fresh verified backup and separate user DDL approval required.
-- DRAFT ONLY: owner approval + exact QA3309 attestation + verified backup required BEFORE application.
-- Additive; no UPDATE/backfill and no change to legacy payments/product payment_method/checks.
-- MySQL 8+ InnoDB; DDL autocommits. Stop on any partial result, do not automatically DROP or rerun.
CREATE TABLE payment_intents (
 id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 booking_id BIGINT NULL,
 product_order_id BIGINT NULL,
 customer_id BIGINT NOT NULL,
 creation_operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 method VARCHAR(20) NOT NULL,
 status VARCHAR(24) NOT NULL,
 environment VARCHAR(12) NOT NULL,
 currency CHAR(3) NOT NULL DEFAULT 'VND',
 amount_vnd BIGINT NOT NULL,
 received_vnd BIGINT NOT NULL DEFAULT 0,
 paid_vnd BIGINT NOT NULL DEFAULT 0,
 bank_reference VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
 paid_at DATETIME(3) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 PRIMARY KEY(id),
 UNIQUE KEY uq_payment_intent_booking(booking_id),
 UNIQUE KEY uq_payment_intent_product(product_order_id),
 UNIQUE KEY uq_payment_intent_operation(customer_id,creation_operation_id),
 UNIQUE KEY uq_payment_bank_reference(bank_reference),
 CONSTRAINT fk_payment_intent_booking FOREIGN KEY(booking_id) REFERENCES bookings(id),
 CONSTRAINT fk_payment_intent_product FOREIGN KEY(product_order_id) REFERENCES product_orders(id),
 CONSTRAINT fk_payment_intent_customer FOREIGN KEY(customer_id) REFERENCES users(id),
 CONSTRAINT chk_payment_order_xor CHECK((booking_id IS NOT NULL AND product_order_id IS NULL) OR (booking_id IS NULL AND product_order_id IS NOT NULL)),
 CONSTRAINT chk_payment_method_v2 CHECK(method IN('CASH','BANK_TRANSFER','VNPAY')),
 CONSTRAINT chk_payment_state_v2 CHECK(status IN('UNPAID','PENDING','PAID','REVIEW_REQUIRED','CANCELLED')),
 CONSTRAINT chk_payment_environment_v2 CHECK(environment IN('QA','SANDBOX')),
 CONSTRAINT chk_payment_intent_origin CHECK((method IN('CASH','BANK_TRANSFER') AND environment='QA') OR (method='VNPAY' AND environment='SANDBOX')),
 CONSTRAINT chk_payment_money_v2 CHECK(currency='VND' AND amount_vnd>0 AND amount_vnd<=9999999999 AND received_vnd>=paid_vnd AND paid_vnd IN(0,amount_vnd)),
 CONSTRAINT chk_payment_paid_v2 CHECK((status='PAID' AND paid_vnd=amount_vnd AND paid_at IS NOT NULL) OR (status<>'PAID' AND paid_vnd=0 AND paid_at IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE payment_attempts (
 id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 intent_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 txn_ref VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 amount_vnd BIGINT NOT NULL,
 currency CHAR(3) NOT NULL DEFAULT 'VND',
 status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
 parameters JSON NOT NULL,
 response_code CHAR(2) NULL,
 transaction_status CHAR(2) NULL,
 callback_digest CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
 provider_reference VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
 expires_at DATETIME(3) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 PRIMARY KEY(id), UNIQUE KEY uq_payment_attempt_txn(txn_ref), UNIQUE KEY uq_payment_attempt_operation(intent_id,operation_id),
 UNIQUE KEY uq_payment_attempt_identity_intent(id,intent_id),
 KEY ix_payment_attempt_history(intent_id,created_at),
 CONSTRAINT fk_payment_attempt_intent FOREIGN KEY(intent_id) REFERENCES payment_intents(id),
 CONSTRAINT chk_payment_attempt_state CHECK(status IN('PENDING','FAILED','EXPIRED','SUCCEEDED','REVIEW_REQUIRED')),
 CONSTRAINT chk_payment_attempt_amount CHECK(amount_vnd>0 AND amount_vnd<=9999999999 AND currency='VND')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE payment_confirmations (
 id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 intent_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 attempt_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
 confirmation_key VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
 request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 actor_user_id BIGINT NULL,
 method VARCHAR(20) NOT NULL,
 amount_vnd BIGINT NOT NULL,
 environment VARCHAR(12) NOT NULL,
 reference VARCHAR(100) NOT NULL,
 evidence_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 confirmed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(id),UNIQUE KEY uq_payment_confirmation_key(confirmation_key),UNIQUE KEY uq_payment_confirmation_attempt(attempt_id),
 UNIQUE KEY uq_payment_confirmation_operation(actor_user_id,operation_id),UNIQUE KEY uq_payment_confirmation_evidence(environment,method,evidence_hash),
 UNIQUE KEY uq_payment_confirmation_identity_intent(id,intent_id),
 KEY ix_payment_confirmation_intent(intent_id),
 CONSTRAINT fk_payment_confirmation_intent FOREIGN KEY(intent_id) REFERENCES payment_intents(id),
 CONSTRAINT fk_payment_confirmation_attempt FOREIGN KEY(attempt_id) REFERENCES payment_attempts(id),
 CONSTRAINT fk_payment_confirmation_attempt_intent FOREIGN KEY(attempt_id,intent_id) REFERENCES payment_attempts(id,intent_id),
 CONSTRAINT fk_payment_confirmation_actor FOREIGN KEY(actor_user_id) REFERENCES users(id),
 CONSTRAINT chk_payment_confirmation_amount CHECK(amount_vnd>0 AND amount_vnd<=9999999999),
 CONSTRAINT chk_payment_confirmation_operation CHECK(method='VNPAY' OR operation_id IS NOT NULL),
 CONSTRAINT chk_payment_confirmation_origin CHECK((method='VNPAY' AND attempt_id IS NOT NULL AND actor_user_id IS NULL AND environment='SANDBOX') OR (method IN('CASH','BANK_TRANSFER') AND attempt_id IS NULL AND actor_user_id IS NOT NULL AND environment='QA'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE refund_obligations (
 id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 intent_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 confirmation_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 amount_vnd BIGINT NOT NULL,
 refunded_vnd BIGINT NOT NULL DEFAULT 0,
 status VARCHAR(24) NOT NULL DEFAULT 'REFUND_REQUIRED',
 reason VARCHAR(40) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 PRIMARY KEY(id),UNIQUE KEY uq_refund_obligation_receipt(confirmation_id),KEY ix_refund_obligation_intent(intent_id),
 CONSTRAINT fk_refund_intent FOREIGN KEY(intent_id) REFERENCES payment_intents(id),
 CONSTRAINT fk_refund_confirmation FOREIGN KEY(confirmation_id) REFERENCES payment_confirmations(id),
 CONSTRAINT fk_refund_confirmation_intent FOREIGN KEY(confirmation_id,intent_id) REFERENCES payment_confirmations(id,intent_id),
 CONSTRAINT chk_refund_obligation_amount CHECK(amount_vnd>0 AND refunded_vnd>=0 AND refunded_vnd<=amount_vnd),
 CONSTRAINT chk_refund_obligation_status CHECK(status IN('REFUND_REQUIRED','REFUND_PENDING','REFUND_SUCCEEDED','REFUND_FAILED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE refund_transactions (
 id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 obligation_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 actor_user_id BIGINT NOT NULL,
 amount_vnd BIGINT NOT NULL,
 status VARCHAR(24) NOT NULL DEFAULT 'REFUND_PENDING',
 provider_reference VARCHAR(100) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(id),UNIQUE KEY uq_refund_transaction_operation(actor_user_id,operation_id),UNIQUE KEY uq_refund_transaction_provider(provider_reference),
 CONSTRAINT fk_refund_transaction_obligation FOREIGN KEY(obligation_id) REFERENCES refund_obligations(id),
 CONSTRAINT fk_refund_transaction_actor FOREIGN KEY(actor_user_id) REFERENCES users(id),
 CONSTRAINT chk_refund_transaction_amount CHECK(amount_vnd>0),
 CONSTRAINT chk_refund_transaction_status CHECK(status IN('REFUND_PENDING','REFUND_SUCCEEDED','REFUND_FAILED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE payment_audit (
 id BIGINT NOT NULL AUTO_INCREMENT,
 intent_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 operation_key VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 actor_user_id BIGINT NULL,
 event_type VARCHAR(40) NOT NULL,
 detail JSON NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(id),UNIQUE KEY uq_payment_audit_operation(intent_id,operation_key),
 CONSTRAINT fk_payment_audit_intent FOREIGN KEY(intent_id) REFERENCES payment_intents(id),
 CONSTRAINT fk_payment_audit_actor FOREIGN KEY(actor_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Separate durable v2 choice; legacy NULL/CASH/TRANSFER values and constraint remain untouched.
ALTER TABLE product_orders ADD COLUMN payment_choice VARCHAR(20) NULL AFTER payment_method,
 ADD CONSTRAINT chk_product_payment_choice_v2 CHECK(payment_choice IS NULL OR payment_choice IN('CASH','BANK_TRANSFER','VNPAY'));


-- MIGRATION 009_admin_crud_review_moderation.sql
-- DRAFT ONLY. Owner DDL approval and clone rehearsal required. NEVER auto-apply.
-- Additive tables; no USE/schema override, ALTER, UPDATE/backfill, DROP or seed.
-- MySQL DDL is not transactionally rolled back as one script. Do not retry PARTIAL.
CREATE TABLE admin_change_receipts (
 operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 actor_user_id BIGINT NOT NULL,
 resource_kind VARCHAR(16) NOT NULL,
 action VARCHAR(32) NOT NULL,
 resource_id BIGINT NULL,
 request_hash BINARY(32) NOT NULL,
 state VARCHAR(12) NOT NULL DEFAULT 'PENDING',
 before_version CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
 after_version CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
 reason VARCHAR(500) NOT NULL,
 result_json JSON NULL,
 created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 PRIMARY KEY(operation_id),
 KEY ix_admin_receipt_resource(resource_kind,resource_id,created_at),
 CONSTRAINT fk_admin_receipt_actor FOREIGN KEY(actor_user_id) REFERENCES users(id),
 CONSTRAINT ck_admin_receipt_kind CHECK(resource_kind IN ('account','service','review')),
 CONSTRAINT ck_admin_receipt_state CHECK(state IN ('PENDING','COMMITTED')),
 CONSTRAINT ck_admin_receipt_result CHECK((state='PENDING' AND result_json IS NULL) OR (state='COMMITTED' AND resource_id IS NOT NULL AND after_version IS NOT NULL AND result_json IS NOT NULL AND JSON_TYPE(result_json)='OBJECT'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE review_moderation (
 review_id BIGINT NOT NULL,
 state VARCHAR(12) NOT NULL,
 revision BIGINT UNSIGNED NOT NULL DEFAULT 1,
 decided_by BIGINT NULL,
 reason VARCHAR(500) NULL,
 decision_operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
 updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
 PRIMARY KEY(review_id),
 KEY ix_review_moderation_state(state,review_id),
 UNIQUE KEY uq_review_moderation_operation(decision_operation_id),
 CONSTRAINT fk_review_moderation_review FOREIGN KEY(review_id) REFERENCES reviews(id),
 CONSTRAINT fk_review_moderation_actor FOREIGN KEY(decided_by) REFERENCES users(id),
 CONSTRAINT fk_review_moderation_operation FOREIGN KEY(decision_operation_id) REFERENCES admin_change_receipts(operation_id),
 CONSTRAINT ck_review_moderation_state CHECK(state IN ('PENDING','APPROVED','REJECTED')),
 CONSTRAINT ck_review_moderation_revision CHECK(revision>=1),
 CONSTRAINT ck_review_moderation_decision CHECK((state='PENDING' AND decided_by IS NULL AND reason IS NULL AND decision_operation_id IS NULL) OR (state IN ('APPROVED','REJECTED') AND decided_by IS NOT NULL AND reason IS NOT NULL AND CHAR_LENGTH(TRIM(reason))>=3 AND decision_operation_id IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Legacy reviews remain unchanged and private until an explicit audited Admin decision.

-- MIGRATION 010_booking_service_category_snapshot.sql
-- Additive backfill: preserve the service category visible when each booking was created.
ALTER TABLE booking_items ADD COLUMN service_category_snapshot VARCHAR(100) NULL AFTER service_name_snapshot;
UPDATE booking_items bi
JOIN services s ON s.id = bi.service_id
JOIN service_categories c ON c.id = s.category_id
SET bi.service_category_snapshot = c.name
WHERE bi.service_category_snapshot IS NULL;
ALTER TABLE booking_items MODIFY service_category_snapshot VARCHAR(100) NOT NULL;
-- New Customer reviews are PENDING; never backfill or auto-approve legacy.
