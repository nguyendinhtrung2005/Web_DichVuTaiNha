import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { inspectLocalDatabasePlan } from '../../scripts/check-local-database-plan.mjs';
import {checkpointTarget,readCheckpointProfile} from './checkpoint-target.mjs';
import {prepareTeamDatabase} from '../../scripts/prepare-team-database.mjs';

const database = 'cleanhome_team_local';
const principal = role => `cleanhome_${role}_local`;
const portalReads = `users addresses branches employees employee_availability service_categories services skills employee_skills certificates bookings booking_items assignments booking_status_history payments reviews notifications vouchers voucher_services voucher_redemptions product_categories products product_images product_inventory product_services product_stock_reservations product_orders product_order_items staff_assignment_transition_operations branch_services branch_service_areas service_auto_assignment_config service_required_skills booking_decision_history payment_intents payment_attempts payment_confirmations refund_obligations refund_transactions payment_audit admin_change_receipts review_moderation`.split(' ');
const portalWrites = {
  users: ['INSERT', 'UPDATE'], addresses: ['INSERT', 'UPDATE'], employees: ['INSERT', 'UPDATE'],
  services: ['INSERT', 'UPDATE'], bookings: ['INSERT', 'UPDATE'], booking_items: ['INSERT'],
  assignments: ['INSERT', 'UPDATE'], booking_status_history: ['INSERT', 'UPDATE'], payments: ['INSERT', 'UPDATE'],
  reviews: ['INSERT'], notifications: ['INSERT', 'UPDATE'], product_categories: ['INSERT', 'UPDATE', 'DELETE'],
  products: ['INSERT', 'UPDATE', 'DELETE'], product_images: ['INSERT', 'UPDATE', 'DELETE'],
  product_inventory: ['INSERT', 'UPDATE'], product_services: ['INSERT', 'DELETE'],
  product_stock_reservations: ['INSERT', 'UPDATE'], product_orders: ['INSERT', 'UPDATE'], product_order_items: ['INSERT'],
  staff_assignment_transition_operations: ['UPDATE'], booking_decision_history: ['INSERT'],
  payment_intents: ['INSERT', 'UPDATE'], payment_attempts: ['INSERT', 'UPDATE'], payment_confirmations: ['INSERT'],
  refund_obligations: ['INSERT', 'UPDATE'], payment_audit: ['INSERT'],
  admin_change_receipts: ['INSERT', 'UPDATE'], review_moderation: ['INSERT', 'UPDATE'],
};

/** Offline authorization proposal. This module has no MySQL client or apply entry point. */
export function localAccessPlan(tableNames,target) {
  const approvedTarget=checkpointTarget(target);
  const tables = new Set(tableNames);
  const roles = {
    portal: Object.fromEntries(portalReads.map(table => [table, ['SELECT', ...(portalWrites[table] ?? [])]])),
    auth: { users: ['SELECT'], employees: ['SELECT'] },
    order: {
      users: ['SELECT'], employees: ['SELECT'], assignments: ['SELECT'],
      bookings: ['SELECT', 'UPDATE (status)'],
      booking_status_history: ['SELECT', 'INSERT', 'UPDATE (note)'],
    },
    staff: Object.fromEntries(`users branches employees employee_availability assignments bookings booking_items services booking_status_history notifications staff_assignment_transition_operations`.split(' ').map(table => [table,
      table === 'assignments' ? ['SELECT', 'UPDATE (status, check_in_at, check_out_at)']
        : table === 'notifications' ? ['SELECT', 'UPDATE (read_at)']
          : table === 'staff_assignment_transition_operations' ? ['SELECT', 'INSERT', 'UPDATE'] : ['SELECT'],
    ])),
  };
  const statements = [];
  for (const [role, permissions] of Object.entries(roles)) {
    const account = `'${principal(role)}'@'127.0.0.1'`;
    statements.push({ sql: `CREATE USER ${account} IDENTIFIED BY ?`, parameters: [`NEW_${role.toUpperCase()}_SECRET_32_RANDOM_BYTES`], nonTransactional: true });
    for (const [table, privileges] of Object.entries(permissions)) {
      if (!tables.has(table)) throw new Error('ACCESS_PLAN_TABLE_NOT_IN_APPROVED_SCHEMA');
      statements.push({ sql: `GRANT ${privileges.join(', ')} ON \`${database}\`.\`${table}\` TO ${account}`, parameters: [], nonTransactional: true });
    }
  }
  return {
    version: 1, status: 'UNAPPROVED_OFFLINE_PLAN',
    target: approvedTarget,
    principals: Object.keys(roles).map(role => ({ role, name: principal(role), host: '127.0.0.1', permissions: roles[role] })),
    statements, seedRows: 0, applicationWrites: 0, featureActivation: false,
    failure: { stopImmediately: true, preserveDatadirAndLog: true, automaticRetry: false, automaticDropOrRevoke: false },
  };
}

async function main() {
  if(process.argv.length!==5)throw Error('USAGE_PROFILE_PATH_PROFILE_SHA256_OUTPUT_PATH_NO_SQL');
  const {target}=await readCheckpointProfile(process.argv[2],process.argv[3]);
  const {sql}=await prepareTeamDatabase(database);
  const schema = inspectLocalDatabasePlan(sql);
  const plan = localAccessPlan(schema.tableNames,target);
  const json = JSON.stringify(plan, null, 2) + '\n';
  const output = process.argv[4];
  await writeFile(output, json, { flag: 'wx' });
  process.stdout.write(JSON.stringify({ status: plan.status, sha256: createHash('sha256').update(json).digest('hex'), principals: plan.principals.length, statements: plan.statements.length, databaseConnections: 0, SQLExecuted: 0 }, null, 2) + '\n');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(error => { process.stderr.write((error.code==='PRIVATE_CHECKPOINT_EVIDENCE_REQUIRED'?'PRIVATE_CHECKPOINT_EVIDENCE_REQUIRED': 'ACCESS_PLAN_PREPARATION_FAILED_NO_SQL_EXECUTED')+'\n'); process.exitCode = 1; });
