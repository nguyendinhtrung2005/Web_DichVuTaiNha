// SQL doubles; live cancellation/payment ordering is verified separately on isolated QA.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRepository } from '../payment-service/src/repository.js';
const input = () => ({ id: '4', customerId: '2', price: 125000, status: 'confirmed' });
function fixture({ booking = { id: '4', customer_id: '2', status: 'CONFIRMED', total_amount: '125000.00' }, rollbackFails = false } = {}) {
    const calls = [];
    let rolledBack = 0, released = 0, destroyed = 0, committed = 0;
    const pool = { async getConnection() { return { async beginTransaction() { calls.push({ sql: 'BEGIN' }); }, async execute(sql, values) { if(sql.includes("information_schema.tables")&&sql.includes("\'payment_intents\'"))return [[]]; calls.push({ sql, values }); if (sql.includes('FROM bookings'))
                return [booking ? [booking] : []]; if (sql.startsWith('SELECT'))
                return [[{ id: '9', booking_id: '4', method: 'CASH', amount: '125000.00', provider_ref: 'CUSTOMER_SIM_V1:4', status: 'PENDING', paid_at: null }]]; return [{ affectedRows: 1, insertId: '9' }]; }, async commit() { committed++; }, async rollback() { rolledBack++; if (rollbackFails)
                throw Error('SYNTHETIC_ROLLBACK_FAILED'); }, release() { released++; }, destroy() { destroyed++; } }; } };
    return { repository: createRepository(pool), calls, stats: () => ({ rolledBack, released, destroyed, committed }) };
}
for (const [options, code, status] of [
    [{ booking: { id: '4', customer_id: '2', status: 'CANCELLED', total_amount: '125000.00' } }, 'ORDER_CANCELLED', 422],
    [{ booking: { id: '4', customer_id: '99', status: 'CONFIRMED', total_amount: '125000.00' } }, 'ORDER_NOT_FOUND', 404],
    [{ booking: { id: '4', customer_id: '2', status: 'CONFIRMED', total_amount: '150000.00' } }, 'ORDER_VERSION_CONFLICT', 409],
    [{ booking: null }, 'ORDER_NOT_FOUND', 404],
])
    test('simulation rejects stale or invalid locked order: ' + code, async () => { const f = fixture(options); await assert.rejects(f.repository.simulate(input(), 'cash'), { code, status }); assert.equal(f.calls.some(c => /^(INSERT|UPDATE)/.test(c.sql)), false); assert.equal(f.stats().rolledBack, 1); assert.equal(f.stats().committed, 0); });
test('simulation locks and rechecks the current owned order before any payment write', async () => { const f = fixture(); const result = await f.repository.simulate(input(), 'cash'); assert.equal(result.status, 'unpaid'); assert.equal(result.simulated, true); const first = f.calls.findIndex(c => c.sql.includes('FROM bookings') && c.sql.includes('FOR UPDATE')), write = f.calls.findIndex(c => c.sql.startsWith('INSERT INTO payments')); assert.ok(first >= 0 && first < write); assert.equal(f.stats().committed, 1); });
test('failed rollback discards the connection rather than returning an uncertain transaction to the pool', async () => { const f = fixture({ booking: { id: '4', customer_id: '2', status: 'CANCELLED', total_amount: '125000.00' }, rollbackFails: true }); await assert.rejects(f.repository.simulate(input(), 'cash'), { code: 'ORDER_CANCELLED' }); assert.equal(f.stats().destroyed, 1); assert.equal(f.stats().released, 0); });
