import http from'node:http';
import{publicSandboxOrigin,publicSandboxRoute,publicSandboxPorts as ports}from'./public-sandbox-policy.mjs';
const safeResponseHeaders=['content-type','content-encoding','content-language','cache-control','etag','last-modified','vary','link'];
function baseHeaders(runId){return{'X-CleanHome-Public-Run':runId,'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, nosnippet','Referrer-Policy':'no-referrer'}}
export function createPublicSandboxProxy({origin,runId},testDependencies={}){
 origin=publicSandboxOrigin(origin);if(typeof runId!=='string'||!/^[a-f0-9-]{36}$/.test(runId))throw Error('PUBLIC_RUN_ID_INVALID');
 const targets=testDependencies.ports||ports,host=new URL(origin).hostname,counts={forwarded:0,denied:0,errors:0};let active=0;
 const server=http.createServer({maxHeaderSize:16384},async(req,res)=>{
  const send=(status,code)=>{if(res.writableEnded)return;res.writeHead(status,{...baseHeaders(runId),'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify({error:{code}}))};
  if(!['127.0.0.1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)){counts.denied++;return send(403,'PUBLIC_LOOPBACK_ONLY')}
  if(![host,host+':443','127.0.0.1:'+ports.proxy,'localhost:'+ports.proxy].includes(req.headers.host?.toLowerCase())){counts.denied++;return send(421,'PUBLIC_HOST_DENIED')}
  const route=publicSandboxRoute(req.method,req.url);
  if(!route.allowed){counts.denied++;return send(route.status,route.code)}
  if(req.headers['transfer-encoding']||req.headers['content-length']&&req.headers['content-length']!=='0'){counts.denied++;return send(400,'PUBLIC_GET_BODY_DENIED')}
  if(route.kind!=='ipn'&&req.headers.origin&&req.headers.origin!==origin){counts.denied++;return send(403,'PUBLIC_ORIGIN_DENIED')}
  if(active>=32){counts.denied++;return send(429,'PUBLIC_BUSY')}
  active++;counts.forwarded++;
  const headers={Accept:route.kind==='ipn'?'application/json':req.headers.accept||'*/*',Host:route.target==='customer'?host:'127.0.0.1:'+targets.gateway,'User-Agent':route.kind==='ipn'?'CleanHome-IPN-Proxy':req.headers['user-agent']||'CleanHome-Public-Proxy'};
  if(route.kind!=='ipn'){
   for(const name of['accept-language','rsc','next-router-state-tree','next-router-prefetch'])if(typeof req.headers[name]==='string')headers[name]=req.headers[name];
   if(req.headers['next-url']){const next=publicSandboxRoute('GET',req.headers['next-url']);if(!next.allowed||next.target!=='customer'){active--;counts.denied++;return send(400,'PUBLIC_NEXT_URL_DENIED')}headers['next-url']=req.headers['next-url']}
   const session=(req.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>/^cleanhome_customer_session=[A-Za-z0-9._-]{1,8192}$/.test(x));
   if(session.length===1)headers.Cookie=session[0];
   if(req.headers.origin)headers.Origin=origin;
   if(route.target==='customer'){headers['X-Forwarded-Proto']='https';headers['X-Forwarded-Host']=host}
  }
  const limit=route.kind==='ipn'?4096:route.kind==='api'?2*1024*1024:8*1024*1024;
  let upstream;
  try{
   const result=await new Promise((resolve,reject)=>{
    upstream=http.request({hostname:'127.0.0.1',port:targets[route.target],method:req.method,path:route.rawTarget,headers,timeout:10000},reply=>{
     const chunks=[];let size=0;
     reply.on('data',chunk=>{size+=chunk.length;if(size>limit){reply.destroy();reject(Error('UPSTREAM_TOO_LARGE'))}else chunks.push(chunk)});
     reply.on('end',()=>resolve({status:reply.statusCode,headers:reply.headers,body:Buffer.concat(chunks)}));reply.on('error',reject);
    });upstream.on('timeout',()=>upstream.destroy(Error('UPSTREAM_TIMEOUT')));upstream.on('error',reject);upstream.end();
   });
   if(req.aborted||res.destroyed)return;
   if(route.kind==='ipn'){
    if(result.status!==200||result.headers.location||!/^application\/json\b/i.test(result.headers['content-type']||''))throw Error('IPN_UPSTREAM_NOT_JSON_200');
    const value=JSON.parse(result.body.toString('utf8'));
    if(!/^(00|01|02|04|97|99)$/.test(value?.RspCode)||typeof value.Message!=='string'||value.Message.length>256)throw Error('IPN_UPSTREAM_INVALID');
    res.writeHead(200,{...baseHeaders(runId),'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify({RspCode:value.RspCode,Message:value.Message}));return;
   }
   if(route.kind==='api'&&(result.status>=300&&result.status<400||result.headers.location||!/^application\/json\b/i.test(result.headers['content-type']||'')))throw Error('API_UPSTREAM_INVALID');
   const responseHeaders={...baseHeaders(runId),...Object.fromEntries(safeResponseHeaders.filter(k=>result.headers[k]!==undefined).map(k=>[k,result.headers[k]]))};
   if(result.status>=300&&result.status<400){
    let location;try{location=new URL(result.headers.location,origin)}catch{throw Error('PUBLIC_REDIRECT_INVALID')}
    const next=publicSandboxRoute('GET',location.pathname+location.search);
    if(location.origin!==origin||!next.allowed||next.target!=='customer')throw Error('PUBLIC_REDIRECT_DENIED');
    responseHeaders.Location=location.pathname+location.search;
   }
   if(route.kind==='api')responseHeaders['cache-control']='no-store';
   res.writeHead(result.status,responseHeaders);res.end(req.method==='HEAD'?undefined:result.body);
  }catch{counts.errors++;send(502,'PUBLIC_UPSTREAM_UNAVAILABLE')}
  finally{active--}
 });
 server.requestTimeout=15000;server.headersTimeout=10000;server.keepAliveTimeout=1000;
 server.on('upgrade',(_req,socket)=>socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n'));
 server.on('connect',(_req,socket)=>socket.end('HTTP/1.1 405 Method Not Allowed\r\nConnection: close\r\n\r\n'));
 server.on('clientError',(_e,socket)=>{if(socket.writable)socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n')});
 return{server,snapshot:()=>({...counts,active}),close:async()=>{server.closeAllConnections();if(!server.listening)return;await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))}};
}
