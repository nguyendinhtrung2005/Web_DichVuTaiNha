import {createHash} from 'node:crypto';
import {HttpError} from '../../shared/http.js';
export const methods=['CASH','BANK_TRANSFER','VNPAY'];
export const ledgerTables=['payment_intents','payment_attempts','payment_confirmations','payment_audit','refund_obligations','refund_transactions'];
export const fail=(status,code,message)=>{throw new HttpError(status,code,message||code);};
export function amountVnd(value){
 const s=typeof value==='number'&&Number.isSafeInteger(value)?String(value):value;
 if(typeof s!=='string'||!/^\d{1,10}(?:\.00)?$/.test(s))fail(422,'PAYMENT_AMOUNT_UNSUPPORTED','Số tiền phải là số nguyên VNĐ hợp lệ.');
 const n=BigInt(s.replace(/\.00$/,''));if(n<=0n||n>9999999999n)fail(422,'PAYMENT_AMOUNT_UNSUPPORTED','Số tiền nằm ngoài giới hạn thanh toán.');return n.toString();
}
export function paymentId(value){if(typeof value!=='string'||!(/^[1-9]\d{0,18}$/.test(value)||/^[a-f0-9]{32}$/.test(value)))fail(400,'INVALID_PAYMENT_ID','Mã thanh toán không hợp lệ.');return value;}
export function orderKind(value){if(!['booking','product'].includes(value))fail(400,'INVALID_ORDER_KIND','Loại đơn không hợp lệ.');return value;}
export function operationId(value){if(typeof value!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value))fail(400,'INVALID_OPERATION_ID','Mã yêu cầu không hợp lệ.');return value.toLowerCase();}
export function exactBody(body,keys){if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!keys.includes(k))||keys.some(k=>!Object.hasOwn(body,k)))fail(400,'INVALID_INPUT','Thông tin yêu cầu thanh toán không hợp lệ.');return body;}
export function initiateInput(body){exactBody(body,['method','operationId']);if(!methods.includes(body.method))fail(400,'INVALID_PAYMENT_METHOD','Phương thức thanh toán không hợp lệ.');return{method:body.method,operationId:operationId(body.operationId)};}
export function confirmationInput(body){
 exactBody(body,['operationId','amountVnd','reference','received']);if(body.received!==true)fail(400,'RECEIPT_ACKNOWLEDGEMENT_REQUIRED','Chỉ xác nhận sau khi đã thực tế nhận tiền.');
 if(typeof body.reference!=='string'||!(/^[A-Za-z0-9][A-Za-z0-9._/-]{5,99}$/).test(body.reference))fail(400,'PAYMENT_REFERENCE_REQUIRED','Nhập mã phiếu thu hoặc mã giao dịch hợp lệ.');
 return{operationId:operationId(body.operationId),amountVnd:amountVnd(body.amountVnd),reference:body.reference.toUpperCase(),received:true};
}
export const requestHash=input=>createHash('sha256').update(JSON.stringify(input)).digest('hex');
export const paymentBindingHash=({kind,orderId,actor,method},bankFingerprint)=>requestHash({kind,orderId,actor,method,...(method==='BANK_TRANSFER'?{bankFingerprint}:{})});
export function payableOrder(kind,row){
 if(!row)fail(404,'PAYMENT_ORDER_NOT_FOUND','Không tìm thấy đơn của tài khoản này.');
 const allowed=kind==='booking'?['PENDING','CONFIRMED','IN_PROGRESS','COMPLETED']:['PENDING'];
 if(!allowed.includes(row.status))fail(409,'ORDER_NOT_PAYABLE','Trạng thái đơn chưa cho phép thanh toán.');
 return amountVnd(row.total_amount);
}
export function publicIntent(row,{refund=null,confirmation=null}={}){
 if(!row||!methods.includes(row.method)||!['UNPAID','PENDING','PAID','REVIEW_REQUIRED','CANCELLED'].includes(row.status)||row.currency!=='VND'||!['QA','SANDBOX'].includes(row.environment)||(row.booking_id==null)===(row.product_order_id==null)||!/^\d{1,19}$/.test(String(row.received_vnd))||!/^\d{1,10}$/.test(String(row.paid_vnd)))fail(503,'PAYMENT_DATA_INVALID');
 const amount=amountVnd(String(row.amount_vnd)),paid=BigInt(row.paid_vnd),received=BigInt(row.received_vnd);
 if(received<paid||![0n,BigInt(amount)].includes(paid)||(row.status==='PAID')!==(row.paid_at!=null)||(row.paid_at!=null&&!Number.isFinite(new Date(row.paid_at).getTime()))||(row.status==='PAID'&&paid!==BigInt(amount))||(row.status!=='PAID'&&paid!==0n)||(row.method==='VNPAY')!==(row.environment==='SANDBOX')||!Number.isFinite(new Date(row.created_at).getTime()))fail(503,'PAYMENT_DATA_INVALID');
 return{id:String(row.id),orderType:row.booking_id!=null?'booking':'product',orderId:String(row.booking_id??row.product_order_id),customerId:String(row.customer_id),method:row.method,status:row.status,currency:'VND',amountVnd:String(row.amount_vnd),receivedVnd:String(row.received_vnd),environment:row.environment,createdAt:new Date(row.created_at).toISOString(),paidAt:row.paid_at?new Date(row.paid_at).toISOString():null,refund:refund?{status:refund.status,amountVnd:String(refund.amount_vnd)}:null,...(confirmation?{confirmation}:{} )};
}
