'use client';
import { useBrowserSnapshot } from '../shared/use-browser-snapshot';
import { useEffect, useRef, useState } from 'react';
import { productDeliveryLabels, type ProductFulfillmentResult } from '@cleanhome/core';
import { useData } from '../../common';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { AdminDialog } from './admin-dialog';
import { formatAdminTime } from './admin-shared';
import { readProductCommand, rememberProductCommand, forgetProductCommand, type PendingProductCommand } from './product-fulfillment-command';
import { updateProductOrderStatus, recoverProductFulfillmentOperation, ProductOrderApiError, type ProductOrder } from './admin-product-orders-api';
export function AdminProductFulfillment({ order, onUpdated }: {
    order: ProductOrder;
    onUpdated: () => Promise<void>;
}) {
    const { user, role } = useData(), actor = user?.id ?? '', scope = actor + '|' + order.id, latest = useRef(scope), lock = useRef(false);
    const [pending, setPending] = useState<PendingProductCommand | null>(null), [target, setTarget] = useState<'COMPLETED' | 'CANCELLED' | null>(null), [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [feedback, setFeedback] = useState(''), [blocked, setBlocked] = useState(false), [resendAllowed, setResendAllowed] = useState(false);
    const snapshot = useBrowserSnapshot(() => actor ? readProductCommand(window.sessionStorage, actor, order.id) : null);
    const [previousScope, setPreviousScope] = useState(scope), [restoredScope, setRestoredScope] = useState<string | null>(null);
    if (previousScope !== scope) { setPreviousScope(scope); setPending(null); setTarget(null); setReason(''); setError(''); setFeedback(''); setBlocked(false); setResendAllowed(false); }
    if (snapshot.ready && restoredScope !== scope) { setRestoredScope(scope); setPending(snapshot.value); if (snapshot.error) {
        setBlocked(true);
        setError(snapshot.error);
    } }
    useEffect(() => { latest.current = scope; return () => { latest.current = ''; }; }, [scope]);
    const f = order.fulfillment, activeOp = pending?.operationId ?? f?.operationId;
    async function applyResult(r: ProductFulfillmentResult, current: string) { if (latest.current !== current)
        return; if (r.state === 'COMMITTED') {
        forgetProductCommand(window.sessionStorage, actor, order.id, r.operationId);
        setPending(null);
        setFeedback(r.fulfillment.status === 'completed' ? 'Đã xác nhận giao/nhận hàng và cập nhật tồn kho.' : 'Đã hủy toàn đơn chưa thu tiền và giải phóng hàng giữ chỗ.');
    }
    else
        setFeedback('Đang đối chiếu giao hàng. Tiếp tục bằng cùng mã thao tác.'); setTarget(null); await onUpdated(); }
    async function execute() {
        if (lock.current || !actor || role !== 'admin' || !target || !f || pending || activeOp || blocked)
            return;
        if (reason.trim().length < 3 || reason.length > 500) {
            setError('Nhập lý do/xác nhận từ 3 đến 500 ký tự.');
            return;
        }
        lock.current = true;
        setBusy(true);
        setError('');
        const current = scope;
        const c: PendingProductCommand = { actorId: actor, orderId: order.id, operationId: crypto.randomUUID(), expectedRevision: f.revision, reason: reason.trim(), status: target };
        try {
            rememberProductCommand(window.sessionStorage, c);
            setPending(c);
            const r = await updateProductOrderStatus(order.id, c.status, { operationId: c.operationId, expectedRevision: c.expectedRevision, reason: c.reason });
            await applyResult(r, current);
        }
        catch (e) {
            if (latest.current === current) {
                if (e instanceof ProductOrderApiError && (e.status === 400 || e.code === 'PRODUCT_FULFILLMENT_STALE_VERSION')) {
                    forgetProductCommand(window.sessionStorage, actor, order.id, c.operationId);
                    setPending(null);
                    await onUpdated();
                }
                setError(e instanceof ProductOrderApiError ? e.message : e instanceof Error ? e.message : 'Chưa xác minh được thao tác. Giữ nguyên mã và đối chiếu.');
                setTarget(null);
            }
        }
        finally {
            lock.current = false;
            if (latest.current === current)
                setBusy(false);
        }
    }
    async function recover() { if (lock.current || !activeOp || !actor || role !== 'admin' || blocked)
        return; lock.current = true; setBusy(true); setError(''); setResendAllowed(false); const current = scope; try {
        await applyResult(await recoverProductFulfillmentOperation(order.id, activeOp), current);
    }
    catch (e) {
        if (latest.current === current) {
            // A 404 is not proof that an earlier commit failed. Never auto-retry or replace the UUID.
            setResendAllowed(e instanceof ProductOrderApiError && e.status === 404 && e.code === 'PRODUCT_OPERATION_NOT_FOUND'
                && pending?.operationId === activeOp && pending.actorId === actor && pending.orderId === order.id);
            setError(e instanceof Error ? e.message : 'Chưa xác minh được thao tác. Không gửi mã mới.');
        }
    }
    finally {
        lock.current = false;
        if (latest.current === current)
            setBusy(false);
    } }
    async function resendPending() {
        const c = pending;
        if (lock.current || !resendAllowed || !c || blocked || role !== 'admin'
            || c.actorId !== actor || c.orderId !== order.id || c.operationId !== activeOp) return;
        const current = scope;
        lock.current = true; setBusy(true); setError(''); setResendAllowed(false);
        try {
            // Explicit owner action only. The server first reconciles this exact UUID/hash under locks.
            const r = await updateProductOrderStatus(c.orderId, c.status, {
                operationId: c.operationId, expectedRevision: c.expectedRevision, reason: c.reason,
            });
            await applyResult(r, current);
        } catch (e) {
            if (latest.current === current) setError(e instanceof Error ? e.message : 'Chưa xác minh được thao tác. Tiếp tục giữ nguyên mã.');
        } finally {
            lock.current = false;
            if (latest.current === current) setBusy(false);
        }
    }
    if (role !== 'admin')
        return null;
    return <section className='min-w-0 space-y-3' aria-label='Giao hàng đơn sản phẩm' aria-busy={busy}>
  <p className='m-0 font-medium'>{f ? productDeliveryLabels[f.status] : 'Chưa có hồ sơ giao hàng được xác minh'}</p>
  {f?.completedAt && <p className='text-sm'>Đã giao/nhận: {formatAdminTime(f.completedAt)}</p>}{f?.cancelledAt && <p className='text-sm'>Đã hủy: {formatAdminTime(f.cancelledAt)}</p>}
  {error && <p role='alert' className='text-sm text-red-800'>{error}</p>}{feedback && <p role='status' className='text-sm'>{feedback}</p>}
  {activeOp ? <div className='space-y-2'><p className='break-all text-xs'>Mã đối chiếu: {activeOp}</p><Button variant='outline' disabled={busy || blocked} onClick={() => void recover()}>Đối chiếu / tiếp tục cùng thao tác</Button>
   {resendAllowed && pending && <div className='space-y-2'><p className='text-sm'>Chưa tìm thấy command đã lưu. Bạn có thể gửi lại nguyên yêu cầu bằng cùng mã; máy chủ sẽ đối chiếu trước khi ghi. Không tạo yêu cầu mới.</p><Button variant='outline' disabled={busy || blocked} onClick={() => void resendPending()}>Gửi lại đúng yêu cầu, cùng mã</Button></div>}</div> : <div className='flex flex-wrap gap-2'>
   {f?.capabilities?.deliver && <Button disabled={busy || blocked} onClick={() => { setError(''); setTarget('COMPLETED'); }}>Xác nhận đã giao / nhận</Button>}
   {f?.capabilities?.cancel && <Button variant='outline' disabled={busy || blocked} onClick={() => { setError(''); setTarget('CANCELLED'); }}>Hủy toàn đơn chưa thu tiền</Button>}
  </div>}
  {target && <AdminDialog title={target === 'COMPLETED' ? 'Xác nhận khách đã nhận đủ hàng?' : 'Hủy toàn bộ đơn chưa giao?'} busy={busy} error={error} isBusy={() => busy || lock.current} close={() => { if (!lock.current)
            setTarget(null); }} submit={e => { e.preventDefault(); void execute(); }} submitLabel={target === 'COMPLETED' ? 'Xác nhận giao / nhận' : 'Xác nhận hủy toàn đơn'}>
   <p className='text-sm leading-6'>{target === 'COMPLETED' ? 'Chỉ thực hiện khi đã có biên nhận thu tiền hợp lệ và khách nhận đủ hàng. Máy chủ sẽ kiểm tra khoản thu trước khi trừ tồn thực tế.' : 'Chỉ hủy đơn chưa thu tiền và chưa giao. Số lượng giữ chỗ được giải phóng; không tăng tồn vật lý, không hoàn tiền.'}</p>
   <label className='block space-y-2'><span>Lý do / xác nhận</span><Input value={reason} minLength={3} maxLength={500} required onChange={e => setReason(e.target.value)} disabled={busy}/></label>
  </AdminDialog>}
 </section>;
}
