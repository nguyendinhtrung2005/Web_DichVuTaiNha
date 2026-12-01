// Serializable SQL dependency double. Never a live database or provider/payment test.
import {serialize,deserialize} from 'node:v8';
import {HttpError} from '../../shared/http.js';
import {createProductDeliveryRepository} from '../../order-service/src/product-delivery-repository.js';
const clone=x=>deserialize(serialize(x));
export function deliveryFixture({paid=false}={}){
 const at=new Date('2026-11-30T00:00:00Z'),key='a'.repeat(32),receipt='b'.repeat(32);
 let state={
  users:new Map([['1',{id:'1',role:'ADMIN',status:'ACTIVE'}],['2',{id:'2',role:'CUSTOMER',status:'ACTIVE'}],['3',{id:'3',role:'EMPLOYEE',status:'ACTIVE'}],['4',{id:'4',role:'EMPLOYEE',status:'ACTIVE'}],['7',{id:'7',role:'ADMIN',status:'ACTIVE'}]]),
  employees:new Map([['5',{id:'5',userId:'3',status:'ACTIVE',verificationStatus:'VERIFIED',name:'Synthetic Staff A'}],['6',{id:'6',userId:'4',status:'ACTIVE',verificationStatus:'VERIFIED',name:'Synthetic Staff B'}]]),
  order:{id:'9',customer_id:'2',status:'PENDING',total_amount:'2000.00',payment_choice:'CASH',contact_snapshot:JSON.stringify({name:'Synthetic Customer',phone:'UNIT_TEST_NOT_A_PHONE',address:'Synthetic delivery address'})},
  fulfillment:{product_order_id:'9',status:'PENDING',revision:1,active_operation_id:null,completed_at:null,cancelled_at:null},
  policy:{product_order_id:'9',contract_version:1},assignments:new Map(),commands:new Map(),
  intent:{id:key,booking_id:null,product_order_id:'9',customer_id:'2',method:'CASH',status:'UNPAID',environment:'QA',currency:'VND',amount_vnd:'2000',received_vnd:'0',paid_vnd:'0',paid_at:null,created_at:at},
  confirmations:[],audit:[],attempts:[],refunds:[],
 };
 const f={events:[],clock:at,busy:false,schemaState:'APPLIED',commitUnknown:false,receiptFailure:false,rollbackFailure:false,nextId:21,get state(){return state}};
 f.pay=()=>{Object.assign(state.intent,{status:'PAID',received_vnd:'2000',paid_vnd:'2000',paid_at:at});state.confirmations=[{id:receipt,intent_id:key,attempt_id:null,operation_id:'86a01f22-dbd7-4458-b652-d05140d9f302',actor_user_id:'1',method:'CASH',amount_vnd:'2000',environment:'QA',reference:'QA-CONFIRMED-REFERENCE',evidence_hash:'d'.repeat(64),confirmed_at:at}];state.audit=[{intent_id:key,actor_user_id:'1',event_type:'MANUAL_RECEIPT_CONFIRMED',detail:{receiptId:receipt,amountVnd:'2000',method:'CASH'}}]};
 if(paid)f.pay();
 function response(data,sql,args=[],conn){
  const q=sql.replace(/\s+/g,' ').trim();f.events.push({sql:q,args:clone(args)});
  const rows=x=>[clone(x)],one=x=>rows(x?[x]:[]);
  if(q.startsWith('SET '))return rows([]);
  if(q==='SELECT CURRENT_TIMESTAMP(3) AS instant')return rows([{instant:f.clock}]);
  if(q.startsWith('SELECT user_id AS userId FROM employees'))return one([...data.employees.values()].find(e=>e.id===args[0]));
  if(q.startsWith('SELECT id,role,status FROM users'))return one(data.users.get(args[0]));
  if(q.startsWith('SELECT id,status,verification_status FROM employees')){const e=[...data.employees.values()].find(e=>e.userId===args[0]);return one(e?{id:e.id,status:e.status,verification_status:e.verificationStatus}:null)}
  if(q.includes('FROM employees e JOIN users u')){
   const list=[...data.employees.values()].map(e=>({...e,userRole:data.users.get(e.userId).role,userStatus:data.users.get(e.userId).status}));
   return rows(q.includes('WHERE e.id=?')?list.filter(e=>e.id===args[0]):list.filter(e=>e.status==='ACTIVE'&&e.verificationStatus==='VERIFIED'));
  }
  if(q.includes('FROM product_orders WHERE id=?'))return one(args[0]==='9'?data.order:null);
  if(q.includes('FROM payment_intents WHERE'))return one(data.intent);
  for(const[table,name]of[['payment_confirmations','confirmations'],['payment_attempts','attempts'],['refund_obligations','refunds'],['payment_audit','audit']])if(q.includes('FROM '+table+' '))return rows(data[name]);
  if(q.includes('FROM product_fulfillments WHERE'))return one(data.fulfillment);
  if(q.includes('FROM product_delivery_contracts WHERE'))return one(data.policy);
  if(q.startsWith('SELECT e.user_id AS userId FROM product_delivery_assignments'))return rows([...data.assignments.values()].filter(a=>a.product_order_id===args[0]&&a.voided_at==null).map(a=>({userId:data.employees.get(a.employee_id).userId})));
  if(q.startsWith('SELECT product_order_id AS orderId')){const a=data.assignments.get(args[0]);return one(a?{orderId:a.product_order_id}:null)}
  if(q.startsWith('SELECT a.*,o.contact_snapshot')){
   const a=data.assignments.get(args[0]),e=a?data.employees.get(a.employee_id):null;
   return one(a&&e.userId===args[1]?{...a,contact_snapshot:data.order.contact_snapshot,owner_user_id:e.userId,employee_status:e.status,verification_status:e.verificationStatus}:null);
  }
  if(q.includes('FROM product_delivery_assignments')){
   let list=[...data.assignments.values()];
   if(q.includes('WHERE product_order_id=?')){list=list.filter(a=>a.product_order_id===args[0]);if(q.includes('AND id=?'))list=list.filter(a=>a.id===args[1]);if(q.includes('AND voided_at IS NULL'))list=list.filter(a=>a.voided_at==null)}
   if(q.includes('WHERE employee_id=?')){list=list.filter(a=>a.employee_id===args[0]);if(q.includes('AND status=?'))list=list.filter(a=>a.status===args[1])}
   if(q.startsWith('SELECT COUNT'))return rows([{total:list.length}]);
   return rows(list);
  }
  if(q.includes('FROM product_delivery_commands')){
   if(q.includes('operation_id=?'))return one(data.commands.get(args[0]));
   return rows([...data.commands.values()].filter(x=>x.product_order_id===args[0]&&x.assignment_id===args[1]&&x.action==='DONE'));
  }
  if(/^(INSERT|UPDATE|DELETE)/.test(q)){
   assertOwned(q);if(conn)conn.dirty=true;
   if(q.startsWith('INSERT INTO product_delivery_assignments')){
    if([...data.assignments.values()].some(a=>a.product_order_id===args[0]&&a.voided_at==null))throw Object.assign(Error('SYNTHETIC_DUPLICATE'),{code:'ER_DUP_ENTRY'});
    const a={id:String(f.nextId++),product_order_id:args[0],employee_id:args[1],assigned_by:args[2],status:'ASSIGNED',revision:1,assigned_at:args[3],updated_at:args[4],accepted_at:null,started_at:null,delivered_at:null,voided_at:null};
    data.assignments.set(a.id,a);return[{insertId:a.id,affectedRows:1}];
   }
   if(q.startsWith('INSERT INTO product_delivery_commands')){
    if(f.receiptFailure){f.receiptFailure=false;throw Error('SYNTHETIC_RECEIPT_FAILURE')}
    const names=['operation_id','product_order_id','assignment_id','actor_user_id','actor_role','action','expected_revision','result_revision','result_status','payment_confirmation_id','request_hash','result_json','reason','occurred_at'];
    if(data.commands.has(args[0]))throw Object.assign(Error('SYNTHETIC_DUPLICATE'),{code:'ER_DUP_ENTRY'});
    data.commands.set(args[0],Object.fromEntries(names.map((n,i)=>[n,clone(args[i])])));return[{affectedRows:1}];
   }
   if(q.startsWith('UPDATE product_delivery_assignments SET status=')){
    const a=data.assignments.get(args[3]);if(!a||a.revision!==args[4]||a.status!==args[5]||a.voided_at!=null)return[{affectedRows:0}];
    a.status=args[0];a.revision++;a[/,(accepted_at|started_at|delivered_at)=/.exec(q)[1]]=args[1];a.updated_at=args[2];return[{affectedRows:1}];
   }
   if(q.startsWith('UPDATE product_delivery_assignments SET revision=')){
    const a=data.assignments.get(args[4]);if(!a||a.revision!==args[5]||a.voided_at!=null||!['ASSIGNED','ACCEPTED'].includes(a.status))return[{affectedRows:0}];
    Object.assign(a,{revision:a.revision+1,voided_at:args[0],voided_by:args[1],void_reason:args[2],updated_at:args[3]});return[{affectedRows:1}];
   }
   throw Error('UNEXPECTED_DML_DOUBLE');
  }
  throw Error('UNEXPECTED_SQL_DOUBLE '+q);
 }
 function assertOwned(sql){if(!/^(?:INSERT INTO|UPDATE) product_delivery_(?:assignments|commands|contracts)\b/.test(sql))throw Error('CROSS_DOMAIN_WRITE_FORBIDDEN')}
 const pool={
  execute:async(sql,args)=>response(state,sql,args),query:async(sql,args)=>response(state,sql,args),
  async getConnection(){
   const c={data:null,dirty:false,execute:async(sql,args)=>response(c.data??state,sql,args,c),query:async(sql,args)=>response(c.data??state,sql,args,c),
    async beginTransaction(){f.events.push({event:'BEGIN'});c.data=clone(state)},
    async commit(){f.events.push({event:'COMMIT'});if(c.dirty)state=c.data;c.data=null;if(f.commitUnknown){f.commitUnknown=false;throw Error('SYNTHETIC_COMMIT_ACK_LOST')}},
    async rollback(){f.events.push({event:'ROLLBACK'});if(f.rollbackFailure)throw Error('SYNTHETIC_ROLLBACK_LOST');c.data=null},
    release(){f.events.push({event:'RELEASE'})},destroy(){f.events.push({event:'DESTROY'});c.data=null},
   };return c;
  },
 };
 const queues=new Map();
 const workload={version:1,assertReady(){},withLease(c,scope,work,{discard}){const key=scope.actorUserId,prior=queues.get(key)??Promise.resolve();const run=prior.then(()=>work({discard}));queues.set(key,run.catch(()=>{}));return run},async assertAvailable(){if(f.busy)throw new HttpError(409,'EMPLOYEE_WORKLOAD_BUSY','busy');return{available:true}}};
 f.pool=pool;f.store=options=>createProductDeliveryRepository(pool,{enabled:true,policyApproved:true,workload,assertSchema:async()=>({state:f.schemaState}),...options});
 return f;
}
