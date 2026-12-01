import { HttpError } from '../../shared/http.js';
import { fulfillmentInput } from './product-fulfillment-repository.js';
export function createProductFulfillmentCoordinator({ store, request, enabled = false, holdAfterPrepare = false }) {
    const check = () => { if (!enabled || !store)
        throw new HttpError(409, 'PRODUCT_FULFILLMENT_POLICY_REQUIRED', 'Giao/hủy đơn sản phẩm chưa được bật trong môi trường này.'); };
    const publicResult = r => { const { context, ...result } = r; return result; };
    async function advance(id, actor, started) {
        if (started.state === 'COMMITTED')
            return publicResult(started);
        const ctx = started.context;
        if (!ctx)
            throw new HttpError(503, 'PRODUCT_FULFILLMENT_RECOVERY_REQUIRED', 'Cần đối chiếu command trước khi tiếp tục.');
        let receipt;
        try {
            receipt = await request('catalog', '/internal/v1/product-reservations/' + encodeURIComponent(ctx.operationKey) + '/fulfillment-operations/' + encodeURIComponent(ctx.operationId), { method: 'PUT', body: { productOrderId: String(id) } });
        }
        catch (error) {
            return { ...publicResult(started), state: 'PENDING', retrySameOperation: true, errorCode: error instanceof HttpError ? error.code : 'DEPENDENCY_UNAVAILABLE' };
        }
        try {
            return publicResult(await store.finish(id, actor, started.operationId, receipt));
        }
        catch (error) {
            if (error.code !== 'PRODUCT_OPERATION_UNCONFIRMED')
                throw new HttpError(503, 'PRODUCT_FULFILLMENT_RECOVERY_REQUIRED', 'Đã lưu thao tác. Giữ nguyên mã để đối chiếu; chưa tạo thao tác mới.');
            try {
                return publicResult(await store.inspect(id, actor, started.operationId));
            }
            catch {
                throw new HttpError(503, 'PRODUCT_OPERATION_UNCONFIRMED', 'Kiểm tra lại đúng operation ID; không tạo thao tác mới.');
            }
        }
    }
    return { async execute(id, actor, input) { check(); const b = fulfillmentInput(input); let started; try {
            started = await store.begin(id, actor, b);
        }
        catch (error) {
            if (error.code !== 'PRODUCT_OPERATION_UNCONFIRMED')
                throw error;
            try {
                started = await store.inspect(id, actor, b.operationId, b);
            }
            catch (readError) {
                if (readError.code === 'PRODUCT_OPERATION_NOT_FOUND')
                    throw error;
                throw readError;
            }
        } if (holdAfterPrepare && started.state === 'PENDING')
            return { ...publicResult(started), retrySameOperation: true }; return advance(id, actor, started); }, async recover(id, actor, op) { check(); return advance(id, actor, await store.inspect(id, actor, op)); }, async inspect(id, actor, op) { check(); return publicResult(await store.inspect(id, actor, op)); } };
}
