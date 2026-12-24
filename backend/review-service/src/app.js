import {adminMutationRoutes} from '../../shared/admin-routes.js';
import { createHttpApp, HttpError, reply } from '../../shared/http.js';
import { id, invalid, number, object, pagination, text } from '../../shared/validation.js';
import { createAuthenticator, createInternalClient } from '../../shared/service-client.js';
import { adminListFilters } from '../../shared/admin-list.js';
import { serviceReviewSummary } from './service-summary.js';

async function ownedOrders(request, customerId) {
  const orders = new Map();
  for (let page = 1; page <= 100; page += 1) {
    const result = await request('order', `/internal/v1/customers/${customerId}/orders?page=${page}&limit=100`);
    if (!result || !Array.isArray(result.items) || !Number.isInteger(result.total) || result.total < 0 || result.total > 10000
      || result.items.some((order) => String(order.customerId) !== customerId)) {
      throw new HttpError(503, 'INVALID_ORDER_RESPONSE', 'Không thể đọc danh sách đơn dịch vụ.');
    }
    for (const order of result.items) orders.set(String(order.id), order);
    if (page * 100 >= result.total) return [...orders.values()];
    if (!result.items.length) break;
  }
  throw new HttpError(503, 'CUSTOMER_HISTORY_TOO_LARGE', 'Lịch sử đơn chưa thể được xử lý trong một yêu cầu.');
}

export function createApp({ repository, config }) {
  const request = createInternalClient(config, 'review');
  return createHttpApp({
    name: 'review', config, authenticate: createAuthenticator(config, 'review'),
    routes: [
      ...adminMutationRoutes('reviews',repository),
      { method: 'GET', path: '/api/v1/admin/reviews', auth: 'admin', handler: async ({ url }) => reply(await repository.listAdmin(adminListFilters(url, 'reviews'))) },
      { method: 'GET', path: '/api/v1/reviews/service-summary', handler: async ({ url }) =>
        reply(await serviceReviewSummary(request, repository, id(url.searchParams.get('serviceId'), 'serviceId'))) },
      { method: 'GET', path: '/api/v1/reviews/product-summary', handler: async ({ url }) =>
        reply(await repository.productSummary(id(url.searchParams.get('productId'), 'productId'))) },
      { method: 'GET', path: '/api/v1/product-orders/:id/reviews', auth: 'customer', handler: async ({ principal, params }) => {
        const orderId = id(params.id);
        const order = await request('order', `/internal/v1/product-orders/${orderId}?customerId=${principal.sub}`);
        if (!order || String(order.id) !== orderId || String(order.customerId) !== principal.sub) {
          throw new HttpError(503, 'INVALID_ORDER_RESPONSE', 'Không thể xác minh đơn mua sản phẩm.');
        }
        return reply({ items: await repository.listProductOrderReviews(orderId, principal.sub) });
      } },
      { method: 'POST', path: '/api/v1/product-orders/:id/reviews', auth: 'customer', handler: async ({ principal, params, body }) => {
        object(body, ['productId', 'rating', 'comment']);
        const productId = id(body.productId, 'productId');
        const rating = number(body.rating, 'rating', 1, 5);
        if (!Number.isInteger(rating)) throw invalid('rating', 'Điểm đánh giá phải là số nguyên từ 1 đến 5.');
        const comment = text(body.comment, 'comment', 1, 2000);
        const orderId = id(params.id);
        const order = await request('order', `/internal/v1/product-orders/${orderId}?customerId=${principal.sub}`);
        if (!order || String(order.id) !== orderId || String(order.customerId) !== principal.sub) {
          throw new HttpError(503, 'INVALID_ORDER_RESPONSE', 'Không thể xác minh đơn mua sản phẩm.');
        }
        const completed = order.status === 'completed' || order.fulfillment?.status === 'completed';
        if (!completed) throw new HttpError(422, 'ORDER_NOT_COMPLETED', 'Chỉ đánh giá được đơn sản phẩm đã hoàn thành.');
        const hasProduct = Array.isArray(order.items) && order.items.some((item) => String(item.productId) === productId);
        if (!hasProduct) throw new HttpError(422, 'PRODUCT_NOT_IN_ORDER', 'Sản phẩm không thuộc đơn mua này.');
        return reply(await repository.createProductReview({ orderId, productId, customerId: principal.sub, rating, comment }), 201);
      } },
      { method: 'GET', path: '/api/v1/reviews', auth: 'customer', handler: async ({ principal, url }) =>
        reply(await repository.list(await ownedOrders(request, principal.sub), pagination(url))) },
      { method: 'POST', path: '/api/v1/orders/:id/reviews', auth: 'customer', handler: async ({ principal, params, body }) => {
        object(body, ['rating', 'comment']);
        const rating = number(body.rating, 'rating', 1, 5);
        if (!Number.isInteger(rating)) throw invalid('rating', 'Điểm đánh giá phải là số nguyên từ 1 đến 5.');
        const comment = text(body.comment, 'comment', 1, 2000);
        const bookingId = id(params.id);
        const order = await request('order', `/internal/v1/orders/${bookingId}?customerId=${principal.sub}`);
        if (!order || String(order.id) !== bookingId || String(order.customerId) !== principal.sub) {
          throw new HttpError(503, 'INVALID_ORDER_RESPONSE', 'Không thể xác minh đơn dịch vụ.');
        }
        if (order.status !== 'completed') throw new HttpError(422, 'ORDER_NOT_COMPLETED', 'Chỉ đánh giá được đơn đã hoàn thành.');
        if (!order.staffId) throw new HttpError(422, 'ASSIGNMENT_REQUIRED', 'Đơn chưa có nhân viên được phân công để nhận đánh giá.');
        id(order.staffId, 'staffId');
        return reply(await repository.create(order, { rating, comment }), 201);
      } },
    ],
  });
}
