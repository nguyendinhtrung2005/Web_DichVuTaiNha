import { loadConfig, readServiceToken } from './config.js'
import { createPool } from './db.js'
import { MysqlOrderRepository } from './repository.js'
import { OrderTransitionService } from './service.js'
import { createInternalAuth } from './internal-auth.js'
import { createProductDeliveryIntegration } from './product-delivery-integration.js'
export async function runtime(env = process.env, { poolFactory = createPool } = {}) {
  const config = loadConfig(env), token = await readServiceToken(config.credential), pool = poolFactory(config.db)
  const staffingEnabled = env.NODE_ENV !== 'production' && env.STAFFING_V1_ENABLED === 'true'
  let repository = new MysqlOrderRepository(pool), service = new OrderTransitionService(repository, {staffingEnabled}), staffIncome
  try {
    if (env.NODE_ENV !== 'production' && env.PRODUCT_DELIVERY_011_ENABLED === 'true' && env.PRODUCT_DELIVERY_011_POLICY_APPROVED === 'true') {
      const authUrl = env.AUTH_SERVICE_URL?.trim() || 'http://127.0.0.1:4401'
      const integration = createProductDeliveryIntegration({
        pool,
        policy: { ownerConfirmed: true, domainOwnership: 'ORDER', version: 1, targetSchema: config.db.database },
        config: { ...config, staffingEnabled },
        nativeAuth: {
          issuer: env.STAFF_JWT_ISSUER || env.JWT_ISSUER || 'http://localhost:4401',
          audience: env.STAFF_JWT_AUDIENCE || env.JWT_AUDIENCE || 'cleanhome-staff-api',
          ttlSeconds: Number(env.STAFF_JWT_ACCESS_TTL_SECONDS || env.JWT_ACCESS_TTL_SECONDS || 900),
          jwksUrl: authUrl + '/.well-known/jwks.json',
          introspectionUrl: authUrl + '/api/v1/auth/introspect',
        },
        actionsEnabled: true,
      })
      repository = integration.nativeOrderRepository
      service = integration.nativeOrderService
      staffIncome = integration.staffIncome
      const capabilities = await integration.delivery.capabilities()
      if (capabilities.schemaState !== 'APPLIED') throw new Error('PRODUCT_DELIVERY_SCHEMA_UNPROVEN')
    }
    await repository.assertSchema()
  } catch (error) { try { await pool.end() } catch {}; throw error }
  return { config, pool, repository, staffingEnabled, service, staffIncome, authenticate: createInternalAuth(token) }
}
