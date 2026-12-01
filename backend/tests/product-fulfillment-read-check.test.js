// Actual read-acceptance helper with mocked HTTP, never a substitute for MySQL evidence.
import test from'node:test';import assert from'node:assert/strict';
import{assertProductAdminLedgerRead,product010RequiredRealCases}from'../../qa/unified/product-fulfillment-read-check.mjs';import{product010QaTarget as t}from'../../qa/unified/product-fulfillment-profile.mjs';
const fixture=()=>['a','b','c'].map((x,n)=>({id:x.repeat(32),orderId:String(n+30),customerId:'99',amountVnd:String((n+1)*1000),status:'UNPAID'}));
function session(change=()=>{}){const expected=fixture(),calls=[],identity={db:t.database,port:3309,uuid:t.uuid,principal:t.appUser+'@127.0.0.1'},rows=expected.map((r,n)=>({...r,orderType:'product',customerName:'QA_PRODUCT010_CUSTOMER',method:'CASH',environment:'QA',createdAt:'2026-11-29T0'+n+':00:00.000Z'}));return{expected,calls,identity,rows,request:async(path,init)=>{assert.equal(init.method,'GET');calls.push(path);const q=new URL('http://127.0.0.1'+path).searchParams,page=Number(q.get('page')),all=[...rows].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));const response={status:200,data:{items:all.slice((page-1)*2,page*2),total:all.length,page,limit:2}};change(response,q);return response}}}
const run=s=>assertProductAdminLedgerRead({request:s.request,identity:s.identity,expectedIntents:s.expected,customerName:'QA_PRODUCT010_CUSTOMER',marker:'QA_PRODUCT010_E2E'});
test('mandatory live matrix keeps the physical-name SQL regression required, NOT_RUN until owner QA',()=>{const x=product010RequiredRealCases.find(x=>x.id==='ADMIN_LEDGER_PHYSICAL_NAME_PAGINATION');assert.equal(x.required,true);assert.equal(x.status,'NOT_RUN');assert.equal(x.kind,'API_MYSQL')});
test('owner helper verifies real endpoint contract, filtered total and both pages without writes',async()=>{const s=session(),r=await run(s);assert.equal(r.rowsChecked,3);assert.equal(r.requests,3);assert.equal(r.sqlWrites,0);assert(s.calls.every(x=>x.startsWith('/admin/payment-ledger?')))});
for(const[label,mutate]of[
 ['old MySQL1054/HTTP503',(r)=>{r.status=503}],
 ['missing customer name',r=>{r.data.items[0].customerName=null}],
 ['internal field leak',r=>{r.data.items[0].full_name='must not leak'}],
 ['filter ignored', (r,q)=>{if(q.get('q'))r.data.total++}],
 ['page duplicate',(r,q)=>{if(q.get('page')==='2')r.data.items[0].id='c'.repeat(32)}],
 ['wrong order',(r,q)=>{if(q.get('q'))r.data.items[0].orderId='999'}]
])test('read acceptance rejects '+label,async()=>await assert.rejects(()=>run(session(mutate)),/QA_PRODUCT010_ADMIN_LEDGER_/));
test('source or production target cannot even issue an API request',async()=>{for(const patch of[{db:'cleanhome_unified_qa_20261123'},{port:3306},{principal:'root@127.0.0.1'}]){const s=session();Object.assign(s.identity,patch);await assert.rejects(()=>run(s),/TARGET_NOT_PROVEN/);assert.equal(s.calls.length,0)}});
