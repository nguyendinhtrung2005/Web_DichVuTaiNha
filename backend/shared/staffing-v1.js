import { HttpError } from './http.js';
export const STAFFING_VERSION='STAFFING_V1';
export class StaffingPolicyError extends HttpError {}
const fail=(code,message)=>{throw new StaffingPolicyError(409,code,message);};
const id=value=>typeof value==='string'&&/^[1-9]\d{0,18}$/.test(value)&&BigInt(value)<=9223372036854775807n;
const uniqueIds=value=>Array.isArray(value)&&value.length>0&&value.every(id)&&new Set(value).size===value.length;
const same=(a,b)=>a.length===b.length&&[...a].sort().every((v,i)=>v===[...b].sort()[i]);
export function staffingSnapshot(booking){
 const count=booking?.requiredStaffCount,raw=booking?.staffingSnapshot;
 if(count==null&&raw==null)return null;
 let value;try{value=typeof raw==='string'?JSON.parse(raw):raw;}catch{fail('STAFFING_POLICY_INVALID','Snapshot đội thực hiện không hợp lệ.');}
 if(value&&value.version!==STAFFING_VERSION&&value.sizing_mode==='STANDARD'&&value.policy_version==='v1'
   &&Number(value.required_staff_count)===Number(count)&&Number.isSafeInteger(Number(count))&&Number(count)>=1&&Number(count)<=20)return null;
 if(!value||value.version!==STAFFING_VERSION||!Number.isSafeInteger(Number(count))||Number(count)<1||Number(count)>20
   ||value.requiredStaffCount!==Number(count)||!['ADMIN_EXPLICIT','SYSTEM_AUTO'].includes(value.source)
   ||typeof value.planId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value.planId)
   ||!uniqueIds(value.employeeIds)||!uniqueIds(value.assignmentIds)||value.employeeIds.length!==Number(count)||value.assignmentIds.length!==Number(count))fail('STAFFING_POLICY_INVALID','Snapshot đội thực hiện không hợp lệ.');
 return value;
}
export function staffingState(booking,assignments,{enabled=false}={}){
 if(!enabled)return null;
 const snapshot=staffingSnapshot(booking);if(!snapshot)return null;
 if(!Array.isArray(assignments))fail('STAFFING_POLICY_INVALID','Chưa đọc được đội thực hiện.');
 const active=assignments.filter(a=>a.status!=='CANCELLED'&&a.status!=='REJECTED');
 const ids=active.map(a=>String(a.id)),employees=active.map(a=>String(a.employeeId));
 if(!uniqueIds(ids)||!uniqueIds(employees)||!same(ids,snapshot.assignmentIds)||!same(employees,snapshot.employeeIds)||active.some(a=>snapshot.employeeIds[snapshot.assignmentIds.indexOf(String(a.id))]!==String(a.employeeId)))fail('TEAM_REPLACEMENT_REQUIRED','Đội thực hiện đã thay đổi; cần người quản lý xác nhận.');
 if(active.some(a=>a.userStatus!=='ACTIVE'||a.employeeStatus!=='ACTIVE'||a.userRole!=='EMPLOYEE'))fail('TEAM_REPLACEMENT_REQUIRED','Có thành viên không còn đủ quyền làm việc.');
 const accepted=active.every(a=>['ACCEPTED','IN_PROGRESS','DONE'].includes(a.status));
 const allDone=active.every(a=>a.status==='DONE');
 return {version:STAFFING_VERSION,planId:snapshot.planId,requiredStaffCount:snapshot.requiredStaffCount,assignmentIds:[...snapshot.assignmentIds],accepted,allDone,
   canStart:accepted&&['CONFIRMED','IN_PROGRESS'].includes(booking.status),canCompleteBooking:allDone&&booking.status==='IN_PROGRESS',blockingReason:accepted?null:'TEAM_NOT_READY'};
}
export function requireStaffingTransition(booking,assignments,operation,{enabled=false}={}){
 const state=staffingState(booking,assignments,{enabled});
 if(!state)fail('STAFFING_POLICY_REQUIRED','Chưa xác nhận quy tắc đủ nhân viên. Liên hệ người quản lý trước khi bắt đầu hoặc hoàn thành công việc.');
 if(!state.accepted)fail('TEAM_NOT_READY','Cần đủ nhân viên tiếp nhận trước khi bắt đầu hoặc hoàn thành công việc.');
 if(!state.assignmentIds.includes(operation.assignmentId))fail('TEAM_REPLACEMENT_REQUIRED','Phân công không thuộc đội thực hiện đã xác nhận.');
 return state;
}
export function cancellationPending(history){
 let pending=false;
 for(const row of history){let event;try{event=JSON.parse(row.note);}catch{continue;}
  if(event?.version===1&&event.type==='CUSTOMER_CANCEL_REQUESTED')pending=true;
  if(event?.version===1&&event.type==='CUSTOMER_CANCEL_RESOLVED'&&['approved','rejected'].includes(event.status))pending=false;
 }
 return pending;
}
