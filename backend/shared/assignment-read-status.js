// Read-only compatibility for assignment rows, never booking or product-order states.
// Customer/Admin completion and rejected historical allocations use another stored dialect.
// This projection does not authorize a transition, change staffing requirements or update MySQL.
export function assignmentReadStatus(status) {
  if (status === 'COMPLETED') return 'DONE';
  if (status === 'REJECTED') return 'CANCELLED';
  return status; // Unknown values still fail existing contract/data-integrity validation.
}
