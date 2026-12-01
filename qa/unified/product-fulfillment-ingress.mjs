// QA-only route boundary; importing grants no permission and starts no I/O.
// A real owner executor must additionally fence SQL by fixture ownership and caps.
const id='[1-9][0-9]{0,18}', key='[A-Za-z0-9_-]{1,100}';
const match=(p,items)=>items.some(s=>new RegExp('^(?:'+s+')$').test(p));
const catalog=['/api/v1/catalog/(?:categories|services|product-categories|products)','/api/v1/catalog/(?:services|products)/'+id,'/api/v1/admin/(?:products|product-categories)','/api/v1/admin/products/'+id];
const order=['/api/v1/product-order-requests/'+key,'/api/v1/(?:orders|product-orders)','/api/v1/(?:orders|product-orders)/'+id,'/api/v1/admin/product-orders','/api/v1/admin/product-orders/'+id,'/api/v1/admin/product-orders/'+id+'/fulfillment-operations/'+key];
const payment=['/api/v1/payments','/api/v1/payment-ledger/(?:history|capabilities)','/api/v1/payment-ledger/orders/product/'+id,'/api/v1/admin/payment-ledger(?:/capabilities|/'+key+')?'];
const auth=['/api/v1/(?:auth|portal-auth)/session','/api/v1/auth/jwks'];
const reads={
 auth,user:['/api/v1/users/me'],review:['/api/v1/reviews','/api/v1/reviews/service-summary'],
 catalog:[...catalog,'/internal/v1/product-reservations/'+key,'/internal/v1/product-reservations/'+key+'/fulfillment-operations/'+key],
 order:[...order,'/internal/v1/customers/'+id+'/orders','/internal/v1/orders/'+id,'/internal/v1/services/'+id+'/completed-bookings','/internal/v1/product-orders/'+id+'/(?:stock-release-context|fulfillment-context/'+key+')'],
 payment:[...payment,'/internal/v1/payment-ledger/capabilities'],
 gateway:[...auth,'/api/v1/users/me',...catalog,...order,...payment,'/api/v1/reviews','/api/v1/reviews/service-summary'],
};
const authCommands=['/api/v1/auth/login','/api/v1/portal-auth/login','/api/v1/auth/logout'];
const writes={
 auth:[['POST','/api/v1/auth/register']],
 order:[['POST','/api/v1/product-orders(?:/'+id+'/retry)?'],['PATCH','/api/v1/admin/product-orders/'+id+'/status'],['POST','/api/v1/admin/product-orders/'+id+'/fulfillment-operations/'+key+'/recover']],
 catalog:[['POST','/internal/v1/product-reservations'],['PUT','/internal/v1/product-reservations/'+key+'/fulfillment-operations/'+key],['POST','/internal/v1/product-reservations/'+key+'/release']],
 payment:[['POST','/api/v1/payment-ledger/orders/product/'+id],['POST','/api/v1/admin/payment-ledger/'+key+'/confirm']],
};
writes.gateway=[...writes.auth,...writes.order,...writes.payment];
export function product010RequestPolicy(service,method,target){
 if(!Object.hasOwn(reads,service)||typeof target!=='string'||!target.startsWith('/')||target.startsWith('//')||target.length>8192)return'DENY';
 let url;try{url=new URL(target,'http://127.0.0.1')}catch{return'DENY'}
 if(url.hash||/%2f|%5c|%2e|\\|\/\/|\/\.{1,2}(?:\/|$)/i.test(target.split('?')[0]))return'DENY';
 const p=url.pathname;
 if(method==='OPTIONS'&&!p.startsWith('/internal/'))return'PREFLIGHT';
 if(method==='GET'&&(match(p,reads[service])||match(p,['/health','/health/(?:live|ready)'])))return'READ';
 if(method==='POST'&&((service==='auth'&&p==='/internal/v1/introspect')||(['auth','gateway'].includes(service)&&authCommands.includes(p))))return'AUTH';
 if((writes[service]??[]).some(([m,s])=>m===method&&match(p,[s])))return'SCOPED_WRITE';
 return'DENY';
}
export function product010Ingress(app,{service,authorizeWrite}={}){
 return async(req,res)=>{
  const send=(status,code)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify({error:{code,message:'Yêu cầu không thuộc phạm vi QA đã được xác minh.'}}))};
  const policy=product010RequestPolicy(service,req.method,req.url);
  if(policy==='DENY')return send(403,'PRODUCT010_ROUTE_OUTSIDE_SCOPE');
  if(policy==='SCOPED_WRITE'){
   if(typeof authorizeWrite!=='function')return send(503,'PRODUCT010_WRITE_APPROVAL_NOT_PROVEN');
   try{
    // This hook is not approval: owner code must bind the one-shot scope/hash,
    // request body, registered fixture IDs AND pre-SQL budget enforcement.
    if(await authorizeWrite({service,method:req.method,requestTarget:req.url,request:req})!==true)return send(403,'PRODUCT010_WRITE_OUTSIDE_MANIFEST');
   }catch{return send(503,'PRODUCT010_WRITE_APPROVAL_NOT_PROVEN')}
  }
  return app(req,res);
 };
}
