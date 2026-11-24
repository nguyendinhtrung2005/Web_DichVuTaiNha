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
