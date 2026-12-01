import { requireStaffingTransition, staffingState, cancellationPending, StaffingPolicyError } from '../../shared/staffing-v1.js'
import { requireStaffingPolicy } from '../../shared/staffing-policy.js'
import { OrderError, decodeJournal, transitionDecision } from './domain.js'
const fields = ['id', 'bookingId', 'assignmentId', 'employeeId', 'actorUserId', 'fromStatus', 'toStatus']
const steps = ['ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'DONE']
const conflict = () => { throw new OrderError(409, 'IDEMPOTENCY_CONFLICT', 'Mã thao tác đã được dùng với nội dung khác.') }
function existing(tx, operation) {
  const matches = tx.matchingHistoryRows.map(decodeJournal).filter(Boolean)
  if (matches.length > 1) throw new OrderError(503, 'JOURNAL_CORRUPT', 'Có nhiều bản ghi cho cùng mã thao tác.')
  const result = matches[0]
  if (result && fields.some(field => result.operation[field] !== operation[field])) conflict()
  return result
}
function target(tx, operation, active = true) {
  if (!tx.booking) throw new OrderError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn dịch vụ.')
  const row = tx.assignments.find(row => row.id === operation.assignmentId)
  if (!row || row.bookingId !== operation.bookingId || row.employeeId !== operation.employeeId || row.actorUserId !== operation.actorUserId) throw new OrderError(409, 'STALE_ASSIGNMENT', 'Phân công không còn khớp với đơn và nhân viên.')
  if (active && (row.status === 'CANCELLED' || row.userStatus !== 'ACTIVE' || row.employeeStatus !== 'ACTIVE' || !['EMPLOYEE', 'STAFF'].includes(row.userRole))) throw new OrderError(409, 'ASSIGNMENT_NOT_ACTIVE', 'Phân công hoặc nhân viên không còn hoạt động.')
  return row
}
function iso(value) {
  if (value == null) return null
  const time = value instanceof Date ? value : new Date(String(value).replace(' ', 'T') + (/Z$|[+-]\d\d:\d\d$/.test(String(value)) ? '' : 'Z'))
  if (!Number.isFinite(time.getTime())) throw new OrderError(503, 'DATA_INTEGRITY_ERROR', 'Thời điểm công việc chưa đọc được.')
  return time.toISOString()
}
export class OrderTransitionService {
  constructor(repository, {staffingEnabled=false,workloadRequired=false}={}) { this.repository = repository; this.staffingEnabled = staffingEnabled === true; this.workloadRequired = workloadRequired === true }
  async lookup(operation) {
    return this.repository.transactOperation(operation, async tx => {
      const recorded = existing(tx, operation)
      if (recorded) return recorded.ack
      target(tx, operation)
      throw new OrderError(404, 'TRANSITION_NOT_FOUND', 'Chưa ghi nhận thao tác này.')
    })
  }
  async apply(operation) {
    return this.repository.transactOperation(operation, async tx => {
      const recorded = existing(tx, operation)
      if (recorded) return recorded.ack
      const decision = transitionDecision({ booking: tx.booking, assignments: tx.assignments, records: tx.historyRows.map(decodeJournal).filter(Boolean) }, operation)
      if (operation.toStatus === 'IN_PROGRESS') {
        if (this.workloadRequired && typeof tx.assertEmployeeAvailable !== 'function') throw new OrderError(503,'EMPLOYEE_WORKLOAD_PROTOCOL_NOT_READY','Chưa xác minh được điều phối công việc.');
        if (typeof tx.assertEmployeeAvailable === 'function') await tx.assertEmployeeAvailable();
      }
      // Historical receipts are replayed above; new commands still need authoritative staffing policy.
      try {
        if (cancellationPending(tx.historyRows)) throw new OrderError(409,'CANCELLATION_PENDING','Đơn đang có yêu cầu hủy chờ xử lý.');
        if (this.staffingEnabled && tx.booking.staffingSnapshot != null) staffingState(tx.booking,tx.assignments,{enabled:true});
        if (['IN_PROGRESS','DONE'].includes(operation.toStatus)) {
          if (!this.staffingEnabled) requireStaffingPolicy(operation.toStatus);
          const staffing=requireStaffingTransition(tx.booking,tx.assignments,operation,{enabled:this.staffingEnabled});
          decision.metadata.staffingPlanId=staffing.planId;
          // A durable receipt precedes Staff's local commit: never complete the booking here.
          if (operation.toStatus==='DONE') {
            decision.bookingStatus='IN_PROGRESS';
            decision.ack.booking.status='IN_PROGRESS';
            decision.metadata.ack.booking.status='IN_PROGRESS';
          }
        }
      } catch (error) {
        if (error instanceof StaffingPolicyError || error?.code==='STAFFING_POLICY_REQUIRED') throw new OrderError(error.status,error.code,error.message);
        throw error;
      }
      await tx.setBookingStatus(decision.bookingStatus)
      await tx.insertHistory(decision.metadata)
      return decision.ack
    })
  }
  async acknowledge(operation) {
    return this.repository.transactOperation(operation, async tx => {
      const recorded = existing(tx, operation)
      if (!recorded) { target(tx, operation); throw new OrderError(404, 'TRANSITION_NOT_FOUND', 'Chưa ghi nhận thao tác này.') }
      if (!recorded.staffAcknowledged) {
        const row = target(tx, operation, false)
        if (steps.indexOf(row.status) < steps.indexOf(operation.toStatus) || !steps.includes(row.status)) throw new OrderError(409, 'STALE_ASSIGNMENT', 'Staff chưa commit bước công việc cần xác nhận.')
        const occurredAt = iso(recorded.ack.occurredAt)
        if ((operation.toStatus === 'IN_PROGRESS' && iso(row.checkInAt) !== occurredAt)
          || (operation.toStatus === 'DONE' && (iso(row.checkOutAt) !== occurredAt || !iso(row.checkInAt) || iso(row.checkInAt) > occurredAt))) throw new OrderError(409, 'STALE_ASSIGNMENT', 'Thời điểm Staff lưu chưa khớp với thao tác đã ghi nhận.')
        const originalRow = tx.matchingHistoryRows.find(row => row.id === recorded.historyId)
        const metadata = JSON.parse(originalRow.note)
        metadata.staffAcknowledged = true
        let staffing=null;
        if (metadata.staffingPlanId!==undefined) {
          if (!this.staffingEnabled) throw new OrderError(409,'STAFFING_POLICY_REQUIRED','Cần bật lại contract đội thực hiện để đối soát.');
          try {staffing=staffingState(tx.booking,tx.assignments,{enabled:true});}
          catch(error){if(error instanceof StaffingPolicyError)throw new OrderError(error.status,error.code,error.message);throw error;}
          if (!staffing || staffing.planId!==metadata.staffingPlanId) throw new OrderError(409,'STAFFING_POLICY_INVALID','Snapshot đội thực hiện đã thay đổi.');
        }
        await tx.acknowledgeHistory(recorded.historyId, metadata)
        if (operation.toStatus==='DONE' && staffing?.allDone && tx.booking.status==='IN_PROGRESS') {
          for(const row of tx.assignments.filter(row=>staffing.assignmentIds.includes(row.id))){
            const start=iso(row.checkInAt),end=iso(row.checkOutAt);
            if(!start||!end||end<start||Date.parse(end)>Date.now()+1000)throw new OrderError(503,'DATA_INTEGRITY_ERROR','Thời điểm hoàn thành của đội chưa hợp lệ.');
          }
          const receipts=tx.historyRows.map(row=>{
            const value=decodeJournal(row);return value?{...value,planId:JSON.parse(row.note).staffingPlanId}:null;
          }).filter(Boolean);
          // This operation's ACK update is in the same open transaction. Other ACKs must already be durable.
          const allAcknowledged=staffing.assignmentIds.every(id=>receipts.some(receipt=>receipt.planId===staffing.planId
            &&receipt.operation.assignmentId===id&&receipt.operation.toStatus==='DONE'
            &&(receipt.staffAcknowledged||receipt.operation.id===operation.id)));
          if(allAcknowledged){await tx.setBookingStatus('COMPLETED');await tx.insertTeamCompletion(staffing);}
        }
      }
      return { operationId: operation.id, bookingId: operation.bookingId, assignmentId: operation.assignmentId, acknowledged: true }
    })
  }
  async pending(limit) {
    const rows = await this.repository.listPendingRows(limit), seen = new Set(), operations = []
    for (const row of rows) {
      const record = decodeJournal(row)
      if (!record || record.staffAcknowledged || seen.has(record.operation.id)) throw new OrderError(503, 'JOURNAL_CORRUPT', 'Danh sách đối chiếu chưa đọc được an toàn.')
      seen.add(record.operation.id); operations.push(record.operation)
    }
    return { operations }
  }
}
