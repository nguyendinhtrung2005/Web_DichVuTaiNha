import {HttpError,reply} from '../../shared/http.js';
import {exactBody,operationId} from '../../payment-service/src/payment-v2-domain.js';
const fail=(s,c)=>{throw new HttpError(s,c,c)};
const id=x=>{if(typeof x!=='string'||!/^[1-9]\d{0,18}$/.test(x)||BigInt(x)>9223372036854775807n)fail(400,'INVALID_PRODUCT_DELIVERY_ID');return x};
const revision=x=>{if(!Number.isSafeInteger(x)||x<1||x>=Number.MAX_SAFE_INTEGER)fail(400,'INVALID_PRODUCT_DELIVERY_REVISION');return x};
export function deliveryAssignmentInput(body){
 exactBody(body,['operationId','employeeId','expectedFulfillmentRevision','reason']);
 if(typeof body.reason!=='string'||body.reason.trim().length<3||body.reason.length>500||/[\u0000-\u001f\u007f]/.test(body.reason))fail(400,'INVALID_PRODUCT_DELIVERY_REASON');
 return{operationId:operationId(body.operationId),employeeId:id(body.employeeId),expectedFulfillmentRevision:revision(body.expectedFulfillmentRevision),reason:body.reason.trim()};
}
export function deliveryTransitionInput(body){
 exactBody(body,['operationId','expectedRevision','status']);
 if(!['ACCEPTED','IN_PROGRESS','DONE'].includes(body.status))fail(400,'INVALID_PRODUCT_DELIVERY_TRANSITION');
 return{operationId:operationId(body.operationId),expectedRevision:revision(body.expectedRevision),status:body.status};
}
export function deliveryClaimInput(body){exactBody(body,['operationId','expectedFulfillmentRevision','reason']);if(typeof body.reason!=='string'||body.reason.trim().length<3||body.reason.length>500)fail(400,'INVALID_PRODUCT_DELIVERY_REASON');return{operationId:operationId(body.operationId),expectedFulfillmentRevision:revision(body.expectedFulfillmentRevision),reason:body.reason.trim()};}
export function deliveryListInput(url){
 const allowed=['page','limit','status'];for(const key of url.searchParams.keys())if(!allowed.includes(key)||url.searchParams.getAll(key).length!==1)fail(400,'INVALID_PRODUCT_DELIVERY_FILTER');
 const integer=(name,value,max)=>{const raw=url.searchParams.get(name);if(raw===null)return value;if(!/^[1-9]\d*$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)>max)fail(400,'INVALID_PRODUCT_DELIVERY_FILTER');return Number(raw)};
 const status=url.searchParams.get('status');if(status!==null&&!['ASSIGNED','ACCEPTED','IN_PROGRESS','DONE'].includes(status))fail(400,'INVALID_PRODUCT_DELIVERY_FILTER');
 return{page:integer('page',1,10000),limit:integer('limit',20,100),...(status?{status}:{})};
}
export function createProductDeliveryRoutes(repository,request){
 if(!repository)throw Error('PRODUCT_DELIVERY_REPOSITORY_REQUIRED');
 const staff={auth:'native-staff',origins:['staff']};
 return[
  {method:'GET',path:'/api/v1/admin/product-orders/:id/delivery-context',auth:'admin',handler:async({params,principal})=>{
   id(params.id);id(principal.sub);const caps=await repository.capabilities();
   if(caps.policyStatus==='PENDING_OWNER_DECISION')return reply(caps);
   return reply({...caps,...await repository.adminContext(id(params.id),id(principal.sub))});
  }},
  {method:'GET',path:'/api/v1/admin/product-orders/:id/delivery-operations/:operationId',auth:'admin',handler:async({params,principal})=>reply(await repository.inspectAdmin(id(params.id),id(principal.sub),operationId(params.operationId)))},
  {method:'POST',path:'/api/v1/admin/product-orders/:id/delivery-assignments',auth:'admin',handler:async({params,principal,body})=>reply(await repository.assign(id(params.id),id(principal.sub),deliveryAssignmentInput(body)))},
  {method:'POST',path:'/api/v1/staff/me/product-deliveries/:id/claim',...staff,handler:async({params,principal,body})=>reply(await repository.claim(id(params.id),id(principal.sub),deliveryClaimInput(body)))},
  {method:'POST',path:'/api/v1/staff/me/product-deliveries/:id/payment',...staff,handler:async({params,principal,body})=>{exactBody(body,['operationId','amountVnd','reference','received']);const job=await repository.readStaff(id(params.id),id(principal.sub));if(!['IN_PROGRESS','DONE'].includes(job.status))fail(409,'PAYMENT_CONFIRMATION_STAGE_INVALID');await request('payment','/internal/v1/payment-ledger/product-orders/'+encodeURIComponent(job.productOrderId)+'/staff-confirm',{method:'POST',body:{actorUserId:id(principal.sub),confirmation:body}});return reply(await repository.readStaff(id(params.id),id(principal.sub)));}},
  {method:'GET',path:'/api/v1/staff/me/product-deliveries',...staff,handler:async({url,principal})=>reply(await repository.listStaff(id(principal.sub),deliveryListInput(url)))},
  {method:'GET',path:'/api/v1/staff/me/product-deliveries/:id',...staff,handler:async({params,principal})=>reply(await repository.readStaff(id(params.id),id(principal.sub)))},
  {method:'PATCH',path:'/api/v1/staff/me/product-deliveries/:id/status',...staff,handler:async({params,principal,body})=>reply(await repository.transition(id(params.id),id(principal.sub),deliveryTransitionInput(body)))},
  {method:'GET',path:'/api/v1/staff/me/product-deliveries/:id/operations/:operationId',...staff,handler:async({params,principal})=>reply(await repository.inspectAssignment(id(params.id),id(principal.sub),operationId(params.operationId)))},
 ];
}
