// Failure-path repository doubles; no MySQL connection or stock writes are performed.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRepository as catalogRepository } from '../service-service/src/repository.js'
import { createRepository as orderRepository } from '../order-service/src/repository.portal.js'
function fixture(kind, rollbackFails) {
  const log=[],original=Object.assign(new Error('Synthetic product read failure'),{code:'SYNTHETIC_READ_FAILURE'})
  const connection={async execute(sql){log.push(sql);if(sql.includes('GET_LOCK'))return[[{acquired:1}]];if(sql.includes('RELEASE_LOCK'))return[[{released:1}]];throw original},async beginTransaction(){log.push('BEGIN')},async rollback(){log.push('ROLLBACK');if(rollbackFails)throw Error('Synthetic rollback uncertainty')},release(){log.push('RELEASE')},destroy(){log.push('DESTROY')}}
  const pool={async execute(sql,args){assert.match(sql,/information_schema/);return[[{present:kind.includes('order')?args.length-1:2}]]},async getConnection(){return connection}}
  return {log,original,run(){if(kind==='reserve')return catalogRepository(pool).reserveProducts({operationKey:'purchase-1',customerId:'2',items:[{productId:'3',quantity:1,expectedUnitPrice:125000}]});if(kind==='release')return catalogRepository(pool).releaseReservation('purchase-1');const repo=orderRepository(pool);if(kind==='complete-order')return repo.completeProductOrder('2','1',{});if(kind==='fail-order')return repo.failProductOrder('2','1','SYNTHETIC_FAILURE');if(kind==='retry-order')return repo.retryProductOrder('2','1');if(kind==='wrapped-complete-order')return repo.withProductOrderOperation('2','1',connection=>repo.completeProductOrder('2','1',{},connection));if(kind==='wrapped-fail-order')return repo.withProductOrderOperation('2','1',connection=>repo.failProductOrder('2','1','SYNTHETIC_FAILURE',connection));return repo.createProductOrder('2',{requestKey:'synthetic-key',items:[{productId:'3',quantity:1,expectedUnitPrice:125000}],contact:{name:'Synthetic QA',phone:'0391234567',address:'Synthetic address'}})}}
}
for(const kind of ['reserve','release','create-order']) {
  test(kind+': confirmed rollback preserves original error and returns the connection after unlocking',async()=>{const f=fixture(kind,false);await assert.rejects(f.run(),e=>e===f.original);assert.equal(f.log.filter(x=>x==='ROLLBACK').length,1);assert.equal(f.log.filter(x=>x==='RELEASE').length,1);assert.equal(f.log.includes('DESTROY'),false);assert.equal(f.log.filter(x=>x.includes('RELEASE_LOCK')).length,1)})
  test(kind+': failed rollback discards uncertain connection without more SQL or pool reuse',async()=>{const f=fixture(kind,true);await assert.rejects(f.run(),e=>e===f.original);const after=f.log.slice(f.log.indexOf('ROLLBACK')+1);assert.deepEqual(after,['DESTROY']);assert.equal(f.log.includes('RELEASE'),false);assert.equal(f.log.filter(x=>x==='DESTROY').length,1)})
}

test('create-order: a duplicate INSERT error never retries SELECT on a connection whose rollback failed',async()=>{const f=fixture('create-order',true);f.original.code='ER_DUP_ENTRY';await assert.rejects(f.run(),e=>e===f.original);assert.deepEqual(f.log.slice(f.log.indexOf('ROLLBACK')+1),['DESTROY'])})

for(const kind of ['complete-order','fail-order','retry-order','wrapped-complete-order','wrapped-fail-order'])for(const failed of [false,true])test(kind+': '+(failed?'discard failed rollback before outer lock release':'release only after confirmed rollback'),async()=>{const f=fixture(kind,failed);await assert.rejects(f.run(),e=>e===f.original);const after=f.log.slice(f.log.indexOf('ROLLBACK')+1);if(failed)assert.deepEqual(after,['DESTROY']);else{assert.equal(after.at(-1),'RELEASE');assert.equal(after.includes('DESTROY'),false);assert.equal(after.filter(x=>x.includes('RELEASE_LOCK')).length,kind.startsWith('wrapped')?1:0)}})

test('fulfillment reserve uses read-only catalog locks and writes the reservation exactly once under minimal QA grants',async()=>{
  const log=[];let reserved=0,receipt=null,inserted=0;
  const connection={
    async execute(sql,args=[]){
      log.push(sql);
      if(sql.includes('GET_LOCK'))return[[{acquired:1}]];
      if(sql.includes('RELEASE_LOCK'))return[[{released:1}]];
      if(sql.includes('FROM product_stock_reservations'))return[receipt?[receipt]:[]];
      if(sql.includes('FROM products p')){
        // QA has SELECT on product metadata, UPDATE only on inventory.
        assert.match(sql,/FOR SHARE OF p, pc FOR UPDATE OF inv$/);
        assert.doesNotMatch(sql,/FOR UPDATE OF (?:p|pc)(?:\b|,)/);
        return[[{id:5,category_id:1,name:'QA product',description:null,unit:'item',price:1000,
          product_status:'AVAILABLE',category_active:1,quantity:20,reserved_quantity:reserved}]];
      }
      if(sql.startsWith('UPDATE product_inventory')){
        assert.equal(args[1],'5');assert.equal(args[0],2);
        reserved+=args[0];return[{affectedRows:1}];
      }
      if(sql.includes('INSERT INTO product_stock_reservations')){
        inserted++;receipt={id:81,operation_key:args[0],customer_id:args[1],request_hash:args[2],
          items_snapshot:args[3],total_amount:args[4],status:'RESERVED'};
        return[{insertId:81,affectedRows:1}];
      }
      throw Error('UNEXPECTED_TEST_SQL');
    },
    async beginTransaction(){log.push('BEGIN')},async commit(){log.push('COMMIT')},
    async rollback(){log.push('ROLLBACK')},release(){log.push('RELEASE')},destroy(){log.push('DESTROY')}
  };
  const pool={async execute(sql){assert.match(sql,/information_schema/);return[[{present:2}]]},
    async getConnection(){return connection}};
  const repo=catalogRepository(pool,{productFulfillmentEnabled:true});
  const command={operationKey:'qa-restricted-reserve',customerId:'2',items:[{productId:'5',quantity:2,expectedUnitPrice:1000}]};
  const first=await repo.reserveProducts(command),replay=await repo.reserveProducts(command);
  assert.equal(first.id,'81');assert.deepEqual(replay,first);
  assert.equal(reserved,2);assert.equal(inserted,1);
  assert.equal(log.filter(sql=>sql==='COMMIT').length,2);
  assert.equal(log.includes('ROLLBACK'),false);assert.equal(log.includes('DESTROY'),false);
});
