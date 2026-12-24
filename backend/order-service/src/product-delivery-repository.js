// Proposed Order-owned persistence for011. No writes occur on import.
// Activation requires an owner-confirmed policy AND all shared-workload participants.
import {HttpError} from '../../shared/http.js';
import {operationId} from '../../payment-service/src/payment-v2-domain.js';
import {productTransaction,sqlHash,asJSON} from '../../shared/product-fulfillment-runtime.js';
import {requireProductDeliverySchema} from './product-delivery-schema.js';
import {planProductDeliveryAssignment,planProductDeliveryTransition,planProductDeliveryVoid,productDeliveryRequestHash,requireProductDeliveryDone,productDeliveryMode} from './product-delivery-contract.js';
const fail=(s,c)=>{throw new HttpError(s,c,c)};
const id=x=>{if(typeof x!=='string'||!/^[1-9]\d{0,18}$/.test(x)||BigInt(x)>9223372036854775807n)fail(400,'INVALID_PRODUCT_DELIVERY_ID');return x};
const rev=x=>{const n=typeof x==='string'&&/^[1-9]\d*$/.test(x)?Number(x):x;if(!Number.isSafeInteger(n)||n<1)fail(503,'PRODUCT_DELIVERY_DATA_INVALID');return n};
function iso(value){if(value==null)return null;if(!(value instanceof Date)&&typeof value!=='string')fail(503,'PRODUCT_DELIVERY_DATA_INVALID');const text=typeof value==='string'&&/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{1,3})?$/.test(value)?value.replace(' ','T')+'Z':value;const d=new Date(text);if(!Number.isFinite(d.getTime()))fail(503,'PRODUCT_DELIVERY_DATA_INVALID');return d.toISOString()}
function assignment(row){if(!row)return null;return{...row,id:String(row.id),product_order_id:String(row.product_order_id),employee_id:String(row.employee_id),revision:rev(row.revision)}}
export function productDeliveryJob(row,{detail=false,contact,canManage,assignedEmployeeName}={}){
 const x=assignment(row);if(!x||x.assigned_at==null||!['ASSIGNED','ACCEPTED','IN_PROGRESS','DONE'].includes(x.status))fail(503,'PRODUCT_DELIVERY_DATA_INVALID');
 const result={id:x.id,productOrderId:x.product_order_id,status:x.status,revision:x.revision,assignedAt:iso(x.assigned_at),acceptedAt:iso(x.accepted_at),startedAt:iso(x.started_at),deliveredAt:iso(x.delivered_at),voided:x.voided_at!=null};
 if(canManage!==undefined)result.canManage=canManage;if(typeof assignedEmployeeName==='string')result.assignedEmployeeName=assignedEmployeeName;
 const stage=['ASSIGNED','ACCEPTED','IN_PROGRESS','DONE'].indexOf(result.status);let previous=result.assignedAt;if(result.revision<stage+1||result.voided&&stage>1)fail(503,'PRODUCT_DELIVERY_DATA_INVALID');for(const[field,index]of[['acceptedAt',1],['startedAt',2],['deliveredAt',3]]){const value=result[field];if(stage>=index){if(value===null||value<previous)fail(503,'PRODUCT_DELIVERY_DATA_INVALID');previous=value}else if(value!==null)fail(503,'PRODUCT_DELIVERY_DATA_INVALID')}
 if(detail){let c;try{c=asJSON(contact)}catch{fail(503,'PRODUCT_DELIVERY_CONTACT_INVALID')}if(!c||typeof c.name!=='string'||typeof c.phone!=='string'||typeof c.address!=='string')fail(503,'PRODUCT_DELIVERY_CONTACT_INVALID');result.contact={name:c.name,phone:c.phone,address:c.address,...(typeof c.region==='string'?{region:c.region}:{})};if(row.payment_method)result.payment={method:row.payment_method,status:row.payment_status,amountVnd:String(row.payment_amount_vnd)}}
 return result;
}
function receiptData(row){
 const data=asJSON(row.result_json);
 if(!data||data.version!==1||data.state!=='COMMITTED'||data.operationId!==row.operation_id||String(data.productOrderId)!==String(row.product_order_id)||String(data.assignmentId)!==String(row.assignment_id)||data.status!==row.result_status||data.revision!==rev(row.result_revision)||data.action!==row.action||!data.input)fail(503,'PRODUCT_DELIVERY_RECEIPT_INVALID');
 let hash;try{hash=productDeliveryRequestHash({actorId:String(row.actor_user_id),orderId:String(row.product_order_id),assignmentId:row.action==='ASSIGN'?null:String(row.assignment_id),action:row.action,input:data.input})}catch{fail(503,'PRODUCT_DELIVERY_RECEIPT_INVALID')}
 if(sqlHash(row.request_hash)!==hash)fail(503,'PRODUCT_DELIVERY_RECEIPT_INVALID');
 const status={ASSIGN:'ASSIGNED',ACCEPT:'ACCEPTED',START:'IN_PROGRESS',DONE:'DONE'}[row.action];if(row.action==='VOID'?!['ASSIGNED','ACCEPTED'].includes(row.result_status):status!==row.result_status)fail(503,'PRODUCT_DELIVERY_RECEIPT_INVALID');if(row.action==='VOID'?row.actor_role!=='ADMIN':!['ADMIN','EMPLOYEE','STAFF'].includes(row.actor_role))fail(503,'PRODUCT_DELIVERY_RECEIPT_INVALID');if(row.action==='DONE'?!/^[a-f0-9]{32}$/.test(row.payment_confirmation_id??''):row.payment_confirmation_id!=null)fail(503,'PRODUCT_DELIVERY_RECEIPT_INVALID');
 if(rev(row.result_revision)!==Number(row.expected_revision)+1)fail(503,'PRODUCT_DELIVERY_RECEIPT_INVALID');
 return data;
}
function result(row,replayed=false){const d=receiptData(row);return{operationId:d.operationId,state:'COMMITTED',productOrderId:String(row.product_order_id),assignmentId:String(row.assignment_id),status:d.status,revision:d.revision,replayed}}
export function createProductDeliveryRepository(pool,{enabled=false,policyApproved=false,workload,assertSchema=requireProductDeliverySchema}={}){
 const ready=async({write=false,connection=pool}={})=>{
  if(policyApproved!==true)fail(409,'PRODUCT_DELIVERY_POLICY_NOT_APPROVED');
  if(write&&enabled!==true)fail(409,'PRODUCT_DELIVERY_ACTIONS_DISABLED');
  if(!workload||workload.version!==1||typeof workload.assertReady!=='function'||typeof workload.withLease!=='function'||typeof workload.assertAvailable!=='function')fail(503,'EMPLOYEE_WORKLOAD_PROTOCOL_NOT_READY');
  workload.assertReady();
  const schema=await assertSchema(connection);if(schema?.state!=='APPLIED')fail(503,'PRODUCT_DELIVERY_SCHEMA_UNPROVEN');
 };
 async function user(c,userId,role){id(userId);const[rows]=await c.execute('SELECT id,role,status FROM users WHERE id=? FOR SHARE',[userId]);if(rows.length!==1||rows[0].status!=='ACTIVE'||(role==='ADMIN'?rows[0].role!=='ADMIN':role==='CUSTOMER'?rows[0].role!=='CUSTOMER':role==='FULFILLMENT'?!['ADMIN','CUSTOMER'].includes(rows[0].role):!['EMPLOYEE','STAFF'].includes(rows[0].role)))fail(403,'PRODUCT_DELIVERY_FORBIDDEN');return{...rows[0],id:String(rows[0].id)}}
 async function employee(c,employeeId){const[rows]=await c.execute('SELECT e.id,e.user_id AS userId,e.status,e.verification_status AS verificationStatus,u.role AS userRole,u.status AS userStatus,u.full_name AS name FROM employees e JOIN users u ON u.id=e.user_id WHERE e.id=? FOR SHARE',[id(employeeId)]);if(rows.length!==1)fail(403,'STAFF_VERIFICATION_REQUIRED');return{...rows[0],id:String(rows[0].id),userId:String(rows[0].userId)}}
 function eligible(e){if(e.status!=='ACTIVE'||e.userStatus!=='ACTIVE'||!['EMPLOYEE','STAFF'].includes(e.userRole)||e.verificationStatus!=='VERIFIED')fail(403,'STAFF_VERIFICATION_REQUIRED');return e}
 async function payment(c,orderId){const[rows]=await c.execute('SELECT * FROM payment_intents WHERE product_order_id=? FOR UPDATE',[orderId]);if(rows.length>1)fail(409,'PRODUCT_FULFILLMENT_PAYMENT_POLICY_REQUIRED');if(!rows.length)return{intent:null,confirmations:[],attempts:[],refunds:[],audit:[]};const intent=rows[0],read=async table=>(await c.execute('SELECT * FROM '+table+' WHERE intent_id=? ORDER BY id FOR SHARE',[intent.id]))[0];return{intent,confirmations:await read('payment_confirmations'),attempts:await read('payment_attempts'),refunds:await read('refund_obligations'),audit:await read('payment_audit')}}
 async function context(c,orderId,actorId,{role='ADMIN',employeeId=null,assignmentId=null}={}){
  const[orders]=await c.execute('SELECT id,customer_id,status,total_amount,payment_choice,contact_snapshot FROM product_orders WHERE id=? FOR UPDATE',[id(orderId)]);if(orders.length!==1)fail(404,'PRODUCT_ORDER_NOT_FOUND');
  const order={...orders[0],id:String(orders[0].id),customer_id:String(orders[0].customer_id)};
  const p=await payment(c,orderId),actor=await user(c,actorId,role);
  let e=employeeId?await employee(c,employeeId):null;
  const[f]=await c.execute('SELECT * FROM product_fulfillments WHERE product_order_id=? FOR UPDATE',[orderId]);if(f.length!==1)fail(409,'PRODUCT_FULFILLMENT_POLICY_REQUIRED');
  const[policy]=await c.execute('SELECT * FROM product_delivery_contracts WHERE product_order_id=? FOR SHARE',[orderId]);if(policy.length>1)fail(503,'PRODUCT_DELIVERY_DATA_INVALID');
  const[rows]=await c.execute('SELECT * FROM product_delivery_assignments WHERE product_order_id=?'+(assignmentId?' AND id=?':' AND voided_at IS NULL')+' ORDER BY id FOR UPDATE',assignmentId?[orderId,assignmentId]:[orderId]);if(rows.length>1)fail(503,'PRODUCT_DELIVERY_DATA_INVALID');
  const x=assignment(rows[0]);if(!e&&x)e=await employee(c,x.employee_id);
  return{schemaState:'APPLIED',order,actor,employee:e,fulfillment:{...f[0],revision:rev(f[0].revision)},policy:policy[0]??null,assignment:x,payment:p};
 }
 async function staffUser(c,actorId){await user(c,actorId,'STAFF');const[e]=await c.execute('SELECT id,status,verification_status FROM employees WHERE user_id=? FOR SHARE',[actorId]);if(e.length!==1||e[0].status!=='ACTIVE'||e[0].verification_status!=='VERIFIED')fail(403,'STAFF_VERIFICATION_REQUIRED');return e[0]}
 async function known(c,op){const[rows]=await c.execute('SELECT * FROM product_delivery_commands WHERE operation_id=? FOR SHARE',[operationId(op)]);if(rows.length>1)fail(503,'PRODUCT_DELIVERY_RECEIPT_INVALID');return rows[0]??null}
 function bound(row,actorId,orderId,hash){if(String(row.actor_user_id)!==actorId||String(row.product_order_id)!==orderId||sqlHash(row.request_hash)!==hash)fail(409,'PRODUCT_DELIVERY_OPERATION_REUSED');return result(row,true)}
 async function now(c,previous){const[[clock]]=await c.execute('SELECT CURRENT_TIMESTAMP(3) AS instant');if(clock?.instant==null)fail(503,'PRODUCT_DELIVERY_CLOCK_UNPROVEN');if(previous!=null&&Date.parse(iso(clock.instant))<Date.parse(iso(previous)))fail(409,'PRODUCT_DELIVERY_CLOCK_REWIND');return clock.instant}
 async function writeReceipt(c,d,input,assignmentId,instant,why){
  const hash=productDeliveryRequestHash({actorId:d.actorUserId,orderId:d.productOrderId,assignmentId:d.action==='ASSIGN'?null:assignmentId,action:d.action,input});
  const data={version:1,state:'COMMITTED',operationId:d.operationId,productOrderId:d.productOrderId,assignmentId,action:d.action,status:d.status,revision:d.resultRevision,input};
  const row={operation_id:d.operationId,product_order_id:d.productOrderId,assignment_id:assignmentId,actor_user_id:d.actorUserId,actor_role:d.actorRole,action:d.action,expected_revision:d.expectedRevision,result_revision:d.resultRevision,result_status:d.status,payment_confirmation_id:d.paymentReceiptId,request_hash:Buffer.from(hash,'hex'),result_json:JSON.stringify(data),reason:why,occurred_at:instant};
  await c.execute('INSERT INTO product_delivery_commands(operation_id,product_order_id,assignment_id,actor_user_id,actor_role,action,expected_revision,result_revision,result_status,payment_confirmation_id,request_hash,result_json,reason,occurred_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',Object.values(row));return result(row);
 }
 async function transaction(actorUserId,work){
  const c=await pool.getConnection();let discarded=false;
  const discard=()=>{if(discarded)return;discarded=true;try{c.destroy()}catch{}};
  try{
   try{await c.query("SET SESSION time_zone = '+00:00'")}catch{discard();fail(503,'PRODUCT_DELIVERY_SESSION_UNPROVEN')}
   return await workload.withLease(c,{actorUserId},lease=>productTransaction({getConnection:async()=>({query:c.query.bind(c),execute:c.execute.bind(c),beginTransaction:c.beginTransaction.bind(c),commit:c.commit.bind(c),rollback:c.rollback.bind(c),release(){},destroy:lease.discard})},work),{discard});
  }finally{if(!discarded)c.release()}
 }
 return Object.freeze({
  async fulfillmentTransaction(orderId,actorId,fulfillmentStatus,work){
   await ready();id(orderId);id(actorId);
   const[peek]=await pool.execute('SELECT e.user_id AS userId FROM product_delivery_assignments a JOIN employees e ON e.id=a.employee_id WHERE a.product_order_id=? AND a.voided_at IS NULL',[orderId]);
   if(peek.length>1)fail(503,'PRODUCT_DELIVERY_DATA_INVALID');
   const run=async(c,leaseUserId)=>{const ctx=await context(c,orderId,actorId,{role:'FULFILLMENT'});if(ctx.assignment&&ctx.employee?.userId!==leaseUserId)fail(409,'PRODUCT_DELIVERY_SCOPE_CHANGED');return work(c,{...ctx,workloadLeaseUserId:leaseUserId})};
   return peek.length?transaction(id(String(peek[0].userId)),c=>run(c,String(peek[0].userId))):productTransaction(pool,c=>run(c,null));
  },
  async fenceFulfillment(c,ctx,command,{prepare=false,deliveryContext}={}){
   await ready({connection:c});
   if(command.status==='COMPLETED')return this.requireDoneWithinTransaction(c,ctx,command.paymentReceiptId);
   if(command.status!=='CANCELLED')fail(409,'PRODUCT_DELIVERY_FULFILLMENT_ACTION_INVALID');
   if(prepare){if(!deliveryContext)fail(503,'PRODUCT_DELIVERY_CANCELLATION_PARTICIPANT_REQUIRED');return this.voidWithinTransaction(c,deliveryContext,{operationId:command.operationId,reason:command.reason})}
   const[rows]=await c.execute('SELECT * FROM product_delivery_assignments WHERE product_order_id=? ORDER BY id FOR UPDATE',[ctx.order.id]);
   if(rows.length>1)fail(503,'PRODUCT_DELIVERY_CANCELLATION_EVIDENCE_INVALID');if(!rows.length)return{voidRequired:false};
   const x=assignment(rows[0]),r=await known(c,command.operationId);
   if(x.voided_at==null||!['ASSIGNED','ACCEPTED'].includes(x.status)||!r||r.action!=='VOID'||String(r.actor_user_id)!==ctx.actor.id||String(r.assignment_id)!==x.id||String(r.product_order_id)!==ctx.order.id||rev(r.result_revision)!==x.revision||r.result_status!==x.status)fail(503,'PRODUCT_DELIVERY_CANCELLATION_EVIDENCE_INVALID');
   receiptData(r);return{voidRequired:true,assignmentId:x.id};
  },
  async capabilities(){if(policyApproved!==true)return{enabled:false,policyStatus:'PENDING_OWNER_DECISION',schemaState:'NOT_VERIFIED'};await ready();return{enabled:enabled===true,policyStatus:'CONFIRMED',schemaState:'APPLIED',workloadProtocol:1}},
  async initialize(c,orderId){if(enabled!==true)return false;await ready({write:true,connection:c});await c.execute('INSERT INTO product_delivery_contracts(product_order_id,contract_version) VALUES(?,1)',[id(orderId)]);return true},
  async assign(orderId,actorId,input){
   await ready({write:true});id(orderId);id(actorId);
   // Validate/hash before connection checkout; the target user is rechecked under locks.
   const hash=productDeliveryRequestHash({actorId,orderId,action:'ASSIGN',input});id(input.employeeId);
   const[peek]=await pool.execute('SELECT user_id AS userId FROM employees WHERE id=?',[input.employeeId]);if(peek.length!==1)fail(403,'STAFF_VERIFICATION_REQUIRED');const leaseUserId=id(String(peek[0].userId));
   return transaction(leaseUserId,async c=>{
   const ctx=await context(c,orderId,actorId,{role:actorId===leaseUserId?'STAFF':'ADMIN',employeeId:input.employeeId});
    if(ctx.employee.userId!==leaseUserId)fail(409,'PRODUCT_DELIVERY_SCOPE_CHANGED');
    const prior=await known(c,input.operationId);if(prior)return bound(prior,actorId,orderId,hash);
   const d=planProductDeliveryAssignment(ctx,input);await workload.assertAvailable(c,{employeeId:ctx.employee.id,userId:leaseUserId});
    const instant=await now(c);
    const[created]=await c.execute("INSERT INTO product_delivery_assignments(product_order_id,employee_id,assigned_by,status,revision,assigned_at,updated_at) VALUES(?,?,?,'ASSIGNED',1,?,?)",[orderId,ctx.employee.id,actorId,instant,instant]);
    const assignmentId=id(String(created.insertId));return writeReceipt(c,d,{...input,reason:d.reason},assignmentId,instant,d.reason);
   });
  },
  async transition(assignmentId,actorId,input){
   await ready({write:true});id(assignmentId);id(actorId);operationId(input?.operationId);
   const[peek]=await pool.execute('SELECT product_order_id AS orderId FROM product_delivery_assignments WHERE id=?',[assignmentId]);if(peek.length!==1)fail(404,'PRODUCT_DELIVERY_NOT_FOUND');const orderId=id(String(peek[0].orderId));
   const action={ACCEPTED:'ACCEPT',IN_PROGRESS:'START',DONE:'DONE'}[input.status];const hash=productDeliveryRequestHash({actorId,orderId,assignmentId,action,input});
   return transaction(actorId,async c=>{
    const ctx=await context(c,orderId,actorId,{role:'STAFF',assignmentId});
    if(!ctx.assignment||ctx.employee?.userId!==actorId)fail(404,'PRODUCT_DELIVERY_NOT_FOUND');eligible(ctx.employee);
    const prior=await known(c,input.operationId);if(prior)return bound(prior,actorId,orderId,hash);
    if(input.status==='DONE'&&(!ctx.payment?.intent||ctx.payment.intent.method!=='CASH'))fail(409,ctx.payment?.intent?'PRODUCT_DELIVERY_PAYMENT_METHOD_POLICY_REQUIRED':'PRODUCT_FULFILLMENT_PAYMENT_POLICY_REQUIRED');
    const d=planProductDeliveryTransition(ctx,input);
    if(d.action==='START')await workload.assertAvailable(c,{employeeId:ctx.employee.id,userId:actorId,excludeDeliveryAssignmentId:assignmentId});
    const field={ACCEPT:'accepted_at',START:'started_at',DONE:'delivered_at'}[d.action],instant=await now(c,ctx.assignment.started_at??ctx.assignment.accepted_at??ctx.assignment.assigned_at);
    const[u]=await c.execute('UPDATE product_delivery_assignments SET status=?,revision=revision+1,'+field+'=?,updated_at=? WHERE id=? AND revision=? AND status=? AND voided_at IS NULL',[d.status,instant,instant,assignmentId,d.expectedRevision,ctx.assignment.status]);
    if(u.affectedRows!==1)fail(409,'PRODUCT_DELIVERY_STALE_VERSION');
    return writeReceipt(c,d,input,assignmentId,instant,'Staff delivery '+d.action);
   });
  },
  async claim(orderId,actorId,input){
   const[e]=await pool.execute('SELECT id FROM employees WHERE user_id=?',[id(actorId)]);if(e.length!==1)fail(403,'STAFF_VERIFICATION_REQUIRED');
   return this.assign(id(orderId),id(actorId),{...input,employeeId:String(e[0].id)});
  },
  async inspectAdmin(orderId,actorId,op){
   await ready();id(orderId);id(actorId);
   return productTransaction(pool,async c=>{await user(c,actorId,'ADMIN');const row=await known(c,op);if(!row||String(row.product_order_id)!==orderId)fail(404,'PRODUCT_DELIVERY_OPERATION_NOT_FOUND');if(String(row.actor_user_id)!==actorId)fail(403,'PRODUCT_DELIVERY_FORBIDDEN');return result(row,true)});
  },
  async inspectAssignment(assignmentId,actorId,op){
   await ready();id(assignmentId);id(actorId);
   return productTransaction(pool,async c=>{await staffUser(c,actorId);const row=await known(c,op);if(!row||String(row.assignment_id)!==assignmentId)fail(404,'PRODUCT_DELIVERY_OPERATION_NOT_FOUND');if(String(row.actor_user_id)!==actorId)fail(403,'PRODUCT_DELIVERY_FORBIDDEN');return result(row,true)});
  },
  async readStaff(assignmentId,actorId){
   await ready();id(assignmentId);id(actorId);
   return productTransaction(pool,async c=>{
    await user(c,actorId,'STAFF');
    const[rows]=await c.execute('SELECT a.*,o.contact_snapshot,o.payment_choice AS order_payment_choice,o.total_amount AS order_total_amount,e.user_id AS owner_user_id,e.status AS employee_status,e.verification_status,pi.method AS payment_method,pi.status AS payment_status,pi.amount_vnd AS payment_amount_vnd FROM product_delivery_assignments a JOIN employees e ON e.id=a.employee_id JOIN product_orders o ON o.id=a.product_order_id LEFT JOIN payment_intents pi ON pi.product_order_id=o.id WHERE a.id=?',[assignmentId]);
    if(rows.length!==1)fail(404,'PRODUCT_DELIVERY_NOT_FOUND');if(rows[0].employee_status!=='ACTIVE'||rows[0].verification_status!=='VERIFIED')fail(403,'STAFF_VERIFICATION_REQUIRED');
    const row=rows[0];if(!row.payment_method&&row.order_payment_choice){row.payment_method=row.order_payment_choice;row.payment_status='UNPAID';row.payment_amount_vnd=String(Math.round(Number(row.order_total_amount)));}
    return productDeliveryJob(row,{detail:true,contact:row.contact_snapshot,canManage:String(row.owner_user_id)===actorId});
   });
  },
  async listStaff(actorId,{page=1,limit=20,status}={}){
   await ready();id(actorId);if(!Number.isSafeInteger(page)||page<1||page>10000||!Number.isSafeInteger(limit)||limit<1||limit>100||status!==undefined&&!['ASSIGNED','ACCEPTED','IN_PROGRESS','DONE'].includes(status))fail(400,'INVALID_PRODUCT_DELIVERY_FILTER');
   return productTransaction(pool,async c=>{
    await user(c,actorId,'STAFF');
    const[e]=await c.execute('SELECT id,status,verification_status FROM employees WHERE user_id=? FOR SHARE',[actorId]);if(e.length!==1||e[0].status!=='ACTIVE'||e[0].verification_status!=='VERIFIED')fail(403,'STAFF_VERIFICATION_REQUIRED');
    const from=' FROM product_delivery_assignments a JOIN employees e ON e.id=a.employee_id JOIN users u ON u.id=e.user_id',where=status?' WHERE a.status=?':'',args=status?[status]:[];
    const[[count]]=await c.execute('SELECT COUNT(*) AS total'+from+where,args);
    const[rows]=await c.query('SELECT a.*,e.user_id AS owner_user_id,u.full_name AS assigned_employee_name'+from+where+' ORDER BY a.assigned_at DESC,a.id DESC LIMIT ? OFFSET ?',[...args,limit,(page-1)*limit]);
    const total=Number(count?.total);if(count?.total==null||!Number.isSafeInteger(total)||total<0||rows.length>limit||rows.length>total)fail(503,'PRODUCT_DELIVERY_DATA_INVALID');
    const[availableRows]=status&&status!=='ASSIGNED'?[[]]:await c.query("SELECT o.id AS productOrderId,o.created_at AS createdAt,f.revision AS fulfillmentRevision FROM product_orders o JOIN product_delivery_contracts pc ON pc.product_order_id=o.id JOIN product_fulfillments f ON f.product_order_id=o.id LEFT JOIN product_delivery_assignments a ON a.product_order_id=o.id AND a.voided_at IS NULL WHERE o.status='PENDING' AND f.status='PENDING' AND f.active_operation_id IS NULL AND a.id IS NULL ORDER BY o.created_at,o.id LIMIT ?",[limit]);
    return{items:rows.map(x=>productDeliveryJob(x,{canManage:String(x.owner_user_id)===actorId,assignedEmployeeName:x.assigned_employee_name})),available:availableRows.map(x=>({productOrderId:String(x.productOrderId),createdAt:iso(x.createdAt),fulfillmentRevision:rev(x.fulfillmentRevision)})),total,page,limit};
   });
  },
  async adminContext(orderId,actorId){
   await ready();return productTransaction(pool,async c=>{
    const ctx=await context(c,id(orderId),id(actorId));const mode=productDeliveryMode({schemaState:'APPLIED',policy:ctx.policy,orderId:ctx.order.id});
    const[staff]=await c.execute("SELECT e.id,e.user_id AS userId,u.full_name AS name FROM employees e JOIN users u ON u.id=e.user_id WHERE e.status='ACTIVE' AND e.verification_status='VERIFIED' AND u.status='ACTIVE' AND u.role='EMPLOYEE' ORDER BY e.id LIMIT 101");
    if(staff.length>100)fail(503,'PRODUCT_DELIVERY_STAFF_READ_LIMIT');
    return{enabled:enabled===true,required:mode.required,fulfillmentRevision:ctx.fulfillment.revision,assignment:ctx.assignment?{...productDeliveryJob(ctx.assignment),employeeId:ctx.assignment.employee_id}:null,eligibleStaff:staff.map(x=>({id:String(x.id),name:x.name,workloadVerified:false})),capabilities:{assign:enabled===true&&mode.required&&ctx.order.status==='PENDING'&&ctx.fulfillment.status==='PENDING'&&ctx.fulfillment.active_operation_id==null&&!ctx.assignment}};
   });
  },
  async customerProjection(orderId){
   await ready();const[contracts]=await pool.execute('SELECT * FROM product_delivery_contracts WHERE product_order_id=?',[id(orderId)]);const mode=productDeliveryMode({schemaState:'APPLIED',policy:contracts[0]??null,orderId});if(!mode.required)return{required:false,mode:'ADMIN_ATTESTED'};
   const[rows]=await pool.execute('SELECT * FROM product_delivery_assignments WHERE product_order_id=? AND voided_at IS NULL ORDER BY id',[orderId]);if(rows.length>1)fail(503,'PRODUCT_DELIVERY_DATA_INVALID');
   const row=rows[0];return{required:true,mode:'STAFF_REQUIRED',status:row?.status??null,deliveredAt:row?iso(row.delivered_at):null};
  },
  async requireDoneWithinTransaction(c,ctx,receiptId){
   await ready({connection:c});const[policy]=await c.execute('SELECT * FROM product_delivery_contracts WHERE product_order_id=? FOR SHARE',[ctx.order.id]);
   const mode=productDeliveryMode({schemaState:'APPLIED',policy:policy[0]??null,orderId:ctx.order.id});if(!mode.required)return mode;
   const[a]=await c.execute('SELECT * FROM product_delivery_assignments WHERE product_order_id=? AND voided_at IS NULL ORDER BY id FOR UPDATE',[ctx.order.id]);if(a.length!==1)fail(409,'PRODUCT_DELIVERY_NOT_DONE');const x=assignment(a[0]),e=await employee(c,x.employee_id);
   const[commands]=await c.execute("SELECT * FROM product_delivery_commands WHERE product_order_id=? AND assignment_id=? AND action='DONE' ORDER BY occurred_at,operation_id",[ctx.order.id,x.id]);if(commands.length!==1)fail(409,'PRODUCT_DELIVERY_NOT_DONE');receiptData(commands[0]);
   return requireProductDeliveryDone({...ctx,schemaState:'APPLIED',policy:policy[0],assignment:x,employee:e,deliveryReceipt:commands[0]},receiptId);
  },
  async voidWithinTransaction(c,ctx,input){
   await ready({write:true,connection:c});
   // Caller must acquire the target employee lease BEFORE the authoritative order row.
   if(ctx.assignment&&(typeof ctx.workloadLeaseUserId!=='string'||ctx.workloadLeaseUserId!==ctx.employee?.userId))fail(503,'EMPLOYEE_WORKLOAD_PROTOCOL_NOT_READY');
   const prior=await known(c,input.operationId),hash=productDeliveryRequestHash({actorId:ctx.actor.id,orderId:ctx.order.id,assignmentId:ctx.assignment?.id??null,action:'VOID',input});
   if(prior)return bound(prior,ctx.actor.id,ctx.order.id,hash);
   const d=planProductDeliveryVoid(ctx,input);if(!d.voidRequired)return{voidRequired:false};
   const instant=await now(c,ctx.assignment.accepted_at??ctx.assignment.assigned_at);
   const[u]=await c.execute('UPDATE product_delivery_assignments SET revision=revision+1,voided_at=?,voided_by=?,void_reason=?,updated_at=? WHERE id=? AND revision=? AND voided_at IS NULL AND status IN(?,?)',[instant,ctx.actor.id,d.reason,instant,d.assignmentId,d.expectedRevision,'ASSIGNED','ACCEPTED']);
   if(u.affectedRows!==1)fail(409,'PRODUCT_DELIVERY_STALE_VERSION');return writeReceipt(c,d,{...input,reason:d.reason},d.assignmentId,instant,d.reason);
  },
 });
}
