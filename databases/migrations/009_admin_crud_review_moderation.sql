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
-- New Customer reviews are PENDING; never backfill or auto-approve legacy.
