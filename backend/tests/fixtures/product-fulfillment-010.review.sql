-- REVIEW CANDIDATE ONLY. No DDL approval, no automatic/startup execution.
-- Proposed NEW QA clone: cleanhome_product010_ddlcheck_20261128_a73c9e12 on 127.0.0.1:3309.
-- Precondition: verified post-Stock352-row backup; source008/009 APPLIED; restore rehearsal on the NEW clone first.
-- Keep purchase PROCESSING/PENDING/FAILED separate from fulfillment; no legacy rows/backfill.
-- Whole unpaid pre-delivery cancellation only. Delivery requires a bound verified receipt.
-- Runtime remains OFF until Payment fencing, terminal stock journal and recovery are verified.
-- Six NON-IDEMPOTENT DDL statements. Stop on error; MySQL DDL is not one rollback unit.
-- New DATETIME values use UTC sessions, matching existing createMysqlPool behavior.

CREATE TABLE product_fulfillments (
 product_order_id BIGINT NOT NULL,
 reservation_id BIGINT NOT NULL,
 status VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'PENDING',
 revision BIGINT NOT NULL DEFAULT 1,
 active_operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
 completed_at DATETIME(3) NULL,
 cancelled_at DATETIME(3) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 PRIMARY KEY(product_order_id),
 UNIQUE KEY uq_product_fulfillment_reservation(reservation_id),
 KEY ix_product_fulfillment_active(product_order_id,active_operation_id),
 CONSTRAINT fk_product_fulfillment_order FOREIGN KEY(product_order_id) REFERENCES product_orders(id),
 CONSTRAINT fk_product_fulfillment_reservation FOREIGN KEY(reservation_id) REFERENCES product_stock_reservations(id),
 CONSTRAINT chk_product_fulfillment_status CHECK(status IN('PENDING','COMPLETED','CANCELLED')),
 CONSTRAINT chk_product_fulfillment_revision CHECK(revision>=1 AND revision<=9007199254740991),
 CONSTRAINT chk_product_fulfillment_lifecycle CHECK(
  (status='PENDING' AND completed_at IS NULL AND cancelled_at IS NULL)
  OR(status='COMPLETED' AND completed_at IS NOT NULL AND cancelled_at IS NULL AND active_operation_id IS NULL)
  OR(status='CANCELLED' AND cancelled_at IS NOT NULL AND completed_at IS NULL AND active_operation_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE product_fulfillment_commands (
 operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 product_order_id BIGINT NOT NULL,
 actor_user_id BIGINT NOT NULL,
 payment_confirmation_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
 action VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 expected_revision BIGINT NOT NULL,
 request_hash BINARY(32) NOT NULL,
 state VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'PENDING',
 reason VARCHAR(500) NOT NULL,
 result_json JSON NULL,
 error_code VARCHAR(80) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 finished_at DATETIME(3) NULL,
 PRIMARY KEY(operation_id),
 UNIQUE KEY uq_product_fulfillment_order_operation(product_order_id,operation_id),
 KEY ix_product_fulfillment_actor(actor_user_id),
 KEY ix_product_fulfillment_confirmation(payment_confirmation_id),
 KEY ix_product_fulfillment_pending(state,created_at,operation_id),
 CONSTRAINT fk_product_fulfillment_command_order FOREIGN KEY(product_order_id) REFERENCES product_fulfillments(product_order_id),
 CONSTRAINT fk_product_fulfillment_command_actor FOREIGN KEY(actor_user_id) REFERENCES users(id),
 CONSTRAINT fk_product_fulfillment_payment_confirmation FOREIGN KEY(payment_confirmation_id) REFERENCES payment_confirmations(id),
 CONSTRAINT chk_product_fulfillment_command_action CHECK(action IN('COMPLETED','CANCELLED')),
 CONSTRAINT chk_product_fulfillment_command_revision CHECK(expected_revision>=1 AND expected_revision<=9007199254740991),
 CONSTRAINT chk_product_fulfillment_command_state CHECK(state IN('PENDING','COMMITTED','FAILED')),
 CONSTRAINT chk_product_fulfillment_command_reason CHECK(CHAR_LENGTH(TRIM(reason))>=3),
 CONSTRAINT chk_product_fulfillment_command_receipt CHECK(
  (action='COMPLETED' AND payment_confirmation_id IS NOT NULL)
  OR(action='CANCELLED' AND payment_confirmation_id IS NULL)),
 CONSTRAINT chk_product_fulfillment_command_lifecycle CHECK(
  (state='PENDING' AND result_json IS NULL AND error_code IS NULL AND finished_at IS NULL)
  OR(state='COMMITTED' AND result_json IS NOT NULL AND JSON_TYPE(result_json)='OBJECT' AND error_code IS NULL AND finished_at IS NOT NULL)
  OR(state='FAILED' AND result_json IS NULL AND error_code IS NOT NULL AND finished_at IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE product_stock_operations (
 operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 reservation_id BIGINT NOT NULL,
 actor_user_id BIGINT NOT NULL,
 action VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 request_hash BINARY(32) NOT NULL,
 result_json JSON NOT NULL,
 occurred_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(operation_id),
 UNIQUE KEY uq_product_stock_terminal_reservation(reservation_id),
 KEY ix_product_stock_operation_actor(actor_user_id),
 CONSTRAINT fk_product_stock_operation_reservation FOREIGN KEY(reservation_id) REFERENCES product_stock_reservations(id),
 CONSTRAINT fk_product_stock_operation_actor FOREIGN KEY(actor_user_id) REFERENCES users(id),
 CONSTRAINT chk_product_stock_operation_action CHECK(action IN('COMPLETED','CANCELLED')),
 CONSTRAINT chk_product_stock_operation_result CHECK(JSON_TYPE(result_json)='OBJECT')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE product_fulfillments
 ADD CONSTRAINT fk_product_fulfillment_active_command
 FOREIGN KEY(product_order_id,active_operation_id)
 REFERENCES product_fulfillment_commands(product_order_id,operation_id);

ALTER TABLE product_stock_reservations
 DROP CHECK chk_product_stock_status,
 ADD CONSTRAINT chk_product_stock_status CHECK(status IN('RESERVED','RELEASED','CONSUMED'));

ALTER TABLE product_inventory
 ADD CONSTRAINT chk_product_inventory_available_v1
 CHECK(quantity>=0 AND reserved_quantity>=0 AND reserved_quantity<=quantity);
