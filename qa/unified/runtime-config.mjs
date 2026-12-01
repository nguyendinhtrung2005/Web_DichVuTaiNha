import {loadQaPaymentEnv} from './payment-config.mjs';
import fs from 'node:fs/promises';
import {applyQaTaskEnvironment} from './task-storage.mjs';
import {qaTaskEnvironment} from './frontend-config.mjs';
export const qaRoot='E:/CleanHome_Unified_QA';
export const readQaJson=async name=>JSON.parse((await fs.readFile(qaRoot+'/'+name,'utf8')).replace(/^\uFEFF/,''));
export async function loadQaEnvironment({includePaymentSecrets=true}={}){
 const settings=await readQaJson('config/settings.json'),secret=await readQaJson('config/database-secret.json');
 if(settings.purpose!=='cleanhome-unified-disposable-qa'||settings.mysqlPort!==3309||settings.instanceId!==secret.instanceId)throw Error('QA_SETTINGS_INVALID');
 await applyQaTaskEnvironment(settings);
 const env={...qaTaskEnvironment(settings),PRODUCT_FULFILLMENT_ENABLED:"false",PRODUCT_FULFILLMENT_HOLD_AFTER_PREPARE:"false",SERVICE_CANCELLATION_V1_ENABLED:settings.serviceCancellationV1Enabled===true?'true':'false',STAFFING_RESCHEDULE_ENABLED:settings.staffingRescheduleEnabled===true?'true':'false',STAFFING_V1_ENABLED:settings.staffingV1Enabled===true?'true':'false',NODE_ENV:'test',API_HOST:'127.0.0.1',DB_HOST:'127.0.0.1',DB_PORT:'3309',DB_NAME:settings.database,DB_USER:secret.appUser,DB_PASSWORD:secret.appPassword,DB_CONNECTION_LIMIT:'1',MYSQL_HOST:'127.0.0.1',MYSQL_PORT:'3309',MYSQL_DATABASE:settings.database,MYSQL_USER:secret.appUser,MYSQL_PASSWORD:secret.appPassword,MYSQL_CONNECTION_LIMIT:'2',ALLOW_CUSTOMER_DB_TEST:'1',CLEANHOME_QA_ATTESTATION_FILE:qaRoot+'/config/instance-attestation.json',JWT_ISSUER:'http://127.0.0.1:'+settings.ports.nativeAuth,JWT_AUDIENCE:'cleanhome-unified-qa',JWT_KEY_ID:'unified-qa-'+settings.instanceId.slice(0,8),JWT_PRIVATE_KEY_PATH:qaRoot+'/config/jwt-private.pem',JWT_PRIVATE_KEY_FILE:qaRoot+'/config/jwt-private.pem',JWT_ACCESS_TTL_SECONDS:'900',JWT_ALGORITHM:'RS256',JWT_JWKS_URL:'http://127.0.0.1:'+settings.ports.nativeAuth+'/.well-known/jwks.json',AUTH_INTROSPECTION_URL:'http://127.0.0.1:'+settings.ports.nativeAuth+'/api/v1/auth/introspect',ORDER_SERVICE_URL:'http://127.0.0.1:'+settings.ports.nativeOrder,ORDER_SERVICE_TOKEN:secret.internalToken,ORDER_SERVICE_TIMEOUT_MS:'5000',RECONCILIATION_WORKER_ENABLED:'false',COOKIE_SECURE:'false',CUSTOMER_ORIGIN:'http://localhost:'+settings.ports.customerFrontend,STAFF_ORIGIN:'http://localhost:'+settings.ports.staffFrontend,ADMIN_ORIGIN:'http://localhost:'+settings.ports.adminFrontend,CORS_ORIGINS:['customerFrontend','staffFrontend','adminFrontend'].map(k=>'http://localhost:'+settings.ports[k]).join(',')};
 for(const name of ['gateway','auth','user','catalog','order','staff','payment','review']){env[name.toUpperCase()+'_PORT']=String(settings.ports[name]);env[name.toUpperCase()+'_URL']='http://127.0.0.1:'+settings.ports[name];env['INTERNAL_'+name.toUpperCase()+'_TOKEN']=secret.callerTokens[name];}
 if(includePaymentSecrets)Object.assign(env,await loadQaPaymentEnv(settings));
 else Object.assign(env,{PAYMENT_V2_ENABLED:'false',BANK_TRANSFER_ENABLED:'false',VNPAY_ENABLED:'false'});
 return {settings,env};
}
