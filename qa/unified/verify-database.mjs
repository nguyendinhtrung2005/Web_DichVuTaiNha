import {writeQaArtifact} from './task-storage.mjs';
// Safe inventory of this one attested QA database; no account values or mutations.
import fs from 'node:fs/promises';
import {createMysqlPool} from '../../backend/shared/mysql-pool.js';
import {assertIsolatedQaDatabase} from '../../backend/shared/qa-fixture-target.js';
import {loadQaEnvironment,qaRoot} from './runtime-config.mjs';
const {env,settings}=await loadQaEnvironment(),pool=createMysqlPool(env);let report;
try{
 const target=await assertIsolatedQaDatabase(pool,env);
 const [tables]=await pool.execute('SELECT table_name AS name FROM information_schema.tables WHERE table_schema=DATABASE() ORDER BY table_name');
 const [counts]=await pool.query('SELECT (SELECT COUNT(*) FROM users) AS users,(SELECT COUNT(*) FROM employees) AS employees,(SELECT COUNT(*) FROM bookings) AS bookings,(SELECT COUNT(*) FROM assignments) AS assignments');
 const [plans]=await pool.query('SELECT status,COUNT(*) AS bookings FROM bookings WHERE staffing_snapshot IS NOT NULL GROUP BY status');
 const [migrations]=await pool.query('SELECT path,sha256,statements FROM qa_migration_history ORDER BY path');
 report={status:'PASS',at:new Date().toISOString(),target,tables:tables.map(t=>t.name),counts:counts[0],staffingPlans:plans,migrations,automationEnabled:false,staffingQaEnabled:settings.staffingV1Enabled===true,productionEnabled:false};
}catch(error){report={status:'BLOCKED',code:error.code||'QA_READ_ONLY_VERIFICATION_FAILED'};process.exitCode=1;}
finally{await pool.end();await writeQaArtifact('database-verification.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}