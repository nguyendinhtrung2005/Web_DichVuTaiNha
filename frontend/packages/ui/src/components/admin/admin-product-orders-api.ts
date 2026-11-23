import { ApiError, apiRequest } from "@cleanhome/core"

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
  return request<ProductOrder>(`/admin/product-orders/${encodeURIComponent(id)}`)
}

export async function updateProductOrderStatus(id: string, status: ProductOrderStatus) {
  return request<ProductOrder>(`/admin/product-orders/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  })
}
