import test from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';
import{productDeliverySchemaModel,evaluateProductDeliverySchema,canonicalDeliveryExpression,inspectProductDeliverySchema}from'../order-service/src/product-delivery-schema.js';
const sql=readFileSync(new URL('../../databases/proposals/011_product_staff_delivery.PROPOSAL.sql',import.meta.url),'utf8');
const model=productDeliverySchemaModel(sql);
const snapshot=()=>structuredClone({...model,serverVersion:'9.6.0'});
const inspect=s=>evaluateProductDeliverySchema(s,{migrationSql:sql});

test('reviewed delivery SQL accepts LF and Windows CRLF with the same pinned content',()=>{
 const lf=sql.replace(/\r\n/g,'\n');
 assert.deepEqual(productDeliverySchemaModel(lf),productDeliverySchemaModel(lf.replace(/\n/g,'\r\n')));
});
test('delivery SQL content drift still fails closed for either line ending',()=>{
 const lf=sql.replace(/\r\n/g,'\n');
 for(const text of [lf,lf.replace(/\n/g,'\r\n')]){
  for(const changed of [text.replace('CHECK(contract_version=1)','CHECK(contract_version=2)'),text+'\nDROP TABLE users;'])
   assert.throws(()=>productDeliverySchemaModel(changed),{code:'PRODUCT_DELIVERY_SCHEMA_UNPROVEN'});
 }
 assert.throws(()=>productDeliverySchemaModel(null),{code:'PRODUCT_DELIVERY_SCHEMA_UNPROVEN'});
});
test('proposal011 is additive with the exact reviewed object counts',()=>{assert.equal(model.tables.length,3);assert.equal(model.columns.length,32);assert.equal(new Set(model.indexes.map(x=>x.tableName+'.'+x.indexName)).size,11);assert.equal(new Set(model.foreignKeys.map(x=>x.name)).size,9);assert.equal(model.checks.length,14)});
test('complete typed metadata reports APPLIED without a write',()=>{const r=inspect(snapshot());assert.equal(r.state,'APPLIED');assert.deepEqual(r.problems,[]);assert.equal(r.sqlWritesPerformed,false);assert.equal(r.approvalRequired,true)});
test('absence requires known empty metadata and a verified server version',()=>{const empty={serverVersion:'9.6.0',tables:[],columns:[],indexes:[],foreignKeys:[],checks:[]};assert.equal(inspect(empty).state,'NOT_APPLIED');assert.equal(inspect({...empty,serverVersion:null}).state,'PARTIAL');assert.equal(inspect({tables:[]}).state,'PARTIAL')});
for(const[name,change]of[
 ['missing table',s=>s.tables.pop()],['wrong engine',s=>s.tables[0].engine='MyISAM'],['wrong table collation',s=>s.tables[0].tableCollation='utf8mb4_bin'],
 ['missing column',s=>s.columns.pop()],['unsigned parent drift',s=>s.columns.find(x=>x.columnName==='employee_id').columnType='bigint unsigned'],
 ['changed case-sensitive default',s=>s.columns.find(x=>x.columnName==='status').defaultValue='assigned'],
 ['unknown generated metadata',s=>delete s.columns.find(x=>x.columnName==='active_product_order_id').generationExpression],
 ['different generated semantics',s=>s.columns.find(x=>x.columnName==='active_product_order_id').generationExpression='product_order_id'],
 ['lost active-order uniqueness',s=>s.indexes.find(x=>x.indexName==='uq_pda_active_order').nonUnique=1],
 ['composite FK missing a column',s=>s.foreignKeys.splice(s.foreignKeys.findIndex(x=>x.name==='fk_pdc_assignment'),1)],
 ['cross-schema reference',s=>s.foreignKeys[0].sameSchema=0],['cascading FK',s=>s.foreignKeys[0].deleteRule='CASCADE'],
 ['disabled CHECK',s=>s.checks[0].enforced='NO'],['changed CHECK',s=>s.checks[0].clause='contract_version=2'],
 ['missing CHECK',s=>s.checks.pop()],['extra index',s=>s.indexes.push({...s.indexes[0],indexName:'unexpected'})],
 ['unknown version',s=>s.serverVersion=undefined],
])test('PARTIAL fail-closed: '+name,()=>{const s=snapshot();change(s);assert.equal(inspect(s).state,'PARTIAL')});
test('MySQL escaped CHECK literals, identifiers and redundant parentheses preserve meaning',()=>{
 assert.equal(canonicalDeliveryExpression("status IN('ASSIGNED','ACCEPTED')"),canonicalDeliveryExpression("((\u0060status\u0060 in (_ascii\\'ACCEPTED\\',_ascii\\'ASSIGNED\\')))"));
 assert.equal(canonicalDeliveryExpression('result_revision=expected_revision+1'),canonicalDeliveryExpression('(\u0060result_revision\u0060 = (\u0060expected_revision\u0060 + 1))'));
 const s=snapshot();s.checks=s.checks.map(x=>({...x,clause:'(('+x.clause+'))'}));assert.equal(inspect(s).state,'APPLIED');
 const g=s.columns.find(x=>x.columnName==='active_product_order_id');g.generationExpression='(case when (\u0060voided_at\u0060 is null) then \u0060product_order_id\u0060 else NULL end)';assert.equal(inspect(s).state,'APPLIED');
});
test('escaped strings do not make distinct states or arithmetic equivalent',()=>{assert.notEqual(canonicalDeliveryExpression("status='DONE'"),canonicalDeliveryExpression("status='done'"));assert.notEqual(canonicalDeliveryExpression('result_revision=expected_revision+1'),canonicalDeliveryExpression('result_revision=expected_revision-1'));for(const bad of['x; DROP TABLE users','sleep(1)','x /*ignored*/ = 1',''])assert.throws(()=>canonicalDeliveryExpression(bad))});
test('SQL identity drift never gets a schema verdict',()=>assert.throws(()=>productDeliverySchemaModel(sql+'\\n-- changed'),e=>e.code==='PRODUCT_DELIVERY_SCHEMA_UNPROVEN'));
test('live inspector issues only six fixed SELECT statements through an injected double',async()=>{
 const statements=[];const s=snapshot();const pool={execute:async(q,params)=>{
  statements.push(q);assert.ok(q.startsWith('SELECT '));if(q==='SELECT VERSION() AS version')return[[{version:'9.6.0'}]];
  assert.deepEqual(params?.slice(0,3),model.tables.map(x=>x.tableName));
  if(q.includes('FROM information_schema.TABLES'))return[s.tables];
  if(q.includes('FROM information_schema.COLUMNS'))return[s.columns];
  if(q.includes('FROM information_schema.STATISTICS'))return[s.indexes];
  if(q.includes('FROM information_schema.KEY_COLUMN_USAGE'))return[s.foreignKeys];
  if(q.includes('FROM information_schema.TABLE_CONSTRAINTS'))return[s.checks];
  assert.fail('Unexpected SQL');
 }};
 assert.equal((await inspectProductDeliverySchema(pool,{migrationSql:sql})).state,'APPLIED');assert.equal(statements.length,6);
});
