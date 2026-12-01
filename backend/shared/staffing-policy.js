import { HttpError } from './http.js';

// Current schemas have no approved booking staffing snapshot/readiness contract.
// Acceptance and cached completed operations stay available; new start/complete fail closed.
export function requireStaffingPolicy(nextStatus) {
  if (['in_progress', 'done', 'IN_PROGRESS', 'COMPLETED', 'DONE'].includes(nextStatus)) {
    throw new HttpError(409, 'STAFFING_POLICY_REQUIRED', 'Chưa xác nhận quy tắc đủ nhân viên. Liên hệ người quản lý trước khi bắt đầu hoặc hoàn thành công việc.');
  }
}
