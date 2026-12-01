// Inert owner-local factory. Does not read source DB credentials, start MySQL, create fixtures or migrate on import.
import{qaBackendPlan,startQaBackendPlan}from'./backend-plan.mjs';
import{isProduct010FixtureGuard}from'./product-fixture-guard.mjs';
import{product010Ingress}from'./product-fulfillment-ingress.mjs';
import{product010QaTarget as target,product010QaEnvironment,product010WriteApprovalGate}from'./product-fulfillment-profile.mjs';
import{createConfig}from'../../backend/shared/config.js';
import{loadPaymentV2Config}from'../../backend/payment-service/src/payment-v2-config.js';
import{verifyProduct010AppGrants}from'./product-fulfillment-privileges.mjs';
export function product010RuntimeEnvironment({ownerEnvironment,ports}){
 const allowed=['DB_PASSWORD','JWT_PRIVATE_KEY_PATH',...['auth','user','catalog','order','staff','payment','review','gateway'].map(x=>'INTERNAL_'+x.toUpperCase()+'_TOKEN')];
 if(!ownerEnvironment||typeof ownerEnvironment.DB_PASSWORD!=='string'||ownerEnvironment.DB_PASSWORD.length<16)throw Error('PRODUCT010_OWNER_APP_CREDENTIAL_REQUIRED');
 const env={...Object.fromEntries(allowed.filter(k=>typeof ownerEnvironment[k]==='string').map(k=>[k,ownerEnvironment[k]])),...product010QaEnvironment({host:ownerEnvironment.DB_HOST,port:ownerEnvironment.DB_PORT,database:ownerEnvironment.DB_NAME,user:ownerEnvironment.DB_USER}),NODE_ENV:'test',API_HOST:'127.0.0.1',DB_CONNECTION_LIMIT:'1',JWT_ISSUER:'cleanhome-product010-qa',JWT_AUDIENCE:'cleanhome-product010-qa',COOKIE_SECURE:'false'};
 for(const key of ['auth','user','catalog','order','payment','review','gateway','customerFrontend','adminFrontend','staffFrontend'])if(!Number.isInteger(ports?.[key])||ports[key]<1024||ports[key]>65535||[3306,3309].includes(ports[key]))throw Error('PRODUCT010_LOCAL_PORT_REQUIRED');
 if(new Set(['auth','user','catalog','order','payment','review','gateway','customerFrontend','adminFrontend','staffFrontend'].map(k=>ports[k])).size!==10)throw Error('PRODUCT010_PORT_COLLISION');
 for(const name of ['auth','user','catalog','order','payment','review','gateway']){env[name.toUpperCase()+'_URL']='http://127.0.0.1:'+ports[name];env[name.toUpperCase()+'_PORT']=String(ports[name]);}
 for(const role of ['customer','admin','staff'])env[role.toUpperCase()+'_ORIGIN']='http://localhost:'+ports[role+'Frontend'];
 return env;
}
export async function createProduct010CloneRuntime({ownerEnvironment,ports,approval,writeGuard,verifyProtected,observe,dependencies={}}){
 product010WriteApprovalGate(approval);if(['ADMIN_CRUD_ENABLED','STAFFING_V1_ENABLED','SERVICE_CANCELLATION_V1_ENABLED','STAFFING_RESCHEDULE_ENABLED','RECONCILIATION_WORKER_ENABLED','PRODUCT_STAFF_DELIVERY_ENABLED'].some(k=>process.env[k]==='true'))throw Error('PRODUCT010_UNRELATED_FEATURE_FLAGS_ACTIVE');if(typeof verifyProtected!=='function'||typeof observe!=='function')throw Error('PRODUCT010_PREFLIGHT_AND_WATCHDOG_REQUIRED');
 const env=product010RuntimeEnvironment({ownerEnvironment,ports}),config=createConfig(env);config.paymentV2Options=loadPaymentV2Config(env,{customerOrigin:config.origins.customer});if(!config.productFulfillmentEnabled||!config.paymentV2Options.enabled||config.paymentV2Options.vnpayConfigured||config.paymentV2Options.bankConfigured)throw Error('PRODUCT010_CASH_ONLY_QA_PROFILE_REQUIRED');
 const createPool=dependencies.createPool??(await import('../../backend/shared/mysql-pool.js')).createMysqlPool;
 const{listen,closeServer}=dependencies.http??await import('../../backend/shared/http.js');const preload=createPool(env);
 try{await observe('preflight');const[[identity]]=await preload.query('SELECT DATABASE() AS db,@@port AS port,@@server_uuid AS uuid,@@datadir AS datadir,@@version AS version,@@GLOBAL.partial_revokes AS partialRevokes,@@GLOBAL.mandatory_roles AS mandatoryRoles,CURRENT_USER() AS principal,CURRENT_ROLE() AS activeRoles');
 if(identity.version!=='9.6.0'||identity.db!==target.database||Number(identity.port)!==3309||identity.uuid!==target.uuid||String(identity.datadir).replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()!==target.datadir||identity.principal!==target.appUser+'@127.0.0.1'||identity.activeRoles!=='NONE')throw Error('PRODUCT010_CLONE_INSTANCE_OR_PRINCIPAL_MISMATCH');
 if(identity.mandatoryRoles!==''||![0,1,'0','1',false,true].includes(identity.partialRevokes))throw Error('PRODUCT010_ROLES_OR_GRANT_MODE_NOT_PROVEN');
 const[grantRows]=await preload.query('SHOW GRANTS FOR CURRENT_USER');
 if(!Array.isArray(grantRows))throw Error('PRODUCT010_GRANT_METADATA_NOT_PROVEN');
 const grants=grantRows.map(r=>{const values=Object.values(r);if(values.length!==1||typeof values[0]!=='string')throw Error('PRODUCT010_GRANT_METADATA_NOT_PROVEN');return values[0]});
 verifyProduct010AppGrants(grants,[1,'1',true].includes(identity.partialRevokes));
 const proof=await verifyProtected(preload);if(proof?.matched!==352||proof?.manifestSHA256!=='7bb445e1aeafa30b842687ca78215884ae5a2396e471bd5b5686d3b30e4a4e8d')throw Error('PRODUCT010_PROTECTED_BASELINE_NOT_PROVEN');
 const requireSchema=dependencies.requireSchema??(await import('../../backend/shared/product-fulfillment-runtime.js')).requireProductFulfillmentSchema;await requireSchema(preload);
 }finally{await preload.end()}
 if(!isProduct010FixtureGuard(writeGuard)||writeGuard.database!==target.database||approval.approvedScopeSHA256!==writeGuard.approvalScopeSHA256)throw Error('PRODUCT010_SQL_WRITE_GUARD_REQUIRED');
 const cleanupFailures=new Set();
 const cleanupPartial=error=>{const e=error instanceof Error?error:Error('PRODUCT010_STARTUP_FAILED');e.qaCleanup={status:'PARTIAL',failedServices:[...cleanupFailures],keepMySQLWatchdog:true};return e};
 const start=async service=>{let pool,server,closing;const close=()=>closing??=(async()=>{
  let failed=false;
  try{if(server)await closeServer(server)}catch{failed=true}
  try{if(pool)await pool.end()}catch{failed=true}
  if(failed){cleanupFailures.add(service.name);throw Error('PRODUCT010_SERVICE_CLEANUP_PARTIAL')}
 })();try{
 if(service.name!=='gateway')pool=writeGuard.wrapPool(createPool(env));const module=dependencies.loadService?await dependencies.loadService(service):{...(pool?await import('../../backend/'+service.folder+'/src/repository.js'):{}),...await import('../../backend/'+service.folder+'/src/app.js')};
 const repository=pool?module.createRepository(pool,config):undefined;server=await listen(product010Ingress(module.createApp({repository,config,pool}),{service:service.name,authorizeWrite:dependencies.authorizeWrite??(()=>!writeGuard.snapshot().writesFrozen)}),ports[service.name],'127.0.0.1');return{service:service.name,close};
 }catch(error){try{await close()}catch{}throw error}};
 let components;
 try{components=await startQaBackendPlan('product',{observe,start})}catch(error){if(cleanupFailures.size)throw cleanupPartial(error);throw error}
 let closing,timer;let resolveCompletion;const completion=new Promise(resolve=>resolveCompletion=resolve);
 const close=()=>closing??=(async()=>{const errors=[];for(const c of [...components].reverse())try{await c.close()}catch{errors.push(c.service)}env.DB_PASSWORD='';if(errors.length){resolveCompletion({status:'PARTIAL',failedServices:errors,keepMySQLWatchdog:true});throw Error('PRODUCT010_APP_CLEANUP_PARTIAL')}clearInterval(timer);resolveCompletion({status:'APP_OFF_VERIFIED',mysqlShutdownPerformed:false})})();
 timer=setInterval(()=>{Promise.resolve().then(()=>{if(writeGuard.snapshot().writesFrozen)throw Error('PRODUCT010_SQL_OUTCOME_UNKNOWN');return observe('running')}).catch(async()=>{try{await close()}catch{}})},2000);timer.unref();
 return{status:'PRODUCT010_CLONE_APP_READY',services:qaBackendPlan('product').map(s=>s.name),database:target.database,port:3309,holdAfterPrepare:true,close,completion};
}
