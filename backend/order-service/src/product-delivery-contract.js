// Proposed Staff delivery contract only. Not wired to routes/config or database mutations.
// Call only with authenticated, transaction-locked server context after schema review.
import{createHash}from'node:crypto';
import{HttpError}from'../../shared/http.js';
import{exactBody,operationId}from'../../payment-service/src/payment-v2-domain.js';
import{planProductFulfillment,requireProductDeliveryReceipt}from'./product-fulfillment-policy.js';
const fail=(status,code)=>{throw new HttpError(status,code,code)};
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const positive=v=>typeof v==='string'&&/^[1-9]\d{0,18}$/.test(v)&&BigInt(v)<=9223372036854775807n;
const rev=v=>Number.isSafeInteger(v)&&v>=1&&v<Number.MAX_SAFE_INTEGER;
function storedRevision(value,zero=false){const n=typeof value==='string'&&/^(?:0|[1-9][0-9]{0,15})$/.test(value)?Number(value):value;if(!Number.isSafeInteger(n)||n<(zero?0:1)||typeof value==='string'&&String(n)!==value)fail(503,'PRODUCT_DELIVERY_CONTEXT_INVALID');return n;}
const staffRoles=['EMPLOYEE','STAFF'];
export const productDeliveryStates=Object.freeze(['ASSIGNED','ACCEPTED','IN_PROGRESS','DONE']);
export function productDeliveryMode({schemaState,policy,orderId}){
 if(!positive(orderId)||!['APPLIED','NOT_APPLIED'].includes(schemaState))fail(503,'PRODUCT_DELIVERY_POLICY_NOT_PROVEN');
 if(policy==null)return Object.freeze({required:false,contractVersion:null});
 if(schemaState!=='APPLIED'||!record(policy)||String(policy.product_order_id)!==orderId||policy.contract_version!==1)fail(503,'PRODUCT_DELIVERY_POLICY_NOT_PROVEN');
 return Object.freeze({required:true,contractVersion:1});
}
function actor(context,roles){const a=context?.actor;if(!record(a)||!positive(a.id)||a.status!=='ACTIVE'||!roles.includes(a.role))fail(403,'PRODUCT_DELIVERY_FORBIDDEN');return a}
function orderReady(c){
 if(!record(c.order)||!positive(c.order.id)||!record(c.fulfillment)||String(c.fulfillment.product_order_id)!==c.order.id||storedRevision(c.fulfillment.revision)<1)fail(503,'PRODUCT_DELIVERY_CONTEXT_INVALID');
 if(c.order.status!=='PENDING'||c.fulfillment.status!=='PENDING'||c.fulfillment.active_operation_id!=null)fail(409,'PRODUCT_DELIVERY_ORDER_FENCED');
 const mode=productDeliveryMode({schemaState:c.schemaState,policy:c.policy,orderId:c.order.id});if(!mode.required)fail(409,'PRODUCT_DELIVERY_NOT_REQUIRED');return mode;
}
function verified(e){
 if(!record(e)||!positive(e.id)||!positive(e.userId)||e.status!=='ACTIVE'||e.userStatus!=='ACTIVE'||!staffRoles.includes(e.userRole)||e.verificationStatus!=='VERIFIED')fail(403,'STAFF_VERIFICATION_REQUIRED');
 return e;
}
function reason(value){if(typeof value!=='string'||value.trim().length<3||value.length>500||/[\u0000-\u001f\u007f]/.test(value))fail(400,'INVALID_PRODUCT_DELIVERY_REASON');return value.trim()}
function decision(c,a,input,action,status,expectedRevision,paymentReceiptId=null){return Object.freeze({operationId:operationId(input.operationId),productOrderId:c.order.id,assignmentId:c.assignment?.id??null,employeeId:c.assignment?.employee_id??c.employee?.id??null,actorUserId:a.id,actorRole:a.role,action,status,expectedRevision,resultRevision:expectedRevision+1,paymentReceiptId})}
export function planProductDeliveryAssignment(c,input){
 const a=actor(c,['ADMIN','EMPLOYEE','STAFF']);exactBody(input,['operationId','employeeId','expectedFulfillmentRevision','reason']);orderReady(c);
 if(!Number.isSafeInteger(input.expectedFulfillmentRevision)||input.expectedFulfillmentRevision<1)fail(400,'INVALID_PRODUCT_DELIVERY_REVISION');
 if(input.expectedFulfillmentRevision!==storedRevision(c.fulfillment.revision))fail(409,'PRODUCT_FULFILLMENT_STALE_VERSION');
 const e=verified(c.employee);if(input.employeeId!==e.id)fail(422,'DELIVERY_EMPLOYEE_UNAVAILABLE');if(a.role!=='ADMIN'&&e.userId!==a.id)fail(403,'PRODUCT_DELIVERY_FORBIDDEN');
 if(c.assignment!=null)fail(409,'PRODUCT_DELIVERY_ALREADY_ASSIGNED');
 return Object.freeze({...decision(c,a,input,'ASSIGN','ASSIGNED',0),reason:reason(input.reason)});
}
export function planProductDeliveryTransition(c,input){
 const a=actor(c,staffRoles);exactBody(input,['operationId','expectedRevision','status']);orderReady(c);const e=verified(c.employee),x=c.assignment;
 if(!record(x)||!positive(x.id)||String(x.product_order_id)!==c.order.id||String(x.employee_id)!==e.id||e.userId!==a.id)fail(404,'PRODUCT_DELIVERY_NOT_FOUND');
 if(x.voided_at!=null)fail(409,'PRODUCT_DELIVERY_VOIDED');
 if(!rev(input.expectedRevision))fail(400,'INVALID_PRODUCT_DELIVERY_REVISION');
 if(input.expectedRevision!==storedRevision(x.revision))fail(409,'PRODUCT_DELIVERY_STALE_VERSION');
 const next={ASSIGNED:'ACCEPTED',ACCEPTED:'IN_PROGRESS',IN_PROGRESS:'DONE'};
 if(next[x.status]!==input.status)fail(409,'INVALID_PRODUCT_DELIVERY_TRANSITION');
 const action={ACCEPTED:'ACCEPT',IN_PROGRESS:'START',DONE:'DONE'}[input.status];
 const receiptId=input.status==='DONE'?requireProductDeliveryReceipt(c.order,c.payment):null;
 return decision(c,a,input,action,input.status,input.expectedRevision,receiptId);
}
export function planProductDeliveryVoid(c,input){
 const a=actor(c,['ADMIN']);exactBody(input,['operationId','reason']);orderReady(c);const why=reason(input.reason);
 // Runs inside the same Order transaction as cancellation, before any stock release.
 planProductFulfillment(c,{operationId:input.operationId,expectedRevision:storedRevision(c.fulfillment.revision),reason:why,status:'CANCELLED'},{enabled:true});
 if(c.assignment==null)return Object.freeze({voidRequired:false});
 const x=c.assignment;if(String(x.product_order_id)!==c.order.id||!positive(x.id)||!rev(storedRevision(x.revision)))fail(503,'PRODUCT_DELIVERY_CONTEXT_INVALID');
 if(x.voided_at!=null||!['ASSIGNED','ACCEPTED'].includes(x.status))fail(409,'PRODUCT_DELIVERY_CANCELLATION_REQUIRES_REVIEW');
 return Object.freeze({...decision(c,a,input,'VOID',x.status,storedRevision(x.revision)),reason:why,voidRequired:true});
}
export function requireProductDeliveryDone(c,receiptId){
 actor(c,['ADMIN','CUSTOMER']);if(c.actor.role==='CUSTOMER'&&String(c.actor.id)!==String(c.order?.customer_id))fail(403,'PRODUCT_DELIVERY_FORBIDDEN');const mode=productDeliveryMode({schemaState:c.schemaState,policy:c.policy,orderId:c.order?.id});if(!mode.required)return mode;
 const x=c.assignment,r=c.deliveryReceipt;if(!record(x)||String(x.product_order_id)!==c.order.id||x.status!=='DONE'||x.voided_at!=null||x.delivered_at==null)fail(409,'PRODUCT_DELIVERY_NOT_DONE');
 let data;try{data=typeof r?.result_json==='string'?JSON.parse(r.result_json):r?.result_json}catch{fail(503,'PRODUCT_DELIVERY_EVIDENCE_INVALID')}
 const hash=Buffer.isBuffer(r?.request_hash)?r.request_hash.toString('hex'):r?.request_hash;
 const validOperation=typeof r?.operation_id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(r.operation_id);
 if(!record(r)||!record(data)||!validOperation||!/^[a-f0-9]{64}$/.test(hash??'')||!/^[a-f0-9]{32}$/.test(receiptId??'')
  ||!positive(x.id)||storedRevision(x.revision)<1||storedRevision(r.expected_revision,true)<0||storedRevision(r.result_revision)<1
  ||String(x.employee_id)!==c.employee?.id||r.action!=='DONE'||!staffRoles.includes(r.actor_role)||!positive(c.employee?.userId)
  ||r.actor_user_id!==c.employee.userId||String(r.product_order_id)!==c.order.id||String(r.assignment_id)!==x.id
  ||r.payment_confirmation_id!==receiptId||r.result_status!=='DONE'||storedRevision(r.result_revision)!==storedRevision(x.revision)
  ||storedRevision(r.expected_revision,true)+1!==storedRevision(r.result_revision)||data.operationId!==r.operation_id||data.assignmentId!==x.id
  ||data.productOrderId!==c.order.id||data.status!=='DONE'||data.revision!==storedRevision(x.revision))fail(503,'PRODUCT_DELIVERY_EVIDENCE_INVALID');
 const expectedHash=productDeliveryRequestHash({actorId:c.employee.userId,orderId:c.order.id,assignmentId:x.id,action:'DONE',input:{operationId:r.operation_id,expectedRevision:storedRevision(r.expected_revision,true),status:'DONE'}});
 if(hash!==expectedHash)fail(503,'PRODUCT_DELIVERY_EVIDENCE_INVALID');
 return Object.freeze({required:true,contractVersion:1,assignmentId:x.id,deliveryOperationId:r.operation_id});
}
export function productDeliveryRequestHash({actorId,orderId,assignmentId=null,action,input}){
 if(!positive(actorId)||!positive(orderId)||assignmentId!==null&&!positive(assignmentId)||!['ASSIGN','ACCEPT','START','DONE','VOID'].includes(action)||!record(input))fail(400,'INVALID_PRODUCT_DELIVERY_COMMAND');
 exactBody(input,action==='ASSIGN'?['operationId','employeeId','expectedFulfillmentRevision','reason']:action==='VOID'?['operationId','reason']:['operationId','expectedRevision','status']);
 const canonical={...input,operationId:operationId(input.operationId),...(Object.hasOwn(input,'reason')?{reason:reason(input.reason)}:{})};
 const normalized=Object.keys(canonical).sort().map(k=>[k,canonical[k]]);
 return createHash('sha256').update(JSON.stringify({version:1,actorId,orderId,assignmentId,action,input:normalized})).digest('hex');
}
