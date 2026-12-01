// Route-scoped adapter for the existing native Auth JWT contract.
// Default OFF; no cookie/facade fallback, logging, credential reads, or SQL.
import {createPublicKey,verify as verifySignature} from 'node:crypto';
import {HttpError} from '../../shared/http.js';
const id=x=>typeof x==='string'&&/^[1-9]\d{0,18}$/.test(x)&&BigInt(x)<=9223372036854775807n;
const fail=(status,code)=>{throw new HttpError(status,code,code)};
const unauthorized=()=>fail(401,'UNAUTHENTICATED');
const unavailable=()=>fail(503,'NATIVE_AUTH_UNAVAILABLE');
function tokenFrom(req){
 const duplicates=req.rawHeaders?.filter((_,i)=>i%2===0).filter(h=>h.toLowerCase()==='authorization').length;
 if(duplicates>1)unauthorized();
 const h=req.headers?.authorization;
 if(typeof h!=='string'||h.length>8192)unauthorized();
 const m=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(h);
 if(!m)unauthorized();return m[1];
}
function endpoint(value,pathname){
 let u;try{u=new URL(value)}catch{throw Error('NATIVE_DELIVERY_AUTH_CONFIG_INVALID')}
 if(u.username||u.password||u.search||u.hash||u.pathname!==pathname||!['http:','https:'].includes(u.protocol)||u.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(u.hostname))throw Error('NATIVE_DELIVERY_AUTH_CONFIG_INVALID');
 return u;
}
async function json(response,max){
 if(!response?.ok)unavailable();
 const reader=response.body?.getReader();if(!reader)unavailable();const chunks=[];let bytes=0,value;try{for(;;){const x=await reader.read();if(x.done)break;bytes+=x.value.length;if(bytes>max)unavailable();chunks.push(x.value)}value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))}catch{unavailable()}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 if(value===null||typeof value!=='object'||Array.isArray(value))unavailable();return value;
}
function signedClaims(token,jwks,config,now){
 try{
  const parts=token.split('.');
  if(parts.some(p=>Buffer.from(p,'base64url').toString('base64url')!==p))unauthorized();
  const h=JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'));
  const p=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'));
  if(!h||Array.isArray(h)||h.alg!=='RS256'||h.typ!=='JWT'||typeof h.kid!=='string'||!/^[A-Za-z0-9_.-]{1,128}$/.test(h.kid)||h.crit!==undefined||h.b64!==undefined)unauthorized();
  if(!Array.isArray(jwks.keys)||jwks.keys.length<1||jwks.keys.length>8)unavailable();
  const keys=jwks.keys.filter(k=>k?.kid===h.kid);
  if(keys.length!==1)unauthorized();
  const k=keys[0];if(k.kty!=='RSA'||k.alg!=='RS256'||k.use!=='sig'||k.d!==undefined||k.key_ops!==undefined&&(!Array.isArray(k.key_ops)||!k.key_ops.includes('verify')))unauthorized();
  const key=createPublicKey({key:k,format:'jwk'});
  if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails?.modulusLength<2048||!verifySignature('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),key,Buffer.from(parts[2],'base64url')))unauthorized();
  if(!p||Array.isArray(p)||!id(p.sub)||p.userId!==p.sub||p.iss!==config.issuer||p.aud!==config.audience||!Number.isSafeInteger(p.iat)||!Number.isSafeInteger(p.exp)||p.iat>now||p.exp<=now||p.exp<=p.iat||p.exp-p.iat>config.ttlSeconds||typeof p.jti!=='string'||!p.jti||p.jti.length>128)unauthorized();
  if(!['EMPLOYEE','STAFF'].includes(p.role)||p.status!=='ACTIVE'||p.active!==true||p.locked!==false)fail(403,'STAFF_ACCESS_REQUIRED');
  return p;
 }catch(e){if(e instanceof HttpError)throw e;unauthorized()}
}
export function createProductDeliveryStaffAuthenticator({enabled=false,config,fetchImpl=globalThis.fetch,now=()=>Math.floor(Date.now()/1000)}={}){
 if(enabled!==true)return async()=>fail(409,'PRODUCT_DELIVERY_POLICY_NOT_APPROVED');
 if(!config||typeof config.issuer!=='string'||!config.issuer||typeof config.audience!=='string'||!config.audience||!Number.isInteger(config.ttlSeconds)||config.ttlSeconds<60||config.ttlSeconds>3600)throw Error('NATIVE_DELIVERY_AUTH_CONFIG_INVALID');
 const jwksUrl=endpoint(config.jwksUrl,'/.well-known/jwks.json'),introspect=endpoint(config.introspectionUrl,'/api/v1/auth/introspect');
 if(jwksUrl.origin!==introspect.origin)throw Error('NATIVE_DELIVERY_AUTH_CONFIG_INVALID');
 return async req=>{
  const token=tokenFrom(req);let jwks;
  try{jwks=await json(await fetchImpl(jwksUrl.href,{method:'GET',headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(5000)}),65536)}catch(e){if(e instanceof HttpError)throw e;unavailable()}
  const claims=signedClaims(token,jwks,config,now());
  let response,current;
  try{
   response=await fetchImpl(introspect.href,{method:'GET',headers:{Accept:'application/json',Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(5000)});
   if(response.status===401)unauthorized();if(response.status===403)fail(403,'STAFF_ACCESS_REQUIRED');
   current=await json(response,16384);
  }catch(e){if(e instanceof HttpError)throw e;unavailable()}
  if(typeof current.active!=='boolean'||!id(current.sub)||typeof current.role!=='string')unavailable();
  if(!current.active||current.sub!==claims.sub)unauthorized();
  if(current.role!==claims.role||current.status!==undefined&&current.status!=='ACTIVE'||current.locked!==undefined&&current.locked!==false)fail(403,'STAFF_ACCESS_REQUIRED');
  // Current employee ACTIVE/VERIFIED and ownership are rechecked under repository locks.
  return Object.freeze({sub:claims.sub,role:claims.role,kind:'native-staff',userId:claims.sub});
 };
}
