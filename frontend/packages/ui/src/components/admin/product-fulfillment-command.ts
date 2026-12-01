import { productOperationId, type ProductFulfillmentCommand } from '@cleanhome/core';
export interface PendingProductCommand extends ProductFulfillmentCommand {
    actorId: string;
    orderId: string;
}
type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const key = (actor: string, order: string) => 'cleanhome.admin.product-command.' + actor + '.' + order;
export function readProductCommand(storage: StorageLike, actor: string, order: string): PendingProductCommand | null {
    const raw = storage.getItem(key(actor, order));
    if (!raw)
        return null;
    let x: PendingProductCommand;
    try {
        x = JSON.parse(raw);
    }
    catch {
        throw Error('Mã thao tác đang chờ không đọc được. Chưa thể gửi thao tác mới.');
    }
    if (!x || x.actorId !== actor || x.orderId !== order || !productOperationId(x.operationId) || !['COMPLETED', 'CANCELLED'].includes(x.status) || !Number.isSafeInteger(x.expectedRevision) || x.expectedRevision < 1 || typeof x.reason !== 'string' || x.reason.trim().length < 3 || x.reason.length > 500 || Object.keys(x).some(k => !['actorId', 'orderId', 'operationId', 'expectedRevision', 'reason', 'status'].includes(k)))
        throw Error('Thao tác đang chờ chưa hợp lệ. Cần đối chiếu trước khi gửi tiếp.');
    return x;
}
export function rememberProductCommand(storage: StorageLike, c: PendingProductCommand) { const old = readProductCommand(storage, c.actorId, c.orderId); if (old && (['operationId', 'actorId', 'orderId', 'expectedRevision', 'reason', 'status'] as const).some(k => old[k] !== c[k]))
    throw Error('Đơn còn thao tác chưa được xác minh.'); storage.setItem(key(c.actorId, c.orderId), JSON.stringify(c)); }
export function forgetProductCommand(storage: StorageLike, actor: string, order: string, op: string) { if (readProductCommand(storage, actor, order)?.operationId === op)
    storage.removeItem(key(actor, order)); }
