import {randomUUID} from 'node:crypto';
import {loadPaymentV2Config} from './payment-v2-config.js';
import {fail,initiateInput,confirmationInput,operationId,orderKind,paymentId,exactBody,requestHash,paymentBindingHash} from './payment-v2-domain.js';
import {createVnpayParameters,paymentUrl,parseVnpayQuery,checkedIpn,queryDr,normalizeVerifiedVnpayResult} from './vnpay-sandbox.js';
const orderId=value=>{if(typeof value!=='string'||!/^[1-9]\d{0,18}$/.test(value))fail(400,'INVALID_ORDER_ID');return value;};
export function createPaymentV2Service({repository,config,environment=process.env,providerQuery=queryDr,now=()=>new Date()}){
 const options=config.paymentV2Options||loadPaymentV2Config({...environment,NODE_ENV:config.production?'production':environment.NODE_ENV},{customerOrigin:config.origins?.customer||config.origin});
 const limits=new Map();
 const enabled=()=>{if(!options.enabled||config.production)fail(503,'PAYMENT_FEATURE_DISABLED','Thanh toán mới chưa được bật ở môi trường này.');if(!repository?.ledger)fail(503,'PAYMENT_SCHEMA_NOT_READY');};
 const rate=(actor,action,limit=10)=>{const at=now().getTime(),key=actor+':'+action;for(const[k,v]of limits)if(v.until<=at)limits.delete(k);const current=limits.get(key)||{count:0,until:at+60000};if(current.count>=limit)fail(429,'PAYMENT_RATE_LIMIT','Thao tác quá nhanh. Vui lòng chờ rồi kiểm tra lại.');current.count++;limits.set(key,current);};
 const methodReady=method=>{if(method==='BANK_TRANSFER'&&!options.bankConfigured)fail(503,'BANK_TRANSFER_NOT_CONFIGURED','Chưa có thông tin tài khoản nhận tiền được duyệt.');if(method==='VNPAY'&&!options.vnpayConfigured)fail(503,'VNPAY_NOT_CONFIGURED','VNPay Sandbox chưa được cấu hình.');};
 const bankFingerprint=()=>requestHash({bankCode:options.bank.bankCode.toUpperCase(),accountNumber:options.bank.accountNumber});
 const build=ipAddress=>intent=>{const createdAt=now(),expiresAt=new Date(createdAt.getTime()+options.attemptTtlMs),txnRef='CH'+randomUUID().replaceAll('-','');return{txnRef,expiresAt,parameters:createVnpayParameters({tmnCode:options.vnpay.tmnCode,returnUrl:options.vnpay.returnUrl,txnRef,amount:String(intent.amount_vnd),ipAddress,createdAt,expiresAt,orderType:intent.booking_id!=null?'booking':'product',orderId:String(intent.booking_id??intent.product_order_id)})};};
 function response(value,{checkout=false}={}){
  if(!value)return null;const{attempt,bankReference,bankBindingHash,...rest}=value;const result={...rest,attempt:attempt?{id:attempt.id,txnRef:attempt.txnRef,status:attempt.status,expiresAt:attempt.expiresAt,expired:attempt.expired}:null,checkoutUrl:null,bankInstructions:null};
  if(checkout&&options.enabled&&options.vnpayConfigured&&value.payment.status==='PENDING'&&attempt?.status==='PENDING'&&!attempt.expired)result.checkoutUrl=paymentUrl(attempt.parameters,options.vnpay);
  if(value.payment.method==='BANK_TRANSFER'){
   result.bankInstructionsStatus=options.bankConfigured?'CONFIG_CHANGED':'NOT_CONFIGURED';
   if(options.bankConfigured&&bankReference&&bankBindingHash===paymentBindingHash({kind:value.payment.orderType,orderId:value.payment.orderId,actor:value.payment.customerId,method:'BANK_TRANSFER'},bankFingerprint())){result.bankInstructionsStatus='READY';result.bankInstructions={...options.bank,reference:bankReference,amountVnd:value.payment.amountVnd};}
  }
  return result;
 }
 return{
  options,
  async capabilities(){
   let schemaReady=false,reason=options.enabled?'PAYMENT_SCHEMA_NOT_READY':'PAYMENT_FEATURE_DISABLED';
   if(repository?.ledger){try{await repository.ledger.assertSchema();schemaReady=true;if(options.enabled)reason=null;}catch(error){if(error.code!=='PAYMENT_SCHEMA_NOT_READY')throw error;}}
   return{enabled:options.enabled&&!config.production,schemaReady,environment:'QA',productionEnabled:false,reason,methods:{cash:{enabled:options.enabled&&!config.production&&schemaReady},transfer:{enabled:options.enabled&&!config.production&&schemaReady&&options.bankConfigured,reason:options.bankConfigured?null:'BANK_TRANSFER_NOT_CONFIGURED'},vnpay:{enabled:options.enabled&&!config.production&&schemaReady&&options.vnpayConfigured,reason:options.vnpayConfigured?null:'VNPAY_NOT_CONFIGURED'}}};
  },
  async initiate(actor,kind,id,body,ip){enabled();const input=initiateInput(body);methodReady(input.method);rate(actor,'initiate');return response(await repository.ledger.initiate({actor,kind:orderKind(kind),orderId:orderId(id),...input,...(input.method==='BANK_TRANSFER'?{bankFingerprint:bankFingerprint()}:{})},build(ip)),{checkout:true});},
  async retry(actor,intentId,body,ip){enabled();methodReady('VNPAY');exactBody(body,['operationId']);rate(actor,'attempt');return response(await repository.ledger.retry(paymentId(intentId),actor,operationId(body.operationId),build(ip)),{checkout:true});},
  async read(actor,kind,id){if(!repository?.ledger)fail(503,'PAYMENT_SCHEMA_NOT_READY');return response(await repository.ledger.readOwned(orderKind(kind),orderId(id),actor));},
  async readAttempt(actor,txnRef){if(!/^[A-Za-z0-9]{1,100}$/.test(txnRef))fail(400,'INVALID_PAYMENT_REFERENCE');if(!repository?.ledger)fail(503,'PAYMENT_SCHEMA_NOT_READY');return response(await repository.ledger.readAttempt(txnRef,actor));},
  async confirm(actor,intentId,body){enabled();const input=confirmationInput(body);rate(actor,'confirm',30);const detail=await repository.ledger.adminDetail(paymentId(intentId),actor);methodReady(detail.payment.method);const namespace=detail.payment.method==='BANK_TRANSFER'?bankFingerprint():'QA_CASH';return repository.ledger.confirm(intentId,actor,input,namespace);},
  async confirmStaffProduct(actor,orderId,body){enabled();const input=confirmationInput(body);rate(actor,'staff-confirm',30);const method=await repository.ledger.staffIntentMethod(orderId);methodReady(method);const namespace=method==='BANK_TRANSFER'?bankFingerprint():'QA_CASH';return repository.ledger.staffConfirmProduct(orderId,actor,input,namespace);},
  async ipn(search){
   if(!options.enabled||!options.vnpayConfigured||config.production||!repository?.ledger)return{RspCode:'99',Message:'Payment unavailable'};
   let parameters;try{parameters=parseVnpayQuery(search);}catch{return{RspCode:'97',Message:'Invalid signature'};}
   const checked=checkedIpn(parameters,options.vnpay);if(checked.error)return checked.error;
   try{return await repository.ledger.callback(checked.data);}catch{return{RspCode:'99',Message:'Unable to confirm'};}
  },
  async verifyReturn(actor,search){if(!options.vnpayConfigured)fail(503,'VNPAY_NOT_CONFIGURED');const params=parseVnpayQuery(search),checked=checkedIpn(params,options.vnpay);if(checked.error)fail(400,'VNPAY_RETURN_INVALID','Dữ liệu chuyển về chưa được xác minh.');return{...await this.readAttempt(actor,checked.data.txnRef),returnSignatureValid:true};},
  async reconcile(actor,intentId,body){
   enabled();methodReady('VNPAY');exactBody(body,['operationId']);const key=operationId(body.operationId);rate(actor,'reconcile',2);
   const attempt=await repository.ledger.reconciliationAttempt(paymentId(intentId),actor),verified=await providerQuery(attempt,options.vnpay);
   if(verified.vnp_ResponseCode!=='00'||verified.vnp_TransactionType!=='01')return repository.ledger.unresolved(intentId,actor,key,verified.vnp_ResponseCode||'UNKNOWN');
   const checked=normalizeVerifiedVnpayResult(verified,options.vnpay);if(checked.error)fail(503,'VNPAY_QUERY_INVALID_RESULT');
   const result=await repository.ledger.callback(checked.data);if(!['00','02'].includes(result.RspCode))fail(503,'VNPAY_QUERY_RECONCILIATION_FAILED');
   const detail=await repository.ledger.adminDetail(intentId,actor);return{...detail,verified:detail.payment.reconciliationRequired!==true,reviewRequired:detail.payment.reconciliationRequired===true};
  },
  async customerHistory(actor,query){if(!repository?.ledger)fail(503,'PAYMENT_SCHEMA_NOT_READY');return repository.ledger.customerHistory(actor,query);},
  async adminList(filters){if(!repository?.ledger)fail(503,'PAYMENT_SCHEMA_NOT_READY');return repository.ledger.adminList(filters);},
  async adminDetail(actor,id){if(!repository?.ledger)fail(503,'PAYMENT_SCHEMA_NOT_READY');return repository.ledger.adminDetail(paymentId(id),actor);},
 };
}
