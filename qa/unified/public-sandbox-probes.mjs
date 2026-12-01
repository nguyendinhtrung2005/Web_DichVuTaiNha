import https from'node:https';import http from'node:http';import dns from'node:dns';import net from'node:net';
import{publicSandboxOrigin,publicIpnPath,publicSandboxPorts as ports}from'./public-sandbox-policy.mjs';
export function isPublicAddress(address){
 if(net.isIP(address)===4){const n=address.split('.').map(Number);return !(n[0]===0||n[0]===10||n[0]===127||n[0]>=224||n[0]===100&&n[1]>=64&&n[1]<=127||n[0]===169&&n[1]===254||n[0]===172&&n[1]>=16&&n[1]<=31||n[0]===192&&(n[1]===168||n[1]===0)||n[0]===198&&[18,19].includes(n[1]));}
 return net.isIP(address)===6&&/^[23][a-f0-9]{3}:/i.test(address);
}
export const publicProbeCases=Object.freeze([
 {id:'WEBSITE_BROWSER',path:'/',method:'GET',kind:'website',browser:true},
 {id:'IPN_MISSING_SIGNATURE',path:publicIpnPath,method:'GET',kind:'ipn'},
 {id:'IPN_BROWSER_NO_CHALLENGE',path:publicIpnPath+'?vnp_SecureHash=INVALID',method:'GET',kind:'ipn',browser:true},
 {id:'IPN_GET_ONLY',path:publicIpnPath,method:'POST',kind:'denied',status:405},
 ...['/admin','/staff','/api/v1/admin/orders','/api/v1/staff/jobs','/api/v1/portal-auth/session','/internal/v1/orders','/health','/not-allowlisted','/api/v1/auth/login'].map((path,i)=>({id:'DENY_'+i,path,method:path.endsWith('login')?'POST':'GET',kind:'denied',status:path.endsWith('login')?404:404})),
]);
export function assertPublicProbe(test,result,runId){
 if(result.headers?.['x-cleanhome-public-run']!==runId)throw Error('PUBLIC_PROXY_BINDING_OR_BROWSER_INTERSTITIAL');
 if(result.headers.location||result.status>=300&&result.status<400)throw Error('PUBLIC_PROBE_REDIRECT');
 if(test.kind==='website'){
  if(result.status!==200||!/^text\/html\b/i.test(result.headers['content-type']||'')||!/CleanHome/i.test(result.body)||!result.body.includes('/_next/static/')||/ERR_NGROK|ngrok-skip-browser-warning|You are about to visit/i.test(result.body))throw Error('PUBLIC_WEBSITE_NOT_READY');
 }else{
  if(!/^application\/json\b/i.test(result.headers['content-type']||''))throw Error('PUBLIC_PROBE_NOT_JSON');
  let value;try{value=JSON.parse(result.body)}catch{throw Error('PUBLIC_PROBE_NOT_JSON')}
  if(test.kind==='ipn'){
   if(result.status!==200||!['97','99'].includes(value?.RspCode)||typeof value.Message!=='string'||value.RspCode==='99'&&value.Message!=='Payment unavailable')throw Error('PUBLIC_UNSIGNED_IPN_NOT_REJECTED');
  }else if(result.status!==test.status||!['PUBLIC_ROUTE_DENIED','PUBLIC_READ_ONLY','PUBLIC_IPN_GET_REQUIRED'].includes(value?.error?.code))throw Error('PUBLIC_ROUTE_NOT_DENIED');
 }
 return{id:test.id,status:'PASS',httpStatus:result.status,...(test.kind==='ipn'?{providerCode:JSON.parse(result.body).RspCode}:{}),TLSVerified:result.tlsVerified===true};
}
export function requestPublic(origin,test){
 const u=new URL(publicSandboxOrigin(origin));
 return new Promise((resolve,reject)=>{
  const req=https.request({hostname:u.hostname,servername:u.hostname,port:443,path:test.path,method:test.method,rejectUnauthorized:true,timeout:10000,
   lookup:(hostname,options,done)=>dns.lookup(hostname,{...options,all:true},(error,addresses)=>{
    if(error||!addresses.length||addresses.some(x=>!isPublicAddress(x.address)))return done(Error('PUBLIC_DNS_NOT_PUBLIC'));
    return options.all?done(null,addresses):done(null,addresses[0].address,addresses[0].family);
   }),
   headers:{Accept:test.kind==='website'?'text/html':'application/json','User-Agent':test.browser?'Mozilla/5.0 CleanHomePublicProbe':'CleanHome-VNPAY-ReadOnly-Probe'},
  },res=>{const chunks=[];let size=0;const tlsVerified=res.socket?.authorized===true;res.on('data',c=>{size+=c.length;if(size>2*1024*1024){res.destroy();reject(Error('PUBLIC_RESPONSE_TOO_LARGE'))}else chunks.push(c)});res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString('utf8'),tlsVerified}));res.on('error',()=>reject(Error('PUBLIC_RESPONSE_FAILED')))});
  req.on('timeout',()=>req.destroy(Error('PUBLIC_TIMEOUT')));req.on('error',e=>reject(Error(/^PUBLIC_[A-Z_]+$/.test(e.message)?e.message:'PUBLIC_TLS_OR_NETWORK_FAILED')));req.end();
 });
}
export async function verifyPublicAccess({origin,runId,requester=requestPublic}){
 const results=[];for(const test of publicProbeCases)results.push(assertPublicProbe(test,await requester(origin,test),runId));
 if(results.some(x=>!x.TLSVerified))throw Error('PUBLIC_TLS_NOT_VERIFIED');
 return{status:'PUBLIC_ACCESS_REAL_PASS',scope:'READ_ONLY_WEBSITE_AND_IPN_TRANSPORT_NOT_PAYMENT_SANDBOX_PASS',WEBSITE_URL:publicSandboxOrigin(origin)+'/',VNPAY_IPN_URL:publicSandboxOrigin(origin)+publicIpnPath,results,paymentTransactions:0,DBStarted:false};
}
export function localProbe(port,path,{host,method='GET'}={}){
 if(![ports.customer,ports.gateway,ports.payment,ports.proxy].includes(port))throw Error('PUBLIC_LOCAL_PROBE_PORT_DENIED');
 return new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port,path,method,timeout:5000,headers:{Accept:'application/json',...(host?{Host:host}:{})}},res=>{const chunks=[];let size=0;res.on('data',c=>{size+=c.length;if(size>2*1024*1024){res.destroy();reject(Error('PUBLIC_LOCAL_RESPONSE_TOO_LARGE'))}else chunks.push(c)});res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString('utf8')}));res.on('error',()=>reject(Error('PUBLIC_LOCAL_RESPONSE_FAILED')))});
  req.on('timeout',()=>req.destroy());req.on('error',()=>reject(Error('PUBLIC_LOCAL_UPSTREAM_OFF')));req.end();
 });
}
export async function verifyPublicUpstreams(){
 const root=await localProbe(ports.customer,'/');
 if(root.status!==200||!root.body.includes('/_next/static/'))throw Error('PUBLIC_CUSTOMER_NOT_READY');
 for(const [port,name]of[[ports.gateway,'gateway'],[ports.payment,'payment']]){const r=await localProbe(port,'/health');let j;try{j=JSON.parse(r.body)}catch{}if(r.status!==200||j?.data?.service!==name||j.data.status!=='up')throw Error('PUBLIC_'+name.toUpperCase()+'_NOT_READY')}
 for(const path of['/api/v1/catalog/services?limit=1','/api/v1/catalog/categories']){
  const r=await localProbe(ports.gateway,path);let j;try{j=JSON.parse(r.body)}catch{}if(r.status!==200||!j||!Object.hasOwn(j,'data'))throw Error('PUBLIC_CUSTOMER_READ_API_NOT_READY');
 }
 const r=await localProbe(ports.gateway,publicIpnPath);let j;try{j=JSON.parse(r.body)}catch{}
 if(r.status!==200||!['97','99'].includes(j?.RspCode)||j.RspCode==='99'&&j.Message!=='Payment unavailable')throw Error('PUBLIC_LOCAL_IPN_NOT_READY');
 return{status:'LOCAL_UPSTREAM_READ_CHECK_PASS',providerCode:j.RspCode};
}
