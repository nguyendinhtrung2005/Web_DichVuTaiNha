"use client"
import {apiRequest,ApiError} from './api-client'
import {captureCustomerSession,isCustomerSessionCurrent,customerRequestError} from './customer-api-store'
export type CheckoutMethod='cash'|'transfer'|'vnpay'
export type PaymentFlow='ledger_v2'
export type PaymentCapabilities={enabled:boolean;schemaReady:boolean;environment:'QA';productionEnabled:false;reason:string|null;methods:Record<CheckoutMethod,{enabled:boolean;reason?:string|null}>}
export type LedgerPayment={id:string;orderType:'booking'|'product';orderId:string;customerId:string;method:'CASH'|'BANK_TRANSFER'|'VNPAY';status:'UNPAID'|'PENDING'|'PAID'|'REVIEW_REQUIRED'|'CANCELLED';reconciliationRequired?:boolean;currency:'VND';amountVnd:string;receivedVnd:string;environment:'QA'|'SANDBOX';createdAt:string;paidAt:string|null;refund:{status:string;amountVnd:string}|null;confirmation?:{reference:string;amountVnd:string;confirmedAt:string;actorUserId?:string|null}}
export type LedgerResult={payment:LedgerPayment;attempt:{id:string;txnRef:string;status:string;expiresAt:string;expired:boolean}|null;checkoutUrl:string|null;bankInstructionsStatus?:'READY'|'CONFIG_CHANGED'|'NOT_CONFIGURED';bankInstructions:{bankCode:string;accountNumber:string;accountName:string;reference:string;amountVnd:string}|null}
const bad=()=>{throw new ApiError('Chưa xác minh được dữ liệu thanh toán. Vui lòng tải lại.',502,'INVALID_PAYMENT_RESPONSE')}
const numeric=(v:unknown)=>typeof v==='string'&&/^\d{1,19}$/.test(v)
const date=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v))
export function parseLedgerPayment(p:LedgerPayment):LedgerPayment{
 if(!p||!/^[a-f0-9]{32}$/.test(p.id)||!['booking','product'].includes(p.orderType)||!numeric(p.orderId)||!numeric(p.customerId)||!['CASH','BANK_TRANSFER','VNPAY'].includes(p.method)||!['UNPAID','PENDING','PAID','REVIEW_REQUIRED','CANCELLED'].includes(p.status)||p.currency!=='VND'||!['QA','SANDBOX'].includes(p.environment)||!numeric(p.amountVnd)||BigInt(p.amountVnd)<=0n||!numeric(p.receivedVnd)||!date(p.createdAt)||(p.status==='PAID')!==(p.paidAt!==null)||(p.paidAt!==null&&!date(p.paidAt))||(p.method==='VNPAY')!==(p.environment==='SANDBOX'))bad()
 if(p.reconciliationRequired!==undefined&&typeof p.reconciliationRequired!=='boolean')bad()
 if(p.refund&&(!['REFUND_REQUIRED','REFUND_PENDING','REFUND_SUCCEEDED','REFUND_FAILED'].includes(p.refund.status)||!numeric(p.refund.amountVnd)||BigInt(p.refund.amountVnd)>BigInt(p.receivedVnd)))bad()
 if(p.status==='PAID'&&BigInt(p.receivedVnd)<BigInt(p.amountVnd))bad()
 return p
}
export function checkedCheckoutUrl(value:string):string{
 let u:URL;try{u=new URL(value)}catch{return bad()}
 if(u.protocol!=='https:'||u.hostname!=='sandbox.vnpayment.vn'||u.port||u.username||u.password||u.pathname!=='/paymentv2/vpcpay.html'||u.hash||!u.searchParams.get('vnp_SecureHash'))bad()
 return u.href
}
export function parseLedgerResult(v:LedgerResult|null,kind?:string,id?:string):LedgerResult|null{
 if(v===null)return null;if(!v||typeof v!=='object')bad();parseLedgerPayment(v.payment)
 if((kind&&v.payment.orderType!==kind)||(id&&v.payment.orderId!==id))bad()
 if(v.checkoutUrl!==null){checkedCheckoutUrl(v.checkoutUrl);if(v.payment.method!=='VNPAY'||v.payment.status!=='PENDING'||!v.attempt||v.attempt.status!=='PENDING'||v.attempt.expired)bad()}
 if(v.attempt&&(!/^[A-Za-z0-9_-]{1,100}$/.test(v.attempt.txnRef)||!['PENDING','FAILED','SUCCEEDED','EXPIRED','REVIEW_REQUIRED'].includes(v.attempt.status)||!date(v.attempt.expiresAt)||typeof v.attempt.expired!=='boolean'))bad()
 if(v.bankInstructionsStatus!==undefined&&!['READY','CONFIG_CHANGED','NOT_CONFIGURED'].includes(v.bankInstructionsStatus))bad()
 if(v.bankInstructionsStatus==='READY'&&!v.bankInstructions)bad()
 if(v.bankInstructions&&v.bankInstructionsStatus!==undefined&&v.bankInstructionsStatus!=='READY')bad()
 if(v.bankInstructions&&(v.payment.method!=='BANK_TRANSFER'||!v.bankInstructions.bankCode||!v.bankInstructions.accountNumber||!v.bankInstructions.accountName||!v.bankInstructions.reference||v.bankInstructions.amountVnd!==v.payment.amountVnd))bad()
 return v
}
export async function getPaymentCapabilities(admin=false,signal?:AbortSignal){
 const v=await apiRequest<PaymentCapabilities>((admin?'/admin':'')+'/payment-ledger/capabilities',{signal})
 if(!v||typeof v.enabled!=='boolean'||typeof v.schemaReady!=='boolean'||v.productionEnabled!==false||v.environment!=='QA'||['cash','transfer','vnpay'].some(k=>typeof v.methods?.[k as CheckoutMethod]?.enabled!=='boolean')||(!v.enabled||!v.schemaReady)&&Object.values(v.methods).some(x=>x.enabled))bad()
 return v
}
async function customer<T>(load:()=>Promise<T>):Promise<T>{const scope=captureCustomerSession();try{const result=await load();if(!isCustomerSessionCurrent(scope))throw new ApiError('Phiên đã thay đổi. Hãy đăng nhập lại.',409,'SESSION_CHANGED');return result}catch(error){customerRequestError(error,scope);throw error}}
export const readOrderPayment=(kind:'booking'|'product',id:string,signal?:AbortSignal)=>customer(async()=>parseLedgerResult(await apiRequest<LedgerResult|null>(`/payment-ledger/orders/${kind}/${encodeURIComponent(id)}`,{signal}),kind,id))
export const initiatePayment=(kind:'booking'|'product',id:string,method:CheckoutMethod,operationId:string)=>customer(async()=>parseLedgerResult(await apiRequest<LedgerResult>(`/payment-ledger/orders/${kind}/${encodeURIComponent(id)}`,{method:'POST',body:JSON.stringify({method:{cash:'CASH',transfer:'BANK_TRANSFER',vnpay:'VNPAY'}[method],operationId})}),kind,id)!)
export const retryPayment=(id:string,operationId:string)=>customer(async()=>parseLedgerResult(await apiRequest<LedgerResult>(`/payment-ledger/${encodeURIComponent(id)}/attempts`,{method:'POST',body:JSON.stringify({operationId})}))!)
export const readPaymentAttempt=(ref:string,signal?:AbortSignal)=>customer(async()=>{const v=parseLedgerResult(await apiRequest<LedgerResult>('/payment-ledger/attempts/'+encodeURIComponent(ref),{signal}))!;if(v.attempt?.txnRef!==ref)bad();return v})
export const ledgerMethodLabel={CASH:'Tiền mặt',BANK_TRANSFER:'Chuyển khoản',VNPAY:'VNPay Sandbox'}
export const ledgerStatusLabel={UNPAID:'Chưa thanh toán',PENDING:'Chờ xác nhận',PAID:'Đã xác nhận nhận tiền',REVIEW_REQUIRED:'Cần đối soát',CANCELLED:'Đã dừng thanh toán'}
export const ledgerMoney=(v:string)=>new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND',maximumFractionDigits:0}).format(BigInt(v))
export function paymentError(error:unknown){return error instanceof ApiError?error.message:'Chưa thể kết nối dịch vụ thanh toán. Vui lòng thử lại.'}

export const readPaymentHistory=(page:number,signal?:AbortSignal)=>customer(async()=>{const v=await apiRequest<{items:LedgerPayment[];total:number;page:number;limit:number}>('/payment-ledger/history?page='+page+'&limit=10',{signal});if(!v||!Array.isArray(v.items)||!Number.isSafeInteger(v.total)||v.total<0||v.page!==page||v.limit!==10)bad();v.items.forEach(parseLedgerPayment);return v})
