// Approved phase-one policy, used by the authenticated durable command coordinator; default OFF.
// Context must come from authenticated server readers inside the future durable command flow.
// This module does not query/mutate DB, enable a flag, move stock, collect/refund money or replace receipts.
import {HttpError} from '../../shared/http.js';
import {amountVnd,publicIntent,exactBody,operationId,confirmationInput} from '../../payment-service/src/payment-v2-domain.js';
const fail=(status,code)=>{throw new HttpError(status,code,code)};
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const positiveId=x=>typeof x==='string'&&/^[1-9]\d{0,18}$/.test(x)&&BigInt(x)<=9223372036854775807n;
const utc=x=>x instanceof Date?Number.isFinite(x.getTime()):typeof x==='string'&&/Z$/.test(x)&&Number.isFinite(Date.parse(x));
const paymentGuard=()=>fail(409,'PRODUCT_FULFILLMENT_PAYMENT_POLICY_REQUIRED');
function paymentEvidence(context){
 const p=context.payment;
 if(!record(p)||!record(p.intent)||!['confirmations','attempts','refunds','audit'].every(k=>Array.isArray(p[k])))paymentGuard();
 if(!['confirmations','attempts','refunds','audit'].every(k=>p[k].every(record)))paymentGuard();
 const intent=publicIntent(p.intent),order=context.order;
 if(order.payment_choice!==undefined&&order.payment_choice!==intent.method)paymentGuard();
 if(intent.orderType!=='product'||intent.orderId!==order.id||intent.customerId!==order.customer_id||intent.amountVnd!==amountVnd(order.total_amount))paymentGuard();
 if(p.refunds.length||p.audit.some(a=>String(a.intent_id)!==intent.id||['PROVIDER_STATUS_CONFLICT','PROVIDER_RECEIPT_REVIEW','RECONCILIATION_UNRESOLVED','REFUND_REQUIRED'].includes(a.event_type)))fail(409,'PAYMENT_RECONCILIATION_REQUIRED');
 return{...p,value:intent};
}
function receiptForDelivery(p){
 if(p.value.status!=='PAID'||p.value.receivedVnd!==p.value.amountVnd||p.confirmations.length!==1)paymentGuard();
 const r=p.confirmations[0],method=p.value.method,online=method==='VNPAY';
 if(!record(r)||!/^[a-f0-9]{32}$/.test(r.id??'')||r.intent_id!==p.value.id||r.method!==method||r.environment!==p.value.environment||String(r.amount_vnd)!==p.value.amountVnd||!utc(r.confirmed_at)||typeof r.reference!=='string'||!r.reference.trim()||r.reference.length>100||!/^[a-f0-9]{64}$/.test(r.evidence_hash??''))paymentGuard();
 const staffManual=online&&r.attempt_id===null;
 if(online&&!staffManual){
  const a=p.attempts.find(a=>a.id===r.attempt_id);
  if(r.actor_user_id!==null||!a||a.intent_id!==p.value.id||a.status!=='SUCCEEDED'||String(a.amount_vnd)!==p.value.amountVnd||a.currency!=='VND'||a.response_code!=='00'||a.transaction_status!=='00'||!/^[a-f0-9]{64}$/.test(a.callback_digest??'')||typeof a.provider_reference!=='string'||!a.provider_reference||r.reference!==a.provider_reference||p.attempts.some(x=>x.id!==a.id&&['PENDING','EXPIRED','REVIEW_REQUIRED'].includes(x.status)))paymentGuard();
 }else if(!positiveId(String(r.actor_user_id))||r.attempt_id!==null||!r.operation_id||!staffManual&&p.attempts.length)paymentGuard();
 if(!online||staffManual){try{const normalized=confirmationInput({operationId:r.operation_id,amountVnd:String(r.amount_vnd),reference:r.reference,received:true});if(normalized.reference!==r.reference)paymentGuard()}catch{paymentGuard()}}
 const event=online&&!staffManual?'PROVIDER_RECEIPT_CONFIRMED':'MANUAL_RECEIPT_CONFIRMED';
 const matching=p.audit.some(a=>{let d;try{d=typeof a.detail==='string'?JSON.parse(a.detail):a.detail}catch{return false}return a.event_type===event&&a.intent_id===p.value.id&&String(a.actor_user_id)===String(r.actor_user_id)&&record(d)&&d.receiptId===r.id&&String(d.amountVnd)===p.value.amountVnd&&(online&&!staffManual?d.attemptId===r.attempt_id:d.method===method)});
 if(!matching)paymentGuard();return r.id;
}
/** Only a transaction coordinator may use this decision after receipt replay/locks/schema checks. */
export function planProductFulfillment(context,body,{enabled=false}={}){
 if(!record(context?.actor)||!['ADMIN','CUSTOMER'].includes(context.actor.role)||context.actor.status!=='ACTIVE'||!positiveId(context.actor.id))fail(403,'PRODUCT_FULFILLMENT_FORBIDDEN');
 if(!enabled)fail(409,'PRODUCT_FULFILLMENT_POLICY_REQUIRED');
 exactBody(body,['operationId','expectedRevision','reason','status']);const op=operationId(body.operationId);
 if(!['COMPLETED','CANCELLED'].includes(body.status)||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<1||typeof body.reason!=='string'||body.reason.trim().length<3||body.reason.length>500)fail(400,'INVALID_PRODUCT_FULFILLMENT_COMMAND');
 const o=context.order,f=context.fulfillment;
 if(!record(o)||!positiveId(o.id)||!positiveId(o.customer_id))fail(503,'PRODUCT_ORDER_DATA_INVALID');
 if(context.actor.role==='CUSTOMER'&&(body.status!=='COMPLETED'||String(context.actor.id)!==String(o.customer_id)))fail(403,'PRODUCT_FULFILLMENT_FORBIDDEN');
 if(!record(f))fail(409,'PRODUCT_FULFILLMENT_POLICY_REQUIRED'); // Never infer a legacy projection.
 if(String(f.product_order_id)!==o.id||!Number.isSafeInteger(f.revision)||f.revision<1)fail(503,'PRODUCT_FULFILLMENT_DATA_INVALID');
 if(o.status!=='PENDING')fail(409,'PRODUCT_ORDER_NOT_READY');
 if(f.status!=='PENDING'||f.completed_at!=null||f.cancelled_at!=null)fail(409,'PRODUCT_FULFILLMENT_TERMINAL');
 if(f.active_operation_id!=null)fail(409,'PRODUCT_FULFILLMENT_RECOVERY_REQUIRED');
 if(f.revision!==body.expectedRevision)fail(409,'PRODUCT_FULFILLMENT_STALE_VERSION');
 const p=paymentEvidence(context);let receiptId=null;
 if(body.status==='CANCELLED'){
  // Absence of a receipt or payment_method=CASH is not proof of unpaid state.
  if(p.value.status!=='UNPAID'||p.value.receivedVnd!=='0'||p.confirmations.length||p.attempts.length)paymentGuard();
 }else receiptId=receiptForDelivery(p);
 return Object.freeze({productOrderId:o.id,customerId:o.customer_id,operationId:op,expectedRevision:f.revision,targetStatus:body.status,stockAction:body.status==='COMPLETED'?'CONSUME':'RELEASE',paymentReceiptId:receiptId,amountVnd:p.value.amountVnd});
}

// Pure evidence reader for the proposed Staff contract; it grants no role or write permission.
export function requireProductDeliveryReceipt(order,payment){
 if(!record(order)||!positiveId(order.id)||!positiveId(order.customer_id))paymentGuard();
 return receiptForDelivery(paymentEvidence({order,payment}));
}
