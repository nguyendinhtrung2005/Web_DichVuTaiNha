import {assertProductPaymentOpen} from '../../shared/product-fulfillment-runtime.js';
import {appendPaymentAudit,ensureRefundObligation,paymentReviewRequired} from '../../shared/payment-ledger-transaction.js';
export {appendPaymentAudit,ensureRefundObligation} from '../../shared/payment-ledger-transaction.js';
import {randomUUID} from 'node:crypto';
import {assertPaymentSchema} from './payment-v2-schema.js';
import {amountVnd,fail,payableOrder,publicIntent,requestHash,paymentBindingHash} from './payment-v2-domain.js';
const identifier=()=>randomUUID().replaceAll('-','');
const json=value=>typeof value==='string'?JSON.parse(value):value;
const kindOf=row=>row.booking_id!=null?'booking':'product';
const orderIdOf=row=>String(row.booking_id??row.product_order_id);
const orderTable=kind=>kind==='booking'?'bookings':'product_orders';
async function lockedOrder(c,kind,id){const[rows]=await c.execute('SELECT id,customer_id,status,total_amount'+(kind==='product'?',payment_choice':'')+' FROM '+orderTable(kind)+' WHERE id=? FOR UPDATE',[id]);return rows[0];}
export function createPaymentLedger(pool,{now=()=>new Date(),id=identifier}={}){
 async function tx(work){
  await assertPaymentSchema(pool);const c=await pool.getConnection();let active=false,commitSent=false,discarded=false;
  try{await c.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');await c.beginTransaction();active=true;const result=await work(c);commitSent=true;await c.commit();active=false;return result;}
  catch(error){
   if(commitSent){c.destroy();discarded=true;fail(503,'PAYMENT_COMMIT_UNCERTAIN','Chưa xác minh được kết quả. Hãy kiểm tra lại bằng đúng mã yêu cầu.');}
   if(active){try{await c.rollback();}catch{c.destroy();discarded=true;}}
   if(error?.code==='ER_DUP_ENTRY')fail(409,'PAYMENT_OPERATION_CONFLICT','Mã yêu cầu hoặc chứng từ đã được sử dụng.');
   if(['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(error?.code))fail(409,'PAYMENT_BUSY_RETRY_SAME_KEY','Giao dịch đang được xử lý. Thử lại bằng đúng mã yêu cầu.');throw error;
  }finally{if(!discarded)c.release();}
 }
 async function account(c,actor,role){const[rows]=await c.execute('SELECT id,role,status FROM users WHERE id=? FOR SHARE',[actor]);if(rows[0]?.role!==role||rows[0]?.status!=='ACTIVE')fail(403,'PAYMENT_ROLE_FORBIDDEN','Tài khoản không có quyền thực hiện thao tác.');}
 async function legacyGuard(c,kind,orderId){
  if(kind!=='booking')return;
  const[rows]=await c.execute('SELECT id,status,amount,provider_ref,paid_at FROM payments WHERE booking_id=? ORDER BY id FOR UPDATE',[orderId]);
  if(rows.some(r=>!['PENDING','UNPAID'].includes(r.status)||r.paid_at!=null||r.provider_ref!=='CUSTOMER_SIM_V1:'+orderId))fail(409,'LEGACY_PAYMENT_RECONCILIATION_REQUIRED','Khoản thanh toán cũ cần được đối soát trước.');
 }
 async function scope(c,intentId,actor){
  const[found]=await c.execute('SELECT * FROM payment_intents WHERE id=?'+(actor?' AND customer_id=?':''),actor?[intentId,actor]:[intentId]);
  if(!found[0])fail(404,'PAYMENT_NOT_FOUND','Không tìm thấy thanh toán của tài khoản này.');
  const initial=found[0],kind=kindOf(initial),order=await lockedOrder(c,kind,orderIdOf(initial));
  const[locked]=await c.execute('SELECT * FROM payment_intents WHERE id=? FOR UPDATE',[intentId]);const intent=locked[0];
  if(!order||!intent||String(order.customer_id)!==String(intent.customer_id)||kindOf(intent)!==kind||orderIdOf(intent)!==String(order.id))fail(503,'PAYMENT_DATA_INVALID');
  publicIntent(intent);return{intent,kind,order};
 }
 async function view(c,intent,admin=false){
  const[refunds]=await c.execute('SELECT * FROM refund_obligations WHERE intent_id=? ORDER BY id',[intent.id]);
  for(const r of refunds){if(!['REFUND_REQUIRED','REFUND_PENDING','REFUND_SUCCEEDED','REFUND_FAILED'].includes(r.status)||!/^\d+$/.test(String(r.amount_vnd))||!/^\d+$/.test(String(r.refunded_vnd))||BigInt(r.amount_vnd)<=0n||BigInt(r.refunded_vnd)>BigInt(r.amount_vnd)||(r.status==='REFUND_SUCCEEDED'&&BigInt(r.refunded_vnd)!==BigInt(r.amount_vnd)))fail(503,'PAYMENT_DATA_INVALID');}
  const refund=refunds.length?{amount_vnd:refunds.reduce((a,r)=>a+BigInt(r.amount_vnd),0n).toString(),status:refunds.some(r=>r.status==='REFUND_FAILED')?'REFUND_FAILED':refunds.some(r=>r.status==='REFUND_REQUIRED')?'REFUND_REQUIRED':refunds.some(r=>r.status==='REFUND_PENDING')?'REFUND_PENDING':'REFUND_SUCCEEDED'}:null;
  const[receipts]=await c.execute('SELECT id,method,reference,amount_vnd,confirmed_at,actor_user_id FROM payment_confirmations WHERE intent_id=? ORDER BY confirmed_at DESC,id DESC',[intent.id]);
  const sum=receipts.reduce((a,row)=>{if(row.method!==intent.method)fail(503,'PAYMENT_DATA_INVALID');return a+BigInt(amountVnd(String(row.amount_vnd)));},0n);if(sum!==BigInt(intent.received_vnd))fail(503,'PAYMENT_DATA_INVALID');
  const latest=receipts[0];const confirmation=latest?{id:latest.id,reference:latest.reference,amountVnd:String(latest.amount_vnd),confirmedAt:new Date(latest.confirmed_at).toISOString(),...(admin?{actorUserId:latest.actor_user_id==null?null:String(latest.actor_user_id)}:{})}:null;
  return {...publicIntent(intent,{refund,confirmation}),reconciliationRequired:await paymentReviewRequired(c,intent.id)};
 }
 async function attemptView(c,intent,attempt){return{...(intent.method==='BANK_TRANSFER'?{bankBindingHash:intent.request_hash}:{}),payment:await view(c,intent),attempt:attempt?{id:attempt.id,txnRef:attempt.txn_ref,status:attempt.status,expiresAt:new Date(attempt.expires_at).toISOString(),expired:now()>=new Date(attempt.expires_at),parameters:json(attempt.parameters)}:null};}
 async function newAttempt(c,intent,operationId,buildAttempt){
  if(intent.method!=='VNPAY')fail(409,'PAYMENT_METHOD_NOT_ONLINE');
  const[known]=await c.execute('SELECT * FROM payment_attempts WHERE intent_id=? AND operation_id=? FOR UPDATE',[intent.id,operationId]);if(known[0])return known[0];
  if(intent.status==='PAID')return null;
  if(!['PENDING','UNPAID'].includes(intent.status)||BigInt(intent.received_vnd)!==0n)fail(409,'PAYMENT_RECONCILIATION_REQUIRED');
  const[latest]=await c.execute('SELECT * FROM payment_attempts WHERE intent_id=? ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE',[intent.id]);
  if(latest[0]&&['PENDING','EXPIRED','REVIEW_REQUIRED'].includes(latest[0].status)){
   if(latest[0].status==='PENDING'&&now()<new Date(latest[0].expires_at))return latest[0];
   fail(409,'PAYMENT_RECONCILIATION_REQUIRED','Giao dịch trước chưa được đối soát. Không tạo yêu cầu trả tiền mới.');
  }
  // Serialize the durable per-account attempt budget across different orders.
  await account(c,String(intent.customer_id),'CUSTOMER');
  const[count]=await c.execute('SELECT COUNT(*) AS total FROM payment_attempts a JOIN payment_intents i ON i.id=a.intent_id WHERE i.customer_id=? AND a.created_at>=?',[String(intent.customer_id),new Date(now().getTime()-15*60000)]);
  if(Number(count[0]?.total)>=5)fail(429,'PAYMENT_ATTEMPT_RATE_LIMIT','Đã đạt giới hạn khởi tạo thanh toán. Vui lòng chờ.');
  const built=buildAttempt(intent),attempt={id:id(),intent_id:intent.id,operation_id:operationId,txn_ref:built.txnRef,amount_vnd:String(intent.amount_vnd),currency:'VND',status:'PENDING',parameters:built.parameters,expires_at:built.expiresAt,created_at:now()};
  await c.execute('INSERT INTO payment_attempts(id,intent_id,operation_id,txn_ref,amount_vnd,currency,parameters,expires_at) VALUES(?,?,?,?,?,?,?,?)',[attempt.id,intent.id,operationId,attempt.txn_ref,attempt.amount_vnd,'VND',JSON.stringify(attempt.parameters),attempt.expires_at]);
  await appendPaymentAudit(c,intent.id,'attempt:'+operationId,String(intent.customer_id),'ATTEMPT_CREATED',{attemptId:attempt.id,txnRef:attempt.txn_ref});return attempt;
 }
 return{
  assertSchema:()=>assertPaymentSchema(pool),
  async initiate({kind,orderId,actor,method,operationId,bankFingerprint},buildAttempt){return tx(async c=>{
   const order=await lockedOrder(c,kind,orderId);if(!order||String(order.customer_id)!==actor)fail(404,'PAYMENT_ORDER_NOT_FOUND');await assertProductPaymentOpen(c,kind,orderId);const amount=payableOrder(kind,order);if(kind==='product'&&order.payment_choice!==method)fail(409,order.payment_choice?'PAYMENT_METHOD_LOCKED':'LEGACY_PAYMENT_RECONCILIATION_REQUIRED');await legacyGuard(c,kind,orderId);
   const column=kind==='booking'?'booking_id':'product_order_id';const[rows]=await c.execute('SELECT * FROM payment_intents WHERE '+column+'=? FOR UPDATE',[orderId]);let intent=rows[0];
   if(method==='BANK_TRANSFER'&&!/^[a-f0-9]{64}$/.test(bankFingerprint||''))fail(503,'BANK_TRANSFER_NOT_CONFIGURED');
   const hash=paymentBindingHash({kind,orderId,actor,method},bankFingerprint);
   if(intent){if(method==='BANK_TRANSFER'&&intent.request_hash!==hash)fail(409,'BANK_TRANSFER_CONFIG_CHANGED','Tài khoản ngân hàng nhận tiền đã thay đổi. Cần quản trị viên đối soát; chưa thể xác nhận hoặc tạo hướng dẫn mới.');if(String(intent.customer_id)!==actor)fail(503,'PAYMENT_DATA_INVALID');if(intent.method!==method)fail(409,'PAYMENT_METHOD_LOCKED','Đơn đã có phương thức thanh toán. Liên hệ hỗ trợ trước khi thay đổi.');if(String(intent.amount_vnd)!==amount)fail(409,'PAYMENT_ORDER_AMOUNT_CHANGED');}
   else{
    await account(c,actor,'CUSTOMER');intent={id:id(),booking_id:kind==='booking'?orderId:null,product_order_id:kind==='product'?orderId:null,customer_id:actor,creation_operation_id:operationId,request_hash:hash,method,status:method==='CASH'?'UNPAID':'PENDING',environment:method==='VNPAY'?'SANDBOX':'QA',currency:'VND',amount_vnd:amount,received_vnd:'0',paid_vnd:'0',paid_at:null,created_at:now()};intent.bank_reference=method==='BANK_TRANSFER'?'CH'+(kind==='booking'?'B':'P')+intent.id.toUpperCase():null;
    await c.execute('INSERT INTO payment_intents(id,booking_id,product_order_id,customer_id,creation_operation_id,request_hash,method,status,environment,currency,amount_vnd,bank_reference) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',[intent.id,intent.booking_id,intent.product_order_id,actor,operationId,hash,method,intent.status,intent.environment,'VND',amount,intent.bank_reference]);
    await appendPaymentAudit(c,intent.id,'created:'+operationId,actor,'PAYMENT_CREATED',{method,amountVnd:amount,environment:intent.environment});
   }
   const attempt=method==='VNPAY'?await newAttempt(c,intent,operationId,buildAttempt):null;
   return{...await attemptView(c,intent,attempt),bankReference:intent.bank_reference};
  });},
  async retry(intentId,actor,operationId,buildAttempt){return tx(async c=>{const s=await scope(c,intentId,actor);await assertProductPaymentOpen(c,s.kind,orderIdOf(s.intent));const amount=payableOrder(s.kind,s.order);if(amount!==String(s.intent.amount_vnd))fail(409,'PAYMENT_ORDER_AMOUNT_CHANGED');await legacyGuard(c,s.kind,orderIdOf(s.intent));return attemptView(c,s.intent,await newAttempt(c,s.intent,operationId,buildAttempt));});},
  async readOwned(kind,orderId,actor){return tx(async c=>{const column=kind==='booking'?'booking_id':'product_order_id';const[rows]=await c.execute('SELECT * FROM payment_intents WHERE '+column+'=? AND customer_id=?',[orderId,actor]);if(!rows[0])return null;const s=await scope(c,rows[0].id,actor);const[a]=await c.execute('SELECT * FROM payment_attempts WHERE intent_id=? ORDER BY created_at DESC,id DESC LIMIT 1',[s.intent.id]);return{...await attemptView(c,s.intent,a[0]),bankReference:s.intent.bank_reference};});},
  async readAttempt(txnRef,actor){return tx(async c=>{const[rows]=await c.execute('SELECT * FROM payment_attempts WHERE txn_ref=?',[txnRef]);if(!rows[0])fail(404,'PAYMENT_NOT_FOUND');const s=await scope(c,rows[0].intent_id,actor);return attemptView(c,s.intent,rows[0]);});},
  async confirm(intentId,actor,input,evidenceNamespace,staff=false){return tx(async c=>{
   const s=await scope(c,intentId);if(!staff)await account(c,actor,'ADMIN');else{const[users]=await c.execute("SELECT id,role,status FROM users WHERE id=? FOR SHARE",[actor]);if(!users[0]||!['EMPLOYEE','STAFF'].includes(users[0].role)||users[0].status!=='ACTIVE')fail(403,'PAYMENT_ROLE_FORBIDDEN');if(s.kind!=='product')fail(403,'PAYMENT_ROLE_FORBIDDEN');const[a]=await c.execute("SELECT a.id FROM product_delivery_assignments a JOIN employees e ON e.id=a.employee_id WHERE a.product_order_id=? AND e.user_id=? AND e.status='ACTIVE' AND e.verification_status='VERIFIED' AND a.voided_at IS NULL AND a.status IN ('IN_PROGRESS','DONE') FOR SHARE",[orderIdOf(s.intent),actor]);if(!a.length)fail(403,'PAYMENT_STAFF_ASSIGNMENT_REQUIRED');}
   const hash=requestHash({intentId,actor,...input}),[prior]=await c.execute('SELECT * FROM payment_confirmations WHERE actor_user_id=? AND operation_id=? FOR SHARE',[actor,input.operationId]);
   if(prior[0]){if(prior[0].request_hash!==hash||String(prior[0].intent_id)!==intentId)fail(409,'PAYMENT_OPERATION_CONFLICT');return{payment:await view(c,s.intent,true),replayed:true};}
   if(!['CASH','BANK_TRANSFER'].includes(s.intent.method)&&!(staff&&s.intent.method==='VNPAY'))fail(409,'PAYMENT_PROVIDER_VERIFICATION_REQUIRED','VNPay cần xác nhận bởi nhân viên theo quy trình đơn sản phẩm.');
   if(s.intent.environment!=='QA')fail(409,'PAYMENT_ENVIRONMENT_INVALID');
   if(s.intent.method==='BANK_TRANSFER'&&s.intent.request_hash!==paymentBindingHash({kind:s.kind,orderId:orderIdOf(s.intent),actor:String(s.intent.customer_id),method:'BANK_TRANSFER'},evidenceNamespace))fail(409,'BANK_TRANSFER_CONFIG_CHANGED','Tài khoản nhận tiền đã thay đổi; cần đối soát khoản chuyển trước khi xác nhận.');
   await assertProductPaymentOpen(c,s.kind,orderIdOf(s.intent));
   const amount=payableOrder(s.kind,s.order);await legacyGuard(c,s.kind,orderIdOf(s.intent));
   if(amount!==String(s.intent.amount_vnd)||amount!==input.amountVnd)fail(409,'PAYMENT_AMOUNT_MISMATCH','Số tiền không khớp số tiền phải thu.');
   if(!['UNPAID','PENDING'].includes(s.intent.status)||BigInt(s.intent.received_vnd)!==0n)fail(409,'PAYMENT_ALREADY_CONFIRMED','Khoản thu đã được ghi nhận hoặc đang cần đối soát.');
   const receiptId=id(),evidence=requestHash({method:s.intent.method,namespace:evidenceNamespace,reference:input.reference});
   await c.execute('INSERT INTO payment_confirmations(id,intent_id,attempt_id,confirmation_key,operation_id,request_hash,actor_user_id,method,amount_vnd,environment,reference,evidence_hash) VALUES(?,?,NULL,?,?,?,?,?,?,?,?,?)',[receiptId,intentId,'manual:'+intentId,input.operationId,hash,actor,s.intent.method,amount,'QA',input.reference,evidence]);
   await c.execute("UPDATE payment_intents SET status='PAID',received_vnd=?,paid_vnd=?,paid_at=? WHERE id=?",[amount,amount,now(),intentId]);Object.assign(s.intent,{status:'PAID',received_vnd:amount,paid_vnd:amount,paid_at:now()});
   await appendPaymentAudit(c,intentId,'confirmed:'+input.operationId,actor,'MANUAL_RECEIPT_CONFIRMED',{receiptId,method:s.intent.method,amountVnd:amount});return{payment:await view(c,s.intent,true),replayed:false};
  });},
  async staffIntentMethod(orderId){
   const[rows]=await pool.execute('SELECT method FROM payment_intents WHERE product_order_id=?',[orderId]);
   if(rows.length===1)return rows[0].method;
   if(!rows.length){
    const[orders]=await pool.execute('SELECT payment_choice FROM product_orders WHERE id=?',[orderId]);
    if(orders.length===1&&orders[0].payment_choice==='CASH')return 'CASH';
   }
   fail(404,'PAYMENT_NOT_FOUND');
  },
  async staffConfirmProduct(orderId,actor,input,evidenceNamespace='QA_CASH'){
   let[rows]=await pool.execute("SELECT id FROM payment_intents WHERE product_order_id=?",[orderId]);
   if(!rows.length){
    const[orders]=await pool.execute("SELECT customer_id,payment_choice FROM product_orders WHERE id=?",[orderId]);
    if(orders.length!==1)fail(404,'PAYMENT_ORDER_NOT_FOUND');
    if(orders[0].payment_choice!=='CASH')fail(404,'PAYMENT_NOT_FOUND');
    await this.initiate({kind:'product',orderId,actor:String(orders[0].customer_id),method:'CASH',operationId:input.operationId});
    [rows]=await pool.execute("SELECT id FROM payment_intents WHERE product_order_id=?",[orderId]);
   }
   if(rows.length!==1)fail(404,'PAYMENT_NOT_FOUND');
   return this.confirm(String(rows[0].id),actor,input,evidenceNamespace,true);
  },
  async callback(result){return tx(async c=>{
   const[initial]=await c.execute('SELECT * FROM payment_attempts WHERE txn_ref=?',[result.txnRef]);if(!initial[0])return{RspCode:'01',Message:'Order not found'};
   const s=await scope(c,initial[0].intent_id),[locked]=await c.execute('SELECT * FROM payment_attempts WHERE id=? FOR UPDATE',[initial[0].id]),attempt=locked[0],params=json(attempt.parameters);
   if(s.intent.method!=='VNPAY'||s.intent.environment!=='SANDBOX'||attempt.currency!=='VND'||s.intent.currency!=='VND'||result.currency!=='VND'||String(attempt.amount_vnd)!==result.amountVnd||String(s.intent.amount_vnd)!==result.amountVnd)return{RspCode:'04',Message:'Invalid amount'};
   if(params.vnp_TxnRef!==attempt.txn_ref||params.vnp_CurrCode!=='VND'||params.vnp_Amount!==(BigInt(attempt.amount_vnd)*100n).toString())fail(503,'PAYMENT_DATA_INVALID');
   if(params.vnp_TmnCode!==result.tmnCode)return{RspCode:'97',Message:'Invalid merchant'};
   const[seen]=await c.execute('SELECT id,event_type FROM payment_audit WHERE intent_id=? AND operation_key=?',[s.intent.id,'callback:'+result.digest]);
   if(seen.length)return{RspCode:'02',Message:'Order already confirmed'};
   if(attempt.status==='SUCCEEDED'){
    const[receipts]=await c.execute('SELECT * FROM payment_confirmations WHERE attempt_id=? FOR SHARE',[attempt.id]);
    if(receipts.length!==1||receipts[0].intent_id!==s.intent.id||String(receipts[0].amount_vnd)!==String(attempt.amount_vnd)||receipts[0].reference!==attempt.provider_reference)fail(503,'PAYMENT_DATA_INVALID');
    if(result.success&&attempt.provider_reference===result.providerReference)return{RspCode:'02',Message:'Order already confirmed'};
    // Preserve the receipt; a signed contradictory observation requires human review, never another credit/refund.
    await appendPaymentAudit(c,s.intent.id,'callback:'+result.digest,null,'PROVIDER_STATUS_CONFLICT',{attemptId:attempt.id,responseCode:result.responseCode,transactionStatus:result.transactionStatus,reason:result.success?'REFERENCE_CONFLICT':'STATUS_CONFLICT'});
    return{RspCode:'00',Message:'Confirm Success'};
   }
   if(attempt.callback_digest===result.digest)return{RspCode:'02',Message:'Order already confirmed'};
   if(!result.success){
    const next=result.finalFailure?'FAILED':result.transactionStatus==='01'?'PENDING':'REVIEW_REQUIRED';
    await c.execute('UPDATE payment_attempts SET status=?,response_code=?,transaction_status=?,callback_digest=? WHERE id=?',[next,result.responseCode,result.transactionStatus,result.digest,attempt.id]);
    if(next==='REVIEW_REQUIRED'&&s.intent.status!=='PAID')await c.execute("UPDATE payment_intents SET status='REVIEW_REQUIRED' WHERE id=?",[s.intent.id]);
    await appendPaymentAudit(c,s.intent.id,'callback:'+result.digest,null,'PROVIDER_PENDING_OR_FAILED',{attemptId:attempt.id,responseCode:result.responseCode,transactionStatus:result.transactionStatus});return{RspCode:'00',Message:'Confirm Success'};
   }
   const[existing]=await c.execute('SELECT * FROM payment_confirmations WHERE attempt_id=? OR confirmation_key=? FOR SHARE',[attempt.id,'vnpay:'+result.providerReference]);
   if(existing.length){if(existing.some(r=>r.attempt_id!==attempt.id||String(r.amount_vnd)!==result.amountVnd))fail(409,'VNPAY_REFERENCE_CONFLICT');return{RspCode:'02',Message:'Order already confirmed'};}
   await assertProductPaymentOpen(c,s.kind,orderIdOf(s.intent));
   let reason=null;
   try{if(payableOrder(s.kind,s.order)!==result.amountVnd)reason='ORDER_AMOUNT_CHANGED';}catch{reason='ORDER_NOT_PAYABLE';}
   if(s.order.status==='CANCELLED')reason='ORDER_CANCELLED';
   if(!result.payDate||result.payDate.getTime()<Math.floor(new Date(attempt.created_at).getTime()/1000)*1000||result.payDate>new Date(attempt.expires_at))reason=reason||'PAYMENT_TIME_REVIEW';
   if(BigInt(s.intent.received_vnd)>0n)reason=reason||'EXCESS_PAYMENT';
   const receipt={id:id(),intent_id:s.intent.id,attempt_id:attempt.id,amount_vnd:result.amountVnd};
   await c.execute('INSERT INTO payment_confirmations(id,intent_id,attempt_id,confirmation_key,operation_id,request_hash,actor_user_id,method,amount_vnd,environment,reference,evidence_hash) VALUES(?,?,?,?,NULL,?,NULL,?,?,?,?,?)',[receipt.id,s.intent.id,attempt.id,'vnpay:'+result.providerReference,result.digest,'VNPAY',result.amountVnd,'SANDBOX',result.providerReference,requestHash({tmnCode:result.tmnCode,reference:result.providerReference})]);
   const received=(BigInt(s.intent.received_vnd)+BigInt(result.amountVnd)).toString();
   if(!reason){await c.execute("UPDATE payment_intents SET status='PAID',received_vnd=?,paid_vnd=?,paid_at=? WHERE id=?",[received,result.amountVnd,now(),s.intent.id]);Object.assign(s.intent,{status:'PAID',received_vnd:received,paid_vnd:result.amountVnd,paid_at:now()});}
   else{const next=s.intent.status==='PAID'?'PAID':'REVIEW_REQUIRED';await c.execute('UPDATE payment_intents SET status=?,received_vnd=? WHERE id=?',[next,received,s.intent.id]);Object.assign(s.intent,{status:next,received_vnd:received});await ensureRefundObligation(c,s.intent,receipt,reason);}
   await c.execute("UPDATE payment_attempts SET status='SUCCEEDED',provider_reference=?,response_code=?,transaction_status=?,callback_digest=? WHERE id=?",[result.providerReference,result.responseCode,result.transactionStatus,result.digest,attempt.id]);
   await appendPaymentAudit(c,s.intent.id,'callback:'+result.digest,null,reason?'PROVIDER_RECEIPT_REVIEW':'PROVIDER_RECEIPT_CONFIRMED',{attemptId:attempt.id,receiptId:receipt.id,amountVnd:result.amountVnd,reason});return{RspCode:'00',Message:'Confirm Success'};
  });},
  async reconciliationAttempt(intentId,actor){return tx(async c=>{const s=await scope(c,intentId);await account(c,actor,'ADMIN');if(s.intent.method!=='VNPAY')fail(409,'PAYMENT_METHOD_NOT_ONLINE');const[rows]=await c.execute('SELECT * FROM payment_attempts WHERE intent_id=? ORDER BY created_at DESC,id DESC LIMIT 1',[intentId]);if(!rows[0])fail(404,'PAYMENT_ATTEMPT_NOT_FOUND');return{...rows[0],parameters:json(rows[0].parameters)};});},
  async unresolved(intentId,actor,operationId,responseCode){return tx(async c=>{const s=await scope(c,intentId);await account(c,actor,'ADMIN');const[prior]=await c.execute('SELECT * FROM payment_audit WHERE intent_id=? AND operation_key=?',[intentId,'reconcile:'+operationId]);if(!prior.length)await appendPaymentAudit(c,intentId,'reconcile:'+operationId,actor,'RECONCILIATION_UNRESOLVED',{responseCode});return{payment:await view(c,s.intent,true),verified:false};});},
  async customerHistory(actor,{page,limit}){
   await assertPaymentSchema(pool);
   const [count]=await pool.execute('SELECT COUNT(*) AS total FROM payment_intents WHERE customer_id=?',[actor]);
   const [rows]=await pool.query('SELECT * FROM payment_intents WHERE customer_id=? ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?',[actor,limit,(page-1)*limit]);
   const items=[];for(const row of rows){if(String(row.customer_id)!==actor)fail(503,'PAYMENT_DATA_INVALID');items.push(await view(pool,row));}
   return {items,total:Number(count[0].total),page,limit};
  },
  async adminList(filters){
   await assertPaymentSchema(pool);const terms=[],args=[];
   for(const [key,column]of [['status','i.status'],['method','i.method'],['environment','i.environment']])if(filters[key]){terms.push(column+'=?');args.push(filters[key]);}
   if(filters.kind){terms.push('i.'+(filters.kind==='booking'?'booking_id':'product_order_id')+' IS NOT NULL');}
   if(filters.from){terms.push('i.created_at>=?');args.push(filters.from);}if(filters.to){terms.push('i.created_at<?');args.push(filters.to);}
   if(filters.q){terms.push('(i.id LIKE ? OR CAST(i.booking_id AS CHAR)=? OR CAST(i.product_order_id AS CHAR)=? OR u.full_name LIKE ?)');args.push('%'+filters.q+'%',filters.q,filters.q,'%'+filters.q+'%');}
   const where=terms.length?' WHERE '+terms.join(' AND '):'';
   const[count]=await pool.execute('SELECT COUNT(*) AS total FROM payment_intents i JOIN users u ON u.id=i.customer_id'+where,args);
   const[rows]=await pool.query('SELECT i.*,u.full_name AS customer_name FROM payment_intents i JOIN users u ON u.id=i.customer_id'+where+' ORDER BY i.created_at DESC,i.id DESC LIMIT ? OFFSET ?',[...args,filters.limit,(filters.page-1)*filters.limit]);
   const items=[];for(const row of rows)items.push({...await view(pool,row,true),customerName:row.customer_name});return{items,total:Number(count[0].total),page:filters.page,limit:filters.limit};
  },
  async adminDetail(intentId,actor){return tx(async c=>{const s=await scope(c,intentId);await account(c,actor,'ADMIN');const[audit]=await c.execute('SELECT id,event_type,actor_user_id,detail,created_at FROM payment_audit WHERE intent_id=? ORDER BY id',[intentId]);return{payment:await view(c,s.intent,true),audit:audit.map(e=>({id:String(e.id),event:e.event_type,actorUserId:e.actor_user_id==null?null:String(e.actor_user_id),detail:Object.fromEntries(Object.entries(json(e.detail)||{}).filter(([k,v])=>['receiptId','attemptId','txnRef','method','amountVnd','environment','reason','responseCode','transactionStatus','orderType','orderId'].includes(k)&&(v===null||typeof v==='string'))),at:new Date(e.created_at).toISOString()}))};});},
 };
}
