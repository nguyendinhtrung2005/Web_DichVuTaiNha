import {withAdminEmployeeLease} from './employee-workload-admin.js';
import {createAdminWriteEngine,command,version,expectVersion,fail} from '../../shared/admin-write.js';
import {id,text,phone,email,enumValue,invalid} from '../../shared/validation.js';
import {hashPassword,validatePassword} from '../../shared/passwords.js';
import {assertNoOpenProductDelivery} from '../../order-service/src/product-delivery-fence.js';
import {userDto} from '../../shared/user-dto.js';
const select='SELECT id,full_name,phone,email,role,status,created_at FROM users WHERE id=?';
function safe(row){if(!row)fail(404,'ACCOUNT_NOT_FOUND');if(!['CUSTOMER','EMPLOYEE'].includes(row.role))fail(403,'ADMIN_ACCOUNT_PROTECTED');return{...userDto(row),version:version(row)}}
function profile(body){const name=text(body.name,'name',2,100);if(!/\p{L}/u.test(name)||/\p{Cc}/u.test(name))throw invalid('name','Họ tên không hợp lệ.');return{name,phone:phone(body.phone),email:email(body.email)}}
export function createAdminAccounts(pool,options={}){
 const engine=createAdminWriteEngine(pool,options);
 const get=async(c,value,lock=false)=>{const[rows]=await c.execute(select+(lock?' FOR UPDATE':''),[id(value)]);const dto=safe(rows[0]);if(dto.role!=='staff')return dto;const[employees]=await c.execute('SELECT id,branch_id,status,verification_status FROM employees WHERE user_id=?'+(lock?' FOR UPDATE':''),[dto.id]);if(employees.length>1)fail(503,'STAFF_PROFILE_INCONSISTENT');const e=employees[0],employee=e?{id:String(e.id),branchId:String(e.branch_id),status:e.status,verificationStatus:e.verification_status}:null;return{...dto,employee,version:version({user:rows[0],employee})}};
 return{
  operation:(actor,op)=>engine.operation(actor,'account',op),capabilities:async()=>{const c=await engine.capabilities();return{...c,staffVerify:c.staffCreate}},
  detail:value=>get(pool,value),
  async options(){const[rows]=await pool.execute("SELECT id,name FROM branches WHERE status='ACTIVE' ORDER BY name,id");return{branches:rows.map(r=>({id:String(r.id),name:r.name}))}},
  async create(actor,body){const raw=command(body,['name','phone','password','role'],{create:true,optional:['email','branchId']}),data={...raw,...profile(raw),role:enumValue(raw.role,'role',['customer','staff']),password:validatePassword(raw.password)};
   if(data.reason.includes(data.password))throw invalid('reason','Không ghi mật khẩu vào lý do.');if(data.role==='staff')data.branchId=id(data.branchId,'branchId');else if(data.branchId!==undefined)throw invalid('branchId','Khách hàng không có chi nhánh nhân sự.');
   const settings=await engine.settings();if(data.role==='staff'&&settings.staffMode!=='pending')fail(409,'STAFF_PROVISIONING_POLICY_REQUIRED','Chưa chốt quy tắc tạo hồ sơ nhân viên.');
   return engine.run(actor,{kind:'account',action:'account.create',input:data},async(c,s)=>{
    if(data.role==='staff'){if(s.staffMode!=='pending')fail(409,'STAFF_PROVISIONING_POLICY_REQUIRED');const[branches]=await c.execute("SELECT id FROM branches WHERE id=? AND status='ACTIVE' FOR SHARE",[data.branchId]);if(!branches.length)fail(422,'BRANCH_NOT_ACTIVE');}
    const passwordHash=await(options.hashPassword??hashPassword)(data.password),status=data.role==='staff'?'INACTIVE':'ACTIVE';
    const[result]=await c.execute('INSERT INTO users(full_name,phone,email,password_hash,role,status) VALUES(?,?,?,?,?,?)',[data.name,data.phone,data.email,passwordHash,data.role==='staff'?'EMPLOYEE':'CUSTOMER',status]);const userId=String(result.insertId);
    if(data.role==='staff')await c.execute("INSERT INTO employees(user_id,branch_id,verification_status,status) VALUES(?,?,'PENDING','INACTIVE')",[userId,data.branchId]);
    const resultDto=await get(c,userId);return{id:resultDto.id,version:resultDto.version,status:resultDto.status};
   });
  },
  async update(actor,value,body){const userId=id(value),raw=command(body,['name','phone'],{optional:['email']}),data={...raw,...profile(raw),emailProvided:Object.hasOwn(raw,'email')};if(userId===String(actor))fail(403,'ADMIN_SELF_MUTATION_FORBIDDEN');return engine.run(actor,{kind:'account',action:'account.update',target:userId,input:data},async c=>{const before=await get(c,userId,true);expectVersion(data.expectedVersion,before.version);await c.execute('UPDATE users SET full_name=?,phone=?,email=? WHERE id=?',[data.name,data.phone,data.emailProvided?data.email:(before.email||null),userId]);const after=await get(c,userId);return{id:userId,version:after.version,beforeVersion:before.version,status:after.status}})},
  async verify(actor,value,body){const userId=id(value),data=command(body,['verificationStatus']);enumValue(data.verificationStatus,'verificationStatus',['VERIFIED']);if(userId===String(actor))fail(403,'ADMIN_SELF_MUTATION_FORBIDDEN');return engine.run(actor,{kind:'account',action:'account.verify-staff',target:userId,input:data},async(c,s)=>{
    if(s.staffMode!=='pending')fail(409,'STAFF_PROVISIONING_POLICY_REQUIRED');
    const before=await get(c,userId,true);expectVersion(data.expectedVersion,before.version);const e=before.employee;
    if(before.role!=='staff'||!e||before.status!=='locked'||e.status!=='INACTIVE'||e.verificationStatus!=='PENDING')fail(409,'STAFF_VERIFICATION_STATE_INVALID');
    // Only first activation of newly provisioned Staff; never bypass legacy reactivation/session policy.
    const[origin]=await c.execute("SELECT operation_id FROM admin_change_receipts WHERE resource_kind='account' AND action='account.create' AND resource_id=? AND state='COMMITTED' AND JSON_UNQUOTE(JSON_EXTRACT(result_json,'$.status'))='locked' LIMIT 1 FOR SHARE",[userId]);
    if(!origin.length)fail(409,'STAFF_PROVISIONING_PROVENANCE_REQUIRED');
    const[branches]=await c.execute("SELECT id FROM branches WHERE id=? AND status='ACTIVE' FOR SHARE",[e.branchId]);if(!branches.length)fail(422,'BRANCH_NOT_ACTIVE');
    const[priorWork]=await c.execute('SELECT id FROM assignments WHERE employee_id=? LIMIT 1 FOR UPDATE',[e.id]);if(priorWork.length)fail(409,'STAFF_PROVISIONING_HISTORY_CONFLICT');
    const[employeeUpdate]=await c.execute("UPDATE employees SET verification_status='VERIFIED',status='ACTIVE' WHERE id=? AND user_id=? AND verification_status='PENDING' AND status='INACTIVE'",[e.id,userId]);
    const[userUpdate]=await c.execute("UPDATE users SET status='ACTIVE' WHERE id=? AND role='EMPLOYEE' AND status='INACTIVE'",[userId]);
    if(employeeUpdate.affectedRows!==1||userUpdate.affectedRows!==1)fail(409,'STAFF_VERIFICATION_CHANGED');
    const after=await get(c,userId);return{id:userId,version:after.version,beforeVersion:before.version,status:after.status};
  });},
  async status(actor,value,body){const userId=id(value),data=command(body,['status']);enumValue(data.status,'status',['active','locked']);if(data.status==='active')fail(409,'ACCOUNT_REACTIVATION_POLICY_REQUIRED','Mở lại tài khoản cần cơ chế thu hồi phiên đã được kiểm chứng.');if(userId===String(actor))fail(403,'ADMIN_SELF_MUTATION_FORBIDDEN');return withAdminEmployeeLease(pool,options.employeeWorkload,userId,guardedPool=>createAdminWriteEngine(guardedPool,options).run(actor,{kind:'account',action:'account.disable',target:userId,input:data},async c=>{const before=await get(c,userId,true);expectVersion(data.expectedVersion,before.version);if(before.status!=='active')fail(409,'ACCOUNT_ALREADY_DISABLED');
    if(before.role==='staff'){const[employees]=await c.execute('SELECT id FROM employees WHERE user_id=? FOR UPDATE',[userId]);for(const e of employees){await (options.assertNoOpenDelivery??assertNoOpenProductDelivery)(c,{employeeId:String(e.id),userId});const[open]=await c.execute("SELECT id FROM assignments WHERE employee_id=? AND status NOT IN ('CANCELLED','REJECTED','DONE','COMPLETED') LIMIT 1 FOR UPDATE",[e.id]);if(open.length)fail(409,'STAFF_HAS_OPEN_ASSIGNMENTS','Cần xử lý phân công hiện tại trước khi vô hiệu hóa.');}}
    await c.execute("UPDATE users SET status='INACTIVE' WHERE id=?",[userId]);const after=await get(c,userId);return{id:userId,version:after.version,beforeVersion:before.version,status:after.status};
   }));},
 };
}
