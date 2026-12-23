-- Product delivery staff self-claim: replace chk_pdc_actor_action after deploying migration 011.
ALTER TABLE product_delivery_commands
  DROP CHECK chk_pdc_actor_action,
  ADD CONSTRAINT chk_pdc_actor_action CHECK(
    (action='VOID' AND actor_role='ADMIN')
    OR(action='ASSIGN' AND actor_role IN('ADMIN','EMPLOYEE','STAFF'))
    OR(action IN('ACCEPT','START','DONE') AND actor_role IN('EMPLOYEE','STAFF'))
  );
