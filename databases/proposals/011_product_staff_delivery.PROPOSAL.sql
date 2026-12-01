-- PROPOSAL ONLY. Not approved for execution on any schema.
-- Staff delivery is separate from booking assignments. New tables only; no backfill.
-- Requires010 and reviewed application support. Do not apply to the010 QA clone/source.
-- Proposed separate future clone: cleanhome_staffdelivery011_ddlcheck_20261129_product.
-- Order Service owns these tables; Staff APIs are domain routes through Gateway.
-- Existing orders without a contract row retain ADMIN_ATTESTED semantics.
-- New STAFF_REQUIRED orders persist their contract at the initial purchase journal INSERT.

CREATE TABLE product_delivery_contracts (
 product_order_id BIGINT NOT NULL,
 contract_version SMALLINT UNSIGNED NOT NULL DEFAULT 1,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(product_order_id),
 CONSTRAINT fk_pdc_order FOREIGN KEY(product_order_id) REFERENCES product_orders(id),
 CONSTRAINT chk_pdc_version CHECK(contract_version=1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE product_delivery_assignments (
 id BIGINT NOT NULL AUTO_INCREMENT,
 product_order_id BIGINT NOT NULL,
 employee_id BIGINT NOT NULL,
 assigned_by BIGINT NOT NULL,
 status VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'ASSIGNED',
 revision BIGINT NOT NULL DEFAULT 1,
 assigned_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 accepted_at DATETIME(3) NULL,
 started_at DATETIME(3) NULL,
 delivered_at DATETIME(3) NULL,
 voided_at DATETIME(3) NULL,
 voided_by BIGINT NULL,
 void_reason VARCHAR(500) NULL,
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 active_product_order_id BIGINT GENERATED ALWAYS AS (CASE WHEN voided_at IS NULL THEN product_order_id ELSE NULL END) STORED,
 PRIMARY KEY(id),
 UNIQUE KEY uq_pda_active_order(active_product_order_id),
 UNIQUE KEY uq_pda_order_assignment(product_order_id,id),
 KEY ix_pda_employee(employee_id,status,voided_at,assigned_at,id),
 KEY ix_pda_assigned_by(assigned_by),
 KEY ix_pda_voided_by(voided_by),
 CONSTRAINT fk_pda_contract FOREIGN KEY(product_order_id) REFERENCES product_delivery_contracts(product_order_id),
 CONSTRAINT fk_pda_fulfillment FOREIGN KEY(product_order_id) REFERENCES product_fulfillments(product_order_id),
 CONSTRAINT fk_pda_employee FOREIGN KEY(employee_id) REFERENCES employees(id),
 CONSTRAINT fk_pda_assigner FOREIGN KEY(assigned_by) REFERENCES users(id),
 CONSTRAINT fk_pda_void_actor FOREIGN KEY(voided_by) REFERENCES users(id),
 CONSTRAINT chk_pda_status CHECK(status IN('ASSIGNED','ACCEPTED','IN_PROGRESS','DONE')),
 CONSTRAINT chk_pda_revision CHECK(revision>=1 AND revision<=9007199254740991),
 CONSTRAINT chk_pda_lifecycle CHECK(
  (status='ASSIGNED' AND accepted_at IS NULL AND started_at IS NULL AND delivered_at IS NULL)
  OR(status='ACCEPTED' AND accepted_at IS NOT NULL AND started_at IS NULL AND delivered_at IS NULL)
  OR(status='IN_PROGRESS' AND accepted_at IS NOT NULL AND started_at IS NOT NULL AND delivered_at IS NULL)
  OR(status='DONE' AND accepted_at IS NOT NULL AND started_at IS NOT NULL AND delivered_at IS NOT NULL)),
 CONSTRAINT chk_pda_chronology CHECK(
  (accepted_at IS NULL OR accepted_at>=assigned_at)
  AND(started_at IS NULL OR started_at>=accepted_at)
  AND(delivered_at IS NULL OR delivered_at>=started_at)),
 CONSTRAINT chk_pda_void CHECK(
  (voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL)
  OR(voided_at IS NOT NULL AND voided_by IS NOT NULL AND void_reason IS NOT NULL
   AND CHAR_LENGTH(TRIM(void_reason))>=3 AND status IN('ASSIGNED','ACCEPTED')
   AND voided_at>=COALESCE(accepted_at,assigned_at)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE product_delivery_commands (
 operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 product_order_id BIGINT NOT NULL,
 assignment_id BIGINT NOT NULL,
 actor_user_id BIGINT NOT NULL,
 actor_role VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 action VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 expected_revision BIGINT NOT NULL,
 result_revision BIGINT NOT NULL,
 result_status VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 payment_confirmation_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
 request_hash BINARY(32) NOT NULL,
 result_json JSON NOT NULL,
 reason VARCHAR(500) NOT NULL,
 occurred_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(operation_id),
 KEY ix_pdc_assignment(product_order_id,assignment_id,occurred_at,operation_id),
 KEY ix_pdc_actor(actor_user_id,occurred_at,operation_id),
 KEY ix_pdc_confirmation(payment_confirmation_id),
 CONSTRAINT fk_pdc_assignment FOREIGN KEY(product_order_id,assignment_id) REFERENCES product_delivery_assignments(product_order_id,id),
 CONSTRAINT fk_pdc_actor FOREIGN KEY(actor_user_id) REFERENCES users(id),
 CONSTRAINT fk_pdc_confirmation FOREIGN KEY(payment_confirmation_id) REFERENCES payment_confirmations(id),
 CONSTRAINT chk_pdc_action CHECK(action IN('ASSIGN','ACCEPT','START','DONE','VOID')),
 CONSTRAINT chk_pdc_actor_action CHECK(
  (action IN('ASSIGN','VOID') AND actor_role='ADMIN')
  OR(action IN('ACCEPT','START','DONE') AND actor_role IN('EMPLOYEE','STAFF'))),
 CONSTRAINT chk_pdc_expected_revision CHECK(expected_revision>=0 AND expected_revision<9007199254740991),
 CONSTRAINT chk_pdc_result_revision CHECK(result_revision=expected_revision+1 AND result_revision<=9007199254740991),
 CONSTRAINT chk_pdc_reason CHECK(CHAR_LENGTH(TRIM(reason))>=3),
 CONSTRAINT chk_pdc_result CHECK(JSON_TYPE(result_json)='OBJECT'),
 CONSTRAINT chk_pdc_transition CHECK(
  (action='ASSIGN' AND expected_revision=0 AND result_status='ASSIGNED')
  OR(action='ACCEPT' AND expected_revision>=1 AND result_status='ACCEPTED')
  OR(action='START' AND expected_revision>=1 AND result_status='IN_PROGRESS')
  OR(action='DONE' AND expected_revision>=1 AND result_status='DONE')
  OR(action='VOID' AND expected_revision>=1 AND result_status IN('ASSIGNED','ACCEPTED'))),
 CONSTRAINT chk_pdc_receipt CHECK(
  (action='DONE' AND payment_confirmation_id IS NOT NULL)
  OR(action<>'DONE' AND payment_confirmation_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
