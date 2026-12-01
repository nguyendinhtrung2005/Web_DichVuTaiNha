export interface ProductFulfillment {
    status: 'pending' | 'completed' | 'cancelled';
    revision: number;
    completedAt: string | null;
    cancelledAt: string | null;
    recoveryPending: boolean;
    operationId?: string | null;
    capabilities?: {
        deliver: boolean;
        cancel: boolean;
        recover: boolean;
    };
}
export interface ProductFulfillmentCommand {
    operationId: string;
    expectedRevision: number;
    reason: string;
    status: 'COMPLETED' | 'CANCELLED';
}
export interface ProductFulfillmentResult {
    operationId: string;
    state: 'PENDING' | 'COMMITTED';
    replayed: boolean;
    fulfillment: ProductFulfillment;
    retrySameOperation?: boolean;
    errorCode?: string;
}
export const productDeliveryLabels = { pending: 'Chờ giao hàng', completed: 'Đã giao và xác nhận nhận hàng', cancelled: 'Đã hủy giao hàng' } as const;
export const productOperationId = (x: unknown): x is string => typeof x === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
export function isProductFulfillment(value: unknown, admin = false): value is ProductFulfillment {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return false;
    const r = value as Record<string, unknown>, date = (x: unknown) => typeof x === 'string' && /Z$/.test(x) && Number.isFinite(Date.parse(x));
    if (!['pending', 'completed', 'cancelled'].includes(String(r.status)) || !Number.isSafeInteger(r.revision) || Number(r.revision) < 1 || typeof r.recoveryPending !== 'boolean')
        return false;
    if (r.status === 'pending' && (r.completedAt !== null || r.cancelledAt !== null) || r.status === 'completed' && (!date(r.completedAt) || r.cancelledAt !== null || r.recoveryPending) || r.status === 'cancelled' && (!date(r.cancelledAt) || r.completedAt !== null || r.recoveryPending))
        return false;
    if (!admin)
        return !Object.hasOwn(r, 'operationId') && !Object.hasOwn(r, 'capabilities');
    const c = r.capabilities as Record<string, unknown> | undefined;
    if (!c || !['deliver', 'cancel', 'recover'].every(k => typeof c[k] === 'boolean') || r.operationId !== null && !productOperationId(r.operationId))
        return false;
    if (r.status !== 'pending' && (c.deliver || c.cancel || c.recover) || c.deliver && c.cancel)
        return false;
    return r.recoveryPending ? (productOperationId(r.operationId) && c.recover === true && c.deliver === false && c.cancel === false) : r.operationId === null && c.recover === false;
}
export function isProductFulfillmentResult(value: unknown): value is ProductFulfillmentResult {
    if (!value || typeof value !== 'object')
        return false;
    const r = value as Record<string, unknown>;
    if (!productOperationId(r.operationId) || !['PENDING', 'COMMITTED'].includes(String(r.state)) || typeof r.replayed !== 'boolean' || !isProductFulfillment(r.fulfillment, true))
        return false;
    return r.state === 'COMMITTED' ? r.fulfillment.status !== 'pending' : r.fulfillment.status === 'pending' && r.fulfillment.recoveryPending && r.fulfillment.operationId === r.operationId;
}
