// Metadata doubles; not a live MySQL compatibility result. No DDL execution.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {canonicalPaymentCheck,analyzePaymentMigration,inspectPaymentMigration,paymentNullableColumns,paymentStringLengths,paymentParentColumns} from '../payment-service/src/payment-v2-preflight.js';
import {paymentSchemaColumns,paymentUniqueKeys,paymentForeignKeyGroups} from '../payment-service/src/payment-v2-schema.js';
const migrationSql=fs.readFileSync(new URL('../../databases/migrations/008_payment_ledger.sql',import.meta.url),'utf8'),legacySql=fs.readFileSync(new URL('../../databases/migrations/004_product_checkout_payment.sql',import.meta.url),'utf8');
const clauses={
 chk_product_order_payment_method:"payment_method IS NULL OR payment_method IN ('CASH', 'TRANSFER')",
 chk_payment_order_xor:'(booking_id IS NOT NULL AND product_order_id IS NULL) OR (booking_id IS NULL AND product_order_id IS NOT NULL)',
 chk_payment_method_v2:"method IN ('CASH','BANK_TRANSFER','VNPAY')",chk_payment_state_v2:"status IN ('UNPAID','PENDING','PAID','REVIEW_REQUIRED','CANCELLED')",chk_payment_environment_v2:"environment IN ('QA','SANDBOX')",
 chk_payment_intent_origin:"(method IN ('CASH','BANK_TRANSFER') AND environment='QA') OR (method='VNPAY' AND environment='SANDBOX')",
 chk_payment_money_v2:"currency='VND' AND amount_vnd>0 AND amount_vnd<=9999999999 AND received_vnd>=paid_vnd AND paid_vnd IN(0,amount_vnd)",
 chk_payment_paid_v2:"(status='PAID' AND paid_vnd=amount_vnd AND paid_at IS NOT NULL) OR (status<>'PAID' AND paid_vnd=0 AND paid_at IS NULL)",
 chk_payment_attempt_state:"status IN ('PENDING','FAILED','EXPIRED','SUCCEEDED','REVIEW_REQUIRED')",chk_payment_attempt_amount:"amount_vnd>0 AND amount_vnd<=9999999999 AND currency='VND'",
 chk_payment_confirmation_operation:"method='VNPAY' OR operation_id IS NOT NULL",
 chk_payment_confirmation_amount:'amount_vnd>0 AND amount_vnd<=9999999999',chk_payment_confirmation_origin:"(method='VNPAY' AND attempt_id IS NOT NULL AND actor_user_id IS NULL AND environment='SANDBOX') OR (method IN ('CASH','BANK_TRANSFER') AND attempt_id IS NULL AND actor_user_id IS NOT NULL AND environment='QA')",
 chk_refund_obligation_amount:'amount_vnd>0 AND refunded_vnd>=0 AND refunded_vnd<=amount_vnd',chk_refund_obligation_status:"status IN ('REFUND_REQUIRED','REFUND_PENDING','REFUND_SUCCEEDED','REFUND_FAILED')",chk_refund_transaction_amount:'amount_vnd>0',chk_refund_transaction_status:"status IN ('REFUND_PENDING','REFUND_SUCCEEDED','REFUND_FAILED')",chk_product_payment_choice_v2:"payment_choice IS NULL OR payment_choice IN ('CASH','BANK_TRANSFER','VNPAY')"};
function fixture(phase='full',change=()=>{}){
 const parents=['users','bookings','product_orders','payments'],all=Object.keys(paymentSchemaColumns),present=phase==='none'?[]:phase==='partial'?all.slice(0,2):all;
 const metadata={version:'8.0.44',tables:[...parents,...present].map(tableName=>({tableName,engine:'InnoDB'})),columns:parents.map(tableName=>({tableName,columnName:'id',dataType:'bigint',columnType:'bigint(20)',nullable:'NO'})),indexes:parents.map(tableName=>({tableName,indexName:'PRIMARY',columnName:'id',position:1,prefix:null})),keys:[],checks:[{tableName:'product_orders',name:'chk_product_order_payment_method',enforced:'YES',clause:clauses.chk_product_order_payment_method}]};
 for(const [tableName,fields]of Object.entries(paymentParentColumns))for(const [columnName,types]of Object.entries(fields))metadata.columns.push({tableName,columnName,dataType:types[0]});
 metadata.columns.push({tableName:'product_orders',columnName:'payment_method',dataType:'varchar',length:16,nullable:'YES'});
 if(phase==='full')metadata.columns.push({tableName:'product_orders',columnName:'payment_choice',dataType:'varchar',length:20,nullable:'YES'});
 for(const table of present){for(const [columnName,dataType]of Object.entries(paymentSchemaColumns[table]))metadata.columns.push({tableName:table,columnName,dataType,columnType:dataType==='bigint'?'bigint(20)':dataType,nullable:paymentNullableColumns[table].includes(columnName)?'YES':'NO',length:paymentStringLengths[table][columnName]??null,collation:'ascii_bin',datetimePrecision:3});for(const [n,key]of paymentUniqueKeys[table].entries())for(const [position,columnName]of key.entries())metadata.indexes.push({tableName:table,indexName:n===0?'PRIMARY':'uq'+n,columnName,position:position+1,prefix:null})}
 if(phase==='full'){metadata.keys=paymentForeignKeyGroups.flatMap(([tableName,columns,parentTable,targets],n)=>columns.map((columnName,i)=>({tableName,columnName,parentTable,parentColumn:targets[i],constraintName:'fk'+n,position:i+1,sameSchema:1,deleteRule:'RESTRICT',updateRule:'NO ACTION'})));metadata.checks=Object.entries(clauses).map(([name,clause])=>({name,clause,enforced:'YES',tableName:name==='chk_product_order_payment_method'?'product_orders':analyzePaymentMigration(migrationSql).checkTables[name]}));}
 change(metadata);const calls=[];const executor={async execute(sql){assert.match(sql,/^SELECT /);calls.push(sql);if(sql.includes('VERSION()'))return [[{serverVersion:metadata.version}]];if(sql.includes('information_schema.tables'))return [metadata.tables];if(sql.includes('information_schema.columns'))return [metadata.columns];if(sql.includes('information_schema.statistics'))return [metadata.indexes];if(sql.includes('information_schema.key_column_usage'))return [metadata.keys];if(sql.includes('information_schema.table_constraints'))return [metadata.checks];throw Error('UNEXPECTED_READ')},getConnection(){throw Error('PREFLIGHT_MUST_NOT_START_TRANSACTION')}};
 return{run:()=>inspectPaymentMigration(executor,{migrationSql,legacySql}),calls};
}
test('the actual 008 draft contains exactly six InnoDB creates and one additive ALTER, no backfill',()=>{const m=analyzePaymentMigration(migrationSql);assert.equal(m.statements,7);assert.equal(m.tables.length,6);assert.equal(Object.keys(m.checks).length,17);assert.equal(m.legacyBackfill,false);assert.throws(()=>analyzePaymentMigration(migrationSql+'INSERT INTO payments VALUES(1);'))});
test('CHECK canonicalization accepts MySQL quoting, charset literals, redundant parentheses and commutative IN order',()=>{assert.equal(canonicalPaymentCheck("((`method` in (_utf8mb4'VNPAY',_utf8mb4'CASH',_utf8mb4'BANK_TRANSFER')))"),canonicalPaymentCheck(clauses.chk_payment_method_v2));assert.equal(canonicalPaymentCheck('a=0 AND b=1'),canonicalPaymentCheck('(b = 01) AND ((a=00))'))});
test('CHECK normalization preserves boolean precedence and rejects functions/unknown grammar',()=>{assert.notEqual(canonicalPaymentCheck('(a=0 OR b=1) AND c=2'),canonicalPaymentCheck('a=0 OR (b=1 AND c=2)'));for(const value of ['abs(amount)>0','amount>0; DROP TABLE x','amount + 1 > 0'])assert.throws(()=>canonicalPaymentCheck(value))});
test('not-applied state is returned only when all new tables AND the new column are absent',async()=>{const f=fixture('none'),r=await f.run();assert.equal(r.state,'NOT_APPLIED');assert.equal(r.readyToApply,true);assert.equal(r.readyAfterApply,false);assert.equal(r.sqlWritesPerformed,false);assert.equal(f.calls.every(s=>s.startsWith('SELECT ')),true)});
test('partial tables are BLOCKED rather than falsely reported NOT_APPLIED',async()=>{const r=await fixture('partial').run();assert.equal(r.state,'PARTIAL');assert.equal(r.readyToApply,false);assert.equal(r.readyAfterApply,false)});
test('a lone payment_choice column is also a partial migration, never a clean target',async()=>{const r=await fixture('none',m=>m.columns.push({tableName:'product_orders',columnName:'payment_choice',dataType:'varchar',length:20,nullable:'YES'})).run();assert.equal(r.state,'PARTIAL')});
test('complete expected schema passes metadata readiness without running DDL',async()=>{const r=await fixture().run();assert.equal(r.state,'APPLIED',JSON.stringify(r.problems));assert.equal(r.readyToApply,false);assert.equal(r.readyAfterApply,true)});
for(const [name,change,code]of [
 ['missing legacy provider reference',m=>m.columns=m.columns.filter(c=>!(c.tableName==='payments'&&c.columnName==='provider_ref')),'DEPENDENCY_COLUMN_MISSING_OR_INCOMPATIBLE'],
 ['float order amount',m=>m.columns.find(c=>c.tableName==='bookings'&&c.columnName==='total_amount').dataType='double','DEPENDENCY_COLUMN_MISSING_OR_INCOMPATIBLE'],
 ['CHECK attached to another table',m=>m.checks.find(c=>c.name==='chk_payment_money_v2').tableName='payments','CHECK_DEFINITION_OR_ENFORCEMENT_MISMATCH'],
 ['cross-schema foreign key',m=>m.keys[0].sameSchema=0,'FOREIGN_KEY_OR_ACTION_MISMATCH'],
 ['extra required column',m=>m.columns.push({tableName:'payment_intents',columnName:'unexpected',dataType:'varchar',nullable:'NO'}),'UNEXPECTED_COLUMN'],
 ['unsigned parent id',m=>m.columns.find(c=>c.tableName==='bookings'&&c.columnName==='id').columnType='bigint unsigned','DEPENDENCY_SIGNED_BIGINT_PK_REQUIRED'],
 ['missing004',m=>m.columns=m.columns.filter(c=>c.columnName!=='payment_method'),'MIGRATION_004_COLUMN_REQUIRED'],
 ['wrong parent engine',m=>m.tables.find(t=>t.tableName==='users').engine='MyISAM','DEPENDENCY_INNODB_REQUIRED'],
 ['nullable money',m=>m.columns.find(c=>c.columnName==='amount_vnd').nullable='YES','COLUMN_NULLABILITY_MISMATCH'],
 ['truncated reference',m=>m.columns.find(c=>c.columnName==='txn_ref').length=8,'COLUMN_LENGTH_MISMATCH'],
 ['identifier collation',m=>m.columns.find(c=>c.tableName==='payment_intents'&&c.columnName==='id').collation='ascii_general_ci','IDENTIFIER_COLLATION_MISMATCH'],
 ['wrong datetime precision',m=>m.columns.find(c=>c.tableName==='payment_intents'&&c.dataType==='datetime').datetimePrecision=0,'DATETIME_PRECISION_MISMATCH'],
 ['dangerous FK cascade',m=>m.keys[0].deleteRule='CASCADE','FOREIGN_KEY_OR_ACTION_MISMATCH'],
 ['same check name with weaker body',m=>m.checks.find(c=>c.name==='chk_payment_money_v2').clause='amount_vnd>=0','CHECK_DEFINITION_OR_ENFORCEMENT_MISMATCH'],
 ['unenforced check',m=>m.checks.find(c=>c.name==='chk_payment_paid_v2').enforced='NO','CHECK_DEFINITION_OR_ENFORCEMENT_MISMATCH'],
 ['prefix uniqueness',m=>m.indexes.find(c=>c.tableName==='payment_attempts'&&c.columnName==='txn_ref').prefix=3,'UNIQUE_KEY_MISSING'],
 ['extra unique key',m=>m.indexes.push({tableName:'payment_intents',indexName:'dangerous_customer_unique',columnName:'customer_id',position:1,prefix:null}),'UNEXPECTED_UNIQUE_KEY'],
])test('preflight rejects '+name,async()=>{const r=await fixture('full',change).run();assert.equal(r.state,'INCOMPATIBLE');assert.equal(r.readyAfterApply,false);assert.ok(r.problems.some(p=>p.code===code),JSON.stringify(r.problems))});
test('unsupported MySQL version fails before querying metadata fields it may not support',async()=>{const f=fixture('none',m=>m.version='8.0.15');const r=await f.run();assert.equal(r.state,'BLOCKED_VERSION');assert.equal(f.calls.length,1);assert.equal(r.readyToApply,false)});
// Regression from MySQL QA9.6 metadata; this is a parser/metadata double, never a DDL test.
const mysql96LegacyCheck="((`payment_method` is null) or (`payment_method` in (_utf8mb4\\'CASH\\',_utf8mb4\\'TRANSFER\\')))";
test('real MySQL9.6 escaped CHECK delimiters preserve the approved004 expression',()=>{assert.equal(canonicalPaymentCheck(mysql96LegacyCheck),canonicalPaymentCheck(clauses.chk_product_order_payment_method));});
test('NOT_APPLIED is not blocked by the captured MySQL9.6 legacy CHECK',async()=>{const r=await fixture('none',m=>{m.version='9.6.0';m.checks[0].clause=mysql96LegacyCheck;}).run();assert.equal(r.state,'NOT_APPLIED');assert.equal(r.readyToApply,true);});
test('APPLIED accepts escaped literal metadata for every reviewed CHECK',async()=>{const r=await fixture('full',m=>{m.version='9.6.0';for(const c of m.checks)c.clause=c.clause.replace(/'([A-Z0-9_]+)'/g,"\\'$1\\'");}).run();assert.equal(r.state,'APPLIED',JSON.stringify(r.problems));assert.equal(r.readyAfterApply,true);});
test('unknown/embedded/malformed escapes and injected operators remain unsupported',()=>{for(const s of ["_utf8mb4\\'CASH'",String.raw`_utf8mb4\'CA\\SH\'`,String.raw`_utf8mb4\'CASH\'; DROP TABLE x`])assert.throws(()=>canonicalPaymentCheck(s));assert.notEqual(canonicalPaymentCheck(mysql96LegacyCheck.replace('TRANSFER','BANK_TRANSFER')),canonicalPaymentCheck(clauses.chk_product_order_payment_method));});
test('complete ledger tables without payment_choice remain PARTIAL',async()=>{const r=await fixture('full',m=>m.columns=m.columns.filter(c=>c.columnName!=='payment_choice')).run();assert.equal(r.state,'PARTIAL');assert.equal(r.readyAfterApply,false);});
test('orphan metadata from a concurrent/partial DDL read is not NOT_APPLIED',async()=>{const r=await fixture('none',m=>m.columns.push({tableName:'payment_intents',columnName:'id',dataType:'char'})).run();assert.equal(r.state,'PARTIAL');assert.equal(r.readyToApply,false);});
test('metadata row order is irrelevant; ordinal positions define composite FK order',async()=>{const r=await fixture('full',m=>m.keys.reverse()).run();assert.equal(r.state,'APPLIED',JSON.stringify(r.problems));});
function compositeRows(m,table='payment_confirmations'){
 const candidate=m.keys.find(r=>r.tableName===table&&r.columnName==='intent_id'&&r.parentTable===(table==='payment_confirmations'?'payment_attempts':'payment_confirmations'));
 assert.ok(candidate,'fixture must contain composite FK');return m.keys.filter(r=>r.tableName===table&&r.constraintName===candidate.constraintName);
}
for(const [name,change,code]of [
 ['missing attempt composite FK',m=>{const rows=compositeRows(m);m.keys=m.keys.filter(r=>!rows.includes(r));},'FOREIGN_KEY_OR_ACTION_MISMATCH'],
 ['missing refund composite FK',m=>{const rows=compositeRows(m,'refund_obligations');m.keys=m.keys.filter(r=>!rows.includes(r));},'FOREIGN_KEY_OR_ACTION_MISMATCH'],
 ['two single FKs masquerading as a composite',m=>{compositeRows(m).forEach((r,i)=>{r.constraintName+='split'+i;r.position=1;});},'FOREIGN_KEY_OR_ACTION_MISMATCH'],
 ['reversed composite columns',m=>{compositeRows(m).forEach((r,i)=>r.position=2-i);},'FOREIGN_KEY_OR_ACTION_MISMATCH'],
 ['duplicate composite ordinal',m=>{compositeRows(m)[1].position=1;},'FOREIGN_KEY_GROUP_INVALID'],
 ['composite FK without a constraint group',m=>{delete compositeRows(m)[1].constraintName;},'FOREIGN_KEY_GROUP_INVALID'],
 ['composite FK bound to a different parent key',m=>{compositeRows(m)[1].parentColumn='id';},'FOREIGN_KEY_OR_ACTION_MISMATCH'],
 ['one composite component points to another schema',m=>{compositeRows(m)[1].sameSchema=0;},'FOREIGN_KEY_OR_ACTION_MISMATCH'],
 ['composite CASCADE action',m=>{compositeRows(m)[1].deleteRule='CASCADE';},'FOREIGN_KEY_OR_ACTION_MISMATCH'],
 ['missing composite parent unique key',m=>{const i=m.indexes.find(r=>r.tableName==='payment_attempts'&&r.columnName==='intent_id'&&Number(r.position)===2&&m.indexes.some(p=>p.tableName===r.tableName&&p.indexName===r.indexName&&p.columnName==='id'));assert.ok(i);m.indexes=m.indexes.filter(r=>r.tableName!==i.tableName||r.indexName!==i.indexName);},'UNIQUE_KEY_MISSING'],
 ['weakened method/environment CHECK',m=>{m.checks.find(c=>c.name==='chk_payment_intent_origin').clause="environment IN ('QA','SANDBOX')";},'CHECK_DEFINITION_OR_ENFORCEMENT_MISMATCH'],
 ['missing manual operation CHECK',m=>{m.checks=m.checks.filter(c=>c.name!=='chk_payment_confirmation_operation');},'CHECK_DEFINITION_OR_ENFORCEMENT_MISMATCH'],
 ['extra unapproved restrictive CHECK',m=>{m.checks.push({tableName:'payment_intents',name:'unapproved_money_limit',clause:'amount_vnd<10',enforced:'YES'});},'UNEXPECTED_CHECK'],
])test('reviewed008 rejects '+name,async()=>{const r=await fixture('full',change).run();assert.equal(r.state,'INCOMPATIBLE');assert.equal(r.readyAfterApply,false);assert.ok(r.problems.some(p=>p.code===code),JSON.stringify(r.problems));});
test('SQL review rejects a missing composite relationship before any DB query',()=>{const bad=migrationSql.replace(/\s*CONSTRAINT fk_payment_confirmation_attempt_intent FOREIGN KEY\(attempt_id,intent_id\) REFERENCES payment_attempts\(id,intent_id\),/,'');assert.throws(()=>analyzePaymentMigration(bad),/PAYMENT_MIGRATION_FOREIGN_KEYS_UNEXPECTED/);});
test('SQL review rejects an unexpected unique key or missing new CHECK',()=>{assert.throws(()=>analyzePaymentMigration(migrationSql.replace('UNIQUE KEY uq_payment_attempt_identity_intent(id,intent_id),','UNIQUE KEY uq_payment_attempt_identity_intent(intent_id,id),')),/PAYMENT_MIGRATION_UNIQUE_KEYS_UNEXPECTED/);assert.throws(()=>analyzePaymentMigration(migrationSql.replace('chk_payment_confirmation_operation','unapproved_replacement_check')),/PAYMENT_MIGRATION_MODEL_UNEXPECTED/);});
