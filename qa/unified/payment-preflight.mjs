// Read-only CLI. Resource guard runs before credentials/dependencies/DB; no migration execution path.
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {loadQaEnvironment,qaRoot} from './runtime-config.mjs';
import {assertIsolatedQaDatabase} from '../../backend/shared/qa-fixture-target.js';
import {readFrontendResources,frontendResourceBlock} from './frontend-config.mjs';
import {inspectPaymentMigration} from '../../backend/payment-service/src/payment-v2-preflight.js';
const readSql=name=>fs.readFile(new URL('../../databases/migrations/'+name,import.meta.url),'utf8');
const digest=s=>createHash('sha256').update(s).digest('hex');
export async function runPaymentPreflight(io={}){
 const baseline=await (io.readBaseline||(()=>fs.readFile(qaRoot+'/config/disk-baseline.json','utf8').then(JSON.parse)))();
 const resources=await (io.readResources||readFrontendResources)(),blocked=frontendResourceBlock(resources,baseline);
 if(blocked)return{status:'BLOCKED',code:blocked,databaseQueried:false,sqlWritesPerformed:false,resources};
 const {env,settings}=await (io.loadEnvironment||(()=>loadQaEnvironment({includePaymentSecrets:false})))();
 if(settings.purpose!=='cleanhome-unified-disposable-qa'||settings.mysqlPort!==3309||settings.database!=='cleanhome_unified_qa_20261123'||env.DB_HOST!=='127.0.0.1'||String(env.DB_PORT)!=='3309'||env.DB_NAME!==settings.database)throw Error('PAYMENT_PREFLIGHT_TARGET_REJECTED');
 const [migrationSql,legacySql]=await Promise.all([(io.readSql||readSql)('008_payment_ledger.sql'),(io.readSql||readSql)('004_product_checkout_payment.sql')]);
 const makePool=io.makePool|| (async env=>(await import('../../backend/shared/mysql-pool.js')).createMysqlPool(env));
 const pool=await makePool(env);
 try{
  await (io.verifyTarget||assertIsolatedQaDatabase)(pool,env);
  const schema=await (io.inspectSchema||inspectPaymentMigration)(pool,{migrationSql,legacySql});
  const rowCounts={};
  const known=new Set(['payments','product_orders','bookings',...(schema.presentTables||[])]);
  // Aggregate counts only, never contacts, credentials, financial references or row contents.
  const ready=(schema.state==='NOT_APPLIED'&&schema.readyToApply===true)||(schema.state==='APPLIED'&&schema.readyAfterApply===true);
  if(ready)for(const name of known){const[rows]=await pool.execute('SELECT COUNT(*) AS total FROM `'+name+'`');rowCounts[name]=String(rows[0]?.total??'UNKNOWN');}
  return {status:ready?'REVIEW_READY':'BLOCKED',...schema,targetVerified:true,databaseQueried:true,migration:'008_payment_ledger.sql',migrationSHA256:digest(migrationSql),legacy004SHA256:digest(legacySql),rowCounts,backupVerified:false,applicationApproved:false,paymentSecretLoaded:false};
 }finally{await pool.end()}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const result=await runPaymentPreflight();console.log(JSON.stringify(result));if(result.status==='BLOCKED')process.exitCode=2}
 catch(error){const code=String(error?.code||error?.message||'PAYMENT_PREFLIGHT_FAILED');console.error(JSON.stringify({status:'BLOCKED',code:/^[A-Z][A-Z0-9_]{1,90}$/.test(code)?code:'PAYMENT_PREFLIGHT_FAILED',sqlWritesPerformed:false}));process.exitCode=2}
}
