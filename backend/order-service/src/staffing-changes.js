import {protectOrderPayment} from '../../shared/payment-ledger-transaction.js';
import { createHash } from 'node:crypto';
import { HttpError } from '../../shared/http.js';
import { cancellationPending, staffingSnapshot } from '../../shared/staffing-v1.js';
import { decodeJournal } from './domain.js';

const fail = (status, code, message) => { throw new HttpError(status, code, message); };
const entityId = value => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const fields = ['expectedPlanId', 'assignmentId', 'replacementEmployeeId', 'operationId', 'reason'];
const dto = (bookingId, snapshot) => ({ bookingId, requiredStaffCount: snapshot.requiredStaffCount, snapshot });

export function replacementInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== fields.length
    || fields.some(key => !Object.hasOwn(input, key)) || !uuid(input.expectedPlanId) || !uuid(input.operationId)
    || !entityId(input.assignmentId) || !entityId(input.replacementEmployeeId)
    || typeof input.reason !== 'string' || input.reason.trim().length < 3 || input.reason.length > 1000) {
    fail(400, 'INVALID_INPUT', 'Yêu cầu thay nhân viên không hợp lệ.');
  }
  return { expectedPlanId: input.expectedPlanId.toLowerCase(), assignmentId: input.assignmentId,
    replacementEmployeeId: input.replacementEmployeeId, operationId: input.operationId.toLowerCase(), reason: input.reason.trim() };
}

/** Before-start changes only. Lock assignments BEFORE booking, matching Staff -> Order RPC order. */
export function createStaffingChanges(pool) {
  return {
    async replace(bookingId, actorUserId, rawInput) {
      const input = replacementInput(rawInput);
      if (!entityId(bookingId) || !entityId(actorUserId)) fail(400, 'INVALID_INPUT', 'Đơn hoặc tài khoản không hợp lệ.');
      const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
      const connection = await pool.getConnection();
      let began = false, discarded = false;
      try {
        const [columns] = await connection.execute("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND ((table_name='bookings' AND column_name IN ('required_staff_count','staffing_snapshot')) OR (table_name='notifications' AND column_name IN ('user_id','booking_id','content','read_at')))");
        if (columns.length !== 6) fail(503, 'STAFFING_SCHEMA_NOT_READY', 'Chưa có schema staffing và thông báo đã kiểm chứng.');
        const [tables] = await connection.execute("SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND engine='InnoDB' AND table_name IN ('bookings','assignments','notifications','branch_services','service_auto_assignment_config','service_required_skills','booking_status_history')");
        if (tables.length !== 7) fail(503, 'STAFFING_SCHEMA_NOT_READY', 'Chưa có schema điều phối giao dịch đã kiểm chứng.');
        await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
        await connection.query('SET SESSION innodb_lock_wait_timeout=2');
        await connection.beginTransaction(); began = true;
        // Do not acquire the booking first: Staff may hold an assignment while awaiting Order.
        const [assignments] = await connection.execute('SELECT id,employee_id,status,check_in_at,check_out_at FROM assignments WHERE booking_id=? ORDER BY id FOR UPDATE', [bookingId]);
        const [bookings] = await connection.execute('SELECT * FROM bookings WHERE id=? FOR UPDATE', [bookingId]);
        const booking = bookings[0];
        if (!booking) fail(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn dịch vụ.');
        await protectOrderPayment(connection,'booking',bookingId,{mutate:true});
        const [history] = await connection.execute('SELECT id,booking_id AS bookingId,changed_by AS changedBy,status,note FROM booking_status_history WHERE booking_id=? ORDER BY id LIMIT 1001', [bookingId]);
        if (history.length > 1000) fail(503, 'STAFFING_HISTORY_LIMIT', 'Lịch sử đơn vượt giới hạn xử lý an toàn.');
        const events = history.flatMap(row => { try { const value = JSON.parse(row.note); return value && typeof value === 'object' ? [value] : []; } catch { return []; } });
        const previous = events.filter(event => event.version === 1 && event.type === 'ADMIN_STAFF_REPLACED' && event.operationId === input.operationId);
        if (previous.length > 1) fail(503, 'STAFFING_DATA_INVALID', 'Mã thay nhân viên có nhiều bản ghi.');
        if (previous.length) {
          const recorded = previous[0];
          if (recorded.requestHash !== fingerprint || recorded.actorUserId !== actorUserId) fail(409, 'IDEMPOTENCY_CONFLICT', 'Mã yêu cầu đã được dùng với nội dung khác.');
          const saved = staffingSnapshot({ requiredStaffCount: recorded.resultSnapshot?.requiredStaffCount, staffingSnapshot: recorded.resultSnapshot });
          if (!saved || saved.planId !== input.operationId) fail(503, 'STAFFING_DATA_INVALID', 'Không xác minh được kết quả thay nhân viên đã lưu.');
          await connection.commit(); began = false;
          return dto(bookingId, saved);
        }
        const plan = staffingSnapshot({ requiredStaffCount: booking.required_staff_count, staffingSnapshot: booking.staffing_snapshot });
        if (!plan) fail(409, 'STAFFING_POLICY_REQUIRED', 'Đơn cũ chưa có kế hoạch nhân viên đã xác nhận.');
        if (plan.planId === input.operationId || events.some(event => event.operationId === input.operationId)) fail(409, 'IDEMPOTENCY_CONFLICT', 'Mã yêu cầu đã được dùng cho thao tác khác.');
        if (plan.planId !== input.expectedPlanId) fail(409, 'STAFFING_PLAN_CHANGED', 'Kế hoạch đã thay đổi. Hãy tải lại trước khi thay nhân viên.');
        if (!['PENDING', 'CONFIRMED'].includes(booking.status)) fail(409, 'STAFFING_CHANGE_NOT_ALLOWED', 'Chỉ thay nhân viên trước khi công việc bắt đầu.');
        if (cancellationPending(history)) fail(409, 'CANCELLATION_PENDING', 'Đơn đang có yêu cầu hủy chờ xử lý.');
        const receipts = history.map(row => decodeJournal({ ...row, id: String(row.id), bookingId: String(row.bookingId), changedBy: String(row.changedBy) })).filter(Boolean);
        if (receipts.some(receipt => !receipt.staffAcknowledged)) fail(409, 'STAFFING_ACK_PENDING', 'Còn thao tác nhân viên cần đối soát. Hãy thử lại sau.');
        if (receipts.some(receipt => ['IN_PROGRESS', 'DONE'].includes(receipt.operation.toStatus))) fail(409, 'STAFFING_CHANGE_NOT_ALLOWED', 'Công việc đã ghi nhận bắt đầu; không tự thay người.');
        const planned = plan.assignmentIds.map((id, i) => assignments.find(row => String(row.id) === id && String(row.employee_id) === plan.employeeIds[i]));
        if (planned.some(row => !row) || assignments.some(row => !['CANCELLED', 'REJECTED'].includes(row.status) && !plan.assignmentIds.includes(String(row.id)))) fail(409, 'STAFFING_POLICY_INVALID', 'Phân công không còn khớp với kế hoạch.');
        if (planned.some(row => !['ASSIGNED', 'ACCEPTED', 'CANCELLED', 'REJECTED'].includes(row.status) || row.check_in_at != null || row.check_out_at != null)) fail(409, 'STAFFING_CHANGE_NOT_ALLOWED', 'Đội thực hiện đã bắt đầu hoặc có dữ liệu tiến độ cần đối soát.');
        const index = plan.assignmentIds.indexOf(input.assignmentId);
        if (index < 0 || plan.employeeIds.includes(input.replacementEmployeeId)) fail(422, 'REPLACEMENT_NOT_ELIGIBLE', 'Chọn đúng phân công và nhân viên thay thế chưa thuộc đội.');
        if (planned.some((row, i) => i !== index && !['ASSIGNED', 'ACCEPTED'].includes(row.status))) fail(409, 'TEAM_REPLACEMENT_REQUIRED', 'Cần xử lý các phân công khác không còn hiệu lực trước.');
        const instant = value => value instanceof Date ? value : new Date(typeof value === 'string' && /^\d{4}-\d{2}-\d{2} /.test(value) ? value.replace(' ', 'T') + 'Z' : value);
        const start = instant(booking.scheduled_start), end = instant(booking.scheduled_end);
        if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start <= new Date() || end <= start || String(booking.branch_id) !== plan.branchId) fail(409, 'STAFFING_SCHEDULE_INVALID', 'Cần lịch tương lai và chi nhánh đúng với kế hoạch đã chốt.');
        const [items] = await connection.execute('SELECT DISTINCT service_id AS serviceId FROM booking_items WHERE booking_id=?', [bookingId]);
        if (items.length !== 1 || String(items[0].serviceId) !== plan.serviceId) fail(409, 'STAFFING_SERVICE_SCOPE_REQUIRED', 'Phạm vi dịch vụ không còn khớp kế hoạch.');
        const [branches] = await connection.execute("SELECT b.id FROM branches b JOIN branch_services bs ON bs.branch_id=b.id WHERE b.id=? AND b.status='ACTIVE' AND bs.service_id=? AND bs.is_active=TRUE FOR UPDATE", [plan.branchId, plan.serviceId]);
        if (!branches.length) fail(422, 'SERVICE_NOT_ENABLED', 'Chi nhánh chưa được xác nhận cung cấp dịch vụ.');
        const [config] = await connection.execute('SELECT skills_verified FROM service_auto_assignment_config WHERE service_id=? FOR UPDATE', [plan.serviceId]);
        if (Number(config[0]?.skills_verified) !== 1) fail(422, 'SKILLS_UNVERIFIED', 'Chưa xác minh yêu cầu kỹ năng của dịch vụ.');
        const [employees] = await connection.execute("SELECT e.id,e.user_id AS userId FROM employees e JOIN users u ON u.id=e.user_id WHERE e.id=? AND e.branch_id=? AND e.status='ACTIVE' AND e.verification_status='VERIFIED' AND u.role='EMPLOYEE' AND u.status='ACTIVE' FOR UPDATE", [input.replacementEmployeeId, plan.branchId]);
        if (!employees.length) fail(422, 'EMPLOYEE_UNAVAILABLE', 'Nhân viên không đủ điều kiện hoặc khác chi nhánh.');
        const [skills] = await connection.execute('SELECT r.skill_id FROM service_required_skills r LEFT JOIN employee_skills e ON e.employee_id=? AND e.skill_id=r.skill_id WHERE r.service_id=? AND e.employee_id IS NULL LIMIT 1', [input.replacementEmployeeId, plan.serviceId]);
        if (skills.length) fail(422, 'EMPLOYEE_SKILL_MISMATCH', 'Nhân viên thiếu kỹ năng yêu cầu.');
        const [available] = await connection.execute("SELECT id FROM employee_availability WHERE employee_id=? AND status='AVAILABLE' AND starts_at<=? AND ends_at>=? LIMIT 1", [input.replacementEmployeeId, start, end]);
        if (!available.length) fail(422, 'EMPLOYEE_NOT_AVAILABLE', 'Nhân viên không khả dụng trong toàn bộ ca.');
        const [overlap] = await connection.execute("SELECT a.id FROM assignments a JOIN bookings b ON b.id=a.booking_id WHERE a.employee_id=? AND a.booking_id<>? AND a.status NOT IN ('CANCELLED','REJECTED','COMPLETED','DONE') AND (b.scheduled_end IS NULL OR (b.scheduled_start<? AND b.scheduled_end>?)) LIMIT 1", [input.replacementEmployeeId, bookingId, end, start]);
        if (overlap.length) fail(409, 'SCHEDULE_CONFLICT', 'Nhân viên đã có việc trong khung giờ này.');
        const [recipients] = await connection.execute('SELECT e.id,e.user_id AS userId,e.status AS employeeStatus,e.branch_id AS branchId,e.verification_status AS verificationStatus,u.status AS userStatus,u.role AS userRole FROM employees e JOIN users u ON u.id=e.user_id WHERE e.id IN (' + plan.employeeIds.map(() => '?').join(',') + ') ORDER BY e.id', plan.employeeIds);
        if (recipients.some(row => String(row.id) !== plan.employeeIds[index] && (row.employeeStatus !== 'ACTIVE' || String(row.branchId) !== plan.branchId || row.verificationStatus !== 'VERIFIED' || row.userStatus !== 'ACTIVE' || row.userRole !== 'EMPLOYEE'))) fail(409, 'TEAM_REPLACEMENT_REQUIRED', 'Có thành viên khác không còn đủ quyền làm việc.');
        if (recipients.length !== plan.requiredStaffCount || !entityId(String(booking.customer_id))) fail(503, 'STAFFING_DATA_INVALID', 'Không xác minh được người nhận thông báo.');
        const target = planned[index];
        if (target.status !== 'CANCELLED') {
          const [cancelled] = await connection.execute("UPDATE assignments SET status='CANCELLED' WHERE id=? AND booking_id=? AND employee_id=? AND status=?", [input.assignmentId, bookingId, plan.employeeIds[index], target.status]);
          if (cancelled.affectedRows !== 1) fail(409, 'STAFFING_PLAN_CHANGED', 'Phân công đã thay đổi. Hãy tải lại.');
        }
        const [created] = await connection.execute("INSERT INTO assignments(booking_id,employee_id,status) VALUES(?,?,'ASSIGNED')", [bookingId, input.replacementEmployeeId]);
        const employeeIds = [...plan.employeeIds], assignmentIds = [...plan.assignmentIds];
        employeeIds[index] = input.replacementEmployeeId; assignmentIds[index] = String(created.insertId);
        if (!entityId(assignmentIds[index])) fail(503, 'STAFFING_DATA_INVALID', 'Không xác minh được phân công mới.');
        const next = { ...plan, planId: input.operationId, employeeIds, assignmentIds, previousPlanId: plan.planId,
          revision: Number.isSafeInteger(plan.revision) ? plan.revision + 1 : 1, createdByUserId: actorUserId,
          createdAt: new Date().toISOString(), requestHash: fingerprint };
        const [updated] = await connection.execute('UPDATE bookings SET staffing_snapshot=? WHERE id=?', [JSON.stringify(next), bookingId]);
        if (updated.affectedRows !== 1) fail(409, 'STAFFING_PLAN_CHANGED', 'Không lưu được kế hoạch mới.');
        const event = { version: 1, type: 'ADMIN_STAFF_REPLACED', operationId: input.operationId, actorUserId, requestHash: fingerprint,
          previousSnapshot: plan, resultSnapshot: next, reason: input.reason };
        const note = JSON.stringify(event);
        if (Buffer.byteLength(note) > 65000) fail(503, 'STAFFING_DATA_INVALID', 'Lịch sử thay người vượt giới hạn lưu trữ.');
        await connection.execute('INSERT INTO booking_status_history(booking_id,changed_by,status,note) VALUES(?,?,?,?)', [bookingId, actorUserId, booking.status, note]);
        const users = new Set([...recipients.map(row => String(row.userId)), String(employees[0].userId), String(booking.customer_id)]);
        for (const userId of users) {
          if (!entityId(userId)) fail(503, 'STAFFING_DATA_INVALID', 'Người nhận thông báo không hợp lệ.');
          const content = userId === String(employees[0].userId) ? 'Bạn được phân công thay thế cho đơn #' + bookingId + '. Mở Công việc để xem và tiếp nhận.'
            : userId === String(recipients.find(row => String(row.id) === plan.employeeIds[index])?.userId) ? 'Phân công của bạn tại đơn #' + bookingId + ' đã được hủy để thay đổi đội thực hiện.'
              : 'Đội thực hiện đơn #' + bookingId + ' đã được cập nhật. Lịch dịch vụ và số nhân viên bắt buộc được giữ nguyên.';
          await connection.execute('INSERT INTO notifications(user_id,booking_id,content) VALUES(?,?,?)', [userId, bookingId, content]);
        }
        await connection.commit(); began = false;
        return dto(bookingId, next);
      } catch (error) {
        if (began) { try { await connection.rollback(); } catch { connection.destroy(); discarded = true; } }
        if (['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(error?.code)) fail(409, 'STAFFING_CONCURRENT_CHANGE', 'Có thao tác khác đang cập nhật. Hãy thử lại cùng yêu cầu.');
        throw error;
      } finally { if (!discarded) connection.release(); }
    },
  };
}
