import test from 'node:test';
import assert from 'node:assert/strict';
import {stockItemsHash} from '../shared/product-fulfillment-runtime.js';
import {validateStockContext,createProductStockFulfillment} from '../service-service/src/product-stock-fulfillment.js';
import {createProductFulfillmentRepository} from '../order-service/src/product-fulfillment-repository.js';
import {createProductFulfillmentCoordinator} from '../order-service/src/product-fulfillment-coordinator.js';
import {ProductMemoryDatabase,seed,op} from './product-fulfillment-memory.js';
const invalid=e=>e.status===503&&e.code==='INVALID_CATALOG_DATA';
const priceCases=[['null',null],['boolean true',true],['boolean false',false],['empty string',''],['whitespace',' '],['array',[]],['object',{}],['scientific string','1e3']];
for(const [label,price]of priceCases){
 test('stock snapshot rejects '+label+' price without numeric coercion',()=>assert.throws(()=>stockItemsHash([{productId:'10',quantity:2,unitPrice:price}]),invalid));
 test('fulfillment rejects '+label+' snapshot before command or inventory mutation',async()=>{
  const db=new ProductMemoryDatabase(seed(true));db.state.items[0].unit_price=price;db.state.reservations[0].items_snapshot[0].unitPrice=price;
  const other=3000-2*Number(price);db.state.items[1].unit_price=other;db.state.reservations[0].items_snapshot[1].unitPrice=other;
  const store=createProductFulfillmentRepository(db,{enabled:true,assertSchema:async()=>{}}),stock=createProductStockFulfillment(db,{enabled:true,assertSchema:async()=>{},contextReader:(id,key)=>store.trustedContext(id,key)}),coordinator=createProductFulfillmentCoordinator({store,request:(_target,_path,{body})=>stock.apply('purchase-9',op,body.productOrderId),enabled:true});
  await assert.rejects(()=>coordinator.execute('9','3',{operationId:op,expectedRevision:1,status:'COMPLETED',reason:'Synthetic malformed price test'}),invalid);
  assert.equal(db.updates.length,0);assert.equal(db.state.commands.length,0);assert.equal(db.state.stockOperations.length,0);assert.equal(db.state.fulfillments[0].status,'PENDING');
 });
}
test('stock hash preserves valid MySQL decimal strings, JSON numbers and explicit zero price',()=>{
 const item={productId:'10',quantity:2};assert.equal(stockItemsHash([{...item,unitPrice:'1000.00'}]),stockItemsHash([{...item,unitPrice:1000}]));assert.equal(stockItemsHash([{...item,unitPrice:'0.00'}]),stockItemsHash([{...item,unitPrice:0}]));
});
for(const id of ['9223372036854775808','9999999999999999999',9007199254740992])test('stock hash rejects outside signed BIGINT or unsafe numeric id '+id,()=>assert.throws(()=>stockItemsHash([{productId:id,quantity:1,unitPrice:1000}]),invalid));
const context=()=>({version:1,state:'PENDING',productOrderId:'9',operationId:op,operationKey:'purchase-9',action:'COMPLETED',customerId:'2',reservationId:'1',actorUserId:'3',requestHash:'a'.repeat(64),itemsHash:'b'.repeat(64)});
for(const key of ['customerId','reservationId','actorUserId'])for(const value of [2,['2'],'9223372036854775808'])test('stock context rejects noncanonical '+key+' '+JSON.stringify(value),()=>{const c=context();c[key]=value;assert.throws(()=>validateStockContext(c,'9','purchase-9',op),e=>e.status===503&&e.code==='PRODUCT_FULFILLMENT_CONTEXT_INVALID')});
