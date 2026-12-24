// Only these routes may carry native Staff bearer auth through Gateway.
const id='[1-9][0-9]{0,18}',uuid='[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}';
export const productDeliveryGatewayRoutes=Object.freeze([
 ['POST','/admin/product-orders/:id/delivery-assignments','order'],
 ['GET','/admin/product-orders/:id/delivery-context','order'],
 ['GET','/admin/product-orders/:id/delivery-operations/:operationId','order'],
 ['GET','/staff/me/product-deliveries','order'],
 ['GET','/staff/me/product-deliveries/:id','order'],
 ['POST','/staff/me/product-deliveries/:id/claim','order'],
 ['POST','/staff/me/product-deliveries/:id/payment','order'],
 ['PATCH','/staff/me/product-deliveries/:id/status','order'],
 ['GET','/staff/me/product-deliveries/:id/operations/:operationId','order'],
]);
export function isNativeProductDeliveryRoute(method,target){
 if(typeof target!=='string'||!target.startsWith('/')||target.startsWith('//')||/%2f|%5c|%2e|\\|\/\/|\/\.{1,2}(?:\/|$)/i.test(target.split('?')[0]))return false;
 let u;try{u=new URL(target,'http://127.0.0.1')}catch{return false}
 if(u.hash)return false;
 const root='/api/v1/staff/me/product-deliveries';
 return method==='GET'&&new RegExp('^'+root+'(?:/'+id+'(?:/operations/'+uuid+')?)?$').test(u.pathname)
  ||method==='POST'&&new RegExp('^'+root+'/'+id+'/(?:claim|payment)$').test(u.pathname)
  ||method==='PATCH'&&new RegExp('^'+root+'/'+id+'/status$').test(u.pathname);
}
export function deliveryGatewayAuthHeaders(req){
 if(!isNativeProductDeliveryRoute(req.method,req.url))return null;
 const value=req.headers.authorization;
 // Returning {} intentionally forbids falling back to a Customer/Admin cookie.
 return typeof value==='string'&&value.length<=8192&&/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(value)?{Authorization:value}:{};
}
