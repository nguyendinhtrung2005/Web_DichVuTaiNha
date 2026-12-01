import { requireVerifiedStaff } from './staff-eligibility.js'
import { HttpError } from './errors.js'
import { availabilityDto, branchDto } from './mapping.js'

const branchMissing = () => new HttpError(404, 'BRANCH_NOT_FOUND', 'Chưa tìm thấy chi nhánh được gán cho hồ sơ nhân viên.')

/**
 * Read-only areas and availability. Registration/editing stays BLOCKED until
 * the team approves the shift policy and admin permissions, so no write exists.
 */
export class StaffAreaService {
  constructor({ repository }) {
    this.repository = repository
  }

  async employee(actor) {
    const employee = await this.repository.findEmployeeByUserId(actor.userId)
    requireVerifiedStaff(employee)
    return employee
  }

  async branch(actor) {
    const employee = await this.employee(actor)
    const branch = await this.repository.findBranch(employee.branchId)
    if (!branch) throw branchMissing()
    return { data: branchDto(branch), timezone: 'Asia/Ho_Chi_Minh' }
  }

  async availability(actor, query) {
    const employee = await this.employee(actor)
    const rows = await this.repository.findAvailability(employee.id, query)
    const truncated = rows.length > 500
    return {
      data: rows.slice(0, 500).map(availabilityDto),
      range: { from: query.from, to: query.to, timezone: 'Asia/Ho_Chi_Minh' },
      truncated,
      branchId: employee.branchId,
    }
  }
}
