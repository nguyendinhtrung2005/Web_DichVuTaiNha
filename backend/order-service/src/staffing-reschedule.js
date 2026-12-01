import {protectOrderPayment} from '../../shared/payment-ledger-transaction.js';
import { createHash } from 'node:crypto';
import { HttpError } from '../../shared/http.js';
import { cancellationPending, staffingSnapshot } from '../../shared/staffing-v1.js';
import { decodeJournal } from './domain.js';

const fail = (status, code, message) => { throw new HttpError(status, code, message); };
const id = value => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const fields = ['expectedPlanId', 'scheduledAt', 'operationId', 'reason'];

export function rescheduleInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== fields.length
    || fields.some(key => !Object.hasOwn(value, key)) || !uuid(value.expectedPlanId) || !uuid(value.operationId)
    || typeof value.scheduledAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00(?:\.000)?Z$/.test(value.scheduledAt)
    || typeof value.reason !== 'string' || value.reason.trim().length < 3 || value.reason.length > 1000) fail(400, 'INVALID_INPUT', 'Yêu cầu đổi lịch không hợp lệ.');
  const start = new Date(value.scheduledAt);
  if (!Number.isFinite(start.getTime()) || start.toISOString().replace('.000Z', 'Z') !== value.scheduledAt.replace('.000Z', 'Z')) fail(400, 'INVALID_SCHEDULE', 'Ngày giờ không tồn tại hoặc chưa đúng định dạng UTC.');
  return { expectedPlanId: value.expectedPlanId.toLowerCase(), scheduledAt: start.toISOString(), operationId: value.operationId.toLowerCase(), reason: value.reason.trim() };
}

export function createStaffingRescheduler(pool) {
  return {
    async reschedule(bookingId, actorUserId, rawInput) {
      const input = rescheduleInput(rawInput);
      if (!id(bookingId) || !id(actorUserId)) fail(400, 'INVALID_INPUT', 'Đơn hoặc tài khoản không hợp lệ.');
      const requestHash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
      const connection = await pool.getConnection(); let began = false, discarded = false;
      try {
        const [columns] = await connection.execute("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND ((table_name='bookings' AND column_name IN ('required_staff_count','staffing_snapshot')) OR (table_name='notifications' AND column_name IN ('user_id','booking_id','content','read_at')))");
        const [tables] = await connection.execute("SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND engine='InnoDB' AND table_name IN ('bookings','assignments','notifications','branch_services','service_auto_assignment_config','service_required_skills','employee_availability','voucher_redemptions','booking_status_history')");
        if (columns.length !== 6 || tables.length !== 9) fail(503, 'STAFFING_SCHEMA_NOT_READY', 'Chưa có schema giao dịch staffing, lịch và thông báo đã kiểm chứng.');
        await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
        await connection.query('SET SESSION innodb_lock_wait_timeout=2');
        await connection.beginTransaction(); began = true;
        // Match Staff's assignment -> Order booking lock order; never reverse these locks.
        const [assignments] = await connection.execute('SELECT id,employee_id,status,check_in_at,check_out_at FROM assignments WHERE booking_id=? ORDER BY id FOR UPDATE', [bookingId]);
        const [bookings] = await connection.execute('SELECT * FROM bookings WHERE id=? FOR UPDATE', [bookingId]);
        const booking = bookings[0]; if (!booking) fail(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn dịch vụ.');
        const [history] = await connection.execute('SELECT id,booking_id AS bookingId,changed_by AS changedBy,status,note FROM booking_status_history WHERE booking_id=? ORDER BY id LIMIT 1001', [bookingId]);
        if (history.length > 1000) fail(503, 'STAFFING_HISTORY_LIMIT', 'Lịch sử đơn vượt giới hạn xử lý an toàn.');
        const events = history.flatMap(row => { try { const event = JSON.parse(row.note); return event && typeof event === 'object' ? [event] : []; } catch { return []; } });
        const prior = events.filter(event => event.version === 1 && event.type === 'ADMIN_STAFF_RESCHEDULED' && event.operationId === input.operationId);
        if (prior.length > 1) fail(503, 'STAFFING_DATA_INVALID', 'Mã đổi lịch có nhiều bản ghi.');
        if (prior.length) {
          const event = prior[0];
          if (event.requestHash !== requestHash || event.actorUserId !== actorUserId) fail(409, 'IDEMPOTENCY_CONFLICT', 'Mã yêu cầu đã được dùng với nội dung khác.');
          const saved = staffingSnapshot({ requiredStaffCount: event.resultSnapshot?.requiredStaffCount, staffingSnapshot: event.resultSnapshot });
          if (!saved || saved.planId !== input.operationId || saved.schedule?.scheduledAt !== input.scheduledAt) fail(503, 'STAFFING_DATA_INVALID', 'Không xác minh được kết quả đổi lịch đã lưu.');
          await connection.commit(); began = false; return { bookingId, requiredStaffCount: saved.requiredStaffCount, snapshot: saved };
        }
        await protectOrderPayment(connection,'booking',bookingId,{mutate:true});
        const plan = staffingSnapshot({ requiredStaffCount: booking.required_staff_count, staffingSnapshot: booking.staffing_snapshot });
        if (!plan) fail(409, 'STAFFING_POLICY_REQUIRED', 'Đơn cũ chưa có kế hoạch nhân viên đã xác nhận.');
        if (plan.planId === input.operationId || events.some(event => event.operationId === input.operationId)) fail(409, 'IDEMPOTENCY_CONFLICT', 'Mã yêu cầu đã được dùng cho thao tác khác.');
        if (plan.planId !== input.expectedPlanId) fail(409, 'STAFFING_PLAN_CHANGED', 'Kế hoạch đã thay đổi. Hãy tải lại trước khi đổi lịch.');
        if (!['PENDING', 'CONFIRMED'].includes(booking.status)) fail(409, 'STAFFING_CHANGE_NOT_ALLOWED', 'Không đổi lịch khi đơn đã bắt đầu, hoàn thành hoặc hủy.');
        if (cancellationPending(history)) fail(409, 'CANCELLATION_PENDING', 'Đơn đang có yêu cầu hủy chờ xử lý.');
        const receipts = history.map(row => decodeJournal({ ...row, id: String(row.id), bookingId: String(row.bookingId), changedBy: String(row.changedBy) })).filter(Boolean);
        if (receipts.some(row => !row.staffAcknowledged)) fail(409, 'STAFFING_ACK_PENDING', 'Còn thao tác nhân viên cần đối soát trước khi đổi lịch.');
        if (receipts.some(row => ['IN_PROGRESS', 'DONE'].includes(row.operation.toStatus))) fail(409, 'STAFFING_CHANGE_NOT_ALLOWED', 'Công việc đã ghi nhận bắt đầu; không tự đổi lịch.');
        const planned = plan.assignmentIds.map((assignmentId, index) => assignments.find(row => String(row.id) === assignmentId && String(row.employee_id) === plan.employeeIds[index]));
        if (planned.some(row => !row) || assignments.some(row => !['CANCELLED', 'REJECTED'].includes(row.status) && !plan.assignmentIds.includes(String(row.id)))) fail(409, 'STAFFING_POLICY_INVALID', 'Phân công không khớp với kế hoạch đã chốt.');
        if (planned.some(row => !['ASSIGNED', 'ACCEPTED'].includes(row.status) || row.check_in_at != null || row.check_out_at != null)) fail(409, 'STAFFING_CHANGE_NOT_ALLOWED', 'Có nhân viên đã bắt đầu, hoàn thành hoặc cần xử lý phân công.');
        const instant = value => value instanceof Date ? value : new Date(typeof value === 'string' && /^\d{4}-\d{2}-\d{2} /.test(value) ? value.replace(' ', 'T') + 'Z' : value);
        const oldStart = instant(booking.scheduled_start), oldEnd = instant(booking.scheduled_end), start = new Date(input.scheduledAt), duration = (oldEnd - oldStart) / 60000, end = new Date(start.getTime() + duration * 60000);
        const localMinutes = (start.getUTCHours() * 60 + start.getUTCMinutes() + 420) % 1440;
        if (!Number.isSafeInteger(duration) || duration < 1 || !Number.isFinite(end.getTime()) || start <= new Date() || end > new Date('2038-01-19T03:14:07Z') || String(booking.branch_id) !== plan.branchId
          || localMinutes % 30 !== 0 || !((localMinutes >= 420 && localMinutes <= 630) || (localMinutes >= 780 && localMinutes <= 960))) fail(422, 'INVALID_SCHEDULE', 'Chọn lịch tương lai theo khung giờ dịch vụ, giữ nguyên thời lượng và chi nhánh.');
        if (start.getTime() === oldStart.getTime()) fail(422, 'SCHEDULE_UNCHANGED', 'Lịch mới trùng lịch hiện tại.');
        const [entitlements] = await connection.execute('SELECT id FROM booking_items WHERE booking_id=? AND entitlement_id IS NOT NULL LIMIT 1', [bookingId]);
        const [vouchers] = await connection.execute("SELECT id FROM voucher_redemptions WHERE booking_id=? AND status<>'CANCELLED' LIMIT 1", [bookingId]);
        if (entitlements.length || vouchers.length) fail(409, 'RESCHEDULE_BILLING_POLICY_REQUIRED', 'Đơn có quyền gói hoặc voucher cần quy tắc đổi lịch được xác nhận riêng.');
        const [items] = await connection.execute('SELECT DISTINCT service_id AS serviceId FROM booking_items WHERE booking_id=?', [bookingId]);
        if (items.length !== 1 || String(items[0].serviceId) !== plan.serviceId) fail(409, 'STAFFING_SERVICE_SCOPE_REQUIRED', 'Phạm vi dịch vụ không còn khớp kế hoạch.');
        const [branches] = await connection.execute("SELECT b.id FROM branches b JOIN branch_services bs ON bs.branch_id=b.id WHERE b.id=? AND b.status='ACTIVE' AND bs.service_id=? AND bs.is_active=TRUE FOR UPDATE", [plan.branchId, plan.serviceId]);
        if (!branches.length) fail(422, 'SERVICE_NOT_ENABLED', 'Chi nhánh chưa được xác nhận cung cấp dịch vụ.');
        const [config] = await connection.execute('SELECT skills_verified FROM service_auto_assignment_config WHERE service_id=? FOR UPDATE', [plan.serviceId]);
        if (Number(config[0]?.skills_verified) !== 1) fail(422, 'SKILLS_UNVERIFIED', 'Chưa xác minh yêu cầu kỹ năng của dịch vụ.');
        const users = new Set();
        for (const employeeId of [...plan.employeeIds].sort((a, b) => BigInt(a) < BigInt(b) ? -1 : 1)) {
          const [employees] = await connection.execute("SELECT e.id,e.user_id AS userId FROM employees e JOIN users u ON u.id=e.user_id WHERE e.id=? AND e.branch_id=? AND e.status='ACTIVE' AND e.verification_status='VERIFIED' AND u.role='EMPLOYEE' AND u.status='ACTIVE' FOR UPDATE", [employeeId, plan.branchId]);
          if (!employees.length || !id(String(employees[0].userId)) || users.has(String(employees[0].userId))) fail(422, 'EMPLOYEE_UNAVAILABLE', 'Có nhân viên không đủ điều kiện hoặc khác chi nhánh.');
          const [skills] = await connection.execute('SELECT r.skill_id FROM service_required_skills r LEFT JOIN employee_skills e ON e.employee_id=? AND e.skill_id=r.skill_id WHERE r.service_id=? AND e.employee_id IS NULL LIMIT 1', [employeeId, plan.serviceId]);
          if (skills.length) fail(422, 'EMPLOYEE_SKILL_MISMATCH', 'Có nhân viên thiếu kỹ năng yêu cầu.');
          const [available] = await connection.execute("SELECT id FROM employee_availability WHERE employee_id=? AND status='AVAILABLE' AND starts_at<=? AND ends_at>=? LIMIT 1", [employeeId, start, end]);
          if (!available.length) fail(422, 'EMPLOYEE_NOT_AVAILABLE', 'Có nhân viên không khả dụng trong toàn bộ lịch mới.');
          const [overlap] = await connection.execute("SELECT a.id FROM assignments a JOIN bookings b ON b.id=a.booking_id WHERE a.employee_id=? AND a.booking_id<>? AND a.status NOT IN ('CANCELLED','REJECTED','COMPLETED','DONE') AND (b.scheduled_end IS NULL OR (b.scheduled_start<? AND b.scheduled_end>?)) LIMIT 1", [employeeId, bookingId, end, start]);
          if (overlap.length) fail(409, 'SCHEDULE_CONFLICT', 'Có nhân viên đã có việc trong lịch mới.');
          users.add(String(employees[0].userId));
        }
        // A new assignment generation invalidates every old confirmation/key without rewriting immutable journals.
        for (const row of planned) {
          const [updated] = await connection.execute("UPDATE assignments SET status='CANCELLED' WHERE id=? AND booking_id=? AND employee_id=? AND status=?", [String(row.id), bookingId, String(row.employee_id), row.status]);
          if (updated.affectedRows !== 1) fail(409, 'STAFFING_PLAN_CHANGED', 'Phân công đã thay đổi. Hãy tải lại.');
        }
        const assignmentIds = [];
        for (const employeeId of plan.employeeIds) {
          const [created] = await connection.execute("INSERT INTO assignments(booking_id,employee_id,status) VALUES(?,?,'ASSIGNED')", [bookingId, employeeId]);
          if (!id(String(created.insertId))) fail(503, 'STAFFING_DATA_INVALID', 'Không xác minh được phân công lịch mới.');
          assignmentIds.push(String(created.insertId));
        }
        const next = { ...plan, planId: input.operationId, previousPlanId: plan.planId, revision: Number.isSafeInteger(plan.revision) ? plan.revision + 1 : 1,
          assignmentIds, schedule: { version: 1, scheduledAt: start.toISOString(), scheduledEnd: end.toISOString() }, confirmationReset: 'NEW_ASSIGNMENT_GENERATION',
          createdByUserId: actorUserId, createdAt: new Date().toISOString(), requestHash };
        const [updated] = await connection.execute('UPDATE bookings SET scheduled_start=?,scheduled_end=?,staffing_snapshot=? WHERE id=?', [start, end, JSON.stringify(next), bookingId]);
        if (updated.affectedRows !== 1) fail(409, 'STAFFING_PLAN_CHANGED', 'Không lưu được lịch mới.');
        const event = { version: 1, type: 'ADMIN_STAFF_RESCHEDULED', operationId: input.operationId, actorUserId, requestHash, previousSnapshot: plan, resultSnapshot: next,
          previousSchedule: { scheduledAt: oldStart.toISOString(), scheduledEnd: oldEnd.toISOString() }, reason: input.reason };
        const note = JSON.stringify(event); if (Buffer.byteLength(note) > 65000) fail(503, 'STAFFING_DATA_INVALID', 'Lịch sử đổi lịch vượt giới hạn lưu trữ.');
        await connection.execute('INSERT INTO booking_status_history(booking_id,changed_by,status,note) VALUES(?,?,?,?)', [bookingId, actorUserId, booking.status, note]);
        if (!id(String(booking.customer_id))) fail(503, 'STAFFING_DATA_INVALID', 'Không xác minh được khách hàng của đơn.');
        users.add(String(booking.customer_id));
        const local = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }).format(start);
        for (const userId of users) {
          const content = userId === String(booking.customer_id) ? 'Lịch đơn #' + bookingId + ' đã đổi sang ' + local + '. Đội thực hiện đang chờ xác nhận lại.'
            : 'Lịch đơn #' + bookingId + ' đã đổi sang ' + local + '. Phân công lịch cũ đã hủy; hãy mở Công việc và tiếp nhận phân công lịch mới.';
          await connection.execute('INSERT INTO notifications(user_id,booking_id,content) VALUES(?,?,?)', [userId, bookingId, content]);
        }
        await connection.commit(); began = false;
        return { bookingId, requiredStaffCount: next.requiredStaffCount, snapshot: next };
      } catch (error) {
        if (began) { try { await connection.rollback(); } catch { connection.destroy(); discarded = true; } }
        if (['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(error?.code)) fail(409, 'STAFFING_CONCURRENT_CHANGE', 'Có thao tác khác đang cập nhật. Hãy thử lại cùng yêu cầu.');
        throw error;
      } finally { if (!discarded) connection.release(); }
    },
  };
}
