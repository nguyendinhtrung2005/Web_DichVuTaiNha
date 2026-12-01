// Proposed shared protocol; default-unconfigured callers must fail closed.
// Order owns durable booking journals; delivery stays a separate domain.
// No REST calls may run while an employee lease or domain transaction is held.
import {createHash} from 'node:crypto';
import {HttpError} from '../../shared/http.js';
import {decodeJournal} from './domain.js';
import {assignmentReadStatus} from '../../shared/assignment-read-status.js';
const fail=(s,c)=>{throw new HttpError(s,c,c)};
const validId=x=>typeof x==='string'&&/^[1-9]\d{0,18}$/.test(x)&&BigInt(x)<=9223372036854775807n;
const integrity=()=>fail(503,'EMPLOYEE_WORKLOAD_UNPROVEN');
export function employeeWorkloadLockName(schema,userId){
 if(typeof schema!=='string'||!/^[a-z][a-z0-9_]{0,63}$/.test(schema)||!validId(userId))integrity();
 return createHash('sha256').update('cleanhome.employee-workload.v1\0'+schema+'\0'+userId).digest('hex');
}
export async function withEmployeeWorkloadLease(connection,{schema,userId},work,{discard}={}){
 if(typeof work!=='function'||typeof discard!=='function')integrity();
 const name=employeeWorkloadLockName(schema,userId);let owned=false,discarded=false,sent=false,known=false;
 const destroy=()=>{if(discarded)return;discarded=true;try{discard()}catch{/* Caller marks non-poolable before driver destruction. */}};
 try{
  let rows;try{[rows]=await connection.execute('SELECT DATABASE() AS db')}catch{destroy();integrity()}
  if(rows.length!==1||rows[0].db!==schema)integrity();
  sent=true;const[locks]=await connection.execute('SELECT GET_LOCK(?,1) AS acquired',[name]);
  const value=locks[0]?.acquired;if(locks.length!==1||![0,1,'0','1'].includes(value)){destroy();integrity()}
  known=true;if(Number(value)!==1)fail(409,'EMPLOYEE_WORKLOAD_BUSY');
  owned=true;return await work({discard:destroy});
 }catch(e){if(sent&&!known){destroy();fail(503,'EMPLOYEE_WORKLOAD_ACQUIRE_UNCONFIRMED')}throw e}
 finally{
  if(owned&&!discarded){try{const[r]=await connection.execute('SELECT RELEASE_LOCK(?) AS released',[name]);if(r.length!==1||![1,'1'].includes(r[0].released)){destroy();fail(503,'EMPLOYEE_WORKLOAD_RELEASE_UNCONFIRMED')}}catch{destroy();fail(503,'EMPLOYEE_WORKLOAD_RELEASE_UNCONFIRMED')}}
 }
}
export function assessEmployeeWorkload(snapshot,{employeeId,userId,excludeBookingAssignmentId=null,excludeDeliveryAssignmentId=null}){
 if(!validId(employeeId)||!validId(userId)||!snapshot||!['assignments','journalRows','deliveries'].every(k=>Array.isArray(snapshot[k]))||snapshot.assignments.length>500||snapshot.journalRows.length>1000||snapshot.deliveries.length>500)integrity();
 if(excludeBookingAssignmentId!==null&&!validId(excludeBookingAssignmentId)||excludeDeliveryAssignmentId!==null&&!validId(excludeDeliveryAssignmentId))integrity();
 const assignments=new Map(),latest=new Map(),pending=new Set(),seenOperations=new Set(),blockers=[];
 for(const a of snapshot.assignments){if(!a||!validId(a.id)||!validId(a.bookingId)||a.employeeId!==employeeId||assignments.has(a.id))integrity();let status;try{status=assignmentReadStatus(a.status)}catch{integrity()}if(!['ASSIGNED','ACCEPTED','IN_PROGRESS','DONE','CANCELLED'].includes(status))integrity();assignments.set(a.id,{...a,status})}
 for(const row of snapshot.journalRows){
  let record;try{record=decodeJournal(row)}catch{integrity()}if(!record)continue;
  const o=record.operation,a=assignments.get(o.assignmentId);
  if(!a||o.employeeId!==employeeId||o.actorUserId!==userId||a.bookingId!==o.bookingId||seenOperations.has(o.id))integrity();
  seenOperations.add(o.id);const old=latest.get(o.assignmentId);
  if(!old||BigInt(record.historyId)>BigInt(old.historyId))latest.set(o.assignmentId,record);
  if(!record.staffAcknowledged&&['IN_PROGRESS','DONE'].includes(o.toStatus))pending.add(o.assignmentId);
 }
 for(const a of assignments.values()){
  if(a.id===excludeBookingAssignmentId)continue;
  const r=latest.get(a.id);
  if(a.status==='IN_PROGRESS'||pending.has(a.id)||r?.operation.toStatus==='IN_PROGRESS'||r?.operation.toStatus==='DONE'&&a.status!=='DONE')blockers.push({kind:'BOOKING',assignmentId:a.id,reason:pending.has(a.id)?'PENDING_DURABLE_ACK':'ACTIVE_OR_UNRECONCILED'});
 }
 const seen=new Set();
 for(const d of snapshot.deliveries){if(!d||!validId(d.id)||d.employeeId!==employeeId||seen.has(d.id)||!['ASSIGNED','ACCEPTED','IN_PROGRESS','DONE'].includes(d.status))integrity();seen.add(d.id);if(d.id!==excludeDeliveryAssignmentId&&d.voidedAt==null&&d.status==='IN_PROGRESS')blockers.push({kind:'PRODUCT',assignmentId:d.id,reason:'IN_PROGRESS'})}
 return Object.freeze({available:blockers.length===0,blockers});
}
export async function readEmployeeWorkload(connection,{employeeId,userId}){
 if(!validId(employeeId)||!validId(userId))integrity();
 // Nonlocking READ COMMITTED projections: Staff may hold its assignment while
 // waiting for Order REST. Durable Order journals close that projection window.
 const[assignments]=await connection.execute('SELECT id,booking_id AS bookingId,employee_id AS employeeId,status FROM assignments WHERE employee_id=? ORDER BY id LIMIT 501',[employeeId]);
 const[journalRows]=await connection.execute('SELECT h.id,h.booking_id AS bookingId,h.changed_by AS changedBy,h.status,h.note FROM booking_status_history h WHERE h.changed_by=? AND EXISTS(SELECT 1 FROM assignments a WHERE a.booking_id=h.booking_id AND a.employee_id=?) ORDER BY h.id LIMIT 1001',[userId,employeeId]);
 const[deliveries]=await connection.execute('SELECT id,employee_id AS employeeId,status,voided_at AS voidedAt FROM product_delivery_assignments WHERE employee_id=? ORDER BY id LIMIT 501',[employeeId]);
 const cast=rows=>rows.map(r=>({...r,id:String(r.id),...(r.employeeId!==undefined?{employeeId:String(r.employeeId)}:{}),...(r.bookingId!==undefined?{bookingId:String(r.bookingId)}:{}),...(r.changedBy!==undefined?{changedBy:String(r.changedBy)}:{})}));
 return{assignments:cast(assignments),journalRows:cast(journalRows),deliveries:cast(deliveries)};
}
export function createEmployeeWorkloadProtocol({schema,approved=false,participants}={}){
 const ready=()=>{if(approved!==true||participants?.nativeOrder!==1||participants?.productOrder!==1||participants?.adminAccounts!==1)fail(503,'EMPLOYEE_WORKLOAD_PROTOCOL_NOT_READY')};
 return Object.freeze({
  version:1,
  assertReady(){ready();employeeWorkloadLockName(schema,'1')},
  withLease(c,{actorUserId},work,{discard}){ready();return withEmployeeWorkloadLease(c,{schema,userId:actorUserId},work,{discard})},
  async assertAvailable(c,scope){ready();const result=assessEmployeeWorkload(await readEmployeeWorkload(c,scope),scope);if(!result.available)fail(409,'EMPLOYEE_WORKLOAD_BUSY');return result},
 });
}
