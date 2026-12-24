import {createHash} from 'node:crypto';
import {HttpError} from '../../shared/http.js';
const fail=(status,code,message)=>{throw new HttpError(status,code,message);};
const parse=value=>{try{return typeof value==='string'?JSON.parse(value):value;}catch{fail(503,'STAFFING_DATA_INVALID','Snapshot đội thực hiện không đọc được.');}};
export function createStaffingPlanner(pool){
 const assertSchema=async client=>{
  const [columns]=await client.execute("SELECT column_name AS name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='bookings' AND column_name IN ('required_staff_count','staffing_snapshot')");
  const [tables]=await client.execute("SELECT table_name AS name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('branch_services','service_auto_assignment_config','service_required_skills')");
  const [configColumns]=await client.execute("SELECT column_name AS name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='service_auto_assignment_config' AND column_name='minimum_staff_count'");
  if(columns.length!==2||tables.length!==3||configColumns.length!==1)fail(503,'STAFFING_SCHEMA_NOT_READY','Chưa có schema staffing và điều phối đã kiểm chứng.');
 };
 const dto=row=>{const raw=row.staffing_snapshot==null?null:parse(row.staffing_snapshot);return{bookingId:String(row.id),requiredStaffCount:row.required_staff_count==null?null:Number(row.required_staff_count),minimumStaffCount:row.minimum_staff_count==null?1:Number(row.minimum_staff_count),snapshot:raw?.version==='STAFFING_V1'?raw:null};};
 return {
  async get(bookingId){await assertSchema(pool);const [rows]=await pool.execute('SELECT b.id,b.required_staff_count,b.staffing_snapshot,COALESCE(c.minimum_staff_count,1) AS minimum_staff_count FROM bookings b LEFT JOIN booking_items bi ON bi.booking_id=b.id LEFT JOIN service_auto_assignment_config c ON c.service_id=bi.service_id WHERE b.id=? ORDER BY bi.id LIMIT 1',[bookingId]);return rows[0]?dto(rows[0]):null;},
  async put(bookingId,actorUserId,input){
   const validId=value=>typeof value==='string'&&/^[1-9]\d{0,18}$/.test(value)&&BigInt(value)<=9223372036854775807n;
   if(!validId(bookingId)||!validId(actorUserId)||!input||!Number.isSafeInteger(input.requiredStaffCount)||input.requiredStaffCount<1||input.requiredStaffCount>20||!Array.isArray(input.employeeIds)||input.employeeIds.length!==input.requiredStaffCount||!input.employeeIds.every(validId)||new Set(input.employeeIds).size!==input.employeeIds.length||typeof input.reason!=='string'||input.reason.trim().length<3||input.reason.length>1000||typeof input.operationId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(input.operationId))fail(400,'INVALID_INPUT','Yêu cầu chốt đội không hợp lệ.');
   const employeeIds=[...input.employeeIds].sort((a,b)=>BigInt(a)<BigInt(b)?-1:1);
   const fingerprint=createHash('sha256').update(JSON.stringify({requiredStaffCount:input.requiredStaffCount,employeeIds,reason:input.reason})).digest('hex');
   const connection=await pool.getConnection();let began=false,discarded=false;
   try{
    await assertSchema(connection);await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');await connection.query('SET SESSION innodb_lock_wait_timeout=2');await connection.beginTransaction();began=true;
    const [rows]=await connection.execute('SELECT * FROM bookings WHERE id=? FOR UPDATE',[bookingId]);const booking=rows[0];if(!booking)fail(404,'ORDER_NOT_FOUND','Không tìm thấy đơn dịch vụ.');
    const rawSnapshot=booking.staffing_snapshot==null?null:parse(booking.staffing_snapshot);
    const prior=rawSnapshot?.version==='STAFFING_V1'?rawSnapshot:null;
    if(prior){
     if(prior.planId===input.operationId){if(prior.requestHash!==fingerprint||prior.createdByUserId!==actorUserId)fail(409,'IDEMPOTENCY_CONFLICT','Mã yêu cầu đã được dùng với nội dung khác.');await connection.commit();began=false;return dto(booking);}
     if(rawSnapshot?.sizing_mode!=='STANDARD'||!Number.isSafeInteger(Number(rawSnapshot.required_staff_count))||Number(rawSnapshot.required_staff_count)<1||Number(rawSnapshot.required_staff_count)>20)fail(409,'STAFFING_DATA_INVALID','Snapshot chính sách nhân sự không hợp lệ.');
    }
    if(!['PENDING','CONFIRMED'].includes(booking.status))fail(409,'ORDER_NOT_EDITABLE','Đơn đã bắt đầu, hoàn thành hoặc hủy.');
    const [priorAssignments]=await connection.execute('SELECT id FROM assignments WHERE booking_id=?',[bookingId]);
    // Never acquire a Staff assignment row after its booking lock: a Staff RPC may be waiting on that booking.
    if(priorAssignments.length)fail(409,'STAFFING_PLAN_FROZEN','Đơn đã có phân công; không tự thay thế hoặc ghi đè.');
    const start=new Date(booking.scheduled_start),end=new Date(booking.scheduled_end);
    if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||start<=new Date()||end<=start||booking.branch_id==null)fail(422,'ASSIGNMENT_DATA_REQUIRED','Cần lịch tương lai và chi nhánh hợp lệ.');
    const [items]=await connection.execute('SELECT DISTINCT service_id AS serviceId FROM booking_items WHERE booking_id=?',[bookingId]);
    if(items.length!==1)fail(409,'STAFFING_SERVICE_SCOPE_REQUIRED','Chỉ chốt đội khi phạm vi dịch vụ của đơn đã rõ.');
    const serviceId=String(items[0].serviceId),branchId=String(booking.branch_id);
    const [staffingConfig]=await connection.execute('SELECT minimum_staff_count FROM service_auto_assignment_config WHERE service_id=? FOR UPDATE',[serviceId]);
    const minimumStaffCount=Number(staffingConfig[0]?.minimum_staff_count??1);
    if(input.requiredStaffCount<minimumStaffCount)fail(422,'STAFFING_MINIMUM_NOT_MET',`Dịch vụ này cần tối thiểu ${minimumStaffCount} nhân viên.`);
    const [branches]=await connection.execute("SELECT b.id FROM branches b JOIN branch_services bs ON bs.branch_id=b.id WHERE b.id=? AND b.status='ACTIVE' AND bs.service_id=? AND bs.is_active=TRUE FOR UPDATE",[branchId,serviceId]);
    if(!branches.length)fail(422,'SERVICE_NOT_ENABLED','Chi nhánh chưa được xác nhận cung cấp dịch vụ.');
    const [config]=await connection.execute('SELECT skills_verified FROM service_auto_assignment_config WHERE service_id=? FOR UPDATE',[serviceId]);
    if(Number(config[0]?.skills_verified)!==1)fail(422,'SKILLS_UNVERIFIED','Chưa xác minh yêu cầu kỹ năng của dịch vụ.');
    const ids=[];
    for(const employeeId of employeeIds){
     const [employees]=await connection.execute("SELECT e.id FROM employees e JOIN users u ON u.id=e.user_id WHERE e.id=? AND e.branch_id=? AND e.status='ACTIVE' AND e.verification_status='VERIFIED' AND u.role='EMPLOYEE' AND u.status='ACTIVE' FOR UPDATE",[employeeId,branchId]);
     if(!employees.length)fail(422,'EMPLOYEE_UNAVAILABLE','Nhân viên không đủ điều kiện hoặc khác chi nhánh.');
     const [skills]=await connection.execute('SELECT r.skill_id FROM service_required_skills r LEFT JOIN employee_skills e ON e.employee_id=? AND e.skill_id=r.skill_id WHERE r.service_id=? AND e.employee_id IS NULL LIMIT 1',[employeeId,serviceId]);if(skills.length)fail(422,'EMPLOYEE_SKILL_MISMATCH','Nhân viên thiếu kỹ năng yêu cầu.');
     const [available]=await connection.execute("SELECT id FROM employee_availability WHERE employee_id=? AND status='AVAILABLE' AND starts_at<=? AND ends_at>=? LIMIT 1",[employeeId,start,end]);if(!available.length)fail(422,'EMPLOYEE_NOT_AVAILABLE','Nhân viên không khả dụng trong toàn bộ ca.');
     const [overlap]=await connection.execute("SELECT a.id FROM assignments a JOIN bookings b ON b.id=a.booking_id WHERE a.employee_id=? AND a.booking_id<>? AND a.status NOT IN ('CANCELLED','REJECTED','COMPLETED','DONE') AND (b.scheduled_end IS NULL OR (b.scheduled_start<? AND b.scheduled_end>?)) LIMIT 1",[employeeId,bookingId,end,start]);if(overlap.length)fail(409,'SCHEDULE_CONFLICT','Nhân viên đã có việc trong khung giờ này.');
     const [assignment]=await connection.execute("INSERT INTO assignments(booking_id,employee_id,status) VALUES(?,?,'ASSIGNED')",[bookingId,employeeId]);ids.push(String(assignment.insertId));
    }
    const snapshot={version:'STAFFING_V1',planId:input.operationId,source:'ADMIN_EXPLICIT',requiredStaffCount:input.requiredStaffCount,employeeIds,assignmentIds:ids,branchId,serviceId,createdByUserId:actorUserId,createdAt:new Date().toISOString(),requestHash:fingerprint};
    if('decision_state' in booking){
     await connection.execute("UPDATE bookings SET required_staff_count=?,staffing_snapshot=?,status='CONFIRMED',decision_state='ADMIN_CONFIRMED',decision_source='ADMIN',decision_reason=? WHERE id=?",[input.requiredStaffCount,JSON.stringify(snapshot),input.reason,bookingId]);
    }else{
     await connection.execute("UPDATE bookings SET required_staff_count=?,staffing_snapshot=?,status='CONFIRMED' WHERE id=?",[input.requiredStaffCount,JSON.stringify(snapshot),bookingId]);
    }
    await connection.execute("INSERT INTO booking_status_history(booking_id,changed_by,status,note) VALUES(?,?,'CONFIRMED',?)",[bookingId,actorUserId,JSON.stringify({version:1,type:'ADMIN_STAFFING_CONFIRMED',planId:snapshot.planId,requiredStaffCount:input.requiredStaffCount,reason:input.reason})]);
    await connection.commit();began=false;return {bookingId,requiredStaffCount:input.requiredStaffCount,minimumStaffCount,snapshot};
   }catch(error){if(began){try{await connection.rollback();}catch{connection.destroy();discarded=true;}}throw error;}finally{if(!discarded)connection.release();}
  }
 };
}
