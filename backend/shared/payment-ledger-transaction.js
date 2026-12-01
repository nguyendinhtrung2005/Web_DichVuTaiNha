import {randomUUID} from 'node:crypto';
import {paymentLedgerPresent,assertPaymentSchema} from '../payment-service/src/payment-v2-schema.js';
import {fail,publicIntent,amountVnd} from '../payment-service/src/payment-v2-domain.js';
const identifier=()=>randomUUID().replaceAll('-','');
export async function appendPaymentAudit(c,intentId,key,actor,event,detail){await c.execute('INSERT INTO payment_audit(intent_id,operation_key,actor_user_id,event_type,detail) VALUES(?,?,?,?,?)',[intentId,key,actor,event,JSON.stringify(detail)]);}
export async function ensureRefundObligation(c,intent,receipt,reason){
 if(!receipt||String(receipt.intent_id)!==String(intent.id))fail(503,'PAYMENT_DATA_INVALID');
 amountVnd(String(receipt.amount_vnd));
 const[prior]=await c.execute('SELECT * FROM refund_obligations WHERE confirmation_id=? FOR UPDATE',[receipt.id]);
 if(prior.length){if(String(prior[0].amount_vnd)!==String(receipt.amount_vnd)||String(prior[0].intent_id)!==String(intent.id))fail(503,'PAYMENT_DATA_INVALID');return prior[0];}
 const row={id:identifier(),intent_id:intent.id,confirmation_id:receipt.id,amount_vnd:String(receipt.amount_vnd),refunded_vnd:'0',status:'REFUND_REQUIRED',reason};
 await c.execute('INSERT INTO refund_obligations(id,intent_id,confirmation_id,amount_vnd,reason) VALUES(?,?,?,?,?)',[row.id,row.intent_id,row.confirmation_id,row.amount_vnd,row.reason]);
 await appendPaymentAudit(c,intent.id,'refund-required:'+receipt.id,null,'REFUND_REQUIRED',{receiptId:receipt.id,amountVnd:row.amount_vnd,reason});return row;
}
export async function paymentReviewRequired(c,intentId){const[rows]=await c.execute("SELECT id FROM payment_audit WHERE intent_id=? AND event_type='PROVIDER_STATUS_CONFLICT' LIMIT 1",[intentId]);return rows.length>0;}
/** Caller must hold the authoritative order row lock before mutation. No independent commit. */
export async function protectOrderPayment(c,kind,orderId,{cancel=false,mutate=false}={}){
 if(!await paymentLedgerPresent(c))return;
 await assertPaymentSchema(c);
 const column=kind==='booking'?'booking_id':'product_order_id';
 const[rows]=await c.execute('SELECT * FROM payment_intents WHERE '+column+'=?'+(mutate?' FOR UPDATE':''),[String(orderId)]);
 if(!rows.length)return;const intent=rows[0];publicIntent(intent);
 if(await paymentReviewRequired(c,intent.id))fail(409,'PAYMENT_RECONCILIATION_REQUIRED','Khoản thu có thông báo bất nhất từ provider; cần quản trị viên đối soát trước khi thay đổi đơn.');
 const[receipts]=await c.execute('SELECT * FROM payment_confirmations WHERE intent_id=? ORDER BY id'+(mutate?' FOR UPDATE':''),[intent.id]);
 const sum=receipts.reduce((a,v)=>{if(!/^\d+$/.test(String(v.amount_vnd))||BigInt(v.amount_vnd)<=0n)fail(503,'PAYMENT_DATA_INVALID');return a+BigInt(v.amount_vnd);},0n);
 if(sum!==BigInt(intent.received_vnd))fail(503,'PAYMENT_DATA_INVALID');
 if(!cancel&&(sum>0n||intent.method!=='CASH'))fail(409,'PAYMENT_CHANGE_POLICY_REQUIRED','Đơn có thanh toán cần đối soát trước khi thay đổi lịch hoặc nhân viên.');
 if(!cancel||!mutate)return;
 for(const receipt of receipts)await ensureRefundObligation(c,intent,receipt,'ORDER_CANCELLED');
 // Preserve confirmed receipts/PAID and refund liability; cancel only an unpaid intent.
 if(sum===0n&&intent.status!=='CANCELLED'){
  await c.execute("UPDATE payment_intents SET status='CANCELLED' WHERE id=?",[intent.id]);
  await appendPaymentAudit(c,intent.id,'order-cancelled',null,'ORDER_CANCELLED_UNPAID',{orderType:kind,orderId:String(orderId)});
 }
}
