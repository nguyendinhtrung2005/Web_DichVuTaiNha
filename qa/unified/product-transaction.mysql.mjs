// Attested QA3309 only. Actual MySQL transactions/pool; controlled faults; no business DML.
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
const qa = 'E:/CleanHome_Unified_QA', read = async file => JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
const report = { at: new Date().toISOString(), status: 'NOT_RUN', checks: [], businessWrites: 0, controlledFaults: true };
const check = (name, ok, status = 'REAL_PASS') => { report.checks.push({ name, status: ok ? status : 'FAIL' }); if (!ok) throw Error('QA_PRODUCT_TRANSACTION_ASSERTION_FAILED'); };
let pool, reportFile, resourceCheck;
try {
  if (process.env.RUN_PRODUCT_TRANSACTION_QA !== '1') throw Error('QA_PRODUCT_TRANSACTION_OPT_IN_REQUIRED');
  const prepared = await read(qa + '/reports/prepared-runtime.json'), root = prepared.runtimeRoot;
  if (typeof root !== 'string' || !/^E:[/\\]CleanHome_Unified_QA[/\\]runtime[/\\][a-f0-9]{16}$/i.test(root)) throw Error('QA_RUNTIME_REQUIRED');
  const manifest = await read(root + '/runtime-manifest.json');
  const modules = ['backend/shared/mysql-pool.js', 'backend/shared/qa-fixture-target.js', 'backend/service-service/src/repository.js', 'backend/order-service/src/repository.portal.js', 'backend/payment-service/src/repository.js', 'qa/unified/runtime-config.mjs', 'qa/unified/frontend-config.mjs'];
  for (const relative of modules) {
    const entry = manifest.files.find(f => f.path === relative), digest = bytes => createHash('sha256').update(bytes).digest('hex');
    if (!entry || digest(await fs.readFile(root + '/' + relative)) !== entry.sha256 || digest(await fs.readFile(path.join(manifest.sourceRoot, relative))) !== entry.sha256) throw Error('QA_SOURCE_ATTESTATION_CHANGED');
  }
  const load = relative => import(pathToFileURL(root + '/' + relative));
  const { loadQaEnvironment } = await load('qa/unified/runtime-config.mjs'), { env, settings } = await loadQaEnvironment();
  const { frontendResourceBlock, readFrontendResources, qaTaskRoot } = await load('qa/unified/frontend-config.mjs');
  reportFile = qaTaskRoot(settings) + '/logs/product-transaction-mysql-' + randomUUID() + '.json';
  const baseline = await read(qa + '/config/disk-baseline.json'), deadline = Date.now() + 60000;
  resourceCheck = async () => { const state = await readFrontendResources(), reason = frontendResourceBlock(state, baseline); if (reason) throw Error(reason); if (Date.now() > deadline) throw Error('QA_SHORT_RUN_LIMIT'); return state; };
  report.before = await resourceCheck();
  const { createMysqlPool } = await load('backend/shared/mysql-pool.js'), { assertIsolatedQaDatabase } = await load('backend/shared/qa-fixture-target.js');
  pool = createMysqlPool({ ...env, DB_CONNECTION_LIMIT: '1' });
  report.target = await assertIsolatedQaDatabase(pool, env);
  check('Exact QA3309/schema/UUID/E attestation before opening test transactions', true);
  const { createRepository: catalogRepository } = await load('backend/service-service/src/repository.js'), { createRepository: orderRepository } = await load('backend/order-service/src/repository.portal.js'), { createRepository: paymentRepository } = await load('backend/payment-service/src/repository.js');
  const fingerprint = async () => {
    const rows = {};
    for (const table of ['product_inventory', 'product_stock_reservations', 'product_orders', 'product_order_items', 'payments']) {
      const [data] = await pool.query('SELECT * FROM `' + table + '` ORDER BY 1'); rows[table] = data;
    }
    return createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  };
  const before = await fingerprint();
  for (const kind of ['reserve', 'release', 'create-order', 'complete-order', 'fail-order', 'retry-order', 'wrapped-complete-order', 'wrapped-fail-order', 'payment']) for (const disconnect of [false, true]) {
    await resourceCheck();
    const original = Object.assign(Error('Controlled QA transaction failure'), { code: 'QA_CONTROLLED_TRANSACTION_FAILURE' }), events = [];
    let originalId, transaction = false, injected = false, rollbackFailed = false;
    const wrapped = {
      async execute(sql, values) { if (!/^\s*SELECT\b/i.test(sql)) throw Error('QA_BUSINESS_DML_FORBIDDEN'); return pool.execute(sql, values); },
      async getConnection() {
        const actual = await pool.getConnection(); originalId = actual.threadId;
        return new Proxy(actual, { get(target, property) {
          if (property === 'beginTransaction') return async () => { await target.beginTransaction(); transaction = true; events.push('BEGIN'); };
          if (property === 'commit') return async () => { throw Error('QA_COMMIT_FORBIDDEN'); };
          if (property === 'execute' || property === 'query') return async (sql, values) => {
            if (transaction && !injected) {
              // Execute a genuine read if this code path starts with SELECT; never execute UPDATE/INSERT.
              if (/^\s*SELECT\b/i.test(sql)) await target.execute(sql, values); else await target.query('SELECT CONNECTION_ID()');
              injected = true; events.push('FAULT');
              if (disconnect) target.destroy(); // Close this test's socket only, never KILL another session/server.
              throw original;
            }
            if (!/^\s*SELECT\b/i.test(sql)) throw Error('QA_BUSINESS_DML_FORBIDDEN');
            events.push(/RELEASE_LOCK/.test(sql) ? 'UNLOCK' : 'SELECT'); return target.execute(sql, values);
          };
          if (property === 'rollback') return async () => { events.push('ROLLBACK'); try { await target.rollback(); } catch (error) { rollbackFailed = true; throw error; } };
          if (property === 'release') return () => { events.push('RELEASE'); target.release(); };
          if (property === 'destroy') return () => { events.push('DESTROY'); target.destroy(); };
          const value = target[property]; return typeof value === 'function' ? value.bind(target) : value;
        } });
      },
    };
    const catalog = catalogRepository(wrapped), order = orderRepository(wrapped), key = 'qa-rollback-' + randomUUID();
    const run = () => kind === 'reserve' ? catalog.reserveProducts({ operationKey: key, customerId: '1', items: [{ productId: '1', quantity: 1, expectedUnitPrice: 1 }] })
      : kind === 'release' ? catalog.releaseReservation(key)
      : kind === 'create-order' ? order.createProductOrder('1', { requestKey: key, paymentMethod: 'cash', items: [{ productId: '1', quantity: 1, expectedUnitPrice: 1 }], contact: { name: 'Synthetic rollback check', phone: '0391234567', address: 'Synthetic QA address' } })
      : kind === 'complete-order' ? order.completeProductOrder('1', '0', {})
      : kind === 'fail-order' ? order.failProductOrder('1', '0', 'QA_CONTROLLED_FAILURE')
      : kind === 'retry-order' ? order.retryProductOrder('1', '0')
      : kind === 'wrapped-complete-order' ? order.withProductOrderOperation('1', '0', connection => order.completeProductOrder('1', '0', {}, connection))
      : kind === 'wrapped-fail-order' ? order.withProductOrderOperation('1', '0', connection => order.failProductOrder('1', '0', 'QA_CONTROLLED_FAILURE', connection))
      : paymentRepository(wrapped).simulate({ id: '0', customerId: '1', status: 'pending', price: 1 }, 'cash');
    let thrown; try { await run(); } catch (error) { thrown = error; }
    const label = kind + (disconnect ? '/closed-own-connection' : '/confirmed-rollback');
    check(label + ': controlled fault reached after real BEGIN/read', injected && thrown === original, 'MOCK_PASS');
    check(label + ': native rollback result matches connection state', rollbackFailed === disconnect && events.filter(e => e === 'ROLLBACK').length === 1);
    if (disconnect) check(label + ': uncertain connection discarded without unlock/release/retry', JSON.stringify(events.slice(events.indexOf('ROLLBACK') + 1)) === '["DESTROY"]');
    else check(label + ': confirmed rollback releases one healthy connection', events.filter(e => e === 'RELEASE').length === 1 && !events.includes('DESTROY'));
    const next = await pool.getConnection();
    try { const [rows] = await next.query('SELECT CONNECTION_ID() AS id'); check(label + ': next real pool connection is healthy with the expected physical identity', disconnect ? String(rows[0].id) !== String(originalId) : String(rows[0].id) === String(originalId)); } finally { next.release(); }
  }
  check('Inventory, reservations, product orders/items and payments are byte-equivalent to pre-test reads', before === await fingerprint());
  report.after = await resourceCheck(); report.status = 'PASS';
} catch (error) { report.code = error.code || (/^[A-Z0-9_]+$/.test(error.message) ? error.message : 'QA_PRODUCT_TRANSACTION_FAILED'); report.status = /^QA_(?:MEMORY|C_|E_|RESOURCE|SHORT_RUN|PRODUCT_TRANSACTION_OPT_IN)/.test(report.code) ? 'BLOCKED' : 'FAIL'; process.exitCode = report.status === 'BLOCKED' ? 2 : 1; }
finally { await pool?.end(); if (reportFile) { await fs.writeFile(reportFile, JSON.stringify(report, null, 2), { flag: 'wx' }); report.reportFile = reportFile; } console.log(JSON.stringify(report)); }
