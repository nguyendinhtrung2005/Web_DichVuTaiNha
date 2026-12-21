"use client"

import { useCallback, useEffect, useState } from 'react'
import { useData, money } from '../../common'
import { AreaLink as Link } from '../shared/area-routes'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import {AdminDirectoryActions} from './admin-directory-actions'
import { AdminEmpty, AdminLoading, AdminPageHeader } from './admin-shared'
import { listAdminDirectory, type DirectoryKind, type DirectoryFilters, type DirectoryPage, type DirectoryRecord, type AdminAccountRecord, type AdminServiceRecord, type AdminReviewRecord } from './admin-directory-api'

const actorKey=(id:string,kind:DirectoryKind)=>id+'|'+kind
const defaults = (kind: DirectoryKind): DirectoryFilters => ({q:'',sort:kind==='services'?'name-asc':'created-desc',page:1})
const titles = {accounts:'Quản lý tài khoản',services:'Quản lý dịch vụ',reviews:'Quản lý đánh giá'}
const time = (value: string) => new Date(value).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})
function Row({kind,row,onEdit}:{kind:DirectoryKind;row:DirectoryRecord;onEdit:(id:string)=>void}) {
  if(kind==='accounts') { const r=row as AdminAccountRecord;return <tr data-admin-directory-id={r.id}><td className="p-3">{r.code}</td><td className="p-3"><strong>{r.name}</strong><div>{r.email||'Chưa có email'}</div><div>{r.phone}</div></td><td className="p-3">{r.role==='staff'?'Nhân viên':'Khách hàng'}</td><td className="p-3">{r.status==='active'?'Hoạt động':'Đã khóa'}</td><td className="p-3">{time(r.createdAt)}</td><td className="p-3"><Button variant="outline" onClick={()=>onEdit(r.id)}>Xem / chỉnh sửa</Button></td></tr> }
  if(kind==='services') { const r=row as AdminServiceRecord;return <tr data-admin-directory-id={r.id}><td className="p-3">{r.id}</td><td className="max-w-sm p-3"><strong>{r.name}</strong><details className="mt-2"><summary>Chi tiết dịch vụ</summary><p className="whitespace-pre-line break-words">{r.description}</p></details></td><td className="p-3">{r.categoryName}</td><td className="p-3">{money(r.price)} / {r.unit}<div>{r.minutesPerUnit} phút / {r.unit}</div>{(!r.pricingModeKnown||!r.minimumQuantityKnown)&&<div className="text-xs text-muted-foreground">Chưa đủ chính sách báo giá / số lượng.</div>}</td><td className="p-3">{r.status==='active'?(r.categoryActive?'Đang cung cấp':'Dịch vụ bật; nhóm đã ngừng'):'Ngừng cung cấp'}</td><td className="p-3"><Button variant="outline" onClick={()=>onEdit(r.id)}>Xem / chỉnh sửa</Button></td></tr> }
  const r=row as AdminReviewRecord;return <tr data-admin-directory-id={r.id}><td className="p-3">{r.id}</td><td className="p-3"><Link className="underline" href={'/don/'+r.bookingId}>Đơn #{r.bookingId}</Link><div>Hồ sơ nhân viên #{r.employeeId}</div></td><td className="p-3">{r.rating}/5</td><td className="max-w-sm p-3 whitespace-pre-line break-words">{r.comment}</td><td className="p-3">{time(r.createdAt)}<div>{r.legacyUnmoderated?'Chưa duyệt (dữ liệu cũ)':r.moderationState==='PENDING'?'Chờ duyệt':r.moderationState==='REJECTED'?'Đã từ chối':r.moderationState==='APPROVED'?'Đã duyệt':'Chưa có trạng thái duyệt'}</div></td><td className="p-3"><Button variant="outline" onClick={()=>onEdit(r.id)}>Xem / duyệt</Button></td></tr>
}

/** API mode never reads the local demo store and cannot claim local writes succeeded. */
export function AdminDirectory({kind}:{kind:DirectoryKind}) {
  const {user,role}=useData(),[filters,setFilters]=useState<DirectoryFilters>(()=>defaults(kind)),[reload,setReload]=useState(0)
  const[selected,setSelected]=useState<string|null>(null)
  const closeSelection=useCallback(()=>setSelected(null),[]), refreshDirectory=useCallback(()=>setReload(n=>n+1),[])
  const [result,setResult]=useState<{scope:string;data:DirectoryPage|null;error:string}|null>(null)
  const authorized=role==='admin'&&user?.role==='admin'&&user.status==='active'
  const scope=JSON.stringify([user?.id,kind,filters,reload]),current=result?.scope===scope?result:null
  useEffect(()=>{
    if(!authorized)return
    const controller=new AbortController(),timer=setTimeout(()=>{
      void listAdminDirectory(kind,filters,controller.signal).then(data=>{if(!controller.signal.aborted)setResult({scope,data,error:''})}).catch(error=>{if(!controller.signal.aborted)setResult({scope,data:null,error:error instanceof Error?error.message:'Chưa thể tải dữ liệu. Vui lòng thử lại.'})})
    },200)
    return()=>{clearTimeout(timer);controller.abort()}
  },[authorized,scope,kind,filters])
  if(current?.data&&filters.page>Math.max(1,Math.ceil(current.data.total/current.data.limit)))setFilters(f=>({...f,page:1}))
  if(!authorized)return <AdminEmpty title="Vui lòng đăng nhập tài khoản quản trị viên"/>
  const data=current?.data,loading=!current
  const change=(key:Exclude<keyof DirectoryFilters,'page'>,value:string)=>setFilters(f=>({...f,[key]:value,page:1}))
  const headers=kind==='accounts'?['Mã','Tài khoản','Vai trò','Trạng thái','Ngày tạo','Thao tác']:kind==='services'?['Mã','Dịch vụ','Nhóm','Đơn giá và thời lượng','Trạng thái','Thao tác']:['Mã','Đơn / nhân viên','Điểm đánh giá','Nhận xét','Ngày đánh giá','Thao tác']
  return <section className="admin-page min-w-0 space-y-5" data-admin-directory={kind}>
    <AdminPageHeader title={titles[kind]} description="Danh sách được cập nhật từ máy chủ."/>
    <AdminDirectoryActions key={actorKey(user?.id||'',kind)} kind={kind} selected={selected} onClose={closeSelection} onDone={refreshDirectory}/>
    <form className="flex min-w-0 flex-wrap items-end gap-3" onSubmit={event=>event.preventDefault()}>
      <label className="min-w-0 flex-1 text-sm">Tìm kiếm<Input aria-label="Tìm kiếm" maxLength={120} value={filters.q} onChange={e=>change('q',e.target.value)}/></label>
      {kind==='accounts'&&<><label className="text-sm">Vai trò<select aria-label="Vai trò" className="block min-h-11 rounded-lg border px-3" value={filters.role||''} onChange={e=>change('role',e.target.value)}><option value="">Tất cả</option><option value="customer">Khách hàng</option><option value="staff">Nhân viên</option></select></label><label className="text-sm">Trạng thái<select aria-label="Trạng thái" className="block min-h-11 rounded-lg border px-3" value={filters.status||''} onChange={e=>change('status',e.target.value)}><option value="">Tất cả</option><option value="active">Hoạt động</option><option value="locked">Đã khóa</option></select></label></>}
      {kind==='services'&&<><label className="text-sm">Trạng thái<select aria-label="Trạng thái" className="block min-h-11 rounded-lg border px-3" value={filters.status||''} onChange={e=>change('status',e.target.value)}><option value="">Tất cả</option><option value="active">Đang cung cấp</option><option value="inactive">Ngừng cung cấp</option></select></label><label className="min-w-0 text-sm">Mã nhóm<Input aria-label="Mã nhóm" inputMode="numeric" maxLength={19} value={filters.categoryId||''} onChange={e=>change('categoryId',e.target.value)}/></label></>}
      {kind==='reviews'&&<><label className="text-sm">Duyệt<select aria-label="Trạng thái duyệt" className="block min-h-11 rounded-lg border px-3" disabled={!data?.capabilities.moderationReadable} value={filters.moderation||''} onChange={e=>change('moderation',e.target.value)}><option value="">Tất cả</option><option value="PENDING">Chờ duyệt</option><option value="APPROVED">Đã duyệt</option><option value="REJECTED">Đã từ chối</option></select></label><label className="text-sm">Điểm đánh giá<select aria-label="Điểm đánh giá" className="block min-h-11 rounded-lg border px-3" value={filters.rating||''} onChange={e=>change('rating',e.target.value)}><option value="">Tất cả</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}/5</option>)}</select></label><label className="min-w-0 text-sm">Mã đơn<Input aria-label="Mã đơn" inputMode="numeric" maxLength={19} value={filters.bookingId||''} onChange={e=>change('bookingId',e.target.value)}/></label><label className="min-w-0 text-sm">Mã hồ sơ nhân viên<Input aria-label="Mã hồ sơ nhân viên" inputMode="numeric" maxLength={19} value={filters.employeeId||''} onChange={e=>change('employeeId',e.target.value)}/></label></>}
      <label className="text-sm">Sắp xếp<select aria-label="Sắp xếp" className="block min-h-11 rounded-lg border px-3" value={filters.sort} onChange={e=>change('sort',e.target.value)}>{(kind==='services'?[['name-asc','Tên A–Z'],['name-desc','Tên Z–A'],['price-asc','Giá tăng dần'],['price-desc','Giá giảm dần']]:[['created-desc','Mới nhất'],['created-asc','Cũ nhất'],...(kind==='accounts'?[['name-asc','Tên A–Z'],['name-desc','Tên Z–A']]:[['rating-desc','Điểm giảm dần'],['rating-asc','Điểm tăng dần']])]).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <Button type="button" variant="outline" onClick={()=>setFilters(defaults(kind))}>Xóa bộ lọc</Button><Button type="button" variant="outline" disabled={loading} onClick={()=>setReload(n=>n+1)}>Tải lại</Button>
    </form>
    {loading?<AdminLoading/>:current?.error?<p role="alert">{current.error}</p>:data&&<>
      <p data-admin-directory-total={data.total}>Tìm thấy {data.total} bản ghi.</p>
      {data.items.length?<div className="max-w-full overflow-x-auto rounded-xl border"><table className="w-full min-w-[640px] text-left text-sm"><caption className="sr-only">{titles[kind]}</caption><thead><tr>{headers.map(h=><th key={h} scope="col" className="p-3">{h}</th>)}</tr></thead><tbody>{data.items.map(row=><Row key={row.id} kind={kind} row={row} onEdit={setSelected}/>)}</tbody></table></div>:<p role="status">Không có bản ghi phù hợp.</p>}
      <nav aria-label="Phân trang" className="flex flex-wrap items-center gap-3"><Button variant="outline" disabled={filters.page<=1} onClick={()=>setFilters(f=>({...f,page:f.page-1}))}>Trang trước</Button><span>Trang {data.page} / {Math.max(1,Math.ceil(data.total/data.limit))}</span><Button variant="outline" disabled={filters.page*data.limit>=data.total} onClick={()=>setFilters(f=>({...f,page:f.page+1}))}>Trang sau</Button></nav>
    </>}
  </section>
}
