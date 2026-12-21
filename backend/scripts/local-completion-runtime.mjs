import path from 'node:path';
import { loadConfig as authConfig } from '../auth-service/src/config.js';
import { loadConfig as orderConfig } from '../order-service/src/config.js';
import { loadConfig as staffConfig } from '../staff-service/src/config.js';
import { createConfig } from '../shared/config.js';
import { loadPaymentV2Config } from '../payment-service/src/payment-v2-config.js';

const fail = code => { throw Object.assign(Error(code), { code }); };
export function localCompletionEnvironments({ root, dbCredentials, internalTokens, nativeOrderToken, inherited = process.env }) {
  if (!path.isAbsolute(root)) fail('LOCAL_RUNTIME_ROOT_REQUIRED');
  const privateRoot=path.join(root,'backend/.private/full-completion');
  const base=Object.fromEntries(['PATH','Path','SystemRoot','SYSTEMROOT','WINDIR','ComSpec','COMSPEC','PATHEXT'].filter(key=>inherited[key]).map(key=>[key,inherited[key]]));
  Object.assign(base,{TEMP:path.join(privateRoot,'tmp'),TMP:path.join(privateRoot,'tmp'),NEXT_TELEMETRY_DISABLED:'1'});
  const flags={NODE_ENV:'development',PAYMENT_V2_ENABLED:'true',STAFFING_V1_ENABLED:'true',SERVICE_CANCELLATION_V1_ENABLED:'true',STAFFING_RESCHEDULE_ENABLED:'true',ADMIN_CRUD_ENABLED:'true',ADMIN_STAFF_CREATE_MODE:'pending',REVIEW_MODERATION_MODE:'preapproval',BANK_TRANSFER_ENABLED:'false',VNPAY_ENABLED:'false',PRODUCT_FULFILLMENT_ENABLED:'false',STAFF_SESSION_RENEWAL_ENABLED:'false',STAFF_SUPPORT_AI_ENABLED:'false',RECONCILIATION_WORKER_ENABLED:'false'};
  for(const role of['portal','auth','order','staff'])if(typeof dbCredentials[role]!=='string'||dbCredentials[role].length<32)fail('CHECKPOINT_B_CREDENTIAL_REQUIRED');
  const portal={...base,...flags,API_HOST:'127.0.0.1',DB_HOST:'127.0.0.1',DB_PORT:'3310',DB_NAME:'cleanhome_team_local',DB_USER:'cleanhome_portal_local',DB_PASSWORD:dbCredentials.portal,DB_CONNECTION_LIMIT:'1',CUSTOMER_DEFAULT_BRANCH_ID:'9001201',CUSTOMER_ORIGIN:'http://localhost:3001',ADMIN_ORIGIN:'http://localhost:3003',STAFF_ORIGIN:'http://localhost:3002',JWT_ISSUER:'cleanhome-full-completion-portal-local',JWT_AUDIENCE:'cleanhome-customer',JWT_PRIVATE_KEY_PATH:path.join(privateRoot,'portal-rsa.pem'),ADMIN_CRUD_HMAC_KEY_FILE:path.join(privateRoot,'admin-hmac.key')};
  for(const name of['auth','user','catalog','order','staff','payment','review','gateway']){
    if(typeof internalTokens[name]!=='string'||internalTokens[name].length<32)fail('NEW_INTERNAL_TOKEN_REQUIRED');
    portal['INTERNAL_'+name.toUpperCase()+'_TOKEN']=internalTokens[name];
  }
  if(typeof nativeOrderToken!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(nativeOrderToken))fail('NATIVE_ORDER_TOKEN_REQUIRED');
  const native=role=>({...base,...flags,MYSQL_HOST:'127.0.0.1',MYSQL_PORT:'3310',MYSQL_DATABASE:'cleanhome_team_local',MYSQL_USER:'cleanhome_'+role+'_local',MYSQL_PASSWORD:dbCredentials[role],MYSQL_CONNECTION_LIMIT:'2',HOST:'127.0.0.1'});
  const nativeAuth={...native('auth'),PORT:'4401',JWT_ISSUER:'http://127.0.0.1:4401',JWT_AUDIENCE:'cleanhome-staff',JWT_KEY_ID:'full-completion-native-v1',JWT_PRIVATE_KEY_FILE:path.join(privateRoot,'native-rsa.pem'),JWT_ACCESS_TTL_SECONDS:'900',CORS_ORIGINS:'http://localhost:3002'};
  const nativeOrder={...native('order'),PORT:'4404',ORDER_SERVICE_TOKEN:nativeOrderToken};
  const nativeStaff={...native('staff'),PORT:'4405',JWT_ALGORITHM:'RS256',JWT_ISSUER:nativeAuth.JWT_ISSUER,JWT_AUDIENCE:nativeAuth.JWT_AUDIENCE,JWT_JWKS_URL:'http://127.0.0.1:4401/.well-known/jwks.json',AUTH_INTROSPECTION_URL:'http://127.0.0.1:4401/api/v1/auth/introspect',ORDER_SERVICE_URL:'http://127.0.0.1:4404',ORDER_SERVICE_TOKEN:nativeOrderToken,CORS_ORIGINS:'http://localhost:3002'};
  const webBase={...base,NODE_ENV:'production',STAFF_SESSION_RENEWAL_ENABLED:'false',STAFF_SUPPORT_AI_ENABLED:'false',STAFF_MAPS_ENABLED:'false',BANK_TRANSFER_ENABLED:'false',VNPAY_ENABLED:'false'};
  const webStaff={...webBase,AUTH_SERVICE_URL:'http://127.0.0.1:4401',STAFF_SERVICE_URL:'http://127.0.0.1:4405',STAFF_APP_ORIGIN:'http://localhost:3002',STAFF_SESSION_DIR:path.join(privateRoot,'staff-sessions'),STAFF_SESSION_KEY_FILE:path.join(privateRoot,'staff-session.key'),STAFF_SESSION_MAX_AGE_SECONDS:'900',STAFF_SESSION_IDLE_SECONDS:'1800',STAFF_SESSION_ABSOLUTE_SECONDS:'28800'};
  for(const name of['INCOME','PROFILE','NOTIFICATIONS','AREAS','ACHIEVEMENTS','SUPPORT','SETTINGS'])webStaff['STAFF_'+name+'_DEMO_ENABLED']='false';
  const result={portal,nativeAuth,nativeOrder,nativeStaff,webCustomer:{...webBase},webAdmin:{...webBase},webStaff};
  const pc=createConfig(portal),pay=loadPaymentV2Config(portal);
  if(pc.productFulfillmentEnabled||!pay.enabled||pay.bankConfigured||pay.vnpayConfigured||pay.vnpay.enabled)fail('LOCAL_FINANCIAL_GUARD_DRIFT');
  authConfig(nativeAuth);orderConfig(nativeOrder);staffConfig(nativeStaff);
  return result;
}
