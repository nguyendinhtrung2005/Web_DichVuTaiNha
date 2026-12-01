import test from'node:test';import assert from'node:assert/strict';
import{createProductRepository}from'../src/product-repository.js';
function fixture({beginFails=false,commitFails=false,rollbackFails=false,writeFails=false,readFails=false,stockMissing=false,reservedValue=0}={}){
 const events=[],row={id:'3',categoryId:'1',categoryName:'Synthetic category',name:'Synthetic product',description:'Test only',unit:'unit',price:'1000.00',status:'AVAILABLE',quantity:20,reservedQuantity:0,minStock:0,createdAt:'2026-11-30T00:00:00Z',updatedAt:'2026-11-30T00:00:00Z'};
 const connection={async beginTransaction(){events.push('BEGIN');if(beginFails)throw Error('SYNTHETIC_BEGIN_ACK_LOST')},async commit(){events.push('COMMIT');if(commitFails)throw Error('SYNTHETIC_COMMIT_ACK_LOST')},async rollback(){events.push('ROLLBACK');if(rollbackFails)throw Error('SYNTHETIC_ROLLBACK_ACK_LOST')},release(){events.push('RELEASE')},destroy(){events.push('DESTROY')},async execute(sql){const q=sql.replace(/\s+/g,' ').trim();events.push(q);
  if(/^(INSERT|UPDATE|DELETE)/.test(q)){if(writeFails)throw Object.assign(Error('SYNTHETIC_WRITE_FAILURE'),{code:'ER_SYNTHETIC'});return[{affectedRows:1,insertId:3}]}
  if(q.startsWith('SELECT id FROM product_categories'))return[[{id:'1'}]];
  if(q.startsWith('SELECT id FROM products'))return[[{id:'3'}]];
  if(q.startsWith('SELECT reserved_quantity'))return[stockMissing?[]:[{reservedQuantity:reservedValue}]];
  if(q.startsWith('SELECT p.status'))return[[{status:'AVAILABLE',reservedQuantity:reservedValue}]];
  if(q.startsWith('SELECT p.id, i.quantity'))return[[{id:'3',quantity:20,reservedQuantity:reservedValue}]];
  if(q.includes('p.category_id AS categoryId')){if(readFails)throw Error('SYNTHETIC_READBACK_FAILURE');return[[row]]}
  if(q.includes('FROM product_images'))return[[]];throw Error('UNEXPECTED_SQL_DOUBLE');
 }};const repo=createProductRepository({getConnection:async()=>connection});return{repo,events};
}
const input={categoryId:'1',name:'Synthetic product',description:'Test only',unit:'unit',price:1000,status:'AVAILABLE',inventory:{quantity:20,minStock:0},images:[]};
const commands={save:f=>f.repo.saveProduct(input,'3'),inventory:f=>f.repo.updateInventory('3',{quantity:20,minStock:0}),status:f=>f.repo.updateStatus('3','INACTIVE'),delete:f=>f.repo.deleteProduct('3')};
const uncertain=e=>e.statusCode===503&&e.code==='PRODUCT_CATALOG_OUTCOME_UNKNOWN';
for(const[name,invoke]of Object.entries(commands)){
 test(name+' discards connection on unacknowledged BEGIN without running writes',async()=>{const f=fixture({beginFails:true});await assert.rejects(()=>invoke(f),uncertain);assert.equal(f.events.filter(x=>/^(INSERT|UPDATE|DELETE)/.test(x)).length,0);assert.equal(f.events.includes('DESTROY'),true);assert.equal(f.events.includes('RELEASE'),false)});
 test(name+' never rolls back/reuses connection after unknown COMMIT',async()=>{const f=fixture({commitFails:true});await assert.rejects(()=>invoke(f),uncertain);assert.equal(f.events.filter(x=>x==='COMMIT').length,1);assert.equal(f.events.includes('ROLLBACK'),false);assert.equal(f.events.includes('DESTROY'),true);assert.equal(f.events.includes('RELEASE'),false)});
 test(name+' discards connection after failed rollback instead of pooling it',async()=>{const f=fixture({writeFails:true,rollbackFails:true});await assert.rejects(()=>invoke(f),uncertain);assert.equal(f.events.includes('DESTROY'),true);assert.equal(f.events.includes('RELEASE'),false)});
 test(name+' preserves acknowledged business failure after a successful rollback',async()=>{const f=fixture({writeFails:true});await assert.rejects(()=>invoke(f),e=>e.code==='ER_SYNTHETIC');assert.equal(f.events.includes('ROLLBACK'),true);assert.equal(f.events.includes('RELEASE'),true);assert.equal(f.events.includes('DESTROY'),false)});
 test(name+' returns only after acknowledged commit and releases exactly once',async()=>{const f=fixture();assert.ok(await invoke(f));assert.equal(f.events.filter(x=>x==='COMMIT').length,1);assert.equal(f.events.filter(x=>x==='RELEASE').length,1);assert.equal(f.events.includes('ROLLBACK'),false)});
 if(name!=='delete')test(name+' reads response before COMMIT so read failure can still rollback',async()=>{const f=fixture({readFails:true});await assert.rejects(()=>invoke(f),/SYNTHETIC_READBACK_FAILURE/);assert.equal(f.events.includes('COMMIT'),false);assert.equal(f.events.includes('ROLLBACK'),true);assert.equal(f.events.includes('RELEASE'),true)});
}

test('save cannot claim success when the existing product has no inventory row',async()=>{const f=fixture({stockMissing:true});await assert.rejects(()=>f.repo.saveProduct(input,'3'),e=>e.statusCode===503&&e.code==='PRODUCT_INVENTORY_DATA_INVALID');assert.equal(f.events.some(x=>/^(INSERT|UPDATE|DELETE)/.test(x)),false);assert.equal(f.events.includes('COMMIT'),false)});
for(const value of [null,-1,1.5,'',false])for(const[name,invoke]of Object.entries(commands))test(name+' rejects corrupt reserved quantity '+JSON.stringify(value)+' before mutation',async()=>{const f=fixture({reservedValue:value});await assert.rejects(()=>invoke(f),e=>e.statusCode===503&&e.code==='PRODUCT_INVENTORY_DATA_INVALID');assert.equal(f.events.some(x=>/^(INSERT|UPDATE|DELETE)/.test(x)),false);assert.equal(f.events.includes('COMMIT'),false)});
