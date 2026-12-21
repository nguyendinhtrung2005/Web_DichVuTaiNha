"use client"
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {ApiError,productCommandFailureDisposition,checkedProductDeliveryAck,isProductDeliveryJob,isProductDeliveryPage,productStaffDeliveryLabels,savePendingDelivery,loadPendingDelivery,clearPendingDelivery,type PendingDeliveryOperation,type ProductDeliveryJob,type ProductDeliveryPage,type ProductDeliveryTransition} from '@cleanhome/core'
import {Button} from '../ui/button'
import {useStaffAuth} from './staff-auth-session'
import {StaffPageHeader} from './staff-shared'
const time=(value:string|null)=>value?new Date(value).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'—'
async function deliveryRequest(actor:string,path:string,body?:ProductDeliveryTransition,signal?:AbortSignal){
 const controller=new AbortController(),abort=()=>controller.abort(),timer=setTimeout(abort,12000);signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 try{
  const r=await fetch('/api/staff/product-deliveries'+path,{method:body?'PATCH':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,headers:{Accept:'application/json','X-Staff-Account-Id':actor,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const reader=r.body?.getReader();if(!reader)throw Error('Chưa đọc được kết quả giao hàng.');const chunks:Uint8Array[]=[];let size=0;
  try{for(;;){const p=await reader.read();if(p.done)break;size+=p.value.length;if(size>131072)throw Error('Dữ liệu giao hàng vượt giới hạn.');chunks.push(p.value)}}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}const json=JSON.parse(new TextDecoder().decode(bytes));
  if(!r.ok)throw new ApiError(json?.error?.code==='PRODUCT_DELIVERY_NOT_CONFIGURED'?'Giao sản phẩm chưa được kích hoạt. Các công việc dịch vụ vẫn hoạt động bình thường.':r.status===401?'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.':'Chưa xác minh được thao tác giao hàng. Giữ nguyên mã thao tác để đối chiếu.',r.status,typeof json?.error?.code==='string'?json.error.code:'DELIVERY_REQUEST_FAILED');return json.data as unknown;
 }finally{clearTimeout(timer);controller.abort();signal?.removeEventListener('abort',abort)}
}
export function StaffProductDeliveries(){const auth=useStaffAuth(),actor=auth?.session?.user.id;if(auth?.status!=='authenticated'||!actor)return <p role="status">Vui lòng đăng nhập bằng tài khoản nhân viên.</p>;return <DeliveryWorkspace key={actor} actor={actor}/>}
function DeliveryWorkspace({actor}:{actor:string}){
 const[page,setPage]=useState(1),[status,setStatus]=useState(''),[data,setData]=useState<ProductDeliveryPage|null>(null),[selected,setSelected]=useState(''),[job,setJob]=useState<ProductDeliveryJob|null>(null),[error,setError]=useState(''),[feedback,setFeedback]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[pending,setPending]=useState<PendingDeliveryOperation|null>(null),[storageBlocked,setStorageBlocked]=useState(false);
 const live=useRef(true),lock=useRef(false),generation=useRef(0),view=useRef('');
 useLayoutEffect(()=>{view.current=selected},[selected]);
 useEffect(()=>{live.current=true;return()=>{live.current=false}},[]);
 const list=useCallback(async(signal?:AbortSignal)=>{const raw=await deliveryRequest(actor,'?'+new URLSearchParams({page:String(page),limit:'20',...(status?{status}:{})}),undefined,signal);if(!isProductDeliveryPage(raw)||raw.page!==page)throw Error('Danh sách giao hàng không hợp lệ.');return raw},[actor,page,status]);
 const listKey=actor+':'+page+':'+status;const[previousList,setPreviousList]=useState(listKey);if(previousList!==listKey){setPreviousList(listKey);setLoading(true);setError('');setData(null)}
 useEffect(()=>{const c=new AbortController();void list(c.signal).then(value=>{if(!c.signal.aborted)setData(value)}).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'Chưa tải được giao hàng.')}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[list]);
 const detailKey=actor+':'+selected;const[previousDetail,setPreviousDetail]=useState(detailKey);if(previousDetail!==detailKey){setPreviousDetail(detailKey);setJob(null);setPending(null);setError('');setFeedback('');setStorageBlocked(false)}
 useEffect(()=>{const c=new AbortController();generation.current++;if(!selected)return()=>c.abort();const scope='assignment-'+selected;
  void deliveryRequest(actor,'/'+selected,undefined,c.signal).then(raw=>{if(!isProductDeliveryJob(raw,true)||raw.id!==selected)throw Error('Chi tiết giao hàng không hợp lệ.');if(!c.signal.aborted){try{setPending(loadPendingDelivery(window.sessionStorage,actor,scope))}catch{setStorageBlocked(true);setError('Chưa đọc được mã thao tác đang chờ. Không gửi yêu cầu mới.')};setJob(raw)}}).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'Chưa tải được chi tiết.')});return()=>c.abort();
 },[actor,selected]);
 const validView=(g:number,id:string)=>live.current&&generation.current===g&&view.current===id;
 async function execute(inspect=false){
  if(lock.current||!job||job.voided||storageBlocked||!inspect&&pending)return;
  const next=({ASSIGNED:'ACCEPTED',ACCEPTED:'IN_PROGRESS',IN_PROGRESS:'DONE'} as const)[job.status as 'ASSIGNED'|'ACCEPTED'|'IN_PROGRESS'];if(!inspect&&!next)return;
  const command=inspect?pending:{actorId:actor,productOrderId:job.productOrderId,assignmentId:job.id,operationId:crypto.randomUUID(),status:next,expectedRevision:job.revision};if(!command)return;
  lock.current=true;setBusy(true);setError('');setFeedback('');const g=generation.current,id=job.id,scope='assignment-'+id;let sent=false,acknowledged=false;
  try{
   if(!inspect){savePendingDelivery(window.sessionStorage,scope,command);setPending(command)}
   sent=true;const raw=await deliveryRequest(actor,'/'+id+(inspect?'/operations/'+command.operationId:'/status'),inspect?undefined:{operationId:command.operationId,expectedRevision:command.expectedRevision!,status:command.status as ProductDeliveryTransition['status']});
   const ack=checkedProductDeliveryAck(raw,{operationId:command.operationId,productOrderId:command.productOrderId,assignmentId:id,status:command.status,expectedRevision:command.expectedRevision});
   // An acknowledged receipt remains COMMITTED even if refreshing the projection fails.
   acknowledged=true;clearPendingDelivery(window.sessionStorage,actor,scope,ack.operationId);
   if(!validView(g,id))return;setPending(null);setFeedback('Đã đối chiếu kết quả: '+productStaffDeliveryLabels[ack.status]);
   const updated=await deliveryRequest(actor,'/'+id);if(!isProductDeliveryJob(updated,true)||updated.id!==id)throw Error('Chưa đọc được trạng thái mới.');if(validView(g,id))setJob(updated);
  }catch(e){if(validView(g,id)){const disposition=productCommandFailureDisposition(e,{sent,acknowledged,inspection:inspect});if(disposition==='refresh-projection')setJob(null);else if(disposition==='discard-rejected-command'){try{clearPendingDelivery(window.sessionStorage,actor,scope,command.operationId);setPending(null)}catch{setStorageBlocked(true)}setJob(null)}else if(!sent)setStorageBlocked(true);setError(e instanceof Error?e.message:'Chưa xác minh được thao tác. Không gửi mã mới.')}}
  finally{lock.current=false;if(validView(g,id))setBusy(false)}
 }
 return <div className="space-y-5"><StaffPageHeader title="Giao sản phẩm"/><p className="text-sm text-muted-foreground">Công việc giao sản phẩm được quản lý riêng với lịch dịch vụ. Chỉ xác nhận đã giao khi có biên nhận thu tiền hợp lệ.</p>
 <div className="flex flex-wrap gap-3"><label>Trạng thái<select aria-label="Lọc giao sản phẩm" className="ml-2 rounded border p-2" value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="">Tất cả</option>{Object.entries(productStaffDeliveryLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><Button variant="outline" disabled={loading||busy} onClick={()=>{setError('');void list().then(setData).catch(e=>setError(e.message))}}>Tải lại</Button></div>
 {error&&<p role="alert" className="text-destructive">{error}</p>}{feedback&&<p role="status">{feedback}</p>}{loading&&<p role="status">Đang tải giao hàng…</p>}
 {!loading&&data?.items.length===0&&<p>Chưa có công việc giao sản phẩm phù hợp.</p>}
 <ul className="space-y-3">{data?.items.map(x=><li key={x.id} className="rounded-xl border p-4"><p>Đơn #{x.productOrderId} · {productStaffDeliveryLabels[x.status]}{x.voided?' · Đã hủy phân công':''}</p><p className="text-sm">Phân công {time(x.assignedAt)}</p><Button variant="outline" disabled={busy} onClick={()=>{if(selected===x.id)setSelected('');else setSelected(x.id)}}>Xem giao hàng #{x.id}</Button></li>)}</ul>
 {data&&<nav aria-label="Phân trang giao sản phẩm" className="flex gap-3"><Button variant="outline" disabled={page<=1||busy} onClick={()=>setPage(p=>p-1)}>Trước</Button><span>Trang {page}</span><Button variant="outline" disabled={page*data.limit>=data.total||busy} onClick={()=>setPage(p=>p+1)}>Sau</Button></nav>}
 {job&&<section className="space-y-3 rounded-xl border p-5" aria-label="Chi tiết giao sản phẩm"><h2 className="text-lg font-semibold">Đơn #{job.productOrderId} · {productStaffDeliveryLabels[job.status]}</h2><p>{job.contact?.name} · {job.contact?.phone}</p><p>{job.contact?.address}</p><p>Nhận việc: {time(job.acceptedAt)} · Bắt đầu: {time(job.startedAt)} · Giao xong: {time(job.deliveredAt)}</p>
 {pending?<><p role="status">Có thao tác chưa đối chiếu. Mã: {pending.operationId}</p><Button disabled={busy} onClick={()=>void execute(true)}>Đối chiếu kết quả đã lưu</Button></>:!job.voided&&job.status!=='DONE'&&<Button disabled={busy||storageBlocked} onClick={()=>void execute()}>{busy?'Đang gửi…':job.status==='ASSIGNED'?'Nhận giao hàng':job.status==='ACCEPTED'?'Bắt đầu giao':'Xác nhận đã giao cho người nhận'}</Button>}
 {job.status==='DONE'&&<p>Đã ghi nhận giao hàng. Tình trạng đơn và tồn kho do hệ thống đối chiếu riêng.</p>}</section>}
 </div>
}
