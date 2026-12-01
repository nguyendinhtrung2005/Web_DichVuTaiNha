import { staffingState } from '../../shared/staffing-v1.js';
import { OrderError } from './domain.js';
const statuses = { PENDING: 'Đơn chờ xác nhận', CONFIRMED: 'Đơn đã xác nhận', IN_PROGRESS: 'Đang thực hiện', COMPLETED: 'Hoàn thành dịch vụ', CANCELLED: 'Đơn đã hủy' };
const invalid = () => new OrderError(503, 'CONTEXT_DATA_INVALID', 'Chưa đọc được thông tin đơn an toàn.');
const entity = value => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
// MysqlOrderRepository sets each session to UTC and mysql2 returns dateStrings.
// Only the known SQL format is interpreted as UTC; ambiguous timezone-less ISO is rejected.
function historyDate(value) {
  if (value instanceof Date) { if (!Number.isFinite(value.getTime())) throw invalid(); return value; }
  if (typeof value !== 'string') throw invalid();
  const sql = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?$/.exec(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  const parts = sql || iso; if (!parts) throw invalid();
  const [,year,month,day,hour,minute,second] = parts.map(Number), calendar = new Date(0);
  calendar.setUTCFullYear(year,month-1,day);
  if (month<1||month>12||day<1||calendar.getUTCFullYear()!==year||calendar.getUTCMonth()!==month-1||calendar.getUTCDate()!==day||hour>23||minute>59||second>59) throw invalid();
  const date = new Date(sql ? value.replace(' ','T')+'Z' : value);
  if (!Number.isFinite(date.getTime())) throw invalid(); return date;
}
export class OrderContextService {
  constructor(repository, {staffingEnabled=false}={}) { this.repository = repository; this.staffingEnabled=staffingEnabled===true; }
  async get({ bookingIds, actorUserId }) {
    const snapshot = await this.repository.findStaffContexts(bookingIds, actorUserId);
    if (!snapshot || !Array.isArray(snapshot.bookings) || !Array.isArray(snapshot.history)) throw invalid();
    const contexts = new Map();
    for (const row of snapshot.bookings) {
      const id = String(row.id);
      if (!entity(id) || !bookingIds.includes(id) || contexts.has(id) || !Object.hasOwn(statuses, row.status)) throw invalid();
      contexts.set(id, { id, status: row.status, cancellationPending: false, history: [] });
    }
    if (contexts.size !== bookingIds.length) throw new OrderError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn được phân công.');
    for (const row of snapshot.history) {
      const context = contexts.get(String(row.bookingId));
      if (!context || !Object.hasOwn(statuses, row.status) || row.at == null) throw invalid();
      const at = historyDate(row.at);
      let event; try { event = JSON.parse(row.note); } catch { event = null; }
      let label = statuses[row.status];
      if (event && ['CUSTOMER_CANCEL_REQUESTED','CUSTOMER_CANCEL_RESOLVED'].includes(event.type)) {
        if (event.version !== 1) throw invalid();
        if (event.type === 'CUSTOMER_CANCEL_REQUESTED') { context.cancellationPending = true; label = 'Khách hàng yêu cầu hủy'; }
        else {
          if (!['approved','rejected'].includes(event.status)) throw invalid();
          context.cancellationPending = false; label = event.status === 'approved' ? 'Yêu cầu hủy được duyệt' : 'Yêu cầu hủy bị từ chối';
        }
      }
      if (event?.version === 1 && event.type === 'ADMIN_STAFF_REPLACED') label = 'Đội thực hiện đã được cập nhật';
      if (event?.version === 1 && event.type === 'ADMIN_STAFF_RESCHEDULED') label = 'Lịch dịch vụ đã đổi, cần xác nhận lại';
      // Staff history does not expose raw notes, internal actor ids, customer PII or journal metadata.
      context.history.push({ at: at.toISOString(), label, by: 'CleanHome' });
    }
    for (const row of snapshot.bookings) {
      const context=contexts.get(String(row.id));let state;
      try {state=staffingState(row,(snapshot.assignments||[]).filter(a=>String(a.bookingId)===String(row.id)),{enabled:this.staffingEnabled});}
      catch {throw invalid();}
      if (state) {
        const receipts=snapshot.history.filter(h=>String(h.bookingId)===String(row.id)).flatMap(h=>{try{return[JSON.parse(h.note)];}catch{return[];}});
        const acknowledged=state.assignmentIds.every(id=>receipts.some(r=>r.kind==='cleanhome.staff-transition'&&r.version===1&&r.staffingPlanId===state.planId&&r.staffAcknowledged===true&&r.operation?.assignmentId===id&&r.operation?.toStatus==='DONE'));
        context.staffing={source:'order-service',version:state.version,enforced:true,planId:state.planId,requiredStaffCount:state.requiredStaffCount,assignmentIds:state.assignmentIds,
          canStart:state.canStart&&!context.cancellationPending,canCompleteBooking:state.canCompleteBooking&&acknowledged,
          blockingReason:context.cancellationPending?'CANCELLATION_PENDING':state.blockingReason};
      }
    }    return { bookings: bookingIds.map(id => contexts.get(id)) };
  }
}
