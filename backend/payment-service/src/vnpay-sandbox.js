import {createHmac,createHash,timingSafeEqual,randomUUID} from 'node:crypto';
import {isIP} from 'node:net';
import {hasAsciiControl} from '../../shared/validation.js';
import {amountVnd,fail} from './payment-v2-domain.js';
import {vnpayPaymentUrl,vnpayTransactionUrl} from './payment-v2-config.js';
const encode=value=>encodeURIComponent(String(value)).replace(/%20/g,'+');
export function canonicalVnpay(parameters){
 return Object.keys(parameters).filter(k=>!['vnp_SecureHash','vnp_SecureHashType'].includes(k)).sort().map(k=>{
  if(!/^vnp_[A-Za-z0-9_]{1,40}$/.test(k)||typeof parameters[k]!=='string'||parameters[k].length>1024||hasAsciiControl(parameters[k]))fail(400,'INVALID_VNPAY_PARAMETERS');
  return encode(k)+'='+encode(parameters[k]);
 }).join('&');
}
export const hmacVnpay=(text,secret)=>createHmac('sha512',secret).update(text,'utf8').digest('hex');
export function validVnpaySignature(parameters,secret){
 const supplied=parameters?.vnp_SecureHash;if(typeof supplied!=='string'||!/^[a-fA-F0-9]{128}$/.test(supplied)||typeof secret!=='string'||!secret)return false;
 try{const expected=hmacVnpay(canonicalVnpay(parameters),secret);return timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(supplied,'hex'));}catch{return false;}
}
export function parseVnpayQuery(search){
 if(typeof search!=='string'||search.length>8192)fail(400,'INVALID_VNPAY_PARAMETERS');const result=Object.create(null),entries=new URLSearchParams(search);
 for(const [key,value] of entries){if(Object.hasOwn(result,key)||!/^vnp_[A-Za-z0-9_]{1,40}$/.test(key))fail(400,'INVALID_VNPAY_PARAMETERS');result[key]=value;}
 if(Object.keys(result).length>32)fail(400,'INVALID_VNPAY_PARAMETERS');return result;
}
export function vnpayDate(instant){const date=new Date(instant);if(!Number.isFinite(date.getTime()))fail(400,'INVALID_VNPAY_DATE');const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));return parts.year+parts.month+parts.day+parts.hour+parts.minute+parts.second;}
export function parseVnpayDate(value){if(typeof value!=='string'||!/^\d{14}$/.test(value))return null;const d=new Date(Date.UTC(+value.slice(0,4),+value.slice(4,6)-1,+value.slice(6,8),+value.slice(8,10)-7,+value.slice(10,12),+value.slice(12,14)));return vnpayDate(d)===value?d:null;}
export function createVnpayParameters({tmnCode,returnUrl,txnRef,amount,ipAddress,createdAt,expiresAt,orderType,orderId}){
 const ip=ipAddress?.replace(/^::ffff:/,'');if(!isIP(ip||'')||!/^[A-Za-z0-9]{1,100}$/.test(txnRef))fail(400,'INVALID_VNPAY_REQUEST');
 return{vnp_Version:'2.1.0',vnp_Command:'pay',vnp_TmnCode:tmnCode,vnp_Amount:(BigInt(amountVnd(amount))*100n).toString(),vnp_CurrCode:'VND',vnp_TxnRef:txnRef,vnp_OrderInfo:'CleanHome '+orderType+' '+orderId,vnp_OrderType:'other',vnp_Locale:'vn',vnp_CreateDate:vnpayDate(createdAt),vnp_ExpireDate:vnpayDate(expiresAt),vnp_IpAddr:ip,vnp_ReturnUrl:returnUrl};
}
export function paymentUrl(parameters,config){if(config.environment!=='sandbox'||config.paymentUrl!==vnpayPaymentUrl)fail(503,'VNPAY_SANDBOX_ONLY');return vnpayPaymentUrl+'?'+canonicalVnpay(parameters)+'&vnp_SecureHash='+hmacVnpay(canonicalVnpay(parameters),config.hashSecret);}
export function checkedIpn(parameters,config){
 if(!validVnpaySignature(parameters,config.hashSecret)||parameters.vnp_TmnCode!==config.tmnCode)return{error:{RspCode:'97',Message:'Invalid signature'}};
 return normalizeVerifiedVnpayResult(parameters,config);
}
/** Call only after the IPN HMAC or the distinct QueryDR response HMAC has been verified. */
export function normalizeVerifiedVnpayResult(parameters,config){
 if(parameters.vnp_TmnCode!==config.tmnCode)return{error:{RspCode:'97',Message:'Invalid merchant'}};
 if(!/^[A-Za-z0-9]{1,100}$/.test(parameters.vnp_TxnRef||''))return{error:{RspCode:'01',Message:'Order not found'}};
 if(!/^\d{1,12}$/.test(parameters.vnp_Amount||'')||BigInt(parameters.vnp_Amount)<=0n||BigInt(parameters.vnp_Amount)%100n!==0n||(parameters.vnp_CurrCode!==undefined&&parameters.vnp_CurrCode!=='VND'))return{error:{RspCode:'04',Message:'Invalid amount'}};
 if(!/^\d{2}$/.test(parameters.vnp_ResponseCode||'')||!/^\d{2}$/.test(parameters.vnp_TransactionStatus||'')||!/^\d{1,15}$/.test(parameters.vnp_TransactionNo||''))return{error:{RspCode:'97',Message:'Invalid transaction data'}};
 const success=parameters.vnp_ResponseCode==='00'&&parameters.vnp_TransactionStatus==='00';if(success&&BigInt(parameters.vnp_TransactionNo)===0n)return{error:{RspCode:'97',Message:'Invalid transaction data'}};
 return{data:{txnRef:parameters.vnp_TxnRef,amountVnd:(BigInt(parameters.vnp_Amount)/100n).toString(),currency:'VND',tmnCode:parameters.vnp_TmnCode,providerReference:parameters.vnp_TransactionNo,responseCode:parameters.vnp_ResponseCode,transactionStatus:parameters.vnp_TransactionStatus,payDate:parseVnpayDate(parameters.vnp_PayDate),success,finalFailure:!success&&parameters.vnp_TransactionStatus==='02',digest:createHash('sha256').update(canonicalVnpay(parameters)).digest('hex')}};
}
const queryRequestOrder=['vnp_RequestId','vnp_Version','vnp_Command','vnp_TmnCode','vnp_TxnRef','vnp_TransactionDate','vnp_CreateDate','vnp_IpAddr','vnp_OrderInfo'];
const responseOrder=['vnp_ResponseId','vnp_Command','vnp_ResponseCode','vnp_Message','vnp_TmnCode','vnp_TxnRef','vnp_Amount','vnp_BankCode','vnp_PayDate','vnp_TransactionNo','vnp_TransactionType','vnp_TransactionStatus','vnp_OrderInfo','vnp_PromotionCode','vnp_PromotionAmount'];
function pipeSignature(body,fields,secret){return hmacVnpay(fields.map(k=>body[k]??'').join('|'),secret);}
export function queryDrRequest(attempt,config,{now=new Date(),ipAddress='127.0.0.1',requestId=randomUUID().replaceAll('-','')}={}){
 if(config.environment!=='sandbox'||!isIP(ipAddress)||!/^[A-Za-z0-9]{1,32}$/.test(requestId))fail(400,'INVALID_VNPAY_QUERY');
 const body={vnp_RequestId:requestId,vnp_Version:'2.1.0',vnp_Command:'querydr',vnp_TmnCode:config.tmnCode,vnp_TxnRef:attempt.txn_ref,vnp_TransactionDate:attempt.parameters.vnp_CreateDate,vnp_CreateDate:vnpayDate(now),vnp_IpAddr:ipAddress,vnp_OrderInfo:'CleanHome query '+attempt.txn_ref};return{...body,vnp_SecureHash:pipeSignature(body,queryRequestOrder,config.hashSecret)};
}
export async function queryDr(attempt,config,{fetcher=fetch,...options}={}){
 const body=queryDrRequest(attempt,config,options);let result;
 try{const response=await fetcher(vnpayTransactionUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(5000)});if(!response.ok)throw Error('HTTP');const text=await response.text();if(text.length>16384)throw Error('SIZE');result=JSON.parse(text);}catch{fail(503,'VNPAY_QUERY_UNAVAILABLE','Chưa thể đối soát giao dịch. Không tự thử lại.');}
 if(!result||typeof result.vnp_SecureHash!=='string'||!/^[a-fA-F0-9]{128}$/.test(result.vnp_SecureHash)||!timingSafeEqual(Buffer.from(result.vnp_SecureHash,'hex'),Buffer.from(pipeSignature(result,responseOrder,config.hashSecret),'hex'))||result.vnp_TmnCode!==config.tmnCode||result.vnp_TxnRef!==attempt.txn_ref||result.vnp_Command!=='querydr')fail(503,'VNPAY_QUERY_INVALID_SIGNATURE');
 // QueryDR success means the query succeeded, not that funds were received. Only the signed transaction state is normalized.
 return result;
}
export function refundRequest(receipt,config,{amount,requestId,createdBy,now=new Date(),ipAddress='127.0.0.1'}={}){
 if(!receipt||!/^\d{1,10}$/.test(String(receipt.refundableVnd))||!/^\d{1,10}$/.test(String(receipt.receivedVnd))||BigInt(receipt.refundableVnd)>BigInt(receipt.receivedVnd)||!/^[A-Za-z0-9]{1,100}$/.test(receipt.txnRef||'')||!parseVnpayDate(receipt.createDate))fail(400,'INVALID_REFUND_REQUEST');
 const vnd=amountVnd(amount);if(BigInt(vnd)>BigInt(receipt.refundableVnd)||!/^\d{1,15}$/.test(receipt.providerReference||'')||!isIP(ipAddress)||!/^[A-Za-z0-9]{1,32}$/.test(requestId||'')||!/^[A-Za-z0-9._-]{1,80}$/.test(createdBy||''))fail(400,'INVALID_REFUND_REQUEST');
 if(config.environment!=='sandbox')fail(503,'VNPAY_SANDBOX_ONLY');
 const body={vnp_RequestId:requestId,vnp_Version:'2.1.0',vnp_Command:'refund',vnp_TmnCode:config.tmnCode,vnp_TransactionType:BigInt(vnd)===BigInt(receipt.receivedVnd)?'02':'03',vnp_TxnRef:receipt.txnRef,vnp_Amount:(BigInt(vnd)*100n).toString(),vnp_TransactionNo:receipt.providerReference,vnp_TransactionDate:receipt.createDate,vnp_CreateBy:createdBy,vnp_CreateDate:vnpayDate(now),vnp_IpAddr:ipAddress,vnp_OrderInfo:'CleanHome approved sandbox refund'};
 const fields=['vnp_RequestId','vnp_Version','vnp_Command','vnp_TmnCode','vnp_TransactionType','vnp_TxnRef','vnp_Amount','vnp_TransactionNo','vnp_TransactionDate','vnp_CreateBy','vnp_CreateDate','vnp_IpAddr','vnp_OrderInfo'];return{...body,vnp_SecureHash:pipeSignature(body,fields,config.hashSecret)};
}
