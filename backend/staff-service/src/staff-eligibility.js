import { HttpError } from './errors.js'

// Database-backed eligibility; missing/unknown verification never grants Staff access.
export function requireVerifiedStaff(employee) {
  if (!employee || employee.status !== 'ACTIVE' || employee.userStatus !== 'ACTIVE' || !['EMPLOYEE', 'STAFF'].includes(employee.userRole)) {
    throw new HttpError(403, 'STAFF_INACTIVE', 'Tài khoản hoặc hồ sơ nhân viên không còn hoạt động.')
  }
  if (employee.verificationStatus !== 'VERIFIED') {
    throw new HttpError(403, 'STAFF_VERIFICATION_REQUIRED', 'Hồ sơ nhân viên chưa được xác minh hợp lệ.')
  }
  return employee
}
