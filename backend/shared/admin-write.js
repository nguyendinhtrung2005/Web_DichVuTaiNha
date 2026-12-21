import {adminSchemaReady} from './admin-schema.js';
export {adminSchemaReady} from './admin-schema.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {HttpError} from './http.js';
import {id,object,text,invalid} from './validation.js';
export const fail=(status,code,message='Chưa thể thực hiện thao tác quản trị.')=>{throw new HttpError(status,code,message)};
export function canonical(value){if(value instanceof Date)return value.toISOString();if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));return value}
export const version=value=>createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
export function command(body,fields,{create=false,optional=[]}={}){
 object(body,['operationId','reason',...(create?[]:['expectedVersion']),...fields],optional);
 const operationId=text(body.operationId,'operationId',36,36);if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(operationId))throw invalid('operationId','Mã thao tác không hợp lệ.');
 if(!create&&(typeof body.expectedVersion!=='string'||!/^[a-f0-9]{64}$/.test(body.expectedVersion)))throw invalid('expectedVersion','Phiên bản không hợp lệ.');
 const reason=text(body.reason,'reason',3,500);if([...reason].length<3)throw invalid('reason','Lý do cần ít nhất ba ký tự.');
 return {...body,operationId:operationId.toLowerCase(),reason};
}
export function expectVersion(expected,current){if(typeof expected!=='string'||expected.length!==64||typeof current!=='string'||current.length!==64||!timingSafeEqual(Buffer.from(expected,'utf8'),Buffer.from(current,'utf8')))fail(409,'ADMIN_STALE_VERSION','Dữ liệu đã đổi. Tải lại trước khi cập nhật.');}
export async function loadAdminWriteSettings(env=process.env){
 const modes={staffMode:env.ADMIN_STAFF_CREATE_MODE==='pending'?'pending':'blocked',reviewMode:env.REVIEW_MODERATION_MODE==='preapproval'?'preapproval':'off'};
 if(env.ADMIN_CRUD_ENABLED!=='true'||env.NODE_ENV==='production')return{enabled:false,reason:'ADMIN_CRUD_DISABLED',...modes};
 const file=env.ADMIN_CRUD_HMAC_KEY_FILE;
 if(!file||!path.isAbsolute(file))return{enabled:false,reason:'ADMIN_CRUD_KEY_NOT_CONFIGURED',...modes};
 try{const s=await fs.lstat(file);if(!s.isFile()||s.isSymbolicLink()||s.size!==32)throw Error();const key=await fs.readFile(file);return{enabled:true,key,...modes};}catch{return{enabled:false,reason:'ADMIN_CRUD_KEY_NOT_CONFIGURED',...modes}}
}
export function createAdminWriteEngine(pool,{settings=()=>loadAdminWriteSettings(),schemaReady=adminSchemaReady}={}){
 async function ready(_reviews=false){const s=await settings();if(!s.enabled||!Buffer.isBuffer(s.key)||s.key.length!==32)fail(503,s.reason||'ADMIN_CRUD_KEY_NOT_CONFIGURED');if(!await schemaReady(pool,{reviews:true}))fail(503,'ADMIN_CRUD_SCHEMA_NOT_READY','Cấu trúc audit/moderation chưa được duyệt và áp dụng.');return s}
 return{
  async capabilities({reviews=false}={}){try{const s=await ready(reviews);return{enabled:true,reason:null,create:true,update:true,disable:true,staffCreate:s.staffMode==='pending',moderation:reviews&&s.reviewMode==='preapproval',reviewMode:s.reviewMode}}catch(e){if(e instanceof HttpError&&e.status===503)return{enabled:false,reason:e.code,create:false,update:false,disable:false,staffCreate:false,moderation:false};throw e}},
  settings:ready,
  async operation(actor,kind,value){const op=text(value,'operationId',36,36);if(!/^[a-f0-9-]{36}$/.test(op))throw invalid('operationId','Mã thao tác chưa hợp lệ.');if(!await schemaReady(pool,{reviews:kind==='review'}))fail(503,'ADMIN_CRUD_SCHEMA_NOT_READY');const[rows]=await pool.execute('SELECT state,result_json FROM admin_change_receipts WHERE operation_id=? AND actor_user_id=? AND resource_kind=?',[op,id(actor),kind]);if(!rows.length||rows[0].state!=='COMMITTED')return{operationId:op,state:'UNKNOWN'};const r=typeof rows[0].result_json==='string'?JSON.parse(rows[0].result_json):rows[0].result_json;if(!r||!/^\d+$/.test(String(r.id))||!/^[a-f0-9]{64}$/.test(r.version)||r.operationId!==op)fail(503,'ADMIN_RECEIPT_INVALID');return{operationId:op,state:'COMMITTED',result:r}},
  async run(actor,{kind,action,target=null,input},mutate){
   const s=await ready(kind==='review'),actorId=id(actor,'actor');
   const digest=createHmac('sha256',s.key).update(JSON.stringify(canonical({actorId,kind,action,target,input}))).digest();
   let c,began=false,beginSent=false,uncertain=false,destroyed=false;
   const discard=()=>{if(destroyed)return;destroyed=true;try{c.destroy()}catch{ /* The session was marked destroyed; do not return it to the pool or retry. */ }};
   try{
    c=await pool.getConnection();await c.query('SET SESSION innodb_lock_wait_timeout=3');beginSent=true;await c.beginTransaction();began=true;
    const[actors]=await c.execute('SELECT id,role,status FROM users WHERE id=? FOR UPDATE',[actorId]);if(actors[0]?.role!=='ADMIN'||actors[0]?.status!=='ACTIVE')fail(403,'ADMIN_ACTOR_FORBIDDEN');
    const[prior]=await c.execute('SELECT actor_user_id,resource_kind,action,request_hash,state,result_json FROM admin_change_receipts WHERE operation_id=? FOR UPDATE',[input.operationId]);
    if(prior.length){const p=prior[0],actual=Buffer.from(p.request_hash);if(String(p.actor_user_id)!==actorId||p.resource_kind!==kind||p.action!==action||actual.length!==32||!timingSafeEqual(digest,actual))fail(409,'ADMIN_OPERATION_CONFLICT');if(p.state!=='COMMITTED')fail(409,'ADMIN_OPERATION_INCOMPLETE');const result=typeof p.result_json==='string'?JSON.parse(p.result_json):p.result_json;if(!result||!/^\d+$/.test(String(result.id))||!/^[a-f0-9]{64}$/.test(result.version))fail(503,'ADMIN_RECEIPT_INVALID');await c.rollback();began=false;return{...result,replayed:true}}
    await c.execute("INSERT INTO admin_change_receipts(operation_id,actor_user_id,resource_kind,action,resource_id,request_hash,state,reason) VALUES(?,?,?,?,?,?,'PENDING',?)",[input.operationId,actorId,kind,action,target,digest,input.reason]);
    const result=await mutate(c,s);if(!result||!/^\d+$/.test(String(result.id))||!/^[a-f0-9]{64}$/.test(result.version))throw Error('INVALID_ADMIN_MUTATION_RESULT');
    // Receipt is intentionally limited: never persist password/hash, contact data or arbitrary response bodies.
    const receipt={id:String(result.id),version:result.version,...(result.status?{status:result.status}:{}),operationId:input.operationId};
    const[stored]=await c.execute("UPDATE admin_change_receipts SET resource_id=?,before_version=?,after_version=?,result_json=?,state='COMMITTED' WHERE operation_id=? AND state='PENDING'",[receipt.id,result.beforeVersion??null,result.version,JSON.stringify(receipt),input.operationId]);
    if(stored.affectedRows!==1)fail(503,'ADMIN_AUDIT_NOT_STORED');
    uncertain=true;await c.commit();uncertain=false;began=false;return{...receipt,replayed:false};
   }catch(e){if(c){if(beginSent&&!began){discard();fail(503,'ADMIN_BEGIN_OUTCOME_UNKNOWN','Chưa xác nhận được transaction. Đối chiếu mã thao tác trước khi gửi lại.')}if(uncertain){discard();fail(503,'ADMIN_COMMIT_OUTCOME_UNKNOWN','Chưa xác nhận được kết quả. Thử lại đúng mã thao tác cũ.')}if(began){try{await c.rollback()}catch{discard();fail(503,'ADMIN_ROLLBACK_UNCONFIRMED')}}}if(c&&!destroyed&&(e.fatal||['PROTOCOL_CONNECTION_LOST','ECONNRESET','ETIMEDOUT'].includes(e.code))){discard();}if(e.code==='ER_DUP_ENTRY')fail(409,'ADMIN_DUPLICATE_OR_OPERATION_CONFLICT','Thông tin hoặc mã thao tác đã được sử dụng.');if(['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(e.code))fail(409,'ADMIN_RETRY_SAME_OPERATION','Dữ liệu đang được cập nhật. Thử lại cùng mã thao tác.');throw e;
   }finally{if(c&&!destroyed){try{c.release()}catch{discard()}}digest.fill(0)}
  },
 };
}
