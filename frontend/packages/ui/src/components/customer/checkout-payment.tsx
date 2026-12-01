"use client"
import {useEffect,useId,useState} from 'react'
import {getPaymentCapabilities,paymentError,type PaymentCapabilities,type CheckoutMethod,type PaymentFlow} from '@/lib/payment-ledger'
export function CheckoutPayment({value,onChange,disabled=false,onReady}:{value:CheckoutMethod;onChange:(method:CheckoutMethod)=>void;disabled?:boolean;onReady?:(ready:boolean,flow?:PaymentFlow)=>void}){
 const id=useId(),[cap,setCap]=useState<PaymentCapabilities|null>(null),[error,setError]=useState(''),[reload,setReload]=useState(0)
 useEffect(()=>{const c=new AbortController();onReady?.(false);setError('');getPaymentCapabilities(false,c.signal).then(v=>{setCap(v);onReady?.(!v.enabled||v.schemaReady,v.enabled?'ledger_v2':undefined)}).catch(e=>{if(!c.signal.aborted)setError(paymentError(e))});return()=>c.abort()},[reload,onReady])
 const allowed=(method:CheckoutMethod)=>!!cap&&(cap.enabled?cap.methods[method].enabled:method!=='vnpay')
 return <section className="space-y-3 rounded-xl border border-border bg-slate-50 p-4" aria-label="Thanh toán khi đặt đơn">
 <label htmlFor={id} className="block text-sm font-semibold">Phương thức thanh toán</label>
 <select id={id} className="min-h-12 w-full rounded-xl border border-input bg-white px-3 text-base" value={value} disabled={disabled||!cap||!!error} onChange={e=>onChange(e.target.value as CheckoutMethod)}>
 <option value="cash" disabled={!allowed('cash')}>Tiền mặt</option><option value="transfer" disabled={!allowed('transfer')}>Chuyển khoản{cap?.enabled&&!allowed('transfer')?' — chưa cấu hình':''}</option><option value="vnpay" disabled={!allowed('vnpay')}>VNPay Sandbox{!allowed('vnpay')?' — chưa cấu hình':''}</option></select>
 {!cap&&!error&&<p role="status">Đang kiểm tra thanh toán…</p>}{error&&<p role="alert">{error} <button type="button" className="underline" onClick={()=>setReload(x=>x+1)}>Thử lại</button></p>}
 {cap&&<p className="m-0 text-sm leading-6 text-muted-foreground">{cap.enabled?(cap.schemaReady?(value==='cash'?'Chưa thanh toán. Chỉ quản trị viên xác nhận sau khi nhận tiền.':value==='transfer'?'Chuyển đúng số tiền và nội dung được cung cấp sau khi tạo đơn; quản trị viên kiểm tra khoản thực nhận.':'Tạo đơn trước khi chuyển sang VNPay Sandbox. Kết quả được xác minh tại máy chủ.'):'Thanh toán chưa sẵn sàng; chưa thể gửi đơn với phương thức mới.'):'Thanh toán mô phỏng; chưa chuyển hoặc xác nhận nhận tiền thật.'}</p>}
 {cap?.enabled&&<p className="m-0 text-xs text-amber-800">Môi trường QA / Sandbox, không phải doanh thu production.</p>}
 </section>
}
