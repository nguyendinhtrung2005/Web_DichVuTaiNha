// Repository/schema doubles are MOCK_PASS; optional QA MySQL cases are read-only REAL_PASS.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPaymentLedger} from '../payment-service/src/payment-v2-repository.js';
import {paymentSchemaColumns,paymentUniqueKeys,paymentForeignKeyGroups,paymentCheckTables} from '../payment-service/src/payment-v2-schema.js';

function fixture({rows}={}){
 const seed=rows??[
  {id:'a'.repeat(32),booking_id:'11',product_order_id:null,customer_id:'7',method:'CASH',status:'UNPAID',environment:'QA',currency:'VND',amount_vnd:'100000',received_vnd:'0',paid_vnd:'0',paid_at:null,created_at:new Date('2026-11-26T01:00:00Z'),customer_name:'QA Customer A'},
  {id:'b'.repeat(32),booking_id:'12',product_order_id:null,customer_id:'8',method:'CASH',status:'UNPAID',environment:'QA',currency:'VND',amount_vnd:'100000',received_vnd:'0',paid_vnd:'0',paid_at:null,created_at:new Date('2026-11-26T02:00:00Z'),customer_name:'QA Customer B'},
 ],calls=[];
 // The physical QA users table has id/full_name, not name. Reject unknown qualified columns even for empty results.
 const userColumns=new Set(['id','full_name']);
 function validate(sql){for(const match of sql.matchAll(/\bu\.([a-z_]+)/g))if(!userColumns.has(match[1]))throw Object.assign(Error('Unknown users column'),{code:'ER_BAD_FIELD_ERROR',errno:1054});}
 function metadata(sql){
  if(sql.includes('information_schema.tables'))return[(sql.includes("'payment_intents'")?Object.keys(paymentSchemaColumns):['bookings','product_orders','users','payments']).map(tableName=>({tableName,engine:'InnoDB'}))];
  if(sql.includes('information_schema.columns'))return[sql.includes("column_name='payment_choice'")?[{type:'varchar'}]:Object.entries(paymentSchemaColumns).flatMap(([tableName,fields])=>Object.entries(fields).map(([columnName,dataType])=>({tableName,columnName,dataType})))];
  if(sql.includes('information_schema.statistics'))return[Object.entries(paymentUniqueKeys).flatMap(([tableName,keys])=>keys.flatMap((key,n)=>key.map((columnName,i)=>({tableName,indexName:'key'+n,columnName,position:i+1}))))];
  if(sql.includes('information_schema.key_column_usage'))return[paymentForeignKeyGroups.flatMap(([tableName,columns,parentTable,targets],n)=>columns.map((columnName,i)=>({tableName,columnName,parentTable,parentColumn:targets[i],constraintName:'fk'+n,position:i+1,sameSchema:1,deleteRule:'RESTRICT',updateRule:'RESTRICT'})))];
  if(sql.includes('information_schema.table_constraints'))return[Object.entries(paymentCheckTables).map(([name,tableName])=>({name,tableName,enforced:'YES'}))];
 }
 const pool={
  async execute(sql,args=[]){if(sql.includes('information_schema.'))return metadata(sql);validate(sql);calls.push({kind:'execute',sql,args});
   if(sql.startsWith('SELECT COUNT(*) AS total FROM payment_intents i JOIN users'))return[[{total:seed.length}]];
   if(sql.includes('FROM refund_obligations')||sql.includes('FROM payment_confirmations')||sql.includes('FROM payment_audit'))return[[]];
   throw Error('Unexpected read SQL');
  },
  async query(sql,args=[]){validate(sql);calls.push({kind:'query',sql,args});assert.match(sql,/u\.full_name AS customer_name/);const [limit,offset]=args.slice(-2);return[[...seed].sort((a,b)=>b.created_at-a.created_at||(a.id<b.id?1:-1)).slice(offset,offset+limit)];}
 };
 return{ledger:createPaymentLedger(pool),pool,calls};
}
test('Admin list resolves physical users.full_name, preserving default sort/pagination/customerName DTO',async()=>{
 const f=fixture(),result=await f.ledger.adminList({page:1,limit:1});
 assert.equal(result.total,2);assert.equal(result.page,1);assert.equal(result.limit,1);assert.equal(result.items.length,1);assert.equal(result.items[0].customerName,'QA Customer B');assert.equal(result.items[0].id,'b'.repeat(32));
 assert.equal(Object.hasOwn(result.items[0],'full_name'),false);assert.equal(Object.hasOwn(result.items[0],'customer_name'),false);
 const query=f.calls.find(c=>c.kind==='query');assert.match(query.sql,/JOIN users u ON u\.id=i\.customer_id/);assert.match(query.sql,/ORDER BY i\.created_at DESC,i\.id DESC LIMIT \? OFFSET \?$/);assert.deepEqual(query.args,[1,0]);
});
test('Admin count and SELECT share all filters and bound name search with unchanged page offset',async()=>{
 const f=fixture({rows:[]}),from=new Date('2026-11-25T17:00:00Z'),to=new Date('2026-11-26T17:00:00Z'),q="O'Brien";
 const result=await f.ledger.adminList({page:2,limit:7,status:'UNPAID',method:'CASH',environment:'QA',kind:'booking',from,to,q});assert.equal(result.total,0);
 const count=f.calls.find(c=>c.sql.startsWith('SELECT COUNT')),query=f.calls.find(c=>c.kind==='query'),expected=['UNPAID','CASH','QA',from,to,'%'+q+'%',q,q,'%'+q+'%'];
 for(const sql of[count.sql,query.sql]){assert.match(sql,/u\.full_name LIKE \?/);assert.match(sql,/i\.booking_id IS NOT NULL/);assert.equal(sql.includes(q),false);}
 assert.deepEqual(count.args,expected);assert.deepEqual(query.args,[...expected,7,7]);
 assert.equal(count.sql.split(' WHERE ')[1],query.sql.split(' WHERE ')[1].split(' ORDER BY ')[0]);
});
test('An empty Admin list still validates actual users column names',async()=>{
 const f=fixture({rows:[]}),result=await f.ledger.adminList({page:1,limit:12});assert.equal(result.total,0);assert.deepEqual(result.items,[]);
});
test('Schema double rejects the old users.name reference instead of masking MySQL 1054',async()=>{
 const f=fixture();await assert.rejects(f.pool.execute('SELECT u.name FROM users u'),e=>e.code==='ER_BAD_FIELD_ERROR'&&e.errno===1054);
});

// Required live assertion moved into the guarded owner-clone E2E matrix; no root loading in unit tests.
test.skip('QA MySQL3309 Admin physical-name regression: REQUIRED in owner-clone E2E, pending write approval');
