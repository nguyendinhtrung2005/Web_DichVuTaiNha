import {AuthBffError,createStaffAuth} from './auth-core.mjs';
import {loadStaffAuthConfig} from './config.mjs';
import {deliveryId,deliveryOperationId,validProductDeliveryJob,validProductDeliveryAck,validProductDeliveryPage} from '../../../../packages/core/src/product-delivery-validation.mjs';
const fail=(s,c)=>{throw new AuthBffError(s,c,c)};
export function loadProductDeliveryConfig(env=process.env,cwd=process.cwd()){
 const auth=loadStaffAuthConfig(env,cwd),enabled=env.STAFF_PRODUCT_DELIVERY_ENABLED;
 if(![undefined,'false','true',''].includes(enabled))throw Error('PRODUCT_DELIVERY_CONFIGURATION_INVALID');
 if(enabled!=='true')return{...auth,deliveryEnabled:false};
 // Still subject to the Order-side approved-policy,011 readiness and shared workload gates.
 if(env.STAFF_PRODUCT_DELIVERY_POLICY_APPROVED!=='true')throw Error('PRODUCT_DELIVERY_POLICY_NOT_APPROVED');
 const text=env.PRODUCT_DELIVERY_GATEWAY_URL;let u;try{u=new URL(text)}catch{throw Error('PRODUCT_DELIVERY_CONFIGURATION_INVALID')}
 if(text!==u.origin||!['https:','http:'].includes(u.protocol)||u.username||u.password||u.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(u.hostname))throw Error('PRODUCT_DELIVERY_CONFIGURATION_INVALID');
 return{...auth,deliveryEnabled:true,deliveryGateway:u.origin,deliveryTimeoutMs:8000};
}
async function jsonBody(response,limit){
 const reader=response.body?.getReader();if(!reader)fail(502,'PRODUCT_DELIVERY_INVALID_RESPONSE');let size=0;const chunks=[];
 try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>limit)fail(502,'PRODUCT_DELIVERY_INVALID_RESPONSE');chunks.push(r.value)}}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))}catch{fail(502,'PRODUCT_DELIVERY_INVALID_RESPONSE')}
}
const prefixes='/api/staff/product-deliveries';
export function createProductDeliveryHttp({configFactory=loadProductDeliveryConfig,authFactory=createStaffAuth,fetchImpl=fetch}={}){
 return async request=>{
  const headers={'Cache-Control':'no-store','Pragma':'no-cache','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
  try{
   const config=configFactory();if(!config.deliveryEnabled)fail(503,'PRODUCT_DELIVERY_NOT_CONFIGURED');
   const u=new URL(request.url),origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
   if(u.origin!==config.appOrigin||request.headers.get('host')&&request.headers.get('host')!==u.host||origin!==null&&origin!==config.appOrigin||site!==null&&site!=='same-origin'||request.method!=='GET'&&origin!==config.appOrigin)fail(403,'ORIGIN_DENIED');
   const suffix=u.pathname.startsWith(prefixes)?u.pathname.slice(prefixes.length):null;
   if(suffix===null)fail(404,'NOT_FOUND');
   let kind,id,op;
   if(suffix===''&&request.method==='GET')kind='list';
   else{const match=/^\/([1-9]\d{0,18})(?:\/(status|claim|payment)|\/operations\/([a-f0-9-]+))?$/.exec(suffix);if(!match||!deliveryId(match[1]))fail(404,'NOT_FOUND');id=match[1];op=match[3];kind=match[2]==='status'?'write':match[2]==='claim'?'claim':match[2]==='payment'?'payment':op?'inspect':'detail';if(op&&!deliveryOperationId(op))fail(400,'INVALID_OPERATION_ID');if(request.method!==(kind==='write'?'PATCH':['claim','payment'].includes(kind)?'POST':'GET'))fail(405,'METHOD_NOT_ALLOWED')}
   if(kind!=='list'&&u.search)fail(400,'INVALID_PRODUCT_DELIVERY_FILTER');
   if(kind==='list'){for(const key of u.searchParams.keys())if(!['page','limit','status'].includes(key)||u.searchParams.getAll(key).length!==1)fail(400,'INVALID_PRODUCT_DELIVERY_FILTER');for(const[k,max]of[['page',10000],['limit',100]]){const v=u.searchParams.get(k);if(v!==null&&(!/^[1-9]\d*$/.test(v)||!Number.isSafeInteger(Number(v))||Number(v)>max))fail(400,'INVALID_PRODUCT_DELIVERY_FILTER')}const s=u.searchParams.get('status');if(s!==null&&!['ASSIGNED','ACCEPTED','IN_PROGRESS','DONE'].includes(s))fail(400,'INVALID_PRODUCT_DELIVERY_FILTER')}
   const account=request.headers.get('X-Staff-Account-Id');if(!deliveryId(account))fail(400,'STAFF_ACCOUNT_BINDING_REQUIRED');
   const cookies=(request.headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(config.cookieName+'='));
   const sid=cookies.length===1?cookies[0].slice(config.cookieName.length+1):'';if(!/^[A-Za-z0-9_-]{43}$/.test(sid)||Buffer.from(sid,'base64url').toString('base64url')!==sid)fail(401,'SESSION_EXPIRED');
   let input;
   if(kind==='write'||kind==='claim'||kind==='payment'){
    if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))fail(415,'JSON_REQUIRED');
    try{input=await jsonBody(request,2048)}catch{fail(400,'INVALID_PRODUCT_DELIVERY_COMMAND')}
    if(!input||Array.isArray(input)||kind==='claim'&&(Object.keys(input).sort().join(',')!=='expectedFulfillmentRevision,operationId,reason'||!deliveryOperationId(input.operationId)||!Number.isSafeInteger(input.expectedFulfillmentRevision)||input.expectedFulfillmentRevision<1||typeof input.reason!=='string'||input.reason.length<3)||kind==='payment'&&(Object.keys(input).sort().join(',')!=='amountVnd,operationId,received,reference'||!deliveryOperationId(input.operationId)||typeof input.amountVnd!=='string'||!/^\\d+$/.test(input.amountVnd)||input.received!==true||typeof input.reference!=='string'||input.reference.length<3||input.reference.length>100)||kind==='write'&&(Object.keys(input).sort().join(',')!=='expectedRevision,operationId,status'||!deliveryOperationId(input.operationId)||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<1||input.expectedRevision>=Number.MAX_SAFE_INTEGER||!['ACCEPTED','IN_PROGRESS','DONE'].includes(input.status)))fail(400,'INVALID_PRODUCT_DELIVERY_COMMAND');
   }
   const auth=authFactory({config});const session=await auth.inspect(sid);if(session.user.id!==account)fail(409,'STAFF_SESSION_CHANGED');
   const data=await auth.withAccessToken(sid,async token=>{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),config.deliveryTimeoutMs);
    try{
     const response=await fetchImpl(config.deliveryGateway+'/api/v1/staff/me/product-deliveries'+suffix+(kind==='list'?u.search:''),{method:request.method,redirect:'error',cache:'no-store',signal:controller.signal,headers:{Accept:'application/json',Authorization:'Bearer '+token,...(input?{'Content-Type':'application/json',Origin:config.appOrigin}:{})},...(input?{body:JSON.stringify(input)}:{})});
     if(response.status===401)fail(401,'SESSION_EXPIRED');
     if(!response.headers.get('content-type')?.toLowerCase().startsWith('application/json'))fail(502,'PRODUCT_DELIVERY_INVALID_RESPONSE');
     const payload=await jsonBody(response,131072);
     if(response.status!==200){const raw=payload?.error?.code,code=typeof raw==='string'&&/^[A-Z][A-Z0-9_]{2,100}$/.test(raw)?raw:'PRODUCT_DELIVERY_UNAVAILABLE';fail([400,401,403,404,409,422,429,503].includes(response.status)?response.status:503,code)}
     const result=payload?.data;
     if(!(kind==='list'?validProductDeliveryPage(result):['detail','payment'].includes(kind)?validProductDeliveryJob(result,true):validProductDeliveryAck(result))||kind==='detail'&&result.id!==id||kind==='inspect'&&(result.assignmentId!==id||result.operationId!==op)||kind==='write'&&(result.assignmentId!==id||result.operationId!==input.operationId||result.status!==input.status||result.revision!==input.expectedRevision+1)||kind==='claim'&&(result.productOrderId!==id||result.operationId!==input.operationId||result.status!=='ASSIGNED')||kind==='payment'&&(!validProductDeliveryJob(result,true)||result.id!==id))fail(502,'PRODUCT_DELIVERY_INVALID_RESPONSE');
     return result;
    }finally{clearTimeout(timer);controller.abort()}
   },{retryOnExpiredToken:kind!=='write'});
   return Response.json({data},{headers});
  }catch(e){const status=e instanceof AuthBffError?e.status:503,code=e instanceof AuthBffError?e.code:'PRODUCT_DELIVERY_UNAVAILABLE';return Response.json({error:{code,message:status===401?'Phiên đăng nhập đã hết hạn.':'Chưa xác minh được thao tác giao hàng. Không gửi lại bằng mã mới.'}},{status,headers})}
 };
}
export const handleProductDelivery=createProductDeliveryHttp();
