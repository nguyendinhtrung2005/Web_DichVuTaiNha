-- Adds a historical group snapshot to each booking item and backfills the
-- category name currently attached to that service.
-- Rollback requires restoring a backup; dropping this column loses snapshots.
ALTER TABLE booking_items
  ADD COLUMN service_category_snapshot VARCHAR(100) NULL AFTER service_name_snapshot;

UPDATE booking_items bi
JOIN services s ON s.id = bi.service_id
JOIN service_categories c ON c.id = s.category_id
SET bi.service_category_snapshot = c.name
WHERE bi.service_category_snapshot IS NULL;

ALTER TABLE booking_items
  MODIFY service_category_snapshot VARCHAR(100) NOT NULL;
