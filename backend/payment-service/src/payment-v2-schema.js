import {fail,ledgerTables} from './payment-v2-domain.js';
export const paymentSchemaColumns={
 payment_intents:{id:'char',booking_id:'bigint',product_order_id:'bigint',customer_id:'bigint',creation_operation_id:'char',request_hash:'char',method:'varchar',status:'varchar',environment:'varchar',currency:'char',amount_vnd:'bigint',received_vnd:'bigint',paid_vnd:'bigint',bank_reference:'varchar',paid_at:'datetime',created_at:'datetime',updated_at:'datetime'},
 payment_attempts:{id:'char',intent_id:'char',operation_id:'char',txn_ref:'varchar',amount_vnd:'bigint',currency:'char',status:'varchar',parameters:'json',response_code:'char',transaction_status:'char',callback_digest:'char',provider_reference:'varchar',expires_at:'datetime',created_at:'datetime',updated_at:'datetime'},
 payment_confirmations:{id:'char',intent_id:'char',attempt_id:'char',confirmation_key:'varchar',operation_id:'char',request_hash:'char',actor_user_id:'bigint',method:'varchar',amount_vnd:'bigint',environment:'varchar',reference:'varchar',evidence_hash:'char',confirmed_at:'datetime'},
 refund_obligations:{id:'char',intent_id:'char',confirmation_id:'char',amount_vnd:'bigint',refunded_vnd:'bigint',status:'varchar',reason:'varchar',created_at:'datetime',updated_at:'datetime'},
 refund_transactions:{id:'char',obligation_id:'char',operation_id:'char',actor_user_id:'bigint',amount_vnd:'bigint',status:'varchar',provider_reference:'varchar',created_at:'datetime'},
 payment_audit:{id:'bigint',intent_id:'char',operation_key:'varchar',actor_user_id:'bigint',event_type:'varchar',detail:'json',created_at:'datetime'},
};
export const paymentUniqueKeys={
 payment_intents:[['id'],['booking_id'],['product_order_id'],['customer_id','creation_operation_id'],['bank_reference']],
 payment_attempts:[['id'],['txn_ref'],['intent_id','operation_id'],['id','intent_id']],
 payment_confirmations:[['id'],['confirmation_key'],['attempt_id'],['actor_user_id','operation_id'],['environment','method','evidence_hash'],['id','intent_id']],
 refund_obligations:[['id'],['confirmation_id']],refund_transactions:[['id'],['actor_user_id','operation_id'],['provider_reference']],payment_audit:[['id'],['intent_id','operation_key']],
};
export async function paymentLedgerPresent(executor){const [rows]=await executor.execute("SELECT table_name AS tableName,engine AS engine FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('payment_intents','payment_attempts','payment_confirmations','payment_audit','refund_obligations','refund_transactions')");if(!rows.length)return false;if(rows.length!==6||rows.some(r=>r.engine!=='InnoDB'))fail(503,'PAYMENT_SCHEMA_NOT_READY','Sổ thanh toán chưa được cấu hình đầy đủ.');return true;}
export async function assertPaymentSchema(executor){
 if(!await paymentLedgerPresent(executor))fail(503,'PAYMENT_SCHEMA_NOT_READY','Sổ thanh toán chưa được cấu hình.');
 const marks=ledgerTables.map(()=>'?').join(',');
 const [columns]=await executor.execute('SELECT table_name AS tableName,column_name AS columnName,data_type AS dataType FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name IN ('+marks+')',ledgerTables);
 for(const [table,fields]of Object.entries(paymentSchemaColumns))for(const [name,type]of Object.entries(fields))if(!columns.some(r=>r.tableName===table&&r.columnName===name&&r.dataType===type))fail(503,'PAYMENT_SCHEMA_NOT_READY');
 const [indexes]=await executor.execute('SELECT table_name AS tableName,index_name AS indexName,column_name AS columnName,seq_in_index AS position,sub_part AS prefix FROM information_schema.statistics WHERE table_schema=DATABASE() AND non_unique=0 AND table_name IN ('+marks+')',ledgerTables);
 for(const [table,keys]of Object.entries(paymentUniqueKeys))for(const key of keys){const groups=new Map();for(const row of indexes.filter(r=>r.tableName===table)){const group=groups.get(row.indexName)||[];group.push(row);groups.set(row.indexName,group);}if(![...groups.values()].some(rows=>rows.every(r=>r.prefix==null)&&JSON.stringify(rows.sort((a,b)=>a.position-b.position).map(r=>r.columnName))===JSON.stringify(key)))fail(503,'PAYMENT_SCHEMA_NOT_READY');}
 const [foreignKeys]=await executor.execute(paymentForeignKeyMetadataSql);
 if(paymentForeignKeyProblems(foreignKeys).length)fail(503,'PAYMENT_SCHEMA_NOT_READY');
 const [checks]=await executor.execute("SELECT table_name AS tableName,constraint_name AS name,enforced AS enforced FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND constraint_type='CHECK'");
 for(const [name,table]of Object.entries(paymentCheckTables))if(!checks.some(v=>v.name===name&&v.tableName===table&&v.enforced==='YES'))fail(503,'PAYMENT_SCHEMA_NOT_READY');
 await assertProductPaymentChoice(executor);
 const [engines]=await executor.execute("SELECT table_name AS tableName,engine AS engine FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('bookings','product_orders','users','payments')");if(engines.length!==4||engines.some(r=>r.engine!=='InnoDB'))fail(503,'PAYMENT_SCHEMA_NOT_READY');
}
export const paymentForeignKeys=[
 ['payment_intents','booking_id','bookings','id'],['payment_intents','product_order_id','product_orders','id'],['payment_intents','customer_id','users','id'],
 ['payment_attempts','intent_id','payment_intents','id'],['payment_confirmations','intent_id','payment_intents','id'],['payment_confirmations','attempt_id','payment_attempts','id'],['payment_confirmations','actor_user_id','users','id'],
 ['refund_obligations','intent_id','payment_intents','id'],['refund_obligations','confirmation_id','payment_confirmations','id'],['refund_transactions','obligation_id','refund_obligations','id'],['refund_transactions','actor_user_id','users','id'],['payment_audit','intent_id','payment_intents','id'],['payment_audit','actor_user_id','users','id']];
// Ordered relationships: single-column exports remain available to existing callers.
export const paymentForeignKeyGroups=[
 ...paymentForeignKeys.map(([table,column,parent,target])=>[table,[column],parent,[target]]),
 ['payment_confirmations',['attempt_id','intent_id'],'payment_attempts',['id','intent_id']],
 ['refund_obligations',['confirmation_id','intent_id'],'payment_confirmations',['id','intent_id']],
];
export const paymentForeignKeyMetadataSql="SELECT k.table_name AS tableName,k.constraint_name AS constraintName,k.ordinal_position AS position,k.column_name AS columnName,k.referenced_table_name AS parentTable,k.referenced_column_name AS parentColumn,(k.referenced_table_schema=DATABASE()) AS sameSchema,r.delete_rule AS deleteRule,r.update_rule AS updateRule FROM information_schema.key_column_usage k JOIN information_schema.referential_constraints r ON r.constraint_schema=k.constraint_schema AND r.table_name=k.table_name AND r.constraint_name=k.constraint_name WHERE k.table_schema=DATABASE() AND k.table_name IN ('payment_intents','payment_attempts','payment_confirmations','refund_obligations','refund_transactions','payment_audit')";
/** Check complete FK groups; independent references must never stand in for a composite FK. */
export function paymentForeignKeyProblems(rows){
 const problems=[],groups=new Map(),seen=new Map();
 const signature=([table,columns,parent,targets])=>JSON.stringify([table,columns,parent,targets]);
 const expected=new Map(paymentForeignKeyGroups.map(g=>[signature(g),g]));
 for(const row of rows){
  if(!ledgerTables.includes(row.tableName))continue;
  if(typeof row.constraintName!=='string'||!row.constraintName||row.constraintName.includes('\0')||!Number.isSafeInteger(Number(row.position))||Number(row.position)<1){problems.push({code:'FOREIGN_KEY_GROUP_INVALID',target:row.tableName});continue;}
  const key=JSON.stringify([row.tableName,row.constraintName]),group=groups.get(key)||[];group.push(row);groups.set(key,group);
 }
 for(const group of groups.values()){
  const ordered=[...group].sort((a,b)=>Number(a.position)-Number(b.position)),first=ordered[0],target=first.tableName+':'+first.constraintName;
  if(ordered.some((r,i)=>Number(r.position)!==i+1||r.parentTable!==first.parentTable)){problems.push({code:'FOREIGN_KEY_GROUP_INVALID',target});continue;}
  const key=signature([first.tableName,ordered.map(r=>r.columnName),first.parentTable,ordered.map(r=>r.parentColumn)]);
  if(!expected.has(key)){problems.push({code:'UNEXPECTED_FOREIGN_KEY',target});continue;}
  if(ordered.some(r=>Number(r.sameSchema)!==1||!['RESTRICT','NO ACTION'].includes(r.deleteRule)||!['RESTRICT','NO ACTION'].includes(r.updateRule))){problems.push({code:'FOREIGN_KEY_OR_ACTION_MISMATCH',target});continue;}
  seen.set(key,(seen.get(key)||0)+1);
  if(seen.get(key)>1)problems.push({code:'UNEXPECTED_FOREIGN_KEY',target});
 }
 for(const [key,[table,columns]]of expected)if(!seen.has(key))problems.push({code:'FOREIGN_KEY_OR_ACTION_MISMATCH',target:table+':'+columns.join(',')});
 return problems;
}
export const paymentCheckTables={
 chk_payment_order_xor:'payment_intents',chk_payment_method_v2:'payment_intents',chk_payment_state_v2:'payment_intents',chk_payment_environment_v2:'payment_intents',chk_payment_intent_origin:'payment_intents',chk_payment_money_v2:'payment_intents',chk_payment_paid_v2:'payment_intents',
 chk_payment_attempt_state:'payment_attempts',chk_payment_attempt_amount:'payment_attempts',
 chk_payment_confirmation_amount:'payment_confirmations',chk_payment_confirmation_origin:'payment_confirmations',chk_payment_confirmation_operation:'payment_confirmations',
 chk_refund_obligation_amount:'refund_obligations',chk_refund_obligation_status:'refund_obligations',chk_refund_transaction_amount:'refund_transactions',chk_refund_transaction_status:'refund_transactions',chk_product_payment_choice_v2:'product_orders',
};
export async function assertProductPaymentChoice(executor){const [rows]=await executor.execute("SELECT data_type AS type FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='product_orders' AND column_name='payment_choice'");if(rows.length!==1||rows[0].type!=='varchar')fail(503,'PAYMENT_SCHEMA_NOT_READY');}
