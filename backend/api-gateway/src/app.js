import { createHttpApp, HttpError } from '../../shared/http.js';
import {productDeliveryGatewayRoutes,deliveryGatewayAuthHeaders} from './product-delivery-routing.js';
export function createApp({ config }) {
  const declarations = [
    ...productDeliveryGatewayRoutes,
    ['GET','/payment-ledger/history','payment'],
    ['GET','/payment-ledger/capabilities','payment'],['GET','/admin/payment-ledger/capabilities','payment'],
    ['POST','/payment-ledger/orders/:kind/:id','payment'],['GET','/payment-ledger/orders/:kind/:id','payment'],
    ['POST','/payment-ledger/:id/attempts','payment'],['GET','/payment-ledger/attempts/:reference','payment'],
    ['GET','/payment-ledger/vnpay/return','payment'],['GET','/admin/payment-ledger','payment'],['GET','/admin/payment-ledger/:id','payment'],
    ['POST','/admin/payment-ledger/:id/confirm','payment'],['POST','/admin/payment-ledger/:id/reconcile','payment'],
    ['POST', '/auth/register', 'auth'], ['POST', '/auth/login', 'auth'], ['POST', '/auth/logout', 'auth'],
    ['GET', '/auth/session', 'auth'], ['GET', '/auth/jwks', 'auth'],
    ['POST', '/portal-auth/login', 'auth'], ['GET', '/portal-auth/session', 'auth'],
    ...[['accounts','user'],['services','catalog'],['reviews','review']].flatMap(([name,target]) => [
      ['GET','/admin/'+name+'/operations/:operationId',target],['GET','/admin/'+name+'/capabilities',target], ...(name==='reviews'?[]:[['GET','/admin/'+name+'/options',target]]),
      ...(name==='accounts'?[['PATCH','/admin/'+name+'/:id/verification',target]]:[]),['GET','/admin/'+name+'/:id',target], ...(name==='reviews'?[['PATCH','/admin/'+name+'/:id/moderation',target]]:[['POST','/admin/'+name,target],['PUT','/admin/'+name+'/:id',target],['PATCH','/admin/'+name+'/:id/status',target]]),
    ]),
    ['GET', '/admin/accounts', 'user'], ['GET', '/admin/services', 'catalog'], ['GET', '/admin/reviews', 'review'],
    ['GET','/users/me/commerce-capabilities','user'],['GET','/users/me/address-capabilities','user'],['GET','/users/me/address','user'],['PUT','/users/me/address','user'],['GET', '/users/me', 'user'], ['PATCH', '/users/me', 'user'],
    ['GET', '/catalog/categories', 'catalog'], ['GET', '/catalog/services', 'catalog'], ['GET', '/catalog/services/:id', 'catalog'],
    ['GET', '/catalog/product-categories', 'catalog'], ['GET', '/catalog/products', 'catalog'], ['GET', '/catalog/products/:id', 'catalog'],
    ['GET', '/admin/product-categories', 'catalog'], ['POST', '/admin/product-categories', 'catalog'],
    ['PUT', '/admin/product-categories/:id', 'catalog'], ['DELETE', '/admin/product-categories/:id', 'catalog'],
    ['GET', '/admin/products', 'catalog'], ['POST', '/admin/products', 'catalog'],
    ['GET', '/admin/products/:id', 'catalog'], ['PUT', '/admin/products/:id', 'catalog'],
    ['PATCH', '/admin/products/:id/status', 'catalog'], ['PATCH', '/admin/products/:id/inventory', 'catalog'],
    ['DELETE', '/admin/products/:id', 'catalog'],
    ['GET','/admin/catalog-write-capabilities','catalog'], ['GET','/admin/catalog-write-operations/:operationId','catalog'],
    ['GET', '/orders', 'order'], ['POST', '/orders', 'order'], ['GET', '/orders/:id', 'order'],
    ['GET', '/admin/product-orders', 'order'], ['GET', '/admin/product-orders/:id', 'order'],
    ['PATCH', '/admin/product-orders/:id/status', 'order'],
    ['GET','/admin/product-orders/:id/fulfillment-operations/:operationId','order'],
    ['POST','/admin/product-orders/:id/fulfillment-operations/:operationId/recover','order'],
    ['GET', '/admin/orders/:id/staffing', 'order'], ['PUT', '/admin/orders/:id/staffing', 'order'],
    ['POST', '/admin/orders/:id/staffing/replacements', 'order'],
    ['POST', '/admin/orders/:id/staffing/reschedule', 'order'],
    ['GET', '/admin/orders', 'order'], ['GET', '/admin/orders/:id', 'order'],
    ['GET', '/admin/orders/:id/options', 'order'],
    ['POST', '/admin/orders/:id/decisions', 'order'],
    ['GET', '/admin/reports/service-orders', 'order'],
    ['GET', '/staff/jobs', 'staff'], ['GET', '/staff/jobs/:id', 'staff'],
    ['POST', '/staff/jobs/:id/transitions', 'staff'],
    ['POST', '/orders/:id/cancellation-requests', 'order'],
    ['GET', '/orders/:id/cancellation', 'order'], ['POST', '/orders/:id/cancellations', 'order'],
    ['GET', '/admin/orders/:id/cancellation', 'order'], ['POST', '/admin/orders/:id/cancellation-decisions', 'order'],
    ['GET', '/product-order-requests/:requestKey', 'order'], ['GET', '/product-orders', 'order'], ['POST', '/product-orders', 'order'], ['GET', '/product-orders/:id', 'order'],
    ['POST', '/product-orders/:id/retry', 'order'],
    ['POST', '/product-orders/:id/confirm-received', 'order'],
    ['GET', '/payments', 'payment'], ['POST', '/orders/:id/payment-simulation', 'payment'],
    ['GET', '/reviews', 'review'], ['POST', '/orders/:id/reviews', 'review'],
    ['GET', '/reviews/service-summary', 'review'],
    ['GET', '/reviews/product-summary', 'review'],
    ['GET', '/product-orders/:id/reviews', 'review'], ['POST', '/product-orders/:id/reviews', 'review'],
  ];
  const app=createHttpApp({ name: 'gateway', config, routes: declarations.map(([method, path, target]) => ({
    method, path: '/api/v1' + path,
    handler: async ({ req, res, body }) => {
      try {
        const response = await fetch(config.urls[target] + req.url, {
          method, redirect: 'error', signal: AbortSignal.timeout(10000),
          headers: { 'Content-Type': 'application/json', ...(req.headers.origin ? { Origin: req.headers.origin } : {}), ...(deliveryGatewayAuthHeaders(req) ?? (req.headers.cookie ? { Cookie: req.headers.cookie } : {})) },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        const payload = await response.json();
        const cookies = response.headers.getSetCookie();
        res.writeHead(response.status, { 'Content-Type': 'application/json; charset=utf-8', ...(cookies.length ? { 'Set-Cookie': cookies } : {}) });
        res.end(JSON.stringify(payload));
      } catch {
        throw new HttpError(503, 'UPSTREAM_UNAVAILABLE', 'API chưa sẵn sàng. Vui lòng thử lại.');
      }
    },
  })) });
  return async(req,res)=>{
    let url;try{url=new URL(req.url,'http://localhost');}catch{return app(req,res);}
    if(url.pathname!=='/api/v1/payment-ledger/vnpay/ipn')return app(req,res);
    const send=payload=>{res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(payload));};
    if(config.production||req.method!=='GET'||req.url.length>8192||url.hash)return send({RspCode:'99',Message:'Payment unavailable'});
    try{
      // Provider S2S authentication is its HMAC, not a browser cookie/Origin or forwarded IP.
      const response=await fetch(config.urls.payment+req.url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'application/json'}});
      const text=await response.text();if(!response.ok||text.length>4096)throw Error('IPN_UPSTREAM_UNAVAILABLE');const payload=JSON.parse(text);
      if(!/^(?:00|01|02|04|97|99)$/.test(payload?.RspCode)||typeof payload.Message!=='string')throw Error('IPN_RESPONSE_INVALID');return send({RspCode:payload.RspCode,Message:payload.Message});
    }catch{return send({RspCode:'99',Message:'Unable to confirm'});}
  };
}
