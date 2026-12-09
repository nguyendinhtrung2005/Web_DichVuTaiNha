import { pool } from '../order-service/src/db.js';
import { canonicalRegionKey } from '../order-service/src/booking-auto-assignment.js';

const approvedDatabase = 'cleanhome_team_local';
const approvedHost = '127.0.0.1';
const approvedPort = '3306';

function assertTargetConfirmation(args) {
  if (process.env.DB_HOST !== approvedHost || String(process.env.DB_PORT || approvedPort) !== approvedPort
    || process.env.DB_NAME !== approvedDatabase
    || args.length !== 2 || args[0] !== '--target' || args[1] !== approvedDatabase) {
    throw new Error(`Refusing seed. Expected ${approvedHost}:${approvedPort}/${approvedDatabase} and --target ${approvedDatabase}.`);
  }
}

function regionNames(raw, branchId) {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      throw new Error(`Branch ${branchId} has invalid service_area JSON.`);
    }
  }
  if (!Array.isArray(value) || value.length === 0
    || value.some((region) => typeof region !== 'string' || !region.trim())) {
    throw new Error(`Branch ${branchId} has no valid service_area list.`);
  }
  return [...new Set(value.map((region) => region.trim()))];
}

async function seed() {
  assertTargetConfirmation(process.argv.slice(2));
  const [targetRows] = await pool.query(
    'SELECT DATABASE() AS databaseName, @@hostname AS host, @@port AS port',
  );
  const target = targetRows[0];
  if (target?.databaseName !== approvedDatabase || String(target.port) !== approvedPort) {
    throw new Error('Connected database does not match the explicitly approved target.');
  }

  const [tables] = await pool.query(
    `SELECT table_name AS tableName FROM information_schema.tables
     WHERE table_schema = DATABASE()
       AND table_name IN ('branches', 'services', 'branch_services', 'branch_service_areas', 'service_auto_assignment_config')`,
  );
  const expectedTables = new Set([
    'branches', 'services', 'branch_services', 'branch_service_areas', 'service_auto_assignment_config',
  ]);
  if (tables.length !== expectedTables.size || tables.some((row) => !expectedTables.has(row.tableName))) {
    throw new Error('Required automation tables are missing; apply and verify migration 006 separately.');
  }

  const connection = await pool.getConnection();
  let transaction = false;
  try {
    await connection.beginTransaction();
    transaction = true;
    const [branches] = await connection.execute(
      "SELECT id, service_area FROM branches WHERE status = 'ACTIVE' ORDER BY id FOR UPDATE",
    );
    const [services] = await connection.execute(
      'SELECT id FROM services WHERE is_active = TRUE ORDER BY id FOR UPDATE',
    );
    if (!branches.length || !services.length) {
      throw new Error('No active branches or services found; refusing to create empty coverage.');
    }

    const regionRows = [];
    const regionOwners = new Map();
    for (const branch of branches) {
      for (const regionName of regionNames(branch.service_area, String(branch.id))) {
        const regionKey = canonicalRegionKey(regionName);
        const owner = regionOwners.get(regionKey);
        if (owner && owner !== String(branch.id)) {
          throw new Error(`Active service area "${regionName}" overlaps branches ${owner} and ${branch.id}.`);
        }
        regionOwners.set(regionKey, String(branch.id));
        regionRows.push([branch.id, regionKey, regionName]);
      }
    }
    const [existingAreas] = await connection.execute(
      'SELECT branch_id, region_key FROM branch_service_areas WHERE is_active = TRUE FOR UPDATE',
    );
    for (const area of existingAreas) {
      const owner = regionOwners.get(area.region_key);
      if (owner && owner !== String(area.branch_id)) {
        throw new Error(`Active service area "${area.region_key}" is already assigned to branch ${area.branch_id}.`);
      }
    }

    for (const [branchId, regionKey, regionName] of regionRows) {
      await connection.execute(
        `INSERT INTO branch_service_areas (branch_id, region_key, region_name, is_active)
         VALUES (?, ?, ?, TRUE)
         ON DUPLICATE KEY UPDATE branch_id = VALUES(branch_id)`,
        [branchId, regionKey, regionName],
      );
    }
    for (const branch of branches) {
      for (const service of services) {
        await connection.execute(
          `INSERT INTO branch_services (branch_id, service_id, is_active)
           VALUES (?, ?, TRUE)
           ON DUPLICATE KEY UPDATE branch_id = VALUES(branch_id)`,
          [branch.id, service.id],
        );
      }
    }
    for (const service of services) {
      await connection.execute(
        `INSERT INTO service_auto_assignment_config (service_id, skills_verified)
         VALUES (?, TRUE)
         ON DUPLICATE KEY UPDATE service_id = VALUES(service_id)`,
        [service.id],
      );
    }

    const serviceIds = services.map((service) => service.id);
    const [configs] = await connection.execute(
      `SELECT service_id FROM service_auto_assignment_config
       WHERE service_id IN (${serviceIds.map(() => '?').join(',')}) AND skills_verified = TRUE`,
      serviceIds,
    );
    if (configs.length !== services.length) {
      throw new Error('One or more active services still have unverified skill configuration.');
    }
    const [mappings] = await connection.execute(
      `SELECT branch_id, service_id FROM branch_services
       WHERE is_active = TRUE AND branch_id IN (${branches.map(() => '?').join(',')})
         AND service_id IN (${serviceIds.map(() => '?').join(',')})`,
      [...branches.map((branch) => branch.id), ...serviceIds],
    );
    if (mappings.length !== branches.length * services.length) {
      throw new Error('Active branch/service coverage is incomplete; refusing to commit a partial seed.');
    }
    const [areas] = await connection.execute(
      `SELECT branch_id, region_key FROM branch_service_areas WHERE is_active = TRUE
       AND branch_id IN (${branches.map(() => '?').join(',')})`,
      branches.map((branch) => branch.id),
    );
    const activeAreaKeys = new Set(areas.map((area) => `${area.branch_id}:${area.region_key}`));
    if (regionRows.some(([branchId, regionKey]) => !activeAreaKeys.has(`${branchId}:${regionKey}`))) {
      throw new Error('One or more branch service areas are inactive; refusing to commit partial routing data.');
    }

    await connection.commit();
    transaction = false;
    process.stdout.write(
      `Seed complete for ${target.host}:${target.port}/${target.databaseName}: `
      + `${regionRows.length} service areas, ${mappings.length} branch/service links, `
      + `${configs.length} verified service configs.\n`,
    );
  } catch (error) {
    if (transaction) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

try {
  await seed();
} catch (error) {
  process.stderr.write(`Branch/service seed failed: ${error.message}\n`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
