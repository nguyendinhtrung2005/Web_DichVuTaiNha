import {writeQaArtifact} from './task-storage.mjs';
// Additive migration 007 ONLY on the attested, disposable Unified QA. Never imports/reinitializes a database.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {assertIsolatedQaDatabase} from '../../backend/shared/qa-fixture-target.js';
import {loadQaEnvironment,readQaJson,qaRoot} from './runtime-config.mjs';
const sourceRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),require=createRequire(sourceRoot+'/backend/package.json'),mysql=require('mysql2/promise');
const report={at:new Date().toISOString(),port:3309,status:'NOT_RUN',appliedStatements:0,otherDatabasesContacted:false};let connection;
try{
 const {settings,env}=await loadQaEnvironment(),secret=await readQaJson('config/database-secret.json'),baseline=await readQaJson('config/disk-baseline.json'),resources=await readQaJson('reports/resources-latest.json');
 if(Date.now()-Date.parse(resources.at)>15000||resources.cFree<=baseline.cFree-baseline.maximumCDrop||resources.freeMemory<805306368)throw Error('QA_RESOURCE_LIMIT_REACHED');
 connection=await mysql.createConnection({host:'127.0.0.1',port:3309,database:settings.database,user:'root',password:secret.rootPassword,multipleStatements:false,connectTimeout:5000});
 await assertIsolatedQaDatabase(connection,env);
 const name='databases/migrations/007_booking_staffing_snapshot.sql',content=await fs.readFile(path.join(sourceRoot,name),'utf8'),sha256=createHash('sha256').update(content).digest('hex');
 const [history]=await connection.query('SELECT path,sha256 FROM qa_migration_history ORDER BY path');
 if(history.length!==7||history.some(row=>createHash('sha256').update(require('node:fs').readFileSync(path.join(sourceRoot,row.path))).digest('hex')!==row.sha256))throw Error('QA_MIGRATION_BASELINE_MISMATCH');
 const [columns]=await connection.execute("SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='bookings' AND column_name IN ('required_staff_count','staffing_snapshot')");
 const [indexes]=await connection.execute("SELECT index_name FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='assignments' AND index_name='idx_assignment_booking_employee_status'");
 if(columns.length||indexes.length)throw Error('QA_007_ALREADY_PRESENT_OR_PARTIAL_NO_OVERWRITE');
 const [before]=await connection.query('SELECT (SELECT COUNT(*) FROM users) AS users,(SELECT COUNT(*) FROM bookings) AS bookings,(SELECT COUNT(*) FROM assignments) AS assignments');report.before=before[0];
 const sql=content.replace(/^\s*--.*$/gm,'').trim().split(';').map(s=>s.trim()).filter(Boolean);
 if(sql.length!==2||!/^ALTER TABLE bookings\s+ADD COLUMN required_staff_count SMALLINT UNSIGNED NULL,/i.test(sql[0])||!sql[0].includes('required_staff_count IS NOT NULL')||sql[1]!=='CREATE INDEX idx_assignment_booking_employee_status ON assignments(booking_id,employee_id,status)'||/\b(?:DROP|DELETE|UPDATE|TRUNCATE|RENAME)\b/i.test(content))throw Error('QA_007_SCOPE_INVALID');
 report.sha256=sha256;
 if(process.argv[2]!=='--apply-approved-007'){report.status='PREFLIGHT_PASS';}
 else{
  for(const statement of sql){await assertIsolatedQaDatabase(connection,env);await connection.query(statement);report.appliedStatements++;}
  await connection.execute('INSERT INTO qa_migration_history(path,sha256,statements) VALUES(?,?,?)',[name,sha256,2]);
  const [after]=await connection.query('SELECT (SELECT COUNT(*) FROM users) AS users,(SELECT COUNT(*) FROM bookings) AS bookings,(SELECT COUNT(*) FROM assignments) AS assignments,(SELECT COUNT(*) FROM bookings WHERE required_staff_count IS NULL AND staffing_snapshot IS NULL) AS legacyBookings');report.after=after[0];
  if(['users','bookings','assignments'].some(k=>report.after[k]!==report.before[k])||report.after.legacyBookings!==report.after.bookings)throw Error('QA_007_DATA_BASELINE_CHANGED');report.status='PASS';
 }
}catch(error){report.status=report.appliedStatements?'PARTIAL':'BLOCKED';report.code=typeof error.code==='string'?error.code:typeof error.message==='string'&&/^[A-Z0-9_]+$/.test(error.message)?error.message:'QA_007_FAILED';process.exitCode=1;}
finally{if(connection)await connection.end().catch(()=>{});await writeQaArtifact('staffing-migration-'+(process.argv[2]==='--apply-approved-007'?'apply':'preflight')+'.json',JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify(report));}