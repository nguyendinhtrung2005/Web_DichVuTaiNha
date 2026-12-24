import {createProductFulfillmentCoordinator} from './product-fulfillment-coordinator.js';
import {createProductDeliveryRepository} from './product-delivery-repository.js';
import {createProductDeliveryRoutes} from './product-delivery-routes.js';
import {createProductDeliveryStaffAuthenticator} from './product-delivery-auth.js';
import {operationId as fulfillmentOperationId} from '../../payment-service/src/payment-v2-domain.js';
import { createApp as createStaffApp } from "./app.staff.js";
import { createHttpApp, HttpError, reply } from '../../shared/http.js';
import { enumValue, id, invalid, number, object, pagination, phone, text } from '../../shared/validation.js';
import { createAuthenticator, createInternalClient } from '../../shared/service-client.js';
import { customerOrderQuery } from './customer-order-query.js';
import { replacementInput } from './staffing-changes.js';
import { rescheduleInput } from './staffing-reschedule.js';
import { cancellationRequestInput, cancellationDecisionInput } from './service-cancellation.js';

function confirmedPrice(value, field) {
  const price = number(value, field, 0, 9999999999.99);
  if (Math.abs(price * 100 - Math.round(price * 100)) > 0.000001) throw invalid(field, 'ÄÆ¡n giÃ¡ cÃ³ tá»‘i Ä‘a hai chá»¯ sá»‘ tháº­p phÃ¢n.');
  return price;
}

export function validateCustomerStart(scheduledAt) {
  const date = new Date(Date.parse(scheduledAt) + 7 * 3600000);
  const minutes = date.getUTCHours() * 60 + date.getUTCMinutes();
  if (Date.parse(scheduledAt) <= Date.now() || !Number.isFinite(minutes) || date.getUTCSeconds() !== 0 || date.getUTCMilliseconds() !== 0
    || minutes % 30 !== 0 || !((minutes >= 420 && minutes <= 630) || (minutes >= 780 && minutes <= 960))) {
    throw invalid('scheduledAt', 'Chá»n giá» tÆ°Æ¡ng lai trong 07:00â€“10:30 hoáº·c 13:00â€“16:00, má»—i 30 phÃºt (giá» Viá»‡t Nam).');
  }
}

function reportDateBoundary(value, field, endExclusive = false) {
  if (value === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1000 || Number(value.slice(0, 4)) > 9998) {
    throw invalid(field, 'NgÃ y pháº£i theo Ä‘á»‹nh dáº¡ng YYYY-MM-DD.');
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw invalid(field, 'NgÃ y khÃ´ng há»£p lá»‡.');
  }
  if (endExclusive) date.setUTCDate(date.getUTCDate() + 1);
  const day = date.toISOString().slice(0, 10);
  return new Date(`${day}T00:00:00+07:00`).toISOString();
}

function staffJobQuery(url) {
  const allowed = ['from', 'to', 'status', 'page', 'pageSize', 'q', 'sort'];
  for (const name of url.searchParams.keys()) if (!allowed.includes(name)) throw invalid(name, 'Tham sá»‘ cÃ´ng viá»‡c khÃ´ng Ä‘Æ°á»£c há»— trá»£.');
  for (const name of allowed) if (url.searchParams.getAll(name).length > 1) throw invalid(name, 'KhÃ´ng Ä‘Æ°á»£c láº·p tham sá»‘ cÃ´ng viá»‡c.');
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  if (from && to && from > to) throw invalid('to', 'NgÃ y káº¿t thÃºc pháº£i tá»« ngÃ y báº¯t Ä‘áº§u trá»Ÿ Ä‘i.');
  const parsePage = (name, fallback, max) => {
    const raw = url.searchParams.get(name);
    if (raw === null) return fallback;
    if (!/^[1-9]\d*$/.test(raw) || Number(raw) > max) throw invalid(name, name + ' khÃ´ng há»£p lá»‡.');
    return Number(raw);
  };
  const status = url.searchParams.get('status');
  if (status) enumValue(status, 'status', ['pending', 'confirmed', 'in_progress', 'completed', 'cancelled', 'waiting', 'accepted', 'done']);
  const fromBoundary = reportDateBoundary(from, 'from');
  const toBoundary = reportDateBoundary(to, 'to', true);
  return {
    fromUtc: fromBoundary?.slice(0, 19).replace('T', ' '),
    toUtc: toBoundary?.slice(0, 19).replace('T', ' '),
    status: status || undefined,
    page: parsePage('page', 1, 100000),
    pageSize: parsePage('pageSize', 20, 100),
    q: url.searchParams.has('q') ? text(url.searchParams.get('q'), 'q', 0, 120) : '',
    sort: url.searchParams.has('sort') ? enumValue(url.searchParams.get('sort'), 'sort', ['schedule-asc', 'schedule-desc']) : 'schedule-asc',
  };
}

const assignmentStatuses = {
  ASSIGNED: 'waiting', ACCEPTED: 'accepted', IN_PROGRESS: 'in_progress', COMPLETED: 'done', DONE: 'done',
};

function staffJobDto(order, jobStatus) {
  return {
    id: order.id, code: order.code, serviceId: order.serviceId, serviceName: order.serviceName,
    unit: order.unit, quantity: order.quantity,
    contact: { name: order.contact.name, phone: order.contact.phone, address: order.contact.address },
    scheduledAt: order.scheduledAt, durationMinutes: order.durationMinutes,
    specialRequest: order.specialRequest, orderStatus: order.status, jobStatus,
    cancelPending: order.cancelRequest?.status === 'pending',
    history: order.history.map((entry) => ({
      at: entry.at, label: entry.label, by: entry.by === 'KhÃ¡ch hÃ ng' ? 'KhÃ¡ch hÃ ng' : 'CleanHome',
    })),
    createdAt: order.createdAt,
  };
}

function createInput(body) {
  object(body, ['serviceId', 'quantity', 'contact', 'scheduledAt', 'specialRequest'], ['requestKey', 'expectedUnitPrice']);
  const requestKey = body.requestKey === undefined ? undefined : text(body.requestKey, 'requestKey', 36, 36).toLowerCase();
  if (requestKey && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestKey)) {
    throw invalid('requestKey', 'MÃ£ yÃªu cáº§u khÃ´ng há»£p lá»‡.');
  }
  object(body.contact, ['name', 'phone', 'address', 'houseType', 'hasPets'], ['area', 'rooms', 'floors', 'region']);
  const quantity = number(body.quantity, 'quantity', 0.01, 100000);
  if (Math.abs(quantity * 100 - Math.round(quantity * 100)) > 0.000001) throw invalid('quantity', 'Sá»‘ lÆ°á»£ng cÃ³ tá»‘i Ä‘a hai chá»¯ sá»‘ tháº­p phÃ¢n.');
  if (typeof body.contact.hasPets !== 'boolean') throw invalid('contact.hasPets', 'Vui lÃ²ng xÃ¡c nháº­n thÃ´ng tin váº­t nuÃ´i.');
  const contact = {
    name: text(body.contact.name, 'contact.name', 2, 100), phone: phone(body.contact.phone),
    address: text(body.contact.address, 'contact.address', 5, 2000),
    houseType: enumValue(body.contact.houseType, 'contact.houseType', ['can-ho', 'nha-pho', 'biet-thu', 'van-phong', 'phong-tro']),
    hasPets: body.contact.hasPets,
    ...(body.contact.region === undefined ? {} : { region: text(body.contact.region, 'contact.region', 2, 180) }),
  };
  for (const field of ['area', 'rooms', 'floors']) {
    if (body.contact[field] !== undefined) {
      contact[field] = number(body.contact[field], `contact.${field}`, field === 'area' ? 0.01 : 1, field === 'area' ? 1000000 : 1000);
      if (field !== 'area' && !Number.isInteger(contact[field])) throw invalid(`contact.${field}`, 'Sá»‘ phÃ²ng/táº§ng pháº£i lÃ  sá»‘ nguyÃªn.');
    }
  }
  const scheduledAt = text(body.scheduledAt, 'scheduledAt', 20, 40);
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/i.exec(scheduledAt);
  const scheduled = Date.parse(scheduledAt);
  const calendar = parts ? new Date(Date.UTC(...[Number(parts[1]), Number(parts[2]) - 1, ...parts.slice(3, 7).map(Number)])) : null;
  if (!parts || !Number.isFinite(scheduled)
    || calendar.getUTCFullYear() !== Number(parts[1]) || calendar.getUTCMonth() + 1 !== Number(parts[2])
    || calendar.getUTCDate() !== Number(parts[3]) || calendar.getUTCHours() !== Number(parts[4])
    || calendar.getUTCMinutes() !== Number(parts[5]) || calendar.getUTCSeconds() !== Number(parts[6])) {
    throw invalid('scheduledAt', 'Chá»n thá»i gian thá»±c hiá»‡n trong tÆ°Æ¡ng lai, cÃ³ mÃºi giá».');
  }
  return {
    ...(requestKey ? { requestKey } : {}),
    ...(body.expectedUnitPrice === undefined ? {} : { expectedUnitPrice: confirmedPrice(body.expectedUnitPrice, 'expectedUnitPrice') }),
    serviceId: id(body.serviceId, 'serviceId'), quantity, contact,
    scheduledAt: new Date(scheduled).toISOString(), specialRequest: text(body.specialRequest, 'specialRequest', 0, 2000),
  };
}

function adminBookingQuery(url) {
  const allowed = ['page', 'limit', 'status', 'decisionState', 'branchId', 'from', 'to', 'reason'];
  for (const name of url.searchParams.keys()) {
    if (!allowed.includes(name)) throw invalid(name, 'Tham sá»‘ Ä‘Æ¡n dá»‹ch vá»¥ khÃ´ng Ä‘Æ°á»£c há»— trá»£.');
  }
  for (const name of allowed) if (url.searchParams.getAll(name).length > 1) throw invalid(name, `KhÃ´ng Ä‘Æ°á»£c láº·p tham sá»‘ ${name}.`);
  const parsedPage = pagination(url);
  const status = url.searchParams.get('status');
  if (status) enumValue(status, 'status', ['pending', 'confirmed', 'in_progress', 'completed', 'cancelled']);
  const decisionState = url.searchParams.get('decisionState');
  if (decisionState) enumValue(decisionState, 'decisionState', [
    'LEGACY', 'AUTO_CONFIRMED', 'NEEDS_DISPATCH', 'NEEDS_ADMIN', 'ADMIN_CONFIRMED', 'ADMIN_REJECTED', 'ADMIN_CANCELLED',
  ]);
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  if (from && to && from > to) throw invalid('to', 'NgÃ y káº¿t thÃºc pháº£i tá»« ngÃ y báº¯t Ä‘áº§u trá»Ÿ Ä‘i.');
  return {
    page: parsedPage.page,
    limit: url.searchParams.has('limit') ? parsedPage.limit : 50,
    status: status?.toUpperCase(),
    decisionState,
    branchId: url.searchParams.has('branchId') ? id(url.searchParams.get('branchId'), 'branchId') : undefined,
    fromUtc: reportDateBoundary(from, 'from'),
    toUtc: reportDateBoundary(to, 'to', true),
    reason: url.searchParams.has('reason') ? text(url.searchParams.get('reason'), 'reason', 1, 120) : undefined,
  };
}

function adminMutationInput(body) {
  object(body, ['action', 'reason'], ['branchId', 'employeeId', 'scheduledAt', 'durationMinutes', 'name', 'address', 'phone', 'region', 'specialRequest', 'approve', 'operationId', 'expectedStatus']);
  const action = enumValue(body.action, 'action', ['assign', 'confirm', 'needs-dispatch', 'needs-admin', 'set-branch', 'update', 'reschedule', 'reject', 'cancel', 'resolve-cancellation']);
  const input = { action, reason: text(body.reason, 'reason', 3, 1000) };
  if (body.operationId !== undefined) {
    input.operationId = text(body.operationId, 'operationId', 36, 36).toLowerCase();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(input.operationId)) throw invalid('operationId', 'MÃ£ thao tÃ¡c khÃ´ng há»£p lá»‡.');
  }
  if (body.expectedStatus !== undefined) input.expectedStatus = enumValue(body.expectedStatus, 'expectedStatus', ['pending', 'confirmed', 'in_progress', 'completed', 'cancelled']);
  if (body.branchId !== undefined) input.branchId = id(body.branchId, 'branchId');
  if (body.employeeId !== undefined) input.employeeId = id(body.employeeId, 'employeeId');
  if (body.scheduledAt !== undefined) {
    const scheduledAt = text(body.scheduledAt, 'scheduledAt', 20, 40);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/i.test(scheduledAt)
      || !Number.isFinite(Date.parse(scheduledAt))) throw invalid('scheduledAt', 'Lá»‹ch pháº£i há»£p lá»‡ vÃ  cÃ³ mÃºi giá».');
    input.scheduledAt = new Date(scheduledAt).toISOString();
  }
  if (body.durationMinutes !== undefined) {
    const duration = number(body.durationMinutes, 'durationMinutes', 1, 2147483647);
    if (!Number.isInteger(duration)) throw invalid('durationMinutes', 'Thá»i lÆ°á»£ng pháº£i lÃ  sá»‘ nguyÃªn.');
    input.durationMinutes = duration;
  }
  if (['assign', 'confirm'].includes(action) && !input.employeeId) throw invalid('employeeId', 'Cáº§n chá»n nhÃ¢n viÃªn Ä‘á»ƒ xÃ¡c nháº­n phÃ¢n cÃ´ng.');
  if (action === 'set-branch' && !input.branchId) throw invalid('branchId', 'Cáº§n chá»n chi nhÃ¡nh.');
  if (action === 'reschedule' && !input.scheduledAt) throw invalid('scheduledAt', 'Cáº§n cung cáº¥p lá»‹ch má»›i.');
  if (body.name !== undefined) input.name = text(body.name, 'name', 1, 120);
  if (body.address !== undefined) input.address = text(body.address, 'address', 5, 2000);
  if (body.phone !== undefined) input.phone = phone(body.phone);
  if (body.region !== undefined) input.region = text(body.region, 'region', 0, 160);
  if (body.specialRequest !== undefined) input.specialRequest = text(body.specialRequest, 'specialRequest', 0, 2000);
  if (action === 'update' && !['name', 'address', 'phone', 'region', 'specialRequest'].some((field) => input[field] !== undefined)) {
    throw invalid('body', 'Cáº§n cung cáº¥p thÃ´ng tin muá»‘n cáº­p nháº­t.');
  }
  if (action === 'resolve-cancellation') {
    if (typeof body.approve !== 'boolean') throw invalid('approve', 'Quyáº¿t Ä‘á»‹nh há»§y pháº£i lÃ  true hoáº·c false.');
    input.approve = body.approve;
  }
  return input;
}

export function createProductInput(body) {
  object(body, ['requestKey', 'items', 'contact'], ['paymentMethod', 'paymentFlow']);
  const requestKey = text(body.requestKey, 'requestKey', 36, 36).toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestKey)) {
    throw invalid('requestKey', 'MÃ£ yÃªu cáº§u khÃ´ng há»£p lá»‡.');
  }
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) throw invalid('items', 'ÄÆ¡n cáº§n tá»« 1 Ä‘áº¿n 50 sáº£n pháº©m.');
  const seen = new Set();
  const items = body.items.map((item, index) => {
    object(item, ['productId', 'quantity'], ['expectedUnitPrice']);
    const productId = id(item.productId, `items.${index}.productId`);
    const quantity = number(item.quantity, `items.${index}.quantity`, 1, 999);
    if (!Number.isInteger(quantity)) throw invalid(`items.${index}.quantity`, 'Sá»‘ lÆ°á»£ng pháº£i lÃ  sá»‘ nguyÃªn.');
    if (seen.has(productId)) throw invalid('items', 'KhÃ´ng Ä‘Æ°á»£c láº·p sáº£n pháº©m trong Ä‘Æ¡n.');
    seen.add(productId);
    return { productId, quantity, ...(item.expectedUnitPrice === undefined ? {} : { expectedUnitPrice: confirmedPrice(item.expectedUnitPrice, `items.${index}.expectedUnitPrice`) }) };
  });
  object(body.contact, ['name', 'phone'], ['address', 'note']);
  const contact = {
    name: text(body.contact.name, 'contact.name', 2, 100),
    phone: phone(body.contact.phone),
    ...(body.contact.address === undefined ? {} : { address: text(body.contact.address, 'contact.address', 5, 2000) }),
    ...(body.contact.note === undefined ? {} : { note: text(body.contact.note, 'contact.note', 0, 1000) }),
  };
  if(body.paymentFlow!==undefined&&body.paymentFlow!=='ledger_v2')throw invalid('paymentFlow','Luá»“ng thanh toÃ¡n khÃ´ng há»£p lá»‡.');
  return { requestKey, items, contact, ...(body.paymentMethod === undefined ? {} : { paymentMethod: enumValue(body.paymentMethod, 'paymentMethod', body.paymentFlow==='ledger_v2'?['cash','transfer','vnpay']:['cash','transfer']) }),...(body.paymentFlow?{paymentFlow:body.paymentFlow}:{}) };
}

export async function reconcileProductPurchase({ order, repository, request, operationConnection }) {
  if (order.status !== 'processing') return reply(order);
  if (!operationConnection && repository.withProductOrderOperation) {
    try {
      return await repository.withProductOrderOperation(order.customerId, order.id, (connection) =>
        reconcileProductPurchase({ order, repository, request, operationConnection: connection }));
    } catch (error) {
      // The operation helper has already released/destroyed its connection.
      // Read the current durable outcome without retrying any mutation.
      const current = await repository.getProductOrder(order.customerId, order.id);
      if (current?.status === 'pending' || current?.status === 'failed') return reply(current);
      if (current?.status === 'processing') return reply(current, 202);
      throw error;
    }
  }
  if (operationConnection) {
    const current = await repository.getProductOrder(order.customerId, order.id, operationConnection);
    if (!current) throw new HttpError(404, 'PRODUCT_ORDER_NOT_FOUND', 'KhÃ´ng tÃ¬m tháº¥y Ä‘Æ¡n mua sáº£n pháº©m.');
    if (current.status !== 'processing') return reply(current);
    order = current;
  }
  const operationKey = 'purchase-' + order.id;
  const unavailable = (error) => error instanceof HttpError ? error
    : new HttpError(503, 'PRODUCT_ORDER_UNCONFIRMED', 'ChÆ°a thá»ƒ xÃ¡c minh káº¿t quáº£ Ä‘Æ¡n sáº£n pháº©m. Vui lÃ²ng kiá»ƒm tra láº¡i cÃ¹ng mÃ£ Ä‘Æ¡n.');
  const recover = async (error) => {
    if(operationConnection && error?.code==='PRODUCT_ORDER_OUTCOME_UNKNOWN')throw error;
    let current;
    try { current = await repository.getProductOrder(order.customerId, order.id, operationConnection); }
    catch { throw unavailable(error); }
    if (current?.status === 'pending' || current?.status === 'failed') return reply(current);
    if (current?.status === 'processing') return reply(current, 202);
    throw unavailable(error);
  };
  const finish = async (reservation) => {
    if (!reservation || reservation.operationKey !== operationKey || String(reservation.customerId) !== order.customerId
      || !['reserved', 'released'].includes(reservation.status)) {
      throw new HttpError(503, 'INVALID_RESERVATION_RESPONSE', 'Dá»‹ch vá»¥ tá»“n kho tráº£ káº¿t quáº£ khÃ´ng há»£p lá»‡.');
    }
    if (reservation.status === 'released') {
      return reply(await repository.failProductOrder(order.customerId, order.id, 'RESERVATION_RELEASED', operationConnection));
    }
    return reply(await repository.completeProductOrder(order.customerId, order.id, reservation, operationConnection));
  };
  let reservationKnown = false;
  try {
    let reservation;
    try { reservation = await request('catalog', '/internal/v1/product-reservations/' + operationKey); }
    catch (error) {
      if (!(error instanceof HttpError) || error.status !== 404) throw error;
      if (order.items.some((item) => item.expectedUnitPrice === undefined)) {
        throw new HttpError(400, 'PRICE_CONFIRMATION_REQUIRED', 'Cáº§n xem giÃ¡ hiá»‡n táº¡i vÃ  xÃ¡c nháº­n yÃªu cáº§u mua má»›i.');
      }
      reservation = await request('catalog', '/internal/v1/product-reservations', {
        method: 'POST',
        body: { operationKey, customerId: order.customerId, items: order.items.map((item) => ({ productId: item.productId, quantity: item.quantity, expectedUnitPrice: item.expectedUnitPrice })) },
      });
    }
    reservationKnown = true;
    return await finish(reservation);
  } catch (error) {
    if (!reservationKnown && error instanceof HttpError && [400, 409, 422].includes(error.status)) {
      // Another request may have committed the same operation meanwhile. Verify
      // current facts before marking a durable journal FAILED.
      let current;
      try { current = await repository.getProductOrder(order.customerId, order.id, operationConnection); }
      catch { return recover(error); }
      if (current?.status !== 'processing') return current ? reply(current) : recover(error);
      try {
        const reservation = await request('catalog', '/internal/v1/product-reservations/' + operationKey);
        return await finish(reservation);
      } catch (knownError) {
        if (knownError instanceof HttpError && knownError.status === 404) {
          try { return reply(await repository.failProductOrder(order.customerId, order.id, error.code, operationConnection)); }
          catch (writeError) { return recover(writeError); }
        }
        return recover(knownError);
      }
    }
    // No reservation release on an HTTP/commit timeout: a successful transaction
    // could already exist. Explicit retry reads the same operation key.
    return recover(error);
  }
}

function createPortalApp({ repository, config, productDelivery = repository.productDelivery, authenticateProductDeliveryStaff }) {
  const request = createInternalClient(config, 'order');
  const facadeAuthenticate = createAuthenticator(config, 'order');
  const nativeDeliveryAuthenticate = authenticateProductDeliveryStaff ?? createProductDeliveryStaffAuthenticator();
  const authenticate = (req, role) => role === 'native-staff' ? nativeDeliveryAuthenticate(req) : facadeAuthenticate(req, role);
  const delivery = productDelivery ?? createProductDeliveryRepository(null);
  const fulfillment = createProductFulfillmentCoordinator({store:repository.productFulfillment,request,enabled:config.productFulfillmentEnabled === true,holdAfterPrepare:config.productFulfillmentHoldAfterPrepare === true});
  const withFulfillment = async (order,admin=false) => { if(order&&repository.productDelivery)order={...order,delivery:await repository.productDelivery.customerProjection(order.id)}; if(!order || !config.productFulfillmentEnabled)return order; if(!repository.productFulfillment)throw new HttpError(503,'PRODUCT_FULFILLMENT_SCHEMA_NOT_READY','Fulfillment chÆ°a sáºµn sÃ ng.');const projection=await repository.productFulfillment.read(order.id,{admin});return{...order,fulfillment:projection,...(admin?{capabilities:{...order.capabilities,statusMutation:Boolean(projection?.capabilities?.deliver||projection?.capabilities?.cancel),reason:!projection?'ÄÆ¡n chÆ°a cÃ³ há»“ sÆ¡ giao hÃ ng Ä‘Æ°á»£c xÃ¡c minh; cáº§n quáº£n trá»‹ viÃªn kiá»ƒm tra.':projection.recoveryPending?'ÄÆ¡n cÃ³ thao tÃ¡c Ä‘ang chá» Ä‘á»‘i chiáº¿u; tiáº¿p tá»¥c cÃ¹ng mÃ£.':projection.status!=='pending'?'Giao hÃ ng Ä‘Ã£ káº¿t thÃºc. KhÃ´ng táº¡o thÃªm thao tÃ¡c giao/há»§y.':!projection.capabilities?.deliver&&!projection.capabilities?.cancel?'Cáº§n khoáº£n thu há»£p lá»‡ Ä‘á»ƒ giao hoáº·c chá»©ng minh chÆ°a thu tiá»n Ä‘á»ƒ há»§y.':undefined}}:{})};};
  const staffingReply = data => reply({ ...data, capabilities: { reschedule: config.staffingRescheduleEnabled === true } });
  const enrich = async (order, { forceAssignment = false } = {}) => {
    if (!order || (order.status === 'pending' && !forceAssignment) || order.status === 'cancelled') return order;
    const assignment = await request('staff', `/internal/v1/bookings/${order.id}/assignment`);
    if (!assignment) return order;
    if (!assignmentStatuses[assignment.status]) throw new HttpError(503, 'UNSUPPORTED_ASSIGNMENT_STATUS', 'Tráº¡ng thÃ¡i phÃ¢n cÃ´ng chÆ°a Ä‘Æ°á»£c há»— trá»£.');
    return { ...order, staffId: id(assignment.employeeId, 'employeeId'), jobStatus: assignmentStatuses[assignment.status] };
  };
  const get = async (customerId, bookingId, options) => {
    const order = await repository.get(customerId, bookingId);
    if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'KhÃ´ng tÃ¬m tháº¥y Ä‘Æ¡n dá»‹ch vá»¥.');
    return enrich(order, options);
  };
  const reconcileProductOrder = async (order) => {const result=await reconcileProductPurchase({ order, repository, request });return reply(await withFulfillment(result.data),result.status);};
  return createHttpApp({
    name: 'order', config, authenticate,
    routes: [
      ...createProductDeliveryRoutes(delivery,request),
      { method: 'GET', path: '/api/v1/admin/product-orders', auth: 'admin', handler: async ({ url }) => {
        const allowed = ['page', 'pageSize', 'search', 'status'];
        for (const name of url.searchParams.keys()) if (!allowed.includes(name) || url.searchParams.getAll(name).length !== 1) throw invalid(name, 'Tham sá»‘ khÃ´ng há»£p lá»‡.');
        const integer = (name, fallback, max) => {
          const raw = url.searchParams.get(name);
          if (raw === null) return fallback;
          if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) > max) throw invalid(name, 'PhÃ¢n trang khÃ´ng há»£p lá»‡.');
          return Number(raw);
        };
        const status = url.searchParams.get('status');
        if (status) enumValue(status, 'status', ['PROCESSING', 'PENDING', 'FAILED']);
        const page=await repository.listAdminProductOrders({ page: integer('page', 1, 100000), pageSize: integer('pageSize', 12, 50), search: text(url.searchParams.get('search') ?? '', 'search', 0, 100), status: status || undefined });
        return reply({...page,items:await Promise.all(page.items.map(order=>withFulfillment(order,true)))});
      } },
      { method: 'GET', path: '/api/v1/admin/product-orders/:id', auth: 'admin', handler: async ({ params }) => {
        const order = await repository.getAdminProductOrder(id(params.id));
        if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'KhÃ´ng tÃ¬m tháº¥y Ä‘Æ¡n mua sáº£n pháº©m.');
        return reply(await withFulfillment(order,true));
      } },
      { method:'PATCH',path:'/api/v1/admin/product-orders/:id/status',auth:'admin',handler:async({principal,params,body})=>{const r=await fulfillment.execute(id(params.id),principal.sub,body);return reply(r,r.state==='PENDING'?202:200)} },
      { method:'GET',path:'/api/v1/admin/product-orders/:id/fulfillment-operations/:operationId',auth:'admin',handler:async({principal,params})=>reply(await fulfillment.inspect(id(params.id),principal.sub,fulfillmentOperationId(params.operationId))) },
      { method:'POST',path:'/api/v1/admin/product-orders/:id/fulfillment-operations/:operationId/recover',auth:'admin',handler:async({principal,params,body})=>{object(body);const r=await fulfillment.recover(id(params.id),principal.sub,fulfillmentOperationId(params.operationId));return reply(r,r.state==='PENDING'?202:200)} },
      { method:'GET',path:'/internal/v1/product-orders/:id/stock-release-context',auth:'internal',callers:['catalog'],handler:async({params})=>{if(!repository.productFulfillment)throw new HttpError(503,'PRODUCT_FULFILLMENT_SCHEMA_NOT_READY','ChÆ°a xÃ¡c minh Ä‘Æ°á»£c quyá»n giáº£i phÃ³ng hÃ ng.');return reply(await repository.productFulfillment.legacyReleaseContext(id(params.id)));} },
      { method:'GET',path:'/internal/v1/product-orders/:id/fulfillment-context/:operationId',auth:'internal',callers:['catalog'],handler:async({params})=>{if(!config.productFulfillmentEnabled||!repository.productFulfillment)throw new HttpError(409,'PRODUCT_FULFILLMENT_POLICY_REQUIRED','Fulfillment chÆ°a Ä‘Æ°á»£c báº­t.');return reply(await repository.productFulfillment.trustedContext(id(params.id),fulfillmentOperationId(params.operationId)));} },
      { method: 'GET', path: '/api/v1/orders/:id/cancellation', auth: 'customer', handler: async ({principal,params}) => {
        if (!config.serviceCancellationEnabled) throw new HttpError(503, 'SERVICE_CANCELLATION_DISABLED', 'Quy trÃ¬nh há»§y má»›i chÆ°a Ä‘Æ°á»£c báº­t á»Ÿ mÃ´i trÆ°á»ng nÃ y.');
        return reply({...await repository.getCancellationContext(id(params.id), principal.sub, 'CUSTOMER'), enabled:true});
      } },
      { method: 'POST', path: '/api/v1/orders/:id/cancellations', auth: 'customer', handler: async ({principal,params,body}) => {
        if (!config.serviceCancellationEnabled) throw new HttpError(503, 'SERVICE_CANCELLATION_DISABLED', 'Quy trÃ¬nh há»§y má»›i chÆ°a Ä‘Æ°á»£c báº­t á»Ÿ mÃ´i trÆ°á»ng nÃ y.');
        return reply(await repository.requestServiceCancellation(id(params.id), principal.sub, cancellationRequestInput(body)), 201);
      } },
      { method: 'GET', path: '/api/v1/admin/orders/:id/cancellation', auth: 'admin', handler: async ({principal,params}) => {
        if (!config.serviceCancellationEnabled) throw new HttpError(503, 'SERVICE_CANCELLATION_DISABLED', 'Quy trÃ¬nh há»§y má»›i chÆ°a Ä‘Æ°á»£c báº­t á»Ÿ mÃ´i trÆ°á»ng nÃ y.');
        return reply({...await repository.getCancellationContext(id(params.id), principal.sub, 'ADMIN'), enabled:true});
      } },
      { method: 'POST', path: '/api/v1/admin/orders/:id/cancellation-decisions', auth: 'admin', handler: async ({principal,params,body}) => {
        if (!config.serviceCancellationEnabled) throw new HttpError(503, 'SERVICE_CANCELLATION_DISABLED', 'Quy trÃ¬nh há»§y má»›i chÆ°a Ä‘Æ°á»£c báº­t á»Ÿ mÃ´i trÆ°á»ng nÃ y.');
        return reply(await repository.decideServiceCancellation(id(params.id), principal.sub, cancellationDecisionInput(body)));
      } },
      { method: 'GET', path: '/api/v1/admin/orders/:id/staffing', auth: 'admin', handler: async ({params}) => {
        if (!config.staffingV1Enabled) throw new HttpError(503, 'STAFFING_FEATURE_DISABLED', 'Chá»©c nÄƒng chá»‘t Ä‘á»™i thá»±c hiá»‡n chÆ°a Ä‘Æ°á»£c báº­t.');
        const data = await repository.getStaffingPlan(id(params.id)); if (!data) throw new HttpError(404, 'ORDER_NOT_FOUND', 'KhÃ´ng tÃ¬m tháº¥y Ä‘Æ¡n.'); return staffingReply(data);
      } },
      { method: 'PUT', path: '/api/v1/admin/orders/:id/staffing', auth: 'admin', handler: async ({principal,params,body}) => {
        if (!config.staffingV1Enabled) throw new HttpError(503, 'STAFFING_FEATURE_DISABLED', 'Chá»©c nÄƒng chá»‘t Ä‘á»™i thá»±c hiá»‡n chÆ°a Ä‘Æ°á»£c báº­t.');
        object(body, ['requiredStaffCount','employeeIds','reason','operationId']);
        if (!Number.isSafeInteger(body.requiredStaffCount) || body.requiredStaffCount<1 || body.requiredStaffCount>20 || !Array.isArray(body.employeeIds) || body.employeeIds.length!==body.requiredStaffCount) throw invalid('employeeIds', 'Cáº§n chá»n Ä‘Ãºng sá»‘ nhÃ¢n viÃªn báº¯t buá»™c (1â€“20).');
        const employeeIds=body.employeeIds.map(value=>id(value,'employeeIds')); if (new Set(employeeIds).size!==employeeIds.length) throw invalid('employeeIds', 'KhÃ´ng chá»n trÃ¹ng nhÃ¢n viÃªn.');
        const operationId=text(body.operationId,'operationId',36,36).toLowerCase(); if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(operationId)) throw invalid('operationId','MÃ£ yÃªu cáº§u khÃ´ng há»£p lá»‡.');
        return staffingReply(await repository.putStaffingPlan(id(params.id),principal.sub,{requiredStaffCount:body.requiredStaffCount,employeeIds,operationId,reason:text(body.reason,'reason',3,1000)}));
      } },
      { method: 'POST', path: '/api/v1/admin/orders/:id/staffing/replacements', auth: 'admin', handler: async ({principal,params,body}) => {
        if (!config.staffingV1Enabled) throw new HttpError(503, 'STAFFING_FEATURE_DISABLED', 'Chá»©c nÄƒng thay nhÃ¢n viÃªn chÆ°a Ä‘Æ°á»£c báº­t.');
        return staffingReply(await repository.replaceStaffingWorker(id(params.id), principal.sub, replacementInput(body)));
      } },
      { method: 'POST', path: '/api/v1/admin/orders/:id/staffing/reschedule', auth: 'admin', handler: async ({principal,params,body}) => {
        if (!config.staffingV1Enabled || !config.staffingRescheduleEnabled) throw new HttpError(503, 'STAFFING_RESCHEDULE_DISABLED', 'Chá»©c nÄƒng Ä‘á»•i lá»‹ch chÆ°a Ä‘Æ°á»£c báº­t á»Ÿ mÃ´i trÆ°á»ng nÃ y.');
        const input = rescheduleInput(body); validateCustomerStart(input.scheduledAt);
        return staffingReply(await repository.rescheduleStaffing(id(params.id), principal.sub, input));
      } },
      { method: 'GET', path: '/api/v1/admin/orders', auth: 'admin', handler: async ({ url }) =>
        reply(await repository.listAdmin(adminBookingQuery(url))) },
      { method: 'GET', path: '/api/v1/admin/orders/:id', auth: 'admin', handler: async ({ params }) => {
        const order = await repository.getAdmin(id(params.id));
        if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'KhÃ´ng tÃ¬m tháº¥y Ä‘Æ¡n dá»‹ch vá»¥.');
        return reply(order);
      } },
      { method: 'GET', path: '/api/v1/admin/orders/:id/options', auth: 'admin', handler: async ({ params, url }) => {
        for (const name of url.searchParams.keys()) {
          if (!['scheduledAt', 'durationMinutes'].includes(name)) throw invalid(name, 'Tham sá»‘ lá»±a chá»n Ä‘iá»u phá»‘i khÃ´ng Ä‘Æ°á»£c há»— trá»£.');
        }
        const scheduledAt = url.searchParams.get('scheduledAt');
        const durationText = url.searchParams.get('durationMinutes');
        if (url.searchParams.getAll('scheduledAt').length > 1 || url.searchParams.getAll('durationMinutes').length > 1) {
          throw invalid('options', 'ThÃ´ng tin lá»‹ch Ä‘iá»u phá»‘i khÃ´ng há»£p lá»‡.');
        }
        let durationMinutes;
        if (durationText !== null) {
          if (!/^[1-9]\d*$/.test(durationText)) throw invalid('durationMinutes', 'Thá»i lÆ°á»£ng pháº£i lÃ  sá»‘ nguyÃªn.');
          durationMinutes = number(Number(durationText), 'durationMinutes', 1, 2147483647);
          if (!Number.isInteger(durationMinutes)) throw invalid('durationMinutes', 'Thá»i lÆ°á»£ng pháº£i lÃ  sá»‘ nguyÃªn.');
        }
        if (scheduledAt !== null && (!scheduledAt.trim() || !Number.isFinite(Date.parse(scheduledAt)))) {
          throw invalid('scheduledAt', 'Thá»i Ä‘iá»ƒm thá»±c hiá»‡n khÃ´ng há»£p lá»‡.');
        }
        const options = await repository.getAdminOptions(id(params.id), { scheduledAt, durationMinutes });
        if (!options) throw new HttpError(404, 'ORDER_NOT_FOUND', 'KhÃ´ng tÃ¬m tháº¥y Ä‘Æ¡n dá»‹ch vá»¥.');
        return reply(options);
      } },
      { method: 'POST', path: '/api/v1/admin/orders/:id/decisions', auth: 'admin', handler: async ({ principal, params, body }) =>
        reply(await repository.mutateAdmin(id(params.id), id(principal.sub, 'userId'), adminMutationInput(body))) },
      { method: 'GET', path: '/api/v1/admin/reports/service-orders', auth: 'admin', handler: async ({ url }) => {
        const from = url.searchParams.get('from');
        const to = url.searchParams.get('to');
        if (url.searchParams.getAll('from').length > 1 || url.searchParams.getAll('to').length > 1
          || url.searchParams.getAll('status').length > 1) throw invalid('query', 'KhÃ´ng Ä‘Æ°á»£c láº·p tham sá»‘ bÃ¡o cÃ¡o.');
        if (from && to && from > to) throw invalid('to', 'NgÃ y káº¿t thÃºc pháº£i tá»« ngÃ y báº¯t Ä‘áº§u trá»Ÿ Ä‘i.');
        const status = url.searchParams.get('status');
        if (status) enumValue(status, 'status', ['pending', 'confirmed', 'in_progress', 'completed', 'cancelled']);
        return reply(await repository.serviceOrderReport({
          from, to, status,
          fromUtc: reportDateBoundary(from, 'from'),
          toUtc: reportDateBoundary(to, 'to', true),
        }));
      } },
      { method: 'GET', path: '/internal/v1/staff/users/:userId/jobs', auth: 'internal', callers: ['staff'], handler: async ({ params, url }) => {
        const userId = id(params.userId, 'userId');
        const employee = await request('staff', `/internal/v1/users/${userId}/employee`);
        const result = await repository.listStaffJobs(employee.employeeId, staffJobQuery(url));
        return reply({ ...result, items: result.items.map((order) => staffJobDto(order, order.jobStatus)) });
      } },
      { method: 'GET', path: '/internal/v1/staff/users/:userId/jobs/:id', auth: 'internal', callers: ['staff'], handler: async ({ params }) => {
        const userId = id(params.userId, 'userId');
        const bookingId = id(params.id);
        const assignment = await request('staff', `/internal/v1/users/${userId}/bookings/${bookingId}/assignment`);
        if (!assignmentStatuses[assignment.status]) throw new HttpError(503, 'UNSUPPORTED_ASSIGNMENT_STATUS', 'Tráº¡ng thÃ¡i phÃ¢n cÃ´ng chÆ°a Ä‘Æ°á»£c há»— trá»£.');
        const order = await repository.getById(bookingId);
        if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'KhÃ´ng tÃ¬m tháº¥y Ä‘Æ¡n dá»‹ch vá»¥.');
        return reply(staffJobDto(order, assignmentStatuses[assignment.status]));
      } },
      { method: 'POST', path: '/internal/v1/staff/users/:userId/jobs/:id/transitions', auth: 'internal', callers: ['staff'], handler: async ({ params, body }) => {
        object(body, ['operationId', 'assignmentId', 'employeeId', 'nextStatus']);
        const nextStatus = enumValue(body.nextStatus, 'nextStatus', ['accepted', 'in_progress', 'done']);
        const operationId = text(body.operationId, 'operationId', 36, 36).toLowerCase();
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operationId)) {
          throw invalid('operationId', 'MÃ£ thao tÃ¡c khÃ´ng há»£p lá»‡.');
        }
        const userId = id(params.userId, 'userId'), bookingId = id(params.id);
        const owned = await request('staff', '/internal/v1/users/' + userId + '/bookings/' + bookingId + '/assignment');
        if (!owned || String(owned.id) !== id(body.assignmentId, 'assignmentId') || String(owned.employeeId) !== id(body.employeeId, 'employeeId') || String(owned.userId) !== userId || String(owned.bookingId) !== bookingId) throw new HttpError(404, 'STAFF_ASSIGNMENT_NOT_FOUND', 'KhÃ´ng tÃ¬m tháº¥y cÃ´ng viá»‡c Ä‘Æ°á»£c phÃ¢n cÃ´ng.');
        return reply(await repository.applyStaffTransition({
          operationId, assignmentId: id(body.assignmentId, 'assignmentId'),
          employeeId: id(body.employeeId, 'employeeId'), bookingId: id(params.id), nextStatus,
        }));
      } },
      { method: 'GET', path: '/api/v1/orders', auth: 'customer', handler: async ({ principal, url }) => {
        const result = await repository.list(principal.sub, customerOrderQuery(url));
        return reply({ ...result, items: await Promise.all(result.items.map((order) => enrich(order))) });
      } },
      { method: 'GET', path: '/api/v1/orders/:id', auth: 'customer', handler: async ({ principal, params }) => reply(await get(principal.sub, id(params.id))) },
      { method: 'POST', path: '/api/v1/orders', auth: 'customer', handler: async ({ principal, body }) => {
        const input = createInput(body);
        if (input.requestKey && repository.getByRequestKey) {
          const existing = await repository.getByRequestKey(principal.sub, input);
          if (existing) return reply(existing);
        }
        // Replays must return the owned existing booking even after its proposed
        // start time. Only a new booking requires a future schedule.
        validateCustomerStart(input.scheduledAt);
        if (input.expectedUnitPrice === undefined) throw invalid('expectedUnitPrice', 'Vui lÃ²ng xem Ä‘Æ¡n giÃ¡ vÃ  xÃ¡c nháº­n láº¡i trÆ°á»›c khi Ä‘áº·t lá»‹ch.');
        if (!/^[1-9]\d*$/.test(config.defaultBranchId || '')) {
          throw new HttpError(503, 'DEFAULT_BRANCH_NOT_CONFIGURED', 'ChÆ°a cáº¥u hÃ¬nh chi nhÃ¡nh tiáº¿p nháº­n Ä‘Æ¡n Customer.');
        }
        const service = await request('catalog', `/internal/v1/services/${input.serviceId}`);
        if (!service || String(service.id) !== input.serviceId || service.status !== 'active'
          || !Number.isFinite(service.price) || service.price < 0 || !Number.isFinite(service.minutesPerUnit)
          || !Number.isInteger(service.minutesPerUnit) || service.minutesPerUnit <= 0
          || !Number.isSafeInteger(service.baseMinutes) || service.baseMinutes < 0
          || !Number.isFinite(service.minQuantity) || service.minQuantity < 0.01 || service.minQuantity > 100000
          || Math.abs(service.minQuantity * 100 - Math.round(service.minQuantity * 100)) > 0.000001
          || typeof service.name !== 'string' || !service.name || typeof service.unit !== 'string' || !service.unit) {
          throw new HttpError(503, 'INVALID_CATALOG_DATA', 'Dá»¯ liá»‡u dá»‹ch vá»¥ chÆ°a sáºµn sÃ ng Ä‘á»ƒ Ä‘áº·t lá»‹ch.');
        }
        if (input.quantity < service.minQuantity) throw invalid('quantity', 'Sá»‘ lÆ°á»£ng nhá» hÆ¡n má»©c tá»‘i thiá»ƒu cá»§a dá»‹ch vá»¥.');
        if (Math.round(input.expectedUnitPrice * 100) !== Math.round(service.price * 100)) {
          throw new HttpError(409, 'PRICE_CHANGED', 'ÄÆ¡n giÃ¡ dá»‹ch vá»¥ Ä‘Ã£ thay Ä‘á»•i. Vui lÃ²ng táº£i giÃ¡ má»›i, xem láº¡i vÃ  xÃ¡c nháº­n.');
        }
        if (service.group === 've-sinh' && ['phong-tro', 'nha-gia-dinh'].includes(service.cleaningType)) {
          for (const field of ['area', 'rooms', 'floors']) {
            if (input.contact[field] === undefined) throw invalid(`contact.${field}`, 'Vui lÃ²ng cung cáº¥p Ä‘áº§y Ä‘á»§ diá»‡n tÃ­ch, sá»‘ phÃ²ng vÃ  sá»‘ táº§ng.');
          }
        }
        const branch = await request('staff', `/internal/v1/branches/${config.defaultBranchId}`);
        if (!branch || branch.status !== 'ACTIVE') throw new HttpError(422, 'BRANCH_UNAVAILABLE', 'Chi nhÃ¡nh hiá»‡n chÆ°a tiáº¿p nháº­n Ä‘Æ¡n dá»‹ch vá»¥.');
        return reply(await repository.create(principal.sub, input, service, config.defaultBranchId), 201);
      } },
      { method: 'POST', path: '/api/v1/orders/:id/cancellation-requests', auth: 'customer', handler: async ({ principal, params, body }) => {
        object(body, ['reason']);
        const bookingId = id(params.id);
        const reason = text(body.reason, 'reason', 3, 1000);
        const current = await get(principal.sub, bookingId, { forceAssignment: true });
        if (['in_progress', 'done'].includes(current.jobStatus)) {
          throw new HttpError(422, 'CANCELLATION_NOT_ALLOWED', 'CÃ´ng viá»‡c Ä‘Ã£ báº¯t Ä‘áº§u, khÃ´ng thá»ƒ gá»­i yÃªu cáº§u há»§y.');
        }
        const saved = await repository.requestCancellation(principal.sub, bookingId, reason);
        return reply({ ...saved, ...(current.staffId ? { staffId: current.staffId, jobStatus: current.jobStatus } : {}) }, 201);
      } },
      {method:'GET',path:'/api/v1/product-order-requests/:requestKey',auth:'customer',handler:async({principal,params,url})=>{
        if(url.search||!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(params.requestKey))throw invalid('requestKey','MÃ£ yÃªu cáº§u khÃ´ng há»£p lá»‡.');
        const order=await repository.getProductOrderRequest(principal.sub,params.requestKey);if(!order)throw new HttpError(404,'PRODUCT_REQUEST_NOT_FOUND','ChÆ°a tÃ¬m tháº¥y káº¿t quáº£. KhÃ´ng táº¡o mÃ£ má»›i khi yÃªu cáº§u trÆ°á»›c chÆ°a Ä‘Æ°á»£c xÃ¡c minh.');return reply({requestKey:params.requestKey,order:await withFulfillment(order)});
      }},
      { method: 'GET', path: '/api/v1/product-orders', auth: 'customer', handler: async ({ principal, url }) =>
        {const page=await repository.listProductOrders(principal.sub,pagination(url));return reply({...page,items:await Promise.all(page.items.map(order=>withFulfillment(order)))});} },
      { method: 'POST', path: '/api/v1/product-orders', auth: 'customer', handler: async ({ principal, body }) => {
        const input = createProductInput(body);
        if(input.paymentFlow==='ledger_v2'){if(!config.paymentLedgerEnabled)throw new HttpError(503,'PAYMENT_FEATURE_DISABLED','Thanh toÃ¡n má»›i chÆ°a Ä‘Æ°á»£c báº­t.');const cap=await request('payment','/internal/v1/payment-ledger/capabilities');if(!cap.enabled||!cap.schemaReady||!cap.methods?.[input.paymentMethod]?.enabled)throw new HttpError(503,'PAYMENT_NOT_CONFIGURED','PhÆ°Æ¡ng thá»©c thanh toÃ¡n chÆ°a sáºµn sÃ ng.');}
        const order = await repository.createProductOrder(principal.sub, input);
        if (order.status !== 'processing') return reply(await withFulfillment(order));
        return reconcileProductOrder(order);
      } },
      { method: 'GET', path: '/api/v1/product-orders/:id', auth: 'customer', handler: async ({ principal, params }) => {
        const order = await repository.getProductOrder(principal.sub, id(params.id));
        if (!order) throw new HttpError(404, 'PRODUCT_ORDER_NOT_FOUND', 'KhÃ´ng tÃ¬m tháº¥y Ä‘Æ¡n mua sáº£n pháº©m.');
        return reply(await withFulfillment(order));
      } },
      { method: 'POST', path: '/api/v1/product-orders/:id/confirm-received', auth: 'customer', handler: async ({ principal, params, body }) => {
        object(body); if(Object.keys(body).length)throw invalid('body','Invalid confirmation request.');
        const order=await repository.getProductOrder(principal.sub,id(params.id));
        if(!order)throw new HttpError(404,'PRODUCT_ORDER_NOT_FOUND','Product order not found.');
        if(order.status!=='pending')throw new HttpError(409,'PRODUCT_ORDER_NOT_READY','Order is not ready for confirmation.');
        if(repository.productDelivery){const delivery=await repository.productDelivery.customerProjection(order.id);if(delivery?.required&&delivery.status!=='DONE')throw new HttpError(409,'PRODUCT_DELIVERY_NOT_DONE','Staff delivery is not complete.');}
        const current=await repository.productFulfillment?.read(order.id);
        if(!current||current.status!=='pending'||current.recoveryPending)throw new HttpError(409,'PRODUCT_FULFILLMENT_TERMINAL','Order is not awaiting confirmation.');
        const result=await fulfillment.execute(order.id,principal.sub,{operationId:crypto.randomUUID(),expectedRevision:current.revision,status:'COMPLETED',reason:'Customer confirmed product receipt'});
        const refreshed=await repository.getProductOrder(principal.sub,id(params.id)); return reply(await withFulfillment(refreshed),result.state==='PENDING'?202:200);
      } },
      { method: 'POST', path: '/api/v1/product-orders/:id/retry', auth: 'customer', handler: async ({ principal, params, body }) => {
        object(body);
        const order = await repository.retryProductOrder(principal.sub, id(params.id));
        return order.status === 'processing' ? reconcileProductOrder(order) : reply(await withFulfillment(order));
      } },
      { method: 'GET', path: '/internal/v1/customers/:id/orders', auth: 'internal', callers: ['payment', 'review'], handler: async ({ params, url }) =>
        reply(await repository.list(id(params.id, 'customerId'), pagination(url))) },
      { method: 'GET', path: '/internal/v1/services/:id/completed-bookings', auth: 'internal', callers: ['review'], handler: async ({ params, url }) =>
        reply(await repository.completedServiceBookings(id(params.id, 'serviceId'), pagination(url))) },
      { method: 'GET', path: '/internal/v1/orders/:id', auth: 'internal', callers: ['payment', 'review'], handler: async ({ params, url }) =>
        reply(await get(id(url.searchParams.get('customerId'), 'customerId'), id(params.id))) },
      { method: 'GET', path: '/internal/v1/product-orders/:id', auth: 'internal', callers: ['review'], handler: async ({ params, url }) => {
        const order = await repository.getProductOrder(id(url.searchParams.get('customerId'), 'customerId'), id(params.id));
        if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn mua sản phẩm.');
        return reply(await withFulfillment(order));
      } },
    ],
  });
}

// Runtime selection is fixed by trusted bootstrap arguments, never by request input.
export function createApp(options) {
  if (!options || typeof options !== "object") throw new TypeError("Application options required");
  if (Object.hasOwn(options, "service")) return createStaffApp(options);
  if (Object.hasOwn(options, "repository") && Object.hasOwn(options, "config")) return createPortalApp(options);
  throw new TypeError("Unsupported application bootstrap contract");
}
