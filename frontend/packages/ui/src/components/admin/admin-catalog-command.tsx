"use client"
import {useEffect,useState} from 'react'
import {productCommandFailureDisposition,ApiError,apiRequest,productOperationId} from '@cleanhome/core'
import {Button} from '../ui/button'
export type CatalogWriteContext={actorId:string;expectedVersion:string|null|undefined}
type Pending={actorId:string;operationId:string;action:string;target:string|null;expectedVersion:string|null}
const key=(actor:string)=>{if(!/^[1-9]\d{0,18}$/.test(actor))throw Error('Phiên Admin không hợp lệ.');return'cleanhome.catalog.operation.v1:'+actor}
function pending(actor:string):Pending|null{const raw=sessionStorage.getItem(key(actor));if(raw===null)return null;if(raw.length>1200)throw Error('Mã Catalog lưu cục bộ không hợp lệ.');const x=JSON.parse(raw) as Pending;if(!x||x.actorId!==actor||!productOperationId(x.operationId)||!['category.create','category.update','product.create','product.update','product.status','product.inventory'].includes(x.action)||Object.keys(x).some(k=>!['actorId','operationId','action','target','expectedVersion'].includes(k))||x.target!==null&&!/^[1-9]\d{0,18}$/.test(x.target)||x.expectedVersion!==null&&!/^[a-f0-9]{64}$/.test(x.expectedVersion))throw Error('Mã Catalog chưa khớp phiên.');return x}
function checkAck(raw:unknown,p:Pending):{resourceId:string}{const x=raw as Record<string,unknown>;if(!x||x.version!==1||x.state!=='COMMITTED'||x.operationId!==p.operationId||x.action!==p.action||x.resourceKind!==(p.action.startsWith('category.')?'category':'product')||typeof x.resourceId!=='string'||!/^[1-9]\d{0,18}$/.test(x.resourceId)||p.target!==null&&x.resourceId!==p.target||x.beforeVersion!==p.expectedVersion||typeof x.afterVersion!=='string'||!/^[a-f0-9]{64}$/.test(x.afterVersion))throw new ApiError('Chưa xác minh được receipt Catalog. Giữ nguyên mã thao tác.',502,'CATALOG_RECEIPT_INVALID');return{resourceId:x.resourceId}}
/** The existing screens pass their captured actor/version. No global mutable actor state. */
export async function catalogWrite<T>(request:<R>(path:string,init?:RequestInit)=>Promise<R>,path:string,method:string,input:object,context:CatalogWriteContext|undefined,action:string,target:string|null):Promise<T>{
 if(!context)return request<T>(path,{method,body:JSON.stringify(input)})
 const caps=await request<{enabled:boolean;status:string}>('/admin/catalog-write-capabilities');
 if(!caps||typeof caps.enabled!=='boolean'||!['PENDING_OWNER_DECISION','CONFIRMED'].includes(caps.status))throw new ApiError('Chưa xác minh được chế độ ghi Catalog.',503,'CATALOG_CAPABILITY_UNKNOWN')
 if(caps.status==='PENDING_OWNER_DECISION'&&caps.enabled===false)return request<T>(path,{method,body:JSON.stringify(input)})
 if(!caps.enabled)throw new ApiError('Ghi Catalog đang tạm khóa.',409,'CATALOG_WRITE_DISABLED')
 if(pending(context.actorId))throw new ApiError('Cần đối chiếu thao tác Catalog trước khi ghi tiếp.',503,'CATALOG_RECOVERY_REQUIRED')
 if(target!==null&&!/^[a-f0-9]{64}$/.test(context.expectedVersion??''))throw new ApiError('Tải lại dữ liệu để lấy phiên bản hiện hành.',409,'CATALOG_EXPECTED_VERSION_REQUIRED')
 const p:Pending={actorId:context.actorId,operationId:crypto.randomUUID(),action,target,expectedVersion:target===null?null:context.expectedVersion!};
 const text=JSON.stringify(p);sessionStorage.setItem(key(context.actorId),text);if(sessionStorage.getItem(key(context.actorId))!==text)throw new ApiError('Chưa lưu được mã thao tác Catalog.',503,'CATALOG_STORAGE_UNAVAILABLE')
 let raw:unknown;try{raw=await request<unknown>(path,{method,body:JSON.stringify({...input,operationId:p.operationId,expectedVersion:p.expectedVersion,actorUserId:p.actorId})})}catch(e){if(productCommandFailureDisposition(e,{sent:true})==='discard-rejected-command'&&pending(p.actorId)?.operationId===p.operationId)sessionStorage.removeItem(key(p.actorId));throw e}const ack=checkAck(raw,p);sessionStorage.removeItem(key(context.actorId));
 // Read failure after this point must not replay an already COMMITTED create.
 if(p.action.startsWith('product.'))return request<T>('/admin/products/'+ack.resourceId)
 const rows=await request<({id:string}&Record<string,unknown>)[]>('/admin/product-categories'),row=rows.find(x=>x.id===ack.resourceId);if(!row)throw new ApiError('Đã lưu nhưng chưa tải lại được danh mục.',503,'CATALOG_COMMITTED_REFRESH_UNAVAILABLE');return row as T
}
export function AdminCatalogPending({actor,refreshKey,onUpdated}:{actor:string;refreshKey:string;onUpdated:()=>Promise<void>}){
 const[value,setValue]=useState<Pending|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 useEffect(()=>{setError('');try{setValue(pending(actor))}catch(e){setError(e instanceof Error?e.message:'Chưa đọc được mã Catalog.')}},[actor,refreshKey])
 if(!value&&!error)return null
 async function inspect(){if(!value||busy)return;setBusy(true);setError('');try{const raw=await apiRequest<unknown>('/admin/catalog-write-operations/'+value.operationId);checkAck(raw,value);const current=pending(actor);if(current?.operationId!==value.operationId)throw Error('Mã đối chiếu đã thay đổi.');sessionStorage.removeItem(key(actor));setValue(null);await onUpdated()}catch(e){setError(e instanceof Error?e.message:'Chưa xác minh được kết quả. Không gửi mã mới.')}finally{setBusy(false)}}
 return <section className="space-y-2 rounded-xl border p-4" aria-label="Đối chiếu thao tác Catalog">{value&&<p>Thao tác Catalog đang chờ đối chiếu: {value.operationId}</p>}{error&&<p role="alert">{error}</p>}<Button variant="outline" disabled={!value||busy} onClick={()=>void inspect()}>Đọc kết quả thao tác đã lưu</Button></section>
}
