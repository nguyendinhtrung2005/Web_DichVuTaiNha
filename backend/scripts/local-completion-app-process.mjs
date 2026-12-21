import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const fail=code=>{throw Object.assign(Error(code),{code});};

async function main(role){
  const expected={portal:['DB_PORT','3310','DB_NAME','cleanhome_team_local','DB_USER','cleanhome_portal_local'],nativeAuth:['MYSQL_PORT','3310','MYSQL_DATABASE','cleanhome_team_local','MYSQL_USER','cleanhome_auth_local'],nativeOrder:['MYSQL_PORT','3310','MYSQL_DATABASE','cleanhome_team_local','MYSQL_USER','cleanhome_order_local'],nativeStaff:['MYSQL_PORT','3310','MYSQL_DATABASE','cleanhome_team_local','MYSQL_USER','cleanhome_staff_local']}[role];
  if(!process.send||!expected)fail('LOCAL_OPERATOR_IPC_REQUIRED');
  for(let i=0;i<expected.length;i+=2)if(process.env[expected[i]]!==expected[i+1])fail('LOCAL_APPLICATION_TARGET_DRIFT');
  const closures=[];let stopping=false;
  const close=async()=>{if(stopping)return;stopping=true;for(const done of closures.reverse())await done();process.send?.({state:'C_APP_STOPPED',role});process.disconnect?.();};
  process.on('message',message=>{if(message?.action==='close')close().catch(()=>{process.exitCode=1;process.disconnect?.();});});
  process.once('disconnect',()=>{if(!stopping)close().catch(()=>{process.exitCode=1;});});
  try{
    if(role==='portal'){
      const {startCustomerStack}=await import('./customer-runtime.js');const instance=await startCustomerStack();closures.push(instance.close);
    }else{
      const folder={nativeAuth:'auth-service',nativeOrder:'order-service',nativeStaff:'staff-service'}[role];
      const {runtime}=await import('../'+folder+'/src/runtime.js'),instance=await runtime();closures.push(()=>instance.pool.end());
      if(instance.config.db.port!==3310||instance.config.db.host!=='127.0.0.1'||instance.config.db.database!=='cleanhome_team_local')fail('LOCAL_NATIVE_TARGET_DRIFT');
      await instance.repository.assertSchema();
      const {createApp}=await import('../'+folder+'/src/app.staff.js');
      const logger=record=>{if(record.event==='http_request')process.stdout.write(JSON.stringify({event:record.event,method:record.method,path:record.path,status:record.status})+'\n');};
      const app=createApp({...instance,corsOrigins:instance.config.corsOrigins,logger,statusUpdatesConfigured:Boolean(instance.config.order?.baseUrl&&instance.config.order.token)});
      const server=await new Promise((resolve,reject)=>{const s=app.listen(instance.config.port,'127.0.0.1',()=>resolve(s));s.once('error',reject);});
      server.headersTimeout=15000;server.requestTimeout=30000;
      closures.push(()=>new Promise((resolve,reject)=>{server.close(error=>error?reject(error):resolve());server.closeIdleConnections?.();}));
    }
    process.send({state:'C_APP_READY',role,pid:process.pid});
  }catch(error){await close().catch(()=>{});process.send?.({state:'C_APP_FAILED',role,code:/^[A-Z][A-Z_0-9]+$/.test(error?.code||'')?error.code:'CONFIGURATION_OR_DEPENDENCY_FAILED'});process.exitCode=1;}
}

if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)main(process.argv[2]).catch(()=>{process.stderr.write('LOCAL_APP_OPERATOR_FAILED\n');process.exitCode=1;});
export const localAppProcessFile=fileURLToPath(import.meta.url);
