import { OrderContextService } from './context-service.js'
import express from 'express'
import { randomUUID } from 'node:crypto'
import { OrderError } from './domain.js'
import { operationInput, pendingLimit, staffContextInput } from './validation.js'
export function createApp({ service, repository, authenticate, staffingEnabled = false, staffIncome, logger = () => {} }) {
  const app = express()
  app.disable('x-powered-by'); app.set('query parser', 'simple')
  app.use((req, res, next) => {
    req.requestId = randomUUID(); res.setHeader('X-Request-Id', req.requestId); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff')
    res.on('finish', () => logger({ event: 'order_request', method: req.method, path: req.path, status: res.statusCode, requestId: req.requestId }))
    next()
  })
  app.get('/health/live', (_req, res) => res.json({ status: 'ok', service: 'order-service' }))
  app.get('/health/ready', async (_req, res) => { await repository.assertSchema(); res.json({ status: 'ready', service: 'order-service' }) })
  const router = express.Router()
  router.use(authenticate, express.json({ limit: '8kb', strict: true }))
  const contexts = new OrderContextService(repository, {staffingEnabled})
  router.get('/staff/me/income', async (req, res) => {
    if (!staffIncome) throw new OrderError(503, 'STAFF_INCOME_NOT_ENABLED', 'Báo cáo thu nhập chưa được bật.')
    const month = req.query.month
    if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new OrderError(400, 'INVALID_INCOME_PERIOD', 'Tháng phải có định dạng YYYY-MM.')
    const year = Number(month.slice(0, 4)), monthNumber = Number(month.slice(5, 7))
    if (year < 1971 || year > 2099 || Object.keys(req.query).length !== 1) throw new OrderError(400, 'INVALID_INCOME_PERIOD', 'Kỳ thu nhập chưa hợp lệ.')
    const start = Date.UTC(year, monthNumber - 1, 1) - 7 * 3600000
    const end = Date.UTC(year, monthNumber, 1) - 7 * 3600000
    const fromUtc = new Date(start).toISOString().slice(0, 19).replace('T', ' ')
    const toUtc = new Date(end).toISOString().slice(0, 19).replace('T', ' ')
    const items = await staffIncome.monthly({ actorUserId: req.get('X-Actor-User-Id'), fromUtc, toUtc })
    res.json({ period: { month, timezone: 'Asia/Ho_Chi_Minh' }, policy: { version: 'ORDER_SHARE_80_10_10', staffPercent: 80, systemPercent: 10, fundPercent: 10, currency: 'VND' }, items })
  })
  router.get('/bookings/:bookingId/staff-context', async (req, res) => {
    const result = await contexts.get(staffContextInput(req.params, req.query, req.get('X-Actor-User-Id')))
    res.json(result.bookings[0])
  })
  router.post('/bookings/staff-context/batch', async (req, res) => res.json(await contexts.get(staffContextInput({}, req.body, req.get('X-Actor-User-Id'), true))))
  const path = '/bookings/:bookingId/assignment-transitions/:operationId'
  const input = (req, write) => operationInput(req.params, write ? req.body : req.query, req.get('X-Actor-User-Id'), req.get('Idempotency-Key'), write)
  router.get(path, async (req, res) => res.json(await service.lookup(input(req, false))))
  router.put(path, async (req, res) => res.json(await service.apply(input(req, true))))
  router.post(path + '/acknowledgement', async (req, res) => res.json(await service.acknowledge(input(req, true))))
  router.get('/assignment-transitions/pending', async (req, res) => res.json(await service.pending(pendingLimit(req.query))))
  app.use('/internal/v1', router)
  app.use((_req, _res, next) => next(new OrderError(404, 'NOT_FOUND', 'Không tìm thấy API.')))
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    const known = error instanceof OrderError, status = known ? error.status : error.type === 'entity.parse.failed' ? 400 : error.type === 'entity.too.large' ? 413 : 500
    if (status === 401) res.setHeader('WWW-Authenticate', 'Bearer')
    if (status === 503) res.setHeader('Retry-After', '2')
    res.status(status).json({ error: { code: known ? error.code : status === 400 ? 'INVALID_JSON' : status === 413 ? 'BODY_TOO_LARGE' : 'INTERNAL_ERROR', message: known ? error.message : 'Chưa thể xử lý yêu cầu.' }, requestId: req.requestId })
  })
  return app
}
