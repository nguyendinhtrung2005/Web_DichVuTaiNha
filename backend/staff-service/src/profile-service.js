import { HttpError } from './errors.js'
import { requireVerifiedStaff } from './staff-eligibility.js'

const missing = () => new HttpError(404, 'EMPLOYEE_PROFILE_NOT_FOUND', 'Chưa tìm thấy hồ sơ nhân viên của tài khoản này.')
const invalidData = () => new HttpError(503, 'INVALID_DATABASE_DATA', 'Thông tin hồ sơ đã lưu chưa hợp lệ.')
const dateOnly = value => {
  if (value === null || value === undefined) return null
  if (value instanceof Date && !Number.isFinite(value.getTime())) throw invalidData()
  const date = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + 'T00:00:00Z'))
    || new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date) throw invalidData()
  return date
}

export class StaffProfileService {
  constructor({ repository }) { this.repository = repository }

  async profile(actor) {
    const employee = await this.repository.findEmployeeByUserId(actor.userId)
    if (!employee) throw missing()
    requireVerifiedStaff(employee)
    const row = await this.repository.findStaffProfileByEmployeeId(employee.id)
    if (!row) throw missing()
    if (!row.branchName || !row.branchAddress || !row.branchStatus) throw new HttpError(404, 'BRANCH_NOT_FOUND', 'Chưa tìm thấy chi nhánh được gán cho hồ sơ nhân viên.')
    if (!Number.isSafeInteger(Number(row.experienceYears)) || Number(row.experienceYears) < 0
      || !/^\d+(?:\.\d{1,2})?$/.test(String(row.responseRate)) || Number(row.responseRate) > 100) throw invalidData()
    if (row.skills.length > 100 || row.certificates.length > 100) throw new HttpError(503, 'PROFILE_TOO_LARGE', 'Hồ sơ có quá nhiều kỹ năng hoặc chứng chỉ để hiển thị.')
    return {
      data: {
        fullName: row.fullName,
        phone: row.phone,
        employee: {
          status: row.employeeStatus,
          verificationStatus: row.verificationStatus,
          experienceYears: Number(row.experienceYears),
          responseRate: String(row.responseRate),
        },
        branch: { id: row.branchId, name: row.branchName, addressText: row.branchAddress },
        skills: row.skills.map(skill => ({ name: skill.name, level: skill.level })),
        certificates: row.certificates.map(certificate => ({
          skillName: certificate.skillName,
          issuedAt: dateOnly(certificate.issuedAt),
          expiresAt: dateOnly(certificate.expiresAt),
          verificationStatus: certificate.verificationStatus,
        })),
      },
      timezone: 'Asia/Ho_Chi_Minh',
    }
  }
}
