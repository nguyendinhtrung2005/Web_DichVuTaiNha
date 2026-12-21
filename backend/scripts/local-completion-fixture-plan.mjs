import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { prepareTeamDatabase } from '../../scripts/prepare-team-database.mjs';
import {checkpointTarget,checkpointPrivateRuntime,readCheckpointProfile} from './checkpoint-target.mjs';

const marker = 'FULL_COMPLETION_20261220';
const json = value => JSON.stringify(value);
const hash = role => ({ bind: 'NEW_NATIVE_SCRYPT_HASH', account: role });
const serviceConfig = { version: 1, group: 've-sinh', cleaningType: 'nha-gia-dinh', pricingMode: 'fixed', minQuantity: 1, defaultQuantity: 1, baseMinutes: 0, quantityLabel: 'Lần', image: '/images/don-nha-theo-gio.png', scope: ['FULL_COMPLETION_20261220: khu vực tổng hợp để kiểm thử'], included: ['Dụng cụ minh họa'], excluded: ['Sản phẩm mua riêng, vận chuyển và giao dịch thật'] };

/** Pure, bounded seed/API proposal. No connection, credential generation or database execution. */
export function localCompletionFixturePlan({target}={}) {
  const approvedTarget=checkpointTarget(target);
  const statements = [];
  const insert = (table, columns, rows) => statements.push({ table, rows: rows.length, sql: `INSERT INTO \`${table}\`(${columns.map(column => '`' + column + '`').join(',')}) VALUES ${rows.map(() => '(' + columns.map(() => '?').join(',') + ')').join(',')}`, parameters: rows.flat() });
  insert('users', ['id','full_name','phone','email','password_hash','role','status'], [
    [9001001, marker + ' Admin', '0900001001', 'full-admin@example.invalid', hash('admin'), 'ADMIN', 'ACTIVE'],
    [9001002, marker + ' Staff A', '0900001002', 'full-staff-a@example.invalid', hash('staffA'), 'EMPLOYEE', 'ACTIVE'],
    [9001003, marker + ' Staff B', '0900001003', 'full-staff-b@example.invalid', hash('staffB'), 'EMPLOYEE', 'ACTIVE'],
  ]);
  insert('branches', ['id','name','address_text','service_area','latitude','longitude','status'], [[9001201, marker + ' synthetic branch', marker + ' địa chỉ giả lập, không phục vụ thực tế', json([]), 10.75, 106.5, 'ACTIVE']]);
  insert('employees', ['id','user_id','branch_id','verification_status','status'], [[9001101,9001002,9001201,'VERIFIED','ACTIVE'],[9001102,9001003,9001201,'VERIFIED','ACTIVE']]);
  insert('service_categories', ['id','name','description','is_active'], [[9001301,marker + ' services',marker,true]]);
  insert('services', ['id','category_id','name','description','unit','base_price','duration_minutes','is_active','customer_config'], [
    [9001401,9001301,marker + ' dịch vụ A',marker,'lần',100000,60,true,json(serviceConfig)],
    [9001402,9001301,marker + ' dịch vụ B',marker,'lần',150000,90,true,json(serviceConfig)],
  ]);
  insert('skills', ['id','name','description'], [[9001801,marker + ' skill',marker]]);
  insert('employee_skills', ['employee_id','skill_id','level'], [[9001101,9001801,'BASIC'],[9001102,9001801,'BASIC']]);
  insert('employee_availability', ['id','employee_id','starts_at','ends_at','status'], [[9001901,9001101,'2026-12-20 00:00:00','2026-12-28 00:00:00','AVAILABLE'],[9001902,9001102,'2026-12-20 00:00:00','2026-12-28 00:00:00','AVAILABLE']]);
  insert('branch_services', ['branch_id','service_id','is_active'], [[9001201,9001401,true],[9001201,9001402,true]]);
  insert('service_auto_assignment_config', ['service_id','skills_verified'], [[9001401,true],[9001402,true]]);
  insert('service_required_skills', ['service_id','skill_id'], [[9001401,9001801],[9001402,9001801]]);
  insert('product_categories', ['id','name','description','is_active'], [[9001501,marker + ' products',marker,true]]);
  insert('products', ['id','category_id','name','description','unit','price','status'], [[9001601,9001501,marker + ' product A',marker,'chai',10000,'AVAILABLE'],[9001602,9001501,marker + ' product B',marker,'chai',20000,'AVAILABLE']]);
  insert('product_images', ['id','product_id','image_url','is_primary','sort_order'], [[9001701,9001601,'/placeholder.svg',true,0],[9001702,9001602,'/placeholder.svg',true,0]]);
  insert('product_inventory', ['product_id','quantity','reserved_quantity','min_stock'], [[9001601,20,0,2],[9001602,0,0,2]]);
  insert('product_services', ['product_id','service_id'], [[9001601,9001401],[9001602,9001402]]);
  const tableCaps = {
    users:7,employees:3,branches:1,service_categories:1,services:3,skills:1,employee_skills:2,employee_availability:2,
    branch_services:2,service_auto_assignment_config:2,service_required_skills:2,product_categories:2,products:3,product_images:4,product_inventory:3,product_services:3,
    addresses:2,bookings:4,booking_items:4,assignments:8,booking_status_history:60,booking_decision_history:30,staff_assignment_transition_operations:12,notifications:24,
    product_orders:2,product_order_items:4,product_stock_reservations:2,payment_intents:4,payment_attempts:4,payment_confirmations:2,payment_audit:16,admin_change_receipts:16,reviews:1,review_moderation:1,
  };
  return {
    version:2,status:'UNAPPROVED_OFFLINE_PLAN',marker,
    validFrom:'2026-12-20T00:00:00.000Z',validUntil:'2026-12-27T00:00:00.000Z',
    target:approvedTarget,
    precondition:{schemaTables:50,foreignKeys:76,enforcedChecks:35,businessRows:0,checkpointB:'VERIFIED',newPrivateRuntime:checkpointPrivateRuntime(approvedTarget)},
    seed:{transaction:'one InnoDB transaction, no retry/upsert',statements,rows:statements.reduce((total,item)=>total+item.rows,0),tables:statements.length,accounts:3},
    runtime:{ports:{customer:3001,staff:3002,admin:3003,gateway:4000,portalServices:[4001,4002,4003,4004,4005,4006,4007],nativeAuth:4401,nativeOrder:4404,nativeStaff:4405},
      privateFiles:['identity-candidates.dpapi','runtime-config.dpapi','portal-rsa.pem','native-rsa.pem','admin-hmac.key','staff-session.key','staff-sessions/','logs/','owned-processes.json'],
      backendEnvironment:'development',frontendEnvironment:'production',portalConnectionsPerService:1,nativeConnectionsPerService:2,
      enable:['PAYMENT_V2_ENABLED','STAFFING_V1_ENABLED','SERVICE_CANCELLATION_V1_ENABLED','STAFFING_RESCHEDULE_ENABLED','ADMIN_CRUD_ENABLED'],
      modes:{ADMIN_STAFF_CREATE_MODE:'pending',REVIEW_MODERATION_MODE:'preapproval'},
      disable:['BANK_TRANSFER_ENABLED','VNPAY_ENABLED','PRODUCT_FULFILLMENT_ENABLED','STAFF_SESSION_RENEWAL_ENABLED','STAFF_SUPPORT_AI_ENABLED'],
      preserveCodeGuards:['Product Delivery011 not approved','Catalog012 write not approved','Customer address policy not approved'],
      externalProviders:false,newKeys:'two independent RSA2048 keys and separate random32-byte HMAC/session keys; private ACL only',dbCredentials:'Checkpoint B principals only; root only for approved seed/metadata',
    },
    acceptance:{flows:[1,2,3,4,5,6],flow4:'purchase and stock reservation only; delivery/consume remain blocked by010/011',flow5:'existing approved CRUD only; no branch/service-category contract extension',flow6:'legacy session/restart and failure/ownership checks; no undocumented Native Auth refresh',
      maximumCustomersRegistered:2,customerPhones:['0900002001','0900002002'],maximumNewAdminCustomers:1,maximumNewAdminStaff:1,maximumBookings:4,maximumProductOrders:2,maximumCashConfirmations:2,
      requests:'existing authenticated APIs and browser forms only, no direct business DML after seed, no middleware bypass',
      tableCaps,allOtherTablesMustRemainEmpty:true,protectSeedIdentitiesAndCatalog:true,noRealMoney:true,noProviderRequests:true,
      allowedMutations:[
        'POST /api/v1/auth/register','POST /api/v1/auth/login','POST /api/v1/portal-auth/login','POST /api/v1/auth/logout',
        'PATCH /api/v1/users/me','POST /api/v1/orders','POST /api/v1/orders/:id/cancellations',
        'POST /api/v1/admin/orders/:id/decisions','PUT /api/v1/admin/orders/:id/staffing','POST /api/v1/admin/orders/:id/staffing/replacements','POST /api/v1/admin/orders/:id/staffing/reschedule',
        'POST /api/v1/product-orders','POST /api/v1/payment-ledger/orders/:kind/:id','POST /api/v1/admin/payment-ledger/:id/confirm',
        'POST /api/v1/orders/:id/reviews','Admin009 account/service/review create/update/disable/verify/decide, with receipt and version',
        'Existing basic product/category CRUD, only new acceptance records; no012 commands',
        'Native Auth login; Staff BFF login/logout; Native Staff PATCH /api/v1/staff/me/jobs/:assignmentId/status and notifications read/read-all',
        'Authenticated existing service-to-service stock reservation/release and UC12 prepare/inspect/ACK; no arbitrary internal requests',
      ],
      invalidRequests:'unauthenticated/forbidden/invalid/stale/duplicate requests must fail or replay an existing receipt without additional rows',
    },
    recovery:{beforeCommit:'acknowledged rollback then stop; preserve candidates/log',commitUnknown:'discard connection and stop; no rollback/retry/reseed',afterCommit:'preserve fixture and verify exact IDs/counts; never automatic DELETE/DROP/RESET',end:'stop only attested owned processes; keep data, keys and private recovery evidence'},
    proposalsApplied:[],schemaDDL:false,grants:false,
  };
}

/** Offline compatibility guard used before approval/execution; never connects to MySQL. */
export function inspectLocalCompletionFixturePlan(plan, schemaSql, now = Date.now()) {
  const fail = code => { throw Object.assign(Error(code), { code }); };
  try{checkpointTarget(plan.target);}catch{fail('FIXTURE_TARGET_NOT_APPROVED');}
  if(plan.precondition.newPrivateRuntime!==checkpointPrivateRuntime(plan.target))fail('FIXTURE_PRIVATE_RUNTIME_NOT_APPROVED');
  const from = Date.parse(plan.validFrom), until = Date.parse(plan.validUntil);
  if (![now,from,until].every(Number.isFinite) || from >= until || now < from || now >= until) fail('FIXTURE_WINDOW_EXPIRED_OR_NOT_STARTED');
  const schema = new Map();
  for (const match of schemaSql.matchAll(/CREATE TABLE\s+`?(\w+)`?\s*\(([\s\S]*?)\)\s*ENGINE\s*=/g)) {
    const columns = new Set([...match[2].matchAll(/^\s*`?(\w+)`?\s+(?:BIGINT|INT|TINYINT|SMALLINT|VARCHAR|CHAR|TEXT|BOOLEAN|DECIMAL|TIMESTAMP|DATETIME|DATE|JSON|BINARY|ENUM)\b/gm)].map(item => item[1]));
    schema.set(match[1], columns);
  }
  for (const match of schemaSql.matchAll(/ALTER TABLE\s+`?(\w+)`?\s+([\s\S]*?);/g)) {
    for (const item of match[2].matchAll(/ADD COLUMN\s+`?(\w+)`?/g)) schema.get(match[1])?.add(item[1]);
  }
  if (schema.size !== 50) fail('FIXTURE_SCHEMA_NOT_CHECKPOINT_A');
  const allowed = new Set(['users','branches','employees','service_categories','services','skills','employee_skills','employee_availability','branch_services','service_auto_assignment_config','service_required_skills','product_categories','products','product_images','product_inventory','product_services']);
  let rows = 0;
  for (const item of plan.seed.statements) {
    const match = /^INSERT INTO `([a-z_]+)`\((`[a-z_]+`(?:,`[a-z_]+`)*)\) VALUES (\(\?(?:,\?)*\)(?:,\(\?(?:,\?)*\))*)$/.exec(item.sql);
    if (!match || match[1] !== item.table || !allowed.delete(item.table)) fail('FIXTURE_SEED_SQL_NOT_ALLOWLISTED');
    const columns = match[2].replaceAll('`', '').split(',');
    if (new Set(columns).size !== columns.length || columns.some(column => !schema.get(item.table)?.has(column))) fail('FIXTURE_COLUMN_NOT_IN_SCHEMA');
    const groups = match[3].split('),(');
    if (groups.length !== item.rows || groups.some(group => (group.match(/\?/g) || []).length !== columns.length)
      || item.parameters.length !== item.rows * columns.length) fail('FIXTURE_PARAMETER_ARITY');
    for (let index = 0; index < item.parameters.length; index++) {
      const value = item.parameters[index];
      if (value && typeof value === 'object' && (item.table !== 'users' || columns[index % columns.length] !== 'password_hash'
        || value.bind !== 'NEW_NATIVE_SCRYPT_HASH' || !['admin','staffA','staffB'].includes(value.account) || Object.keys(value).length !== 2)) fail('FIXTURE_BIND_NOT_HASH');
      if (item.table === 'users' && columns[index % columns.length] === 'password_hash' && (!value || value.bind !== 'NEW_NATIVE_SCRYPT_HASH')) fail('FIXTURE_HASH_MUST_BE_BOUND');
    }
    if (!Number.isInteger(plan.acceptance.tableCaps[item.table]) || plan.acceptance.tableCaps[item.table] < item.rows) fail('FIXTURE_ROW_CAP');
    rows += item.rows;
  }
  if (allowed.size || rows !== 29 || plan.seed.rows !== rows || plan.seed.tables !== 16 || plan.seed.accounts !== 3) fail('FIXTURE_SEED_COUNT');
  if (Object.keys(plan.acceptance.tableCaps).some(table => !schema.has(table)) || plan.proposalsApplied.length || plan.schemaDDL || plan.grants
    || plan.runtime.externalProviders || !plan.acceptance.noRealMoney || !plan.acceptance.noProviderRequests || !plan.acceptance.allOtherTablesMustRemainEmpty
    || !plan.runtime.disable.includes('STAFF_SESSION_RENEWAL_ENABLED')) fail('FIXTURE_SCOPE_EXPANDED');
  return { seedRows: rows, seedTables: 16, maximumRowsAfterApi: Object.values(plan.acceptance.tableCaps).reduce((a,b)=>a+b,0), databaseConnections: 0, SQLExecuted: 0 };
}

async function main() {
  if(process.argv.length!==5)throw Error('USAGE_PROFILE_PATH_PROFILE_SHA256_OUTPUT_PATH_NO_SQL');
  const {target}=await readCheckpointProfile(process.argv[2],process.argv[3]);
  const plan=localCompletionFixturePlan({target}),text=JSON.stringify(plan,null,2)+'\n';
  const { sql } = await prepareTeamDatabase('cleanhome_team_local');
  inspectLocalCompletionFixturePlan(plan, sql);
  const file=process.argv[4];
  await writeFile(file,text,{flag:'wx'});
  process.stdout.write(JSON.stringify({sha256:createHash('sha256').update(text).digest('hex'),seedRows:plan.seed.rows,seedTables:plan.seed.tables,seedStatements:plan.seed.statements.length,maximumRowsAfterApi:Object.values(plan.acceptance.tableCaps).reduce((a,b)=>a+b,0),databaseConnections:0,SQLExecuted:0},null,2)+'\n');
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main().catch(error=>{process.stderr.write((error.code==='PRIVATE_CHECKPOINT_EVIDENCE_REQUIRED'?'PRIVATE_CHECKPOINT_EVIDENCE_REQUIRED':'FIXTURE_PLAN_FAILED_NO_SQL_EXECUTED')+'\n');process.exitCode=1;});
