import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';

export const isolatedQaTarget = Object.freeze({
  host: '127.0.0.1', port: 3309, database: 'cleanhome_unified_qa_20261123',
  dataDirectory: 'E:/CleanHome_Unified_QA/mysql/data',
  attestationFile: 'E:/CleanHome_Unified_QA/config/instance-attestation.json',
});
const normalized = value => typeof value === 'string' ? value.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase() : '';
const fail = () => { throw new Error('QA_FIXTURE_TARGET_NOT_VERIFIED'); };

export function validateIsolatedQaTarget(env, actual, attestation) {
  const expected = isolatedQaTarget;
  if (env.NODE_ENV === 'production' || env.ALLOW_CUSTOMER_DB_TEST !== '1' || env.DB_HOST !== expected.host
    || String(env.DB_PORT) !== String(expected.port) || env.DB_NAME !== expected.database) fail();
  if (!actual || actual.databaseName !== expected.database || Number(actual.port) !== expected.port
    || normalized(actual.dataDirectory) !== normalized(expected.dataDirectory)
    || typeof actual.serverUuid !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(actual.serverUuid)) fail();
  if (!attestation || attestation.version !== 1 || attestation.purpose !== 'cleanhome-unified-disposable-qa'
    || attestation.host !== expected.host || attestation.port !== expected.port || attestation.database !== expected.database
    || normalized(attestation.dataDirectory) !== normalized(expected.dataDirectory)
    || attestation.serverUuid !== actual.serverUuid || attestation.allowFixtureWrites !== true
    || typeof attestation.instanceId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(attestation.instanceId)) fail();
  return { host: expected.host, port: expected.port, database: expected.database, serverUuid: actual.serverUuid, instanceId: attestation.instanceId };
}

export async function assertIsolatedQaDatabase(pool, env = process.env) {
  // Reject protected databases/ports before making any connection or reading credentials.
  const expected = isolatedQaTarget;
  if (env.NODE_ENV === 'production' || env.ALLOW_CUSTOMER_DB_TEST !== '1' || env.DB_HOST !== expected.host
    || String(env.DB_PORT) !== String(expected.port) || env.DB_NAME !== expected.database) fail();
  const file = env.CLEANHOME_QA_ATTESTATION_FILE;
  if (normalized(file) !== normalized(expected.attestationFile)) fail();
  if (normalized(await realpath(file)) !== normalized(expected.attestationFile)) fail();
  const attestation = JSON.parse(await readFile(path.resolve(file), 'utf8'));
  const [rows] = await pool.query('SELECT DATABASE() AS databaseName, @@port AS port, @@datadir AS dataDirectory, @@server_uuid AS serverUuid');
  return validateIsolatedQaTarget(env, rows[0], attestation);
}

export function fixtureRegistryMatchesTarget(registry, target) {
  return registry?.version === 2 && registry.database === target.database && registry.host === target.host
    && registry.port === target.port && registry.serverUuid === target.serverUuid && registry.instanceId === target.instanceId;
}
