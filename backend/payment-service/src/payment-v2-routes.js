import {reply} from '../../shared/http.js';
import {id,pagination} from '../../shared/validation.js';
import {fail} from './payment-v2-domain.js';
export const ipnPath='/api/v1/payment-ledger/vnpay/ipn';
function filters(url){
 const p=pagination(url),out={...p};
 for(const [key,allowed]of Object.entries({status:['UNPAID','PENDING','PAID','REVIEW_REQUIRED','CANCELLED'],method:['CASH','BANK_TRANSFER','VNPAY'],environment:['QA','SANDBOX'],kind:['booking','product']})){
  const value=url.searchParams.get(key);if(value){if(!allowed.includes(value))fail(400,'INVALID_PAYMENT_FILTER');out[key]=value;}
 }
 const q=url.searchParams.get('q');if(q){if(q.length>80||!(/^[\p{L}\p{N} ._-]+$/u).test(q))fail(400,'INVALID_PAYMENT_FILTER');out.q=q;}
 for(const key of ['from','to']){const value=url.searchParams.get(key);if(!value)continue;if(!/^\d{4}-\d{2}-\d{2}$/.test(value))fail(400,'INVALID_PAYMENT_FILTER');const d=new Date(value+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value)fail(400,'INVALID_PAYMENT_FILTER');out[key]=new Date(d.getTime()-7*3600000+(key==='to'?86400000:0));}
 if(out.from&&out.to&&out.from>=out.to)fail(400,'INVALID_PAYMENT_FILTER');return out;
}
export function paymentV2Routes(service){return[
 {method:'GET',path:'/api/v1/payment-ledger/history',auth:'customer',handler:async({principal,url})=>reply(await service.customerHistory(principal.sub,pagination(url)))},
 {method:'GET',path:'/api/v1/payment-ledger/capabilities',auth:'customer',handler:async()=>reply(await service.capabilities())},
 {method:'GET',path:'/api/v1/admin/payment-ledger/capabilities',auth:'admin',handler:async()=>reply(await service.capabilities())},
 {method:'GET',path:'/internal/v1/payment-ledger/capabilities',auth:'internal',callers:['order'],handler:async()=>reply(await service.capabilities())},
 {method:'POST',path:'/api/v1/payment-ledger/orders/:kind/:id',auth:'customer',handler:async({principal,params,body,req})=>reply(await service.initiate(principal.sub,params.kind,id(params.id),body,req.socket.remoteAddress),201)},
 {method:'GET',path:'/api/v1/payment-ledger/orders/:kind/:id',auth:'customer',handler:async({principal,params})=>reply(await service.read(principal.sub,params.kind,id(params.id)))},
 {method:'POST',path:'/api/v1/payment-ledger/:id/attempts',auth:'customer',handler:async({principal,params,body,req})=>reply(await service.retry(principal.sub,params.id,body,req.socket.remoteAddress),201)},
 {method:'GET',path:'/api/v1/payment-ledger/attempts/:reference',auth:'customer',handler:async({principal,params})=>reply(await service.readAttempt(principal.sub,params.reference))},
 {method:'GET',path:'/api/v1/payment-ledger/vnpay/return',auth:'customer',handler:async({principal,url})=>reply(await service.verifyReturn(principal.sub,url.search))},
 {method:'GET',path:'/api/v1/admin/payment-ledger',auth:'admin',handler:async({url})=>reply(await service.adminList(filters(url)))},
 {method:'GET',path:'/api/v1/admin/payment-ledger/:id',auth:'admin',handler:async({principal,params})=>reply(await service.adminDetail(principal.sub,params.id))},
 {method:'POST',path:'/api/v1/admin/payment-ledger/:id/confirm',auth:'admin',handler:async({principal,params,body})=>reply(await service.confirm(principal.sub,params.id,body))},
 {method:'POST',path:'/internal/v1/payment-ledger/product-orders/:id/staff-confirm',auth:'internal',callers:['order'],handler:async({params,body})=>reply(await service.confirmStaffProduct(body?.actorUserId,id(params.id),body?.confirmation))},
 {method:'POST',path:'/api/v1/admin/payment-ledger/:id/reconcile',auth:'admin',handler:async({principal,params,body})=>reply(await service.reconcile(principal.sub,params.id,body))},
 ];}
export function withVnpayIpn(app,service){return async(req,res)=>{
 let url;try{url=new URL(req.url,'http://localhost');}catch{return app(req,res);}
 if(url.pathname!==ipnPath)return app(req,res);
 const send=(payload,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(payload));};
 if(req.method!=='GET')return send({RspCode:'99',Message:'GET required'},405);
 if(url.hash||req.url.length>8192)return send({RspCode:'97',Message:'Invalid signature'});
 try{return send(await service.ipn(url.search));}catch{return send({RspCode:'99',Message:'Unable to confirm'});}
 };}
