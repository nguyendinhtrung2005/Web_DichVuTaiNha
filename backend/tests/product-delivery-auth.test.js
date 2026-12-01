import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createPublicKey,sign} from 'node:crypto';
import {createProductDeliveryStaffAuthenticator} from '../order-service/src/product-delivery-auth.js';
import {deliveryGatewayAuthHeaders,isNativeProductDeliveryRoute} from '../api-gateway/src/product-delivery-routing.js';
const pair=generateKeyPairSync('rsa',{modulusLength:2048}),kid='synthetic-native-unit';
const jwk={...createPublicKey(pair.privateKey).export({format:'jwk'}),kid,alg:'RS256',use:'sig',key_ops:['verify']};
const config={issuer:'synthetic-native-issuer',audience:'synthetic-native-audience',ttlSeconds:900,jwksUrl:'http://127.0.0.1:4311/.well-known/jwks.json',introspectionUrl:'http://127.0.0.1:4311/api/v1/auth/introspect'};
const base={sub:'41',userId:'41',role:'EMPLOYEE',status:'ACTIVE',active:true,locked:false,iss:config.issuer,aud:config.audience,iat:1000,exp:1900,jti:'synthetic-unit-jti'};
function token(patch={},head={}){
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 const value=enc({alg:'RS256',typ:'JWT',kid,...head})+'.'+enc({...base,...patch});
 return value+'.'+sign('RSA-SHA256',Buffer.from(value),pair.privateKey).toString('base64url');
}
function fixture({body={sub:'41',role:'EMPLOYEE',active:true,status:'ACTIVE',locked:false},status=200,network=false,keys=[jwk]}={}){
 const calls=[];const auth=createProductDeliveryStaffAuthenticator({enabled:true,config,now:()=>1100,fetchImpl:async(url,options)=>{
  calls.push({url,options});if(network)throw Error('SYNTHETIC_NETWORK');
  const keyUrl=url.endsWith('/.well-known/jwks.json'),code=keyUrl?200:status;
  return Response.json(keyUrl?{keys}:body,{status:code});
 }});return{auth,calls};
}
const request=value=>({headers:{authorization:'Bearer '+value},rawHeaders:['Authorization','Bearer '+value]});
test('disabled native adapter performs no token/config/network/database access',async()=>{let calls=0;const auth=createProductDeliveryStaffAuthenticator({fetchImpl:()=>{calls++}});await assert.rejects(()=>auth({}),e=>e.code==='PRODUCT_DELIVERY_POLICY_NOT_APPROVED');assert.equal(calls,0)});
test('native token without facade sid is verified then introspected using fixed GET endpoints',async()=>{
 const f=fixture(),t=token(),actor=await f.auth(request(t));assert.deepEqual(actor,{sub:'41',role:'EMPLOYEE',kind:'native-staff',userId:'41'});assert.equal(f.calls.length,2);
 assert.equal(f.calls[0].options.redirect,'error');assert.equal(f.calls[1].options.method,'GET');assert.equal(f.calls[1].options.headers.Authorization,'Bearer '+t);assert.ok(!('Cookie'in f.calls[1].options.headers));
});
for(const patch of[{iss:'wrong'},{aud:'wrong'},{exp:1100},{iat:1200},{exp:2001},{sub:'01',userId:'01'},{sub:'9223372036854775808',userId:'9223372036854775808'},{userId:'42'},{jti:''}])test('rejects signed invalid identity/time binding '+Object.keys(patch).join(','),async()=>{const f=fixture();await assert.rejects(()=>f.auth(request(token(patch))),e=>e.status===401);assert.equal(f.calls.length,1)});
for(const patch of[{role:'ADMIN'},{role:'CUSTOMER'},{active:false},{locked:true},{status:'INACTIVE'}])test('rejects non-Staff/inactive signed claims '+Object.keys(patch).join(','),async()=>{const f=fixture();await assert.rejects(()=>f.auth(request(token(patch))),e=>e.status===403);assert.equal(f.calls.length,1)});
test('signature tampering and duplicate Authorization are rejected',async()=>{const f=fixture();const t=token().split('.');t[1]=Buffer.from(JSON.stringify({...base,sub:'42',userId:'42'})).toString('base64url');await assert.rejects(()=>f.auth(request(t.join('.'))),e=>e.status===401);const duplicate=request(token());duplicate.rawHeaders.push('authorization','Bearer '+token());await assert.rejects(()=>f.auth(duplicate),e=>e.status===401)});
for(const body of[{sub:'41',role:'EMPLOYEE',active:false},{sub:'42',role:'EMPLOYEE',active:true}])test('revoked/mismatched introspection denies the token '+body.sub,async()=>{await assert.rejects(()=>fixture({body}).auth(request(token())),e=>e.status===401)});
test('UNKNOWN introspection and network errors are unavailable, never anonymous fallback',async()=>{for(const opts of[{body:{sub:'41',role:'EMPLOYEE'}},{network:true},{status:503}])await assert.rejects(()=>fixture(opts).auth(request(token())),e=>e.status===503)});
test('cross-role introspection cannot change the signed Staff identity',async()=>{await assert.rejects(()=>fixture({body:{sub:'41',role:'ADMIN',active:true}}).auth(request(token())),e=>e.status===403)});
test('ambiguous key identities, critical JWT headers and cookie-only requests fail closed',async()=>{await assert.rejects(()=>fixture({keys:[jwk,jwk]}).auth(request(token())),e=>e.status===401);await assert.rejects(()=>fixture().auth(request(token({},{crit:['synthetic']}))),e=>e.status===401);await assert.rejects(()=>fixture().auth({headers:{cookie:'opaque-bff-cookie'}}),e=>e.status===401)});
test('native auth endpoints cannot be supplied by a token or a URL with credentials/redirect target',()=>{for(const extra of[{jwksUrl:'https://user:pass@example.invalid/.well-known/jwks.json'},{jwksUrl:'http://remote.invalid/.well-known/jwks.json'},{introspectionUrl:'http://127.0.0.1:4311/other'},{introspectionUrl:'http://localhost:4311/api/v1/auth/introspect'}])assert.throws(()=>createProductDeliveryStaffAuthenticator({enabled:true,config:{...config,...extra}}),/CONFIG_INVALID/)});
test('Gateway forwards bearer only for exact native delivery routes and never falls back to facade cookie',()=>{
 const root='/api/v1/staff/me/product-deliveries',headers={authorization:'Bearer aaa.bbb.ccc',cookie:'facade-cookie'};
 for(const[m,u]of[['GET',root],['GET',root+'/21'],['PATCH',root+'/21/status'],['GET',root+'/21/operations/76a01f22-dbd7-4458-b652-d05140d9f302']]){assert.equal(isNativeProductDeliveryRoute(m,u),true);assert.deepEqual(deliveryGatewayAuthHeaders({method:m,url:u,headers}),{Authorization:'Bearer aaa.bbb.ccc'})}
 assert.deepEqual(deliveryGatewayAuthHeaders({method:'GET',url:root,headers:{cookie:'facade-cookie'}}),{});
 for(const u of['/api/v1/admin/accounts','/api/v1/orders','/api/v1/staff/jobs',root+'/21/internal',root+'/%2fadmin'])assert.equal(deliveryGatewayAuthHeaders({method:'GET',url:u,headers}),null);
});
