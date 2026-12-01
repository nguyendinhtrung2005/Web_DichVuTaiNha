import { isProductFulfillment, isProductFulfillmentResult, productOperationId, type ProductFulfillment, type ProductFulfillmentCommand, type ProductFulfillmentResult, ApiError, apiRequest } from "@cleanhome/core"

export type ProductOrderStatus = "PROCESSING" | "PENDING" | "FAILED" | "COMPLETED" | "CANCELLED"

export interface ProductOrderItem {
  id: string
  productId: string
  name: string
  unit: string
  unitPrice: number
  quantity: number
  lineTotal: number
}

export interface ProductOrder {
  fulfillment?: ProductFulfillment | null
  id: string
  customerId: string
  customerName: string
  status: ProductOrderStatus
  recipientName: string
  recipientPhone: string
  deliveryAddress: string
  note: string
  totalAmount: number | null
  createdAt: string
  updatedAt: string
  completedAt: string | null
  cancelledAt: string | null
  itemCount: number
  items: ProductOrderItem[]
  capabilities?: { statusMutation: boolean; reason?: string }
}

export interface ProductOrderPage {
  items: ProductOrder[]
  page: number
  pageSize: number
  total: number
}

export class ProductOrderApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message)
    this.name = "ProductOrderApiError"
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  try { return await apiRequest<T>(path, init) }
  catch (error) {
    if (error instanceof ApiError) throw new ProductOrderApiError(error.message, error.status, error.code)
    throw error
  }
}

export async function listProductOrders(filters: { search: string; status: string; page: number; pageSize: number }) {
  const query = new URLSearchParams({
    page: String(filters.page),
    pageSize: String(filters.pageSize),
    ...(filters.search ? { search: filters.search } : {}),
    ...(filters.status ? { status: filters.status } : {}),
  })
  return request<ProductOrderPage>(`/admin/product-orders?${query}`)
}

export async function getProductOrder(id: string) {
  const order=await request<ProductOrder>(`/admin/product-orders/${encodeURIComponent(id)}`)
  if(order.fulfillment!=null&&!isProductFulfillment(order.fulfillment,true))throw new ProductOrderApiError('Dữ liệu giao hàng chưa hợp lệ.',502,'INVALID_RESPONSE')
  return order
}

function checkedCommandResult(value:unknown,operationId:string,expected?:Pick<ProductFulfillmentCommand,'status'|'expectedRevision'>):ProductFulfillmentResult {
 if(!isProductFulfillmentResult(value)||value.operationId!==operationId
  ||expected&&(value.fulfillment.revision!==(value.state==='COMMITTED'?expected.expectedRevision+1:expected.expectedRevision)
    ||value.state==='COMMITTED'&&value.fulfillment.status!==expected.status.toLowerCase()))
  throw new ProductOrderApiError('Kết quả giao hàng chưa được xác minh. Giữ nguyên mã thao tác.',502,'INVALID_FULFILLMENT_RESPONSE');
 return value
}
export async function updateProductOrderStatus(id:string,status:'COMPLETED'|'CANCELLED',command:Omit<ProductFulfillmentCommand,'status'>){
 return checkedCommandResult(await request<unknown>('/admin/product-orders/'+encodeURIComponent(id)+'/status',{method:'PATCH',body:JSON.stringify({...command,status})}),command.operationId,{...command,status})
}
export async function readProductFulfillmentOperation(id:string,op:string){if(!productOperationId(op))throw new ProductOrderApiError('Mã thao tác không hợp lệ.',400,'INVALID_OPERATION_ID');return checkedCommandResult(await request<unknown>('/admin/product-orders/'+encodeURIComponent(id)+'/fulfillment-operations/'+encodeURIComponent(op)),op)}
export async function recoverProductFulfillmentOperation(id:string,op:string){if(!productOperationId(op))throw new ProductOrderApiError('Mã thao tác không hợp lệ.',400,'INVALID_OPERATION_ID');return checkedCommandResult(await request<unknown>('/admin/product-orders/'+encodeURIComponent(id)+'/fulfillment-operations/'+encodeURIComponent(op)+'/recover',{method:'POST',body:'{}'}),op)}
