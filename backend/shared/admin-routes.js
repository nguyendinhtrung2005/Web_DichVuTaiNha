import {HttpError,reply} from './http.js';
export function adminMutationRoutes(kind,repository){
 const base='/api/v1/admin/'+kind,get=()=>{if(!repository.admin)throw new HttpError(503,'ADMIN_CRUD_NOT_READY','Chức năng quản trị chưa sẵn sàng.');return repository.admin};
 const route=(method,path,handler)=>({method,path:base+path,auth:'admin',handler});
 const result=[route('GET','/operations/:operationId',async({principal,params})=>reply(await get().operation(principal.sub,params.operationId))),route('GET','/capabilities',async()=>reply(await get().capabilities())),route('GET','/:id',async({params})=>reply(await get().detail(params.id)))];
 if(kind==='reviews')return[...result,route('PATCH','/:id/moderation',async({principal,params,body})=>reply(await get().decide(principal.sub,params.id,body)))];
 return[...(kind==='accounts'?[route('PATCH','/:id/verification',async({principal,params,body})=>reply(await get().verify(principal.sub,params.id,body)))]:[]),route('GET','/options',async()=>reply(await get().options())),...result,route('POST','',async({principal,body})=>reply(await get().create(principal.sub,body),201)),route('PUT','/:id',async({principal,params,body})=>reply(await get().update(principal.sub,params.id,body))),route('PATCH','/:id/status',async({principal,params,body})=>reply(await get().status(principal.sub,params.id,body)))];
}
