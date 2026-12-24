CREATE TABLE product_reviews (
  id BIGINT NOT NULL AUTO_INCREMENT,
  product_order_id BIGINT NOT NULL,
  product_id BIGINT NOT NULL,
  customer_id BIGINT NOT NULL,
  rating SMALLINT NOT NULL,
  comment TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_review_order_product (product_order_id, product_id),
  KEY idx_product_reviews_product_created (product_id, created_at DESC, id DESC),
  KEY idx_product_reviews_customer (customer_id, created_at DESC),
  CONSTRAINT chk_product_review_rating CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT fk_product_review_order FOREIGN KEY (product_order_id) REFERENCES product_orders(id),
  CONSTRAINT fk_product_review_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_product_review_customer FOREIGN KEY (customer_id) REFERENCES users(id)
) ENGINE=InnoDB;
