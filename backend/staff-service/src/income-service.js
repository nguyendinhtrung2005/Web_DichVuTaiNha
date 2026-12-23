import { requireVerifiedStaff } from './staff-eligibility.js'
import { HttpError } from './errors.js'

const unavailable = () => new HttpError(503, 'INCOME_DATA_UNAVAILABLE', 'Chưa thể tải dữ liệu đơn hoàn thành từ Order Service.')

export class StaffIncomeService {
  constructor({ repository, orderClient }) {
    this.repository = repository
    this.orderClient = orderClient
  }

  async estimate(actor, query) {
    const employee = await this.repository.findEmployeeByUserId(actor.userId)
    requireVerifiedStaff(employee)
    if (!this.orderClient?.getStaffIncome) throw unavailable()
    const report = await this.orderClient.getStaffIncome({ actorUserId: String(actor.userId), month: query.month })
    const totals = report.items.reduce((sum, item) => ({
      grossVnd: sum.grossVnd + item.grossVnd,
      staffVnd: sum.staffVnd + item.staffVnd,
      systemVnd: sum.systemVnd + item.systemVnd,
      fundVnd: sum.fundVnd + item.fundVnd,
    }), { grossVnd: 0, staffVnd: 0, systemVnd: 0, fundVnd: 0 })
    return {
      period: report.period,
      policy: report.policy,
      counts: { completedOrders: report.items.length, services: report.items.filter(item => item.type === 'SERVICE').length, products: report.items.filter(item => item.type === 'PRODUCT').length },
      totals,
      items: report.items,
      payout: { status: 'NOT_INTEGRATED' },
    }
  }
}
