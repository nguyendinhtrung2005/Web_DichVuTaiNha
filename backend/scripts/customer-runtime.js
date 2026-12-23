import { createConfig, defaultPorts, serviceNames } from '../shared/config.js';
import { createMysqlPool } from '../shared/mysql-pool.js';
import { listen, closeServer } from '../shared/http.js';
import { checkCustomerEmailSchema } from '../shared/database-checks.js';

const folders = { auth: 'auth-service', user: 'user-service', catalog: 'service-service', order: 'order-service', staff: 'staff-service', payment: 'payment-service', review: 'review-service', gateway: 'api-gateway' };
const repositoryModules = { order: 'repository.portal.js' };
export async function startCustomerStack({ env = process.env, repositories = {}, ports = {}, configOverrides = {} } = {}) {
  const base = createConfig(env, { generateLocalSecrets: true });
  const config = { ...base, ...configOverrides, urls: { ...base.urls, ...configOverrides.urls } };
  const pools = [], servers = {};
  let closed = false;
  const close = async () => {
    if (closed) return; closed = true;
    await Promise.allSettled(Object.values(servers).map(closeServer));
    await Promise.allSettled(pools.map((pool) => pool.end()));
  };
  try {
    for (const name of serviceNames) {
      let repository = repositories[name], pool;
      if (name !== 'gateway' && !repository) {
        pool = createMysqlPool(env); pools.push(pool);
        await pool.query('SELECT 1');
        if (name === 'auth') {
          if (!await checkCustomerEmailSchema(pool)) throw new Error('Cần migration 001_users_email được duyệt trước khi chạy Customer.');
        }
        const moduleName = repositoryModules[name] ?? 'repository.js';
        const { createRepository } = await import('../' + folders[name] + '/src/' + moduleName);
        if (name === 'order' && config.productDeliveryEnabled === true) {
          const { createProductDeliveryIntegration } = await import('../order-service/src/product-delivery-integration.js');
          const integration = createProductDeliveryIntegration({
            pool,
            policy: { ownerConfirmed: true, domainOwnership: 'ORDER', version: 1, targetSchema: env.DB_NAME },
            config: { ...config, staffingEnabled: config.staffingV1Enabled === true },
            nativeAuth: (() => {
              const authUrl = env.STAFF_AUTH_SERVICE_URL?.trim() || 'http://127.0.0.1:4401';
              return {
                issuer: env.STAFF_JWT_ISSUER || 'http://localhost:4401',
                audience: env.STAFF_JWT_AUDIENCE || 'cleanhome-staff-api',
                ttlSeconds: Number(env.STAFF_JWT_ACCESS_TTL_SECONDS || 900),
                jwksUrl: authUrl + '/.well-known/jwks.json',
                introspectionUrl: authUrl + '/api/v1/auth/introspect',
              };
            })(),
            actionsEnabled: true,
          });
          const capabilities = await integration.delivery.capabilities();
          if (capabilities.schemaState !== 'APPLIED') throw new Error('PRODUCT_DELIVERY_SCHEMA_UNPROVEN');
          repository = integration.portalOrderRepository;
          repository.authenticateProductDeliveryStaff = integration.authenticateProductDeliveryStaff;
        } else {
          repository = createRepository(pool, ['catalog', 'order'].includes(name)
            ? { productFulfillmentEnabled: config.productFulfillmentEnabled === true }
            : {});
        }
      }
      const { createApp } = await import('../' + folders[name] + '/src/app.js');
      const port = ports[name] ?? Number(env[name.toUpperCase() + '_PORT'] || defaultPorts[name]);
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Cổng không hợp lệ cho ' + name);
      servers[name] = await listen(createApp({ repository, config, pool, authenticateProductDeliveryStaff: repository?.authenticateProductDeliveryStaff }), port, config.host);
      config.urls[name] = 'http://' + config.host + ':' + servers[name].address().port;
    }
    return { config, urls: config.urls, servers, close };
  } catch (error) { await close(); throw error; }
}
