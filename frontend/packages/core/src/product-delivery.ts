import {validProductDeliveryJob,validProductDeliveryAck,validProductDeliveryPage,deliveryAckMatches} from './product-delivery-validation.mjs'
export type ProductDeliveryStatus='ASSIGNED'|'ACCEPTED'|'IN_PROGRESS'|'DONE'
export interface ProductDeliveryJob {id:string;productOrderId:string;status:ProductDeliveryStatus;revision:number;assignedAt:string;acceptedAt:string|null;startedAt:string|null;deliveredAt:string|null;voided:boolean;canManage?:boolean;assignedEmployeeName?:string;contact?:{name:string;phone:string;address:string;region?:string};payment?:{method:'CASH'|'BANK_TRANSFER'|'VNPAY';status:'UNPAID'|'PENDING'|'PAID'|'REVIEW_REQUIRED'|'CANCELLED';amountVnd:string}}
export interface ProductDeliveryAck {operationId:string;state:'COMMITTED';productOrderId:string;assignmentId:string;status:ProductDeliveryStatus;revision:number;replayed:boolean}
export interface ProductDeliveryAvailable {productOrderId:string;createdAt:string;fulfillmentRevision:number}
export interface ProductDeliveryPage {items:ProductDeliveryJob[];available:ProductDeliveryAvailable[];total:number;page:number;limit:number}
export interface ProductDeliveryTransition {operationId:string;expectedRevision:number;status:Exclude<ProductDeliveryStatus,'ASSIGNED'>}
export interface ProductDeliveryAssignment {operationId:string;employeeId:string;expectedFulfillmentRevision:number;reason:string}
export const productStaffDeliveryLabels:Record<ProductDeliveryStatus,string>={ASSIGNED:'Đã phân công',ACCEPTED:'Đã nhận giao hàng',IN_PROGRESS:'Đang giao hàng',DONE:'Đã giao cho người nhận'}
export const isProductDeliveryJob=(x:unknown,detail=false):x is ProductDeliveryJob=>validProductDeliveryJob(x,detail)
export const isProductDeliveryPage=(x:unknown):x is ProductDeliveryPage=>validProductDeliveryPage(x)
export const isProductDeliveryAck=(x:unknown):x is ProductDeliveryAck=>validProductDeliveryAck(x)
export function checkedProductDeliveryAck(x:unknown,expected:{operationId:string;productOrderId?:string;assignmentId?:string;status?:ProductDeliveryStatus;expectedRevision?:number}):ProductDeliveryAck {if(!deliveryAckMatches(x,expected))throw Error('Kết quả giao hàng chưa được xác minh. Giữ nguyên mã thao tác và đối chiếu.');return x as ProductDeliveryAck}
