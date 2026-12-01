-- PROPOSAL ONLY: O8 and DDL approval pending. No legacy update or backfill.
CREATE TABLE catalog_write_receipts (
 operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 actor_user_id BIGINT NOT NULL,
 resource_kind VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 resource_id BIGINT NOT NULL,
 action VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 request_hash BINARY(32) NOT NULL,
 before_version BINARY(32) NULL,
 after_version BINARY(32) NOT NULL,
 result_json JSON NOT NULL,
 occurred_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(operation_id),
 KEY ix_catalog_receipt_actor(actor_user_id,occurred_at),
 KEY ix_catalog_receipt_resource(resource_kind,resource_id,occurred_at),
 CONSTRAINT fk_catalog_receipt_actor FOREIGN KEY(actor_user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT ck_catalog_receipt_kind CHECK(resource_kind IN ('product','category')),
 CONSTRAINT ck_catalog_receipt_action CHECK((resource_kind='category' AND action IN ('category.create','category.update')) OR (resource_kind='product' AND action IN ('product.create','product.update','product.status','product.inventory'))),
 CONSTRAINT ck_catalog_receipt_resource CHECK(resource_id>0),
 CONSTRAINT ck_catalog_receipt_version CHECK((action IN ('category.create','product.create') AND before_version IS NULL) OR (action NOT IN ('category.create','product.create') AND before_version IS NOT NULL)),
 CONSTRAINT ck_catalog_receipt_json CHECK(JSON_TYPE(result_json)='OBJECT' AND JSON_TYPE(JSON_EXTRACT(result_json,'$.version'))='INTEGER' AND JSON_TYPE(JSON_EXTRACT(result_json,'$.state'))='STRING' AND JSON_TYPE(JSON_EXTRACT(result_json,'$.operationId'))='STRING' AND JSON_TYPE(JSON_EXTRACT(result_json,'$.resourceKind'))='STRING' AND JSON_TYPE(JSON_EXTRACT(result_json,'$.resourceId'))='STRING' AND JSON_TYPE(JSON_EXTRACT(result_json,'$.action'))='STRING' AND JSON_TYPE(JSON_EXTRACT(result_json,'$.afterVersion'))='STRING' AND JSON_CONTAINS_PATH(result_json,'all','$.version','$.state','$.operationId','$.resourceKind','$.resourceId','$.action','$.beforeVersion','$.afterVersion')=1 AND JSON_UNQUOTE(JSON_EXTRACT(result_json,'$.version'))='1' AND JSON_UNQUOTE(JSON_EXTRACT(result_json,'$.action'))=action AND JSON_UNQUOTE(JSON_EXTRACT(result_json,'$.afterVersion'))=LOWER(HEX(after_version)) AND JSON_UNQUOTE(JSON_EXTRACT(result_json,'$.state'))='COMMITTED' AND JSON_UNQUOTE(JSON_EXTRACT(result_json,'$.operationId'))=operation_id AND JSON_UNQUOTE(JSON_EXTRACT(result_json,'$.resourceKind'))=resource_kind AND JSON_UNQUOTE(JSON_EXTRACT(result_json,'$.resourceId'))=CAST(resource_id AS CHAR)),
 CONSTRAINT ck_catalog_receipt_before_json CHECK((before_version IS NULL AND JSON_TYPE(JSON_EXTRACT(result_json,'$.beforeVersion'))='NULL') OR (before_version IS NOT NULL AND JSON_TYPE(JSON_EXTRACT(result_json,'$.beforeVersion'))='STRING' AND JSON_UNQUOTE(JSON_EXTRACT(result_json,'$.beforeVersion'))=LOWER(HEX(before_version))))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
