// Repository/transaction doubles only. Never opens MySQL or alters real inventory.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRepository} from '../service-service/src/repository.js';
const item=(productId='5',quantity=2)=>({productId,code:'SP'+productId,name:'QA synthetic product',unit:'unit',quantity,unitPrice:42000});
const bad=e=>e.status===503&&e.code==='INVALID_CATALOG_DATA';
function fixture({items=[item()],status='RESERVED',amount,inventory,failProduct=null,rollbackFails=false,commitAckFails=false,journalAffected=1}={}){
 const shared={record:{operation_key:'purchase-qa-release',customer_id:'2',items_snapshot:JSON.stringify(items),total_amount:amount??(items.filter(Boolean).reduce((n,x)=>n+(x.unitPrice??0)*(x.quantity??0),0)).toFixed(2),status},inventory:inventory??{'5':{product_id:'5',quantity:10,reserved_quantity:6},'6':{product_id:'6',quantity:10,reserved_quantity:5}}};
 const events=[];let tail=Promise.resolve();
 const connection=()=>{let working,active=false,unlock;return{
  async beginTransaction(){events.push('BEGIN');working=structuredClone(shared);active=true},
  async commit(){events.push('COMMIT');Object.assign(shared,structuredClone(working));active=false;if(commitAckFails)throw Object.assign(Error('QA lost commit result'),{code:'ECONNRESET'})},
  async rollback(){events.push('ROLLBACK');if(rollbackFails)throw Error('QA rollback unavailable');active=false;working=null},
  release(){events.push('POOL_RELEASE')},destroy(){events.push('DESTROY');unlock?.();unlock=null},
  async execute(sql,values=[]){
   if(sql.includes('GET_LOCK')){const prior=tail;let release;const next=new Promise(r=>release=r);tail=prior.then(()=>next);await prior;unlock=release;return[[{acquired:1}]]}
   if(sql.includes('RELEASE_LOCK')){events.push('UNLOCK');unlock?.();unlock=null;return[[{released:1}]]}
   const data=active?working:shared;
   if(sql.includes('FROM product_stock_reservations'))return[[structuredClone(data.record)]];
   if(sql.startsWith('SELECT')&&sql.includes('FROM product_inventory')){events.push('LOCK_STOCK:'+values[0]);const r=data.inventory[String(values[0])];return[r?[structuredClone(r)]:[]]}
   if(sql.startsWith('UPDATE product_inventory')){events.push('STOCK_WRITE:'+values[1]);if(String(values[1])===failProduct)throw Error('QA second inventory update failed');const row=data.inventory[String(values[1])];if(!row||row.reserved_quantity<values[2]||sql.includes('quantity >= reserved_quantity')&&row.quantity<row.reserved_quantity)return[{affectedRows:0}];row.reserved_quantity-=values[0];return[{affectedRows:1}]}
   if(sql.startsWith('UPDATE product_stock_reservations')){events.push('JOURNAL_WRITE');if(journalAffected===1)data.record.status='RELEASED';return[{affectedRows:journalAffected}]}
   throw Error('UNEXPECTED_TEST_SQL');
  }
 }};
 const repo=createRepository({async execute(sql){if(sql.includes('information_schema'))return[[{present:2}]];throw Error('UNEXPECTED_POOL_SQL')},async getConnection(){return connection()}});
 return{repo,shared,events,run:()=>repo.releaseReservation('purchase-qa-release')};
}
for(const[name,items,patch]of[
 ['empty snapshot',[],{}],['duplicate product',[item(),item()],{}],['null item',[null],{}],['zero quantity',[item('5',0)],{}],['fractional quantity',[item('5',1.5)],{}],['overflowing signed BIGINT',[item('9223372036854775808')],{}],['noncanonical product id',[item('05')],{}],['invalid price',[{...item(),unitPrice:null}],{}],['amount mismatch',[item()],{amount:'1.00'}],['unknown reservation state',[item()],{status:'CONSUMED'}],['corrupt released replay',[],{status:'RELEASED'}],
])test('release fails closed before inventory writes: '+name,async()=>{const f=fixture({items,...patch});await assert.rejects(f.run(),bad);assert.equal(f.events.some(x=>x.startsWith('STOCK_WRITE')),false);assert.equal(f.events.includes('JOURNAL_WRITE'),false);assert.equal(f.shared.record.status,patch.status??'RESERVED')});

test('healthy cancellation releases reserved stock once, never restores physical on-hand twice',async()=>{const f=fixture();assert.deepEqual(await f.run(),{operationKey:'purchase-qa-release',status:'released'});assert.equal(f.shared.inventory['5'].reserved_quantity,4);assert.equal(f.shared.inventory['5'].quantity,10);assert.deepEqual(await f.run(),{operationKey:'purchase-qa-release',status:'released'});assert.equal(f.shared.inventory['5'].reserved_quantity,4);assert.equal(f.events.filter(x=>x==='STOCK_WRITE:5').length,1);assert.equal(f.events.filter(x=>x==='DESTROY').length,0);assert.equal(f.events.includes('ROLLBACK'),false);assert.equal(f.events.filter(x=>x==='POOL_RELEASE').length,2)});
test('concurrent duplicate cancellation is serialized by the existing per-operation advisory lock',async()=>{const f=fixture();const results=await Promise.all([f.run(),f.run()]);assert.ok(results.every(x=>x.status==='released'));assert.equal(f.shared.inventory['5'].reserved_quantity,4);assert.equal(f.events.filter(x=>x==='JOURNAL_WRITE').length,1)});
test('release locks products in canonical order regardless of snapshot order',async()=>{const f=fixture({items:[item('6',1),item('5',1)]});await f.run();assert.deepEqual(f.events.filter(x=>x.startsWith('LOCK_STOCK:')),['LOCK_STOCK:5','LOCK_STOCK:6'])});
for(const[name,inventory]of[
 ['missing stock row',{}],['reserved exceeds on-hand',{'5':{product_id:'5',quantity:1,reserved_quantity:6}}],['negative physical stock',{'5':{product_id:'5',quantity:-1,reserved_quantity:6}}],['insufficient reserved stock',{'5':{product_id:'5',quantity:10,reserved_quantity:1}}],
])test('invalid inventory blocks release without silently repairing data: '+name,async()=>{const f=fixture({inventory});const before=structuredClone(f.shared.inventory);await assert.rejects(f.run(),bad);assert.deepEqual(f.shared.inventory,before);assert.equal(f.shared.record.status,'RESERVED')});
test('second-line failure rolls back the first stock change and journal together',async()=>{const f=fixture({items:[item('5',1),item('6',1)],failProduct:'6'});const before=structuredClone(f.shared);await assert.rejects(f.run(),/QA second inventory update failed/);assert.deepEqual(f.shared,before);assert.equal(f.events.filter(x=>x==='ROLLBACK').length,1)});
test('zero journal affected rows rolls back inventory changes',async()=>{const f=fixture({journalAffected:0});const before=structuredClone(f.shared);await assert.rejects(f.run(),bad);assert.deepEqual(f.shared,before)});
test('rollback uncertainty after partial write discards the connection without unlock SQL or pool reuse',async()=>{const f=fixture({items:[item('5',1),item('6',1)],failProduct:'6',rollbackFails:true});await assert.rejects(f.run(),/QA second inventory update failed/);assert.deepEqual(f.events.slice(f.events.indexOf('ROLLBACK')+1),['DESTROY']);assert.equal(f.events.includes('POOL_RELEASE'),false)});
test('retry after committed result loss reads RELEASED and never applies stock twice',async()=>{const f=fixture({commitAckFails:true});await assert.rejects(f.run(),e=>e.status===503&&e.code==='RESERVATION_OUTCOME_UNKNOWN');assert.equal(f.shared.inventory['5'].reserved_quantity,4);await assert.rejects(f.run(),e=>e.status===503&&e.code==='RESERVATION_OUTCOME_UNKNOWN');assert.equal(f.shared.inventory['5'].reserved_quantity,4);assert.equal(f.events.filter(x=>x==='STOCK_WRITE:5').length,1)});
