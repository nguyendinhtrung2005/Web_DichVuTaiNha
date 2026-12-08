import {adminMutationRoutes} from '../../shared/admin-routes.js';
import {createProductStockFulfillment} from './product-stock-fulfillment.js';
import {operationId as fulfillmentOperationId} from '../../payment-service/src/payment-v2-domain.js';
import { createAuthenticator, createInternalClient } from '../../shared/service-client.js';
import { adminListFilters } from '../../shared/admin-list.js';
import { createPortalAdminAuth } from './portal-admin-auth.js';
import express from "express";
import { createAdminProductRouter } from "./admin-product-routes.js";
import { createHttpApp, HttpError, reply } from '../../shared/http.js';
import { enumValue, id, invalid, number, object, pagination, text } from '../../shared/validation.js';

const serviceGroups = ['ve-sinh-phong-tro', 've-sinh-nha-o', 'cham-soc', 'bao-duong', 've-sinh'];
const cleaningTypes = ['phong-tro', 'nha-gia-dinh', 'khac'];

function reservationInput(body) {
  object(body, ['operationKey', 'customerId', 'items']);
  const operationKey = text(body.operationKey, 'operationKey', 10, 100);
  if (!/^purchase-[1-9]\d{0,18}$/.test(operationKey)) throw invalid('operationKey', 'operationKey không hợp lệ.');
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) throw invalid('items', 'Đơn cần từ 1 đến 50 sản phẩm.');
  const seen = new Set();
  const items = body.items.map((item, index) => {
    object(item, ['productId', 'quantity', 'expectedUnitPrice']);
    const productId = id(item.productId, `items.${index}.productId`);
    const quantity = number(item.quantity, `items.${index}.quantity`, 1, 999);
    if (!Number.isInteger(quantity)) throw invalid(`items.${index}.quantity`, 'Số lượng phải là số nguyên.');
    if (seen.has(productId)) throw invalid('items', 'Không được lặp sản phẩm trong đơn.');
    seen.add(productId);
    const expectedUnitPrice = number(item.expectedUnitPrice, `items.${index}.expectedUnitPrice`, 0, 9999999999.99);
    if (Math.abs(expectedUnitPrice * 100 - Math.round(expectedUnitPrice * 100)) > 0.000001) throw invalid(`items.${index}.expectedUnitPrice`, 'Đơn giá có tối đa hai chữ số thập phân.');
    return { productId, quantity, expectedUnitPrice };
  });
  return { operationKey, customerId: id(body.customerId, 'customerId'), items };
}

function operationKey(value) {
  const result = text(value, 'operationKey', 10, 100);
  if (!/^purchase-[1-9]\d{0,18}$/.test(result)) throw invalid('operationKey', 'operationKey không hợp lệ.');
  return result;
}

export function createApp({
  repository,
  config,
  pool,
  authOptions,
  productStockFulfillment,
  catalogWriteEngine,
}) {
  const internal = config ? createInternalClient(config, "catalog") : null;
  const stockFulfillment = productStockFulfillment ?? (pool && config ? createProductStockFulfillment(pool, {enabled:config.productFulfillmentEnabled === true, contextReader:(orderId,op)=>internal("order", "/internal/v1/product-orders/"+encodeURIComponent(orderId)+"/fulfillment-context/"+encodeURIComponent(op))}) : null);
  const requireStock = () => { if (!config.productFulfillmentEnabled || !stockFulfillment) throw new HttpError(409,"PRODUCT_FULFILLMENT_POLICY_REQUIRED","Fulfillment chưa được bật."); return stockFulfillment; };
  const standaloneAuth=authOptions??{publicKey:process.env.JWT_PUBLIC_KEY,issuer:process.env.JWT_ISSUER,audience:process.env.JWT_AUDIENCE,cookieName:process.env.AUTH_COOKIE_NAME||'cleanhome_access'};
  const portalAdmin=repository&&config&&authOptions===undefined?createPortalAdminAuth(config):undefined;
  const get = async (value) => {
    const service = await repository.get(id(value));
    if (!service) throw new HttpError(404, 'SERVICE_NOT_FOUND', 'Không tìm thấy dịch vụ đang cung cấp.');
    return reply(service);
  };

  const catalogHandler = repository && config ? createHttpApp({
    name: 'catalog', config, authenticate: createAuthenticator(config, 'catalog'),
    routes: [
      ...adminMutationRoutes('services',repository),
      { method: 'GET', path: '/api/v1/admin/services', auth: 'admin', handler: async ({ url }) => reply(await repository.listAdmin(adminListFilters(url, 'services'))) },
      { method: 'GET', path: '/api/v1/catalog/categories', handler: async () => reply(await repository.categories()) },
      { method: 'GET', path: '/api/v1/catalog/services', handler: async ({ url }) => {
        const query = url.searchParams.get('q');
        const category = url.searchParams.get('category');
        const group = url.searchParams.get('group');
        const cleaningType = url.searchParams.get('cleaningType');
        if (cleaningType && group && !['ve-sinh', 've-sinh-phong-tro', 've-sinh-nha-o'].includes(group)) throw invalid('cleaningType', 'Loại vệ sinh chỉ áp dụng cho nhóm dịch vụ vệ sinh.');
        return reply(await repository.list({
          ...pagination(url),
          q: query === null ? '' : text(query, 'q', 0, 120),
          category: category === null ? undefined : id(category, 'category'),
          group: group === null ? undefined : enumValue(group, 'group', serviceGroups),
          cleaningType: cleaningType === null ? undefined : enumValue(cleaningType, 'cleaningType', cleaningTypes),
        }));
      } },
      { method: 'GET', path: '/api/v1/catalog/services/:id', handler: ({ params }) => get(params.id) },
      { method: 'GET', path: '/api/v1/catalog/product-categories', handler: async () => reply(await repository.productCategories()) },
      { method: 'GET', path: '/api/v1/catalog/products', handler: async ({ url }) => {
        const query = url.searchParams.get('q');
        const category = url.searchParams.get('category');
        const serviceId = url.searchParams.get('serviceId');
        return reply(await repository.listProducts({
          ...pagination(url),
          q: query === null ? '' : text(query, 'q', 0, 120),
          category: category === null ? undefined : id(category, 'category'),
          serviceId: serviceId === null ? undefined : id(serviceId, 'serviceId'),
        }));
      } },
      { method: 'GET', path: '/api/v1/catalog/products/:id', handler: async ({ params }) => {
        const product = await repository.getProduct(id(params.id));
        if (!product) throw new HttpError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
        return reply(product);
      } },
      { method:'PUT', path:'/internal/v1/product-reservations/:operationKey/fulfillment-operations/:operationId', auth:'internal', callers:['order'], handler:async({params,body})=>{object(body,['productOrderId']);return reply(await requireStock().apply(operationKey(params.operationKey),fulfillmentOperationId(params.operationId),id(body.productOrderId)));} },
      { method:'GET', path:'/internal/v1/product-reservations/:operationKey/fulfillment-operations/:operationId', auth:'internal', callers:['order'], handler:async({params,url})=>reply(await requireStock().read(operationKey(params.operationKey),fulfillmentOperationId(params.operationId),id(url.searchParams.get('productOrderId')))) },
      { method: 'POST', path: '/internal/v1/product-reservations', auth: 'internal', callers: ['order'], handler: async ({ body }) =>
        reply(await repository.reserveProducts(reservationInput(body)), 201) },
      { method: 'GET', path: '/internal/v1/product-reservations/:operationKey', auth: 'internal', callers: ['order'], handler: async ({ params }) => {
        const result = await repository.getReservation(operationKey(params.operationKey));
        if (!result) throw new HttpError(404, 'RESERVATION_NOT_FOUND', 'Không tìm thấy giao dịch giữ tồn kho.');
        return reply(result);
      } },
      { method: 'POST', path: '/internal/v1/product-reservations/:operationKey/release', auth: 'internal', callers: ['order'], handler: async ({ params, body }) => {
        object(body);
        const key=operationKey(params.operationKey),orderId=key.slice('purchase-'.length);
        const context=await internal('order','/internal/v1/product-orders/'+orderId+'/stock-release-context');
        if(!context||context.productOrderId!==orderId||typeof context.managed!=='boolean')throw new HttpError(503,'PRODUCT_FULFILLMENT_CONTEXT_INVALID','Chưa xác minh được quyền giải phóng hàng.');
        if(context.managed)throw new HttpError(409,'PRODUCT_STOCK_COMMAND_REQUIRED','Đơn được quản lý bằng command; không giải phóng hàng qua luồng cũ.');
        return reply(await repository.releaseReservation(key));
      } },
      { method: 'GET', path: '/internal/v1/services/:id', auth: 'internal', callers: ['order'], handler: ({ params }) => get(params.id) },
    ],
  }) : null;
  const app = express();
  app.disable("x-powered-by");
  if (pool) { const products = createAdminProductRouter({ pool, authOptions: standaloneAuth, authenticate: portalAdmin, writeEngine: catalogWriteEngine }); app.use("/api/v1/admin", (req,res,next) => /^\/(?:products|product-categories|catalog-write-capabilities|catalog-write-operations)(?:\/|$)/.test(req.path) ? products(req,res,next) : next()); }
  if (catalogHandler) app.use((req, res) => catalogHandler(req, res));
  else app.use((_req, res) => res.status(404).json({ error: { code: "NOT_FOUND", message: "Không tìm thấy API." } }));
  return app;
}
