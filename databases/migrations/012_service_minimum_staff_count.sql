ALTER TABLE service_auto_assignment_config
  ADD COLUMN minimum_staff_count SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  ADD CONSTRAINT chk_service_minimum_staff_count
    CHECK (minimum_staff_count BETWEEN 1 AND 20);
